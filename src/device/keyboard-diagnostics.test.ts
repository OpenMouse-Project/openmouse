import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  captureKeyboard, hidTraffic, isMark, markHidActivity, releaseKeyboard, startHidCapture,
  type HidLogEntry, type HidMark, type HidTrafficEntry,
} from "./hid-diagnostics.ts";
import { hideKeyboardSlot, keyboardErrorText, loadKeyboardFrameRules, shownTraffic, type ActiveKeyboard } from "./keyboard-diagnostics.ts";
import { KEYBOARD_FRAME_RULES } from "./keyboard-frame-rules.ts";

const vectors = JSON.parse(readFileSync(new URL("../../test/fixtures/keyboard-frame-vectors.json", import.meta.url), "utf8")) as
  Record<keyof typeof KEYBOARD_FRAME_RULES, Record<string, string[]>>;
const REPORT_LENGTH = 64;

function pad(values: readonly number[], length = REPORT_LENGTH): Uint8Array {
  const bytes = new Uint8Array(Math.max(length, values.length));
  bytes.set(values);
  return bytes;
}

const board = {} as HIDDevice;
const via: ActiveKeyboard = { family: "via", device: { vendorId: 0x3434, productId: 0xe20 } };
let clock = 0;
function frame(dir: HidTrafficEntry["dir"], values: readonly number[], extra: Partial<HidTrafficEntry> = {}): HidTrafficEntry {
  return { dir, reportId: 0, bytes: pad(values, 32), ms: 0, at: clock += 1, error: null, device: board, keyboard: "via", repeated: false, ...extra };
}
const mark = (label: string, extra: Partial<HidMark> = {}): HidMark =>
  ({ label, detail: null, failed: false, transient: false, at: clock += 1, keyboard: true, ...extra });
const lines = (entries: HidLogEntry[], keyboard: ActiveKeyboard | null = null): string[] => {
  const shown = shownTraffic(entries, keyboard);
  return shown.rows.map((row) => "label" in row ? row.label : shown.text(row));
};
const secret = [...new TextEncoder().encode("hunter2Secret")];
const secretHex = secret.map((byte) => byte.toString(16).toUpperCase()).join(" ");

test("everything stays hidden until the rules are loaded", async () => {
  assert.deepEqual(lines([frame("OUT", [0x01, 0, 11])]), ["[32B hidden]"]);
  await loadKeyboardFrameRules();
  assert.deepEqual(lines([frame("OUT", [0x01, 0, 11])]), ["01 00 0B [29B hidden]"]);
});

for (const [family, cases] of Object.entries(vectors)) {
  for (const [name, frames] of Object.entries(cases)) {
    test(`${family}: ${name}`, () => {
      const filter = KEYBOARD_FRAME_RULES[family as keyof typeof KEYBOARD_FRAME_RULES]();
      for (const line of frames) {
        const [report, reportId, expected, ...hex] = line.split(" ");
        const [dir, length = family === "via" || family === "keychron" ? 32 : REPORT_LENGTH] = report.split("/");
        const bytes = pad(hex.filter(Boolean).map((value) => Number.parseInt(value, 16)), Number(length));
        const result = filter({ dir: dir as HidTrafficEntry["dir"], reportId: Number(reportId), bytes });
        const allowed = Math.min(typeof result === "number" ? result : result[0], bytes.length);
        assert.equal(allowed, Number(expected) < 0 ? bytes.length : Math.min(Number(expected), bytes.length), line);
      }
    });
  }
}

test("every keyboard family has examples", () => {
  assert.deepEqual(Object.keys(vectors).sort(), Object.keys(KEYBOARD_FRAME_RULES).sort());
});

test("a macro password read on connect never reaches the log", () => {
  const text = lines([frame("OUT", [0x0e, 0, 0, 28]), frame("IN", [0x0e, 0, 0, 28, ...secret])]).join("\n");
  assert.equal(text, "0E 00 00 1C [28B hidden]\n0E 00 00 1C [28B hidden]");
  assert.ok(!text.includes(secretHex));
});

test("keyboard frames stay filtered after switching to a mouse on the same receiver", () => {
  const macro = frame("IN", [0x0e, 0, 0, 28, ...secret]);
  const mouse = frame("IN", [1, 2, 3], { keyboard: null });
  assert.deepEqual(lines([macro, mouse]), ["0E 00 00 1C [28B hidden]", "01 02 03 00 00 00 00 00  (32B)"]);
});

test("frames recorded before the keyboard was active use the active keyboard's rule", () => {
  assert.deepEqual(lines([frame("IN", [0x0e, 0, 0, 28, ...secret], { keyboard: null })], via), ["0E 00 00 1C [28B hidden]"]);
});

test("an unknown keyboard family shows only lengths", () => {
  assert.deepEqual(lines([frame("IN", [1, 2, 3], { keyboard: "future" })]), ["[32B hidden]"]);
});

