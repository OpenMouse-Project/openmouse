/**
 * Bridge cards the user removed from this browser.
 *
 * Bridge owns the native device list, so there is no WebHID permission to
 * revoke. A removed card is hidden by Bridge's device key instead, which keeps
 * a dead receiver tile from returning on the next enumeration or reload.
 * Older Bridge versions numbered devices per session (`hid-1`, `hid-2`, ...)
 * and those keys can name another device later, so they are only hidden for
 * the current session. Connecting a hidden device again clears the hidden key.
 */
import { persistableDeviceKey } from "./mouse-receivers.ts";

const STORAGE_KEY = "openmouse.hidden-bridge-devices";

let hidden: Set<string> | null = null;
const sessionHidden = new Set<string>();

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): Set<string> {
  if (hidden) return hidden;
  hidden = new Set();
  try {
    const parsed: unknown = JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "[]");
    if (Array.isArray(parsed)) {
      for (const value of parsed) if (typeof value === "string" && value) hidden.add(value);
    }
  } catch {
    // A corrupt entry only costs the hidden state; start over.
  }
  return hidden;
}

function save(entries: Set<string>): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify([...entries]));
  } catch {
    // Storage can be full or blocked; the in-memory copy still serves this session.
  }
}

export function bridgeDeviceHideKey(device: HIDDevice): string | null {
  const d = device as { openMouseTransport?: string; key?: string };
  if (d.openMouseTransport !== "bridge" || !d.key) return null;
  return `bridge:${d.key}`;
}

export function isBridgeDeviceHidden(device: HIDDevice): boolean {
  const key = bridgeDeviceHideKey(device);
  return key !== null && (sessionHidden.has(key) || load().has(key));
}

export function hideBridgeDevices(devices: Iterable<HIDDevice>): number {
  let count = 0;
  for (const device of devices) {
    const key = bridgeDeviceHideKey(device);
    if (!key || isBridgeDeviceHidden(device)) continue;
    if (persistableDeviceKey(device) !== null) {
      const entries = load();
      entries.add(key);
      save(entries);
    } else {
      sessionHidden.add(key);
    }
    count += 1;
  }
  return count;
}

export function unhideBridgeDevice(device: HIDDevice): void {
  const key = bridgeDeviceHideKey(device);
  if (!key) return;
  sessionHidden.delete(key);
  const entries = load();
  if (!entries.delete(key)) return;
  save(entries);
}

export function resetHiddenBridgeDevicesForTests(): void {
  hidden = null;
  sessionHidden.clear();
}
