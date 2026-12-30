export function formatHex(value: number, width = 2): string {
  return value.toString(16).toUpperCase().padStart(width, "0");
}

export function describeHidDevice(device: HIDDevice): string {
  const name = device.productName || "unknown";
  const ids = `VID 0x${device.vendorId.toString(16)} PID 0x${device.productId.toString(16)}`;
  const collections = device.collections.map((collection) => {
    const features = collection.featureReports.map((report) => `0x${report.reportId.toString(16)}`).join(",") || "none";
    return `usage 0x${collection.usagePage.toString(16)}:${collection.usage.toString(16)} feat[${features}]`;
  }).join(" | ") || "no collections";
  return `${name} (${ids}; ${collections})`;
}

export interface HidTrafficEntry {
  dir: "OUT" | "SET" | "GET" | "IN";
  reportId: number;
  bytes: Uint8Array;
  ms: number;
  at: number;
  error: string | null;
  device: HIDDevice;
  keyboard: string | null;
  repeated: boolean;
}

export interface HidMark {
  label: string;
  detail: string | null;
  failed: boolean;
  transient: boolean;
  at: number;
  keyboard: boolean;
}

export type HidLogEntry = HidTrafficEntry | HidMark;

export const isMark = (entry: HidLogEntry): entry is HidMark => "label" in entry;

// Keep enough history to cover permission, enumeration, first status read, and
// a tester's follow-up setting changes in one downloadable session trace.
const MAX_ENTRIES = 10_000;
const MAX_STREAM_ENTRIES = 32;
const entries: HidLogEntry[] = [];
let capturing = false;
let captured: { family: string; device: Pick<HIDDevice, "vendorId" | "productId"> } | null = null;
let streamLength = 0;
const FINALMOUSE_VENDOR_ID = 0x361d;
const FINALMOUSE_TRAVEL_COMMANDS = [0x9d, 0x1e];
let travelLength = 0;

export function captureKeyboard(family: string, device: Pick<HIDDevice, "vendorId" | "productId">): void {
  captured = { family, device };
}

export function releaseKeyboard(device: Pick<HIDDevice, "vendorId" | "productId">): void {
  if (captured?.device === device) captured = null;
}

function toBytes(data: unknown): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  return new Uint8Array();
}

function capturedFamily(device: HIDDevice): string | null {
  return captured && captured.device.vendorId === device.vendorId && captured.device.productId === device.productId
    ? captured.family : null;
}

function record(
  device: HIDDevice,
  keyboard: string | null,
  dir: HidTrafficEntry["dir"],
  reportId: number,
  data: unknown,
  started: number,
  error?: unknown,
): void {
  const bytes = data ? toBytes(data) : new Uint8Array();
  if (!error && device.vendorId === FINALMOUSE_VENDOR_ID && FINALMOUSE_TRAVEL_COMMANDS.includes(bytes[1])) {
    travelLength += 1;
    if (travelLength > MAX_STREAM_ENTRIES) return;
  }
  const last = entries.at(-1);
  const streaming = keyboard !== null && dir === "IN" && !error && last !== undefined && !isMark(last)
    && last.dir === "IN" && last.error === null && last.device === device && last.reportId === reportId;
  streamLength = streaming ? streamLength + 1 : 1;
  const repeated = streamLength > MAX_STREAM_ENTRIES;
  if (repeated) entries.pop();
  if (entries.length >= MAX_ENTRIES) entries.shift();
  entries.push({
    dir,
    reportId,
    bytes,
    ms: Math.round(performance.now() - started),
    at: started,
    error: error instanceof Error ? error.message : error ? String(error) : null,
    device,
    keyboard,
    repeated,
  });
}