test("a stream of hidden frames becomes one line, so typing rhythm is not visible", () => {
  const key = (index: number) => frame("IN", [0xa0, index, 1], { keyboard: "mchose" });
  assert.deepEqual(lines([key(4), key(9), key(30), mark("Next"), key(4)]), ["A0 [31B hidden] repeated", "Next", "A0 [31B hidden]"]);
});

test("hidden frames with an error keep their own line", () => {
  const failed = frame("IN", [0xa0, 1], { keyboard: "mchose", error: "lost" });
  assert.equal(shownTraffic([frame("IN", [0xa0, 1], { keyboard: "mchose" }), failed, frame("IN", [0xa0, 2], { keyboard: "mchose" })], null).rows.length, 3);
});

test("each interface of a keyboard is classified on its own", () => {
  const other = {} as HIDDevice;
  const shown = lines([
    frame("SET", [0x8f], { keyboard: "attackshark-r82" }),
    frame("GET", [0x8f, 0x1c, 0x0b, 0, 0, 0, 0, 7, 5], { keyboard: "attackshark-r82", device: other }),
    frame("GET", [0x8f, 0x1c, 0x0b, 0, 0, 0, 0, 7, 5], { keyboard: "attackshark-r82" }),
  ]);
  assert.deepEqual(shown.slice(1), ["[32B hidden]", "8F 1C 0B 00 00 00 00 07 05 [23B hidden]"]);
});

test("driver errors lose raw bytes and quoted text but keep their meaning", () => {
  assert.equal(keyboardErrorText(`M484 timed out waiting for ${secretHex.toLowerCase()}.`), "M484 timed out waiting for [bytes hidden].");
  assert.equal(keyboardErrorText('Unknown keycode "hunter2Secret".'), "Unknown keycode [text hidden].");
  assert.equal(keyboardErrorText('Unknown keycode "hunter"2Secret".'), "Unknown keycode [text hidden].");
  for (const message of ["The keyboard did not answer.", "Slot 42 is outside 1 to 128.", "Unsupported polling rate: 8000 Hz.", "Command 0x1f failed with status 0x02."]) {
    assert.equal(keyboardErrorText(message), message);
  }
});

test("a keyboard file leaves out what was done with a mouse earlier", () => {
  const session = [
    mark('Rename the mouse to "Max Mustermann 1984"', { keyboard: false }),
    mark("Read device status", { keyboard: false }),
    mark("Bridge device scan completed", { keyboard: false, detail: "Board (VID 0x3434 PID 0xe20; hid-34340e20-1a2b3c4d)" }),
    mark("Read keyboard status"),
  ];
  assert.deepEqual(lines(session, via), ["Read keyboard status"]);
  assert.equal(lines(session).length, 4);
});

test("a keyboard file names no other connected device", () => {
  const own = "Board (VID 0x3434 PID 0xe20; usage 0xff60:61 feat[none])";
  const other = "Max's Mouse (VID 0x46d PID 0xc547; usage 0xff00:1 feat[none])";
  const shown = shownTraffic([
    mark(`WebHID open: ${other}`, { keyboard: false }),
    mark(`WebHID open: ${own}`, { keyboard: false }),
    mark("WebHID authorized-device scan", { keyboard: false, detail: `${other} · ${own}` }),
    mark("WebHID authorized-device scan", { keyboard: false, detail: "No authorized devices" }),
  ], via).rows as HidMark[];
  assert.deepEqual(shown.map(({ label, detail }) => [label, detail]), [
    [`WebHID open: ${own}`, null],
    ["WebHID authorized-device scan", `other device · ${own}`],
    ["WebHID authorized-device scan", "No authorized devices"],
  ]);
});

test("error texts are cleaned in marks and failed frames", () => {
  const failed = frame("OUT", [0x0f, 0, 0, 28, ...secret], { error: `Timed out after ${secretHex}` });
  const shown = shownTraffic([mark(`Timed out after ${secretHex}`, { failed: true }), failed], via);
  assert.ok(!JSON.stringify(shown.rows.map((row) => isMark(row) ? row.label : row.error)).includes(secretHex.slice(0, 8)));
});

