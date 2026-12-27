import assert from "node:assert/strict";
import test from "node:test";
import { RedragonKeyboardClient } from "./redragon-keyboard.ts";

const report = { reportId: 1, items: [{ reportSize: 8, reportCount: 63 }] };

/** An M484 keyboard that answers identification only. */
class FakeM484 {
  readonly vendorId = 0x0416;
  readonly productId = 0x7372;
  readonly productName = "Wraith W75";
  readonly collections = [{ usagePage: 0xff1b, usage: 0x91, inputReports: [report], outputReports: [report], featureReports: [], children: [] }];
  opened = false;
  private listener?: (event: HIDInputReportEvent) => void;
  private readonly pages: readonly [string, string];

  constructor(pages: readonly [string, string]) { this.pages = pages; }

  async open() { this.opened = true; }
  async close() { this.opened = false; }
  addEventListener(_type: string, handler: (event: HIDInputReportEvent) => void) { this.listener = handler; }
  removeEventListener() { this.listener = undefined; }

  private emit(bytes: readonly number[]) {
    const payload = new Uint8Array(63);
    payload.set(bytes);
    this.listener?.({ device: this, reportId: 1, data: new DataView(payload.buffer) } as unknown as HIDInputReportEvent);
  }

  /** Replies modelled on the W75's own read-only answers. */
  async sendReport(_id: number, request: Uint8Array) {
    switch (request[0]) {
      case 0x0d: this.pages.forEach((text, page) => this.emit([0x0d, 0, 0, page, 50, ...new TextEncoder().encode(text)])); return;
      case 0x01: this.emit([1, 0, 0, 0, 6, 0, 2, 1, 0, 100]); return;
      case 0x0e: this.emit([0x0e, 0, 0, 0, 22, 1]); return;
      case 0x0a: this.emit([0x0a, 0, 0, 0, 5, 2, 0xa5, 0x5a, 4, 4]); return;
      case 0x02: this.emit([2, 0, 0, 0, 4, 0xa5, 0x5a, 4, 4]); return;
      case 0x07: this.emit([7, 0, 0, 0, 12, 0, 1, 0, 255, 255, 255, 0, 0, 0, 1, 0, 0]); return;
      case 0x21:
        if (request[5] === 4) this.emit([0x21, 0, 0, 0, 2, 4, 40]);
        else if (request[5] === 9) this.emit([0x21, 0, 0, 0, 2, 9, 8]);
        else if (request[5] === 0x0a && request[6] === 0) this.emit([0x21, 0, 0, 0, 2, 0x0a, 2]);
        else if (request[5] === 5) this.emit([0x21, 0, 0, 0, 4, 5, 0, 20, 20, 0, 0]);
        else throw new Error(`unexpected magnetic request ${request[5]}`);
        return;
    }
    throw new Error(`unexpected command ${request[0]}`);
  }
}

const W75_PAGES = ["M484,22,KB,ML,GM081XHERGB,V1.13.12", "Apr  9 2025,14:22:32"] as const;

test("a connected M484 keyboard reports its catalogued model's own brand", async () => {
  const w75 = new RedragonKeyboardClient(new FakeM484(W75_PAGES) as unknown as HIDDevice);
  await w75.open();
  const identity = await w75.readIdentity();
  assert.equal(identity.brand, "Wraith");
  assert.equal(identity.name, "Wraith W75 V1");
  await w75.close();

  const k721 = new RedragonKeyboardClient(new FakeM484(["M484,22,KB,FR,7272USZAXNHJHERGB,V1_13_00", "Aug 19 2024,13:42:28"]) as unknown as HIDDevice);
  await k721.open();
  assert.equal((await k721.readIdentity()).brand, "Redragon");
  await k721.close();
});


test("an uncatalogued W75 build rejects every M484 write command", async () => {
  const w75 = new RedragonKeyboardClient(new FakeM484(["M484,22,KB,ML,GM081XHERGB,V1.13.13", "Jun  1 2025,10:00:00"]) as unknown as HIDDevice);
  await w75.open();
  const refreshed = await w75.command({ kind: "refresh" });
  assert.equal(refreshed.m484AntiShake, null);
  await assert.rejects(w75.command({ kind: "m484Lighting", patch: { brightness: 1 } }), /verified firmware/);
  await assert.rejects(w75.command({ kind: "m484KeySettings", indices: [2], patch: { actuationSteps: 10 } }), /verified firmware/);
  await assert.rejects(w75.command({ kind: "m484Polling", hz: 1000 }), /verified firmware/);
  await assert.rejects(w75.command({ kind: "m484AntiShake", value: 3 }), /verified firmware/);
  await assert.rejects(w75.command({ kind: "m484ManagedKeymap", image: {} as never, authorization: "replace-both-maps-and-banks" } as never), /verified firmware/);
  await w75.close();
});

test("the W75 reads anti-shake and refuses the features it has not verified", async () => {
  const w75 = new RedragonKeyboardClient(new FakeM484(W75_PAGES) as unknown as HIDDevice);
  await w75.open();
  const refreshed = await w75.command({ kind: "refresh" });
  assert.equal(refreshed.m484AntiShake, 2);
  const capabilities: readonly string[] = refreshed.vendorStatus!.m484!.capabilities;
  // Keymaps passed their trials on the W75; calibration did not run.
  assert.equal(capabilities.includes("keymap"), true);
  assert.equal(capabilities.includes("calibration"), false);
  await assert.rejects(w75.command({ kind: "m484CalibrateAll", authorization: "experimental-all-key-calibration",
    signal: new AbortController().signal, listener: () => undefined, onResult: () => undefined } as never), /verified firmware/);
  await w75.close();
});
