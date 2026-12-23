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

  async sendReport(_id: number, request: Uint8Array) {
    if (request[0] !== 0x0d) throw new Error(`unexpected command ${request[0]}`);
    this.pages.forEach((text, page) => {
      const payload = new Uint8Array(63);
      payload.set([0x0d, 0, 0, page, 50, ...new TextEncoder().encode(text)]);
      this.listener?.({ device: this, reportId: 1, data: new DataView(payload.buffer) } as unknown as HIDInputReportEvent);
    });
  }
}

test("a connected M484 keyboard reports its catalogued model's own brand", async () => {
  const w75 = new RedragonKeyboardClient(new FakeM484(["M484,22,KB,ML,GM081XHERGB,V1.13.12", "Apr  9 2025,14:22:32"]) as unknown as HIDDevice);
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