export function startHidCapture(): void {
  const ctor = (globalThis as { HIDDevice?: { prototype: HIDDevice } }).HIDDevice;
  if (capturing || !ctor) return;
  capturing = true;

  const proto = ctor.prototype;
  const rawOpen = proto.open;
  const rawClose = proto.close;
  const rawSend = proto.sendReport;
  const rawSetFeature = proto.sendFeatureReport;
  const rawGetFeature = proto.receiveFeatureReport;
  const watched = new WeakSet<HIDDevice>();

  proto.open = async function (this: HIDDevice) {
    const started = performance.now();
    try {
      const result = await rawOpen.call(this);
      markHidActivity(`WebHID open: ${describeHidDevice(this)}`);
      if (!watched.has(this)) {
        watched.add(this);
        this.addEventListener("inputreport", (event) => {
          record(this, capturedFamily(this), "IN", event.reportId, event.data, performance.now());
        });
      }
      return result;
    } catch (error) {
      record(this, capturedFamily(this), "GET", 0, null, started, error);
      markHidActivity(`WebHID open failed: ${describeHidDevice(this)}`, { failed: true });
      throw error;
    }
  };

  proto.close = async function (this: HIDDevice) {
    const started = performance.now();
    try {
      const result = await rawClose.call(this);
      markHidActivity(`WebHID close: ${describeHidDevice(this)}`);
      return result;
    } catch (error) {
      record(this, capturedFamily(this), "GET", 0, null, started, error);
      markHidActivity(`WebHID close failed: ${describeHidDevice(this)}`, { failed: true });
      throw error;
    }
  };

  proto.sendReport = async function (this: HIDDevice, reportId: number, data: BufferSource) {
    const started = performance.now();
    const keyboard = capturedFamily(this);
    try {
      const result = await rawSend.call(this, reportId, data);
      record(this, keyboard, "OUT", reportId, data, started);
      return result;
    } catch (error) {
      record(this, keyboard, "OUT", reportId, data, started, error);
      throw error;
    }
  };

  proto.sendFeatureReport = async function (this: HIDDevice, reportId: number, data: BufferSource) {
    const started = performance.now();
    const keyboard = capturedFamily(this);
    try {
      const result = await rawSetFeature.call(this, reportId, data);
      record(this, keyboard, "SET", reportId, data, started);
      return result;
    } catch (error) {
      record(this, keyboard, "SET", reportId, data, started, error);
      throw error;
    }
  };

  proto.receiveFeatureReport = async function (this: HIDDevice, reportId: number) {
    const started = performance.now();
    const keyboard = capturedFamily(this);
    try {
      const view = await rawGetFeature.call(this, reportId);
      record(this, keyboard, "GET", reportId, view, started);
      return view;
    } catch (error) {
      record(this, keyboard, "GET", reportId, null, started, error);
      throw error;
    }
  };

  const hid = navigator.hid;
  if (!hid) return;
  const rawRequestDevice = hid.requestDevice.bind(hid);
  const rawGetDevices = hid.getDevices.bind(hid);
  const tracedRequestDevice: typeof hid.requestDevice = async (options) => {
    markHidActivity("WebHID permission request", { detail: JSON.stringify(options.filters) });
    try {
      const devices = await rawRequestDevice(options);
      markHidActivity("WebHID permission result", { detail: devices.map(describeHidDevice).join(" · ") || "No devices selected" });
      return devices;
    } catch (error) {
      markHidActivity("WebHID permission request failed", {
        failed: true,
        detail: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };
  const tracedGetDevices: typeof hid.getDevices = async () => {
    try {
      const devices = await rawGetDevices();
      markHidActivity("WebHID authorized-device scan", { detail: devices.map(describeHidDevice).join(" · ") || "No authorized devices" });
      return devices;
    } catch (error) {
      markHidActivity("WebHID authorized-device scan failed", {
        failed: true,
        detail: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  };
  // Older browsers may expose WebHID methods as non-writable host properties.
  // Report traffic still works in that case; do not let diagnostics block HID.
  try {
    hid.requestDevice = tracedRequestDevice;
    hid.getDevices = tracedGetDevices;
  } catch {
    markHidActivity("WebHID lifecycle interception is unavailable");
  }
  hid.addEventListener("connect", (event) => markHidActivity(`WebHID connect: ${describeHidDevice(event.device)}`));
  hid.addEventListener("disconnect", (event) => markHidActivity(`WebHID disconnect: ${describeHidDevice(event.device)}`));
}

function dropTrailingTransient(): void {
  let index = entries.length - 1;
  while (index >= 0 && !isMark(entries[index])) {
    if ((entries[index] as HidTrafficEntry).error) return;
    index -= 1;
  }
  if (index < 0) return;
  const mark = entries[index] as HidMark;
  if (mark.transient && !mark.failed) entries.splice(index);
}

export function markHidActivity(label: string, options: { failed?: boolean; transient?: boolean; detail?: string; keyboard?: boolean } = {}): void {
  const { failed = false, transient = false, detail = null, keyboard = false } = options;
  if (transient) dropTrailingTransient();
  travelLength = 0;
  if (entries.length >= MAX_ENTRIES) entries.shift();
  entries.push({ label, detail, failed, transient, at: performance.now(), keyboard });
}

export function maskBytes(bytes: Uint8Array): string {
  const hide = new Set<number>();
  let run = -1;
  for (let i = 0; i <= bytes.length; i += 1) {
    const printable = i < bytes.length && bytes[i] >= 0x20 && bytes[i] <= 0x7e;
    if (printable && run < 0) run = i;
    if (!printable && run >= 0) {
      if (i - run >= 6) for (let j = run; j < i; j += 1) hide.add(j);
      run = -1;
    }
  }
  let end = bytes.length;
  while (end > 8 && bytes[end - 1] === 0) end -= 1;
  const shown = Array.from(bytes.slice(0, end), (byte, i) => hide.has(i) ? "**" : formatHex(byte)).join(" ");
  return end < bytes.length ? `${shown}  (${bytes.length}B)` : shown;
}

export function hidTraffic(device?: HIDDevice | null): HidLogEntry[] {
  if (!device) return [...entries];
  return entries.filter((entry) => isMark(entry)
    || entry.device === device
    || (entry.device.vendorId === device.vendorId && entry.device.productId === device.productId));
}
