import assert from "node:assert/strict";
import test from "node:test";
import { buildFinalmouseReport } from "@openmouse/protocol/finalmouse";

test("Starlight X travel frames cannot push other traffic out of the log", async () => {
  let input: ((event: unknown) => void) | undefined;
  class FakeDevice {
    vendorId = 0x361d;
    productId = 0x0100;
    productName = "Starlight X";
    collections = [];
    async open() {}
    async close() {}
    async sendReport() {}
    async sendFeatureReport() {}
    async receiveFeatureReport() { return new DataView(new ArrayBuffer(0)); }
    addEventListener(_name: string, listener: (event: unknown) => void) { input = listener; }
  }
  Object.assign(globalThis, { HIDDevice: FakeDevice });
  const { hidTraffic, isMark, markHidActivity, startHidCapture } = await import("./hid-diagnostics.ts");
  startHidCapture();
  const device = new FakeDevice() as unknown as HIDDevice;
  await device.open();
  const receive = (...bytes: number[]) => input!({ reportId: 2, data: new DataView(Uint8Array.from(bytes).buffer) });
  await device.sendReport(4, buildFinalmouseReport(28, new Uint8Array()));
  const travel = async () => {
    for (let i = 0; i < 12_000; i += 1) {
      if (i % 150 === 0) await device.sendReport(4, buildFinalmouseReport(29, Uint8Array.of(208, 7)));
      receive(8, 30, 6, i & 255, 0, 0, 0, 1, 1);
    }
  };
  await travel();
  receive(4, 31, 2, 1, 1);
  markHidActivity("Next");
  await travel();
  const frames = hidTraffic(device).filter((entry) => !isMark(entry)) as Array<{ bytes: Uint8Array }>;
  assert.equal(frames.filter((entry) => entry.bytes[1] === 0x9c).length, 1);
  assert.equal(frames.filter((entry) => entry.bytes[1] === 31).length, 1);
  assert.equal(frames.filter((entry) => [0x9d, 0x1e].includes(entry.bytes[1])).length, 64);
});