test("recording ties frames to the keyboard and keeps a fast stream from filling the log", async () => {
  class FakeDevice {
    opened = false;
    collections = [];
    productName = "Board";
    listener: ((event: { reportId: number; data: DataView }) => void) | null = null;
    vendorId: number;
    productId: number;
    constructor(vendorId: number, productId: number) {
      this.vendorId = vendorId;
      this.productId = productId;
    }
    addEventListener(_type: string, listener: (event: { reportId: number; data: DataView }) => void): void { this.listener = listener; }
    async open(): Promise<void> { this.opened = true; }
    async close(): Promise<void> { this.opened = false; }
    async sendReport(): Promise<void> {}
    async sendFeatureReport(): Promise<void> {}
    async receiveFeatureReport(): Promise<DataView> { return new DataView(new ArrayBuffer(4)); }
  }
  Object.assign(globalThis, { HIDDevice: FakeDevice });
  startHidCapture();
  const keyboard = new FakeDevice(0x3434, 0xe20);
  const mouse = new FakeDevice(0x46d, 0xc547);
  const asDevice = (device: FakeDevice): HIDDevice => device as unknown as HIDDevice;
  await keyboard.open();
  captureKeyboard("mchose", keyboard);
  markHidActivity("Read keyboard status", { keyboard: true });
  await (keyboard as unknown as HIDDevice).sendReport(0, Uint8Array.of(1));
  for (let index = 0; index < 20_000; index += 1) {
    keyboard.listener?.({ reportId: 0, data: new DataView(Uint8Array.of(0xa0, index & 0xff, 1).buffer) });
  }
  await (mouse as unknown as HIDDevice).sendReport(0, Uint8Array.of(2));
  releaseKeyboard(mouse);
  const pending = (keyboard as unknown as HIDDevice).sendReport(0, Uint8Array.of(3));
  releaseKeyboard(keyboard);
  await pending;
  await (keyboard as unknown as HIDDevice).sendReport(0, Uint8Array.of(4));

  const entries = hidTraffic(asDevice(keyboard));
  const frames = entries.filter((entry): entry is HidTrafficEntry => !isMark(entry));
  assert.equal(entries.some((entry) => isMark(entry) && entry.label === "Read keyboard status"), true);
  assert.equal(frames.filter((entry) => entry.dir === "IN").length, 32);
  assert.equal(frames.filter((entry) => entry.dir === "IN").at(-1)?.repeated, true);
  assert.deepEqual(frames.filter((entry) => entry.dir === "OUT").map((entry) => entry.keyboard), ["mchose", "mchose", null]);
  assert.deepEqual(hidTraffic(asDevice(mouse)).filter((entry): entry is HidTrafficEntry => !isMark(entry)).map((entry) => entry.keyboard), [null]);

  captureKeyboard("via", keyboard);
  markHidActivity("Set key", { keyboard: true });
  const held = async (): Promise<void> => {
    markHidActivity("Background refresh", { transient: true, keyboard: true });
    await (keyboard as unknown as HIDDevice).sendReport(0, Uint8Array.of(2, 3));
    keyboard.listener?.({ reportId: 0, data: new DataView(Uint8Array.of(2, 3, 0x40).buffer) });
  };
  await held();
  const once = hidTraffic(asDevice(keyboard)).length;
  for (let index = 0; index < 11_000; index += 1) await held();
  const polled = hidTraffic(asDevice(keyboard));
  assert.equal(polled.length, once);
  assert.equal(polled.some((entry) => isMark(entry) && entry.label === "Read keyboard status"), true);
  releaseKeyboard(keyboard);
});

test("a checksum over hidden bytes is masked", () => {
  const profiles = [0xaa, 0x04, 0x00, 0xc4, 0x38, 0, 0, 0, 0, 0x02, 0, 0x01, 0x02, 0x03];
  const mchose = (values: readonly number[]) => lines([frame("IN", values, { bytes: pad(values), keyboard: "mchose" })])[0];
  assert.equal(mchose([...profiles, ...secret]), "AA 04 00 ** 38 00 00 00 00 02 00 01 02 03 [50B hidden]");
  assert.equal(mchose(profiles), "AA 04 00 C4 38 00 00 00 00 02 00 01 02 03 [50B hidden]");
  const name = [0x5c, 0x22, 0x80, 0xa8, 0, 0x26, ...Array<number>(32).fill(0x68)];
  assert.equal(lines([frame("IN", name, { bytes: pad(name), keyboard: "kochi" })])[0], "5C 22 80 ** 00 26 [58B hidden]");
});

test("a mouse file hides a keyboard on the same receiver", async () => {
  const receiver = { vendorId: 0x046d, productId: 0xc547 } as HIDDevice;
  const long = (dir: "OUT" | "IN", slot: number, values: readonly number[]) =>
    frame(dir, [], { reportId: 0x11, bytes: pad([slot, ...values], 19), device: receiver, keyboard: null });
  const unit = [0x68, 0x75, 0x6e, 0x74];
  const log = (slot: number) => [
    long("OUT", slot, [0, 0x0b, 0, 3]), long("IN", slot, [0, 0x0b, 2]),
    long("OUT", slot, [2, 0x0b]), long("IN", slot, [2, 0x0b, 2, ...unit]),
  ];
  const key = frame("IN", [], { reportId: 0x20, bytes: pad([2, 0x0b, 0x28], 15), device: receiver, keyboard: null });
  const entries = [...log(1), ...log(2), long("IN", 2, [5, 0, 0, 0x0b, 0x28]), key];
  const before = lines(entries);
  assert.equal(before.filter((line) => line.includes("68 75 6E 74")).length, 2);
  hideKeyboardSlot([receiver], 2);
  await loadKeyboardFrameRules();
  const after = lines(entries);
  assert.deepEqual(after.slice(0, 4), before.slice(0, 4));
  assert.equal(after.slice(4).some((line) => line.includes("68 75") || line.includes("0B 28")), false);
  assert.equal(after[7], "02 02 0B 02 [15B hidden]");
  assert.equal(after.at(-1), "[15B hidden]");
});
