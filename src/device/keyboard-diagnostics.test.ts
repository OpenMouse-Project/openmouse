import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  captureKeyboard, hidTraffic, isMark, markHidActivity, releaseKeyboard, startHidCapture,
  type HidLogEntry, type HidMark, type HidTrafficEntry,
} from "./hid-diagnostics.ts";
import { keyboardErrorText, loadKeyboardFrameRules, shownTraffic, type ActiveKeyboard } from "./keyboard-diagnostics.ts";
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
        const [dir, reportId, expected, ...hex] = line.split(" ");
        const bytes = pad(hex.filter(Boolean).map((value) => Number.parseInt(value, 16)));
        const allowed = Math.min(filter({ dir: dir as HidTrafficEntry["dir"], reportId: Number(reportId), bytes }), bytes.length);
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
});
