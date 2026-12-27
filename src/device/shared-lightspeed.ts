import { LOGITECH_KEYBOARD_PRODUCTS } from "@openmouse/keyboard-protocol/logitech";
import {
  LogitechReceiverEndpoint,
  LogitechSharedReceiver,
  logitechReceiverReportIds,
  type LogitechReceiverLink,
  type LogitechReceiverTrace,
} from "@openmouse/protocol/drivers/logitech/shared-receiver";
import { hideKeyboardSlot } from "./keyboard-diagnostics.ts";
import { receiverKey } from "./mouse-receivers.ts";

const LIGHTSPEED_RECEIVER = 0xc547;
const SHORT = 0x10;
const LONG = 0x11;
// Confirmed by the C547 pairing register and DeviceInformation/DeviceName.
const G502_X_PLUS_WPID = 0x4099;
const G502_X_PLUS_NAME = "G502 X PLUS";

export function isSharedLightspeedReceiver(device: HIDDevice): boolean {
  return device.vendorId === 0x046d && device.productId === LIGHTSPEED_RECEIVER;
}

type BridgeDevice = HIDDevice & { openMouseTransport?: "bridge"; key?: string };

const diagnosticsEnabled = typeof location !== "undefined" && new URLSearchParams(location.search).get("debugLightspeed") === "1";
let diagnosticsRemaining = 96;

function trace(device: HIDDevice, event: object): void {
  if (!diagnosticsEnabled || diagnosticsRemaining <= 0) return;
  diagnosticsRemaining -= 1;
  console.debug("[OpenMouse LIGHTSPEED]", {
    receiver: "046D:C547",
    transport: (device as BridgeDevice).openMouseTransport ?? "webhid",
    ...event,
  });
}

let nextIndex = 0;
const sessions = new Map<HIDDevice, ReceiverSession>();
let expansion: Promise<unknown> = Promise.resolve();
let onChange: (device: SharedLightspeedDevice, removed?: boolean) => void = () => undefined;

export function onSharedLightspeedChange(listener: typeof onChange): void {
  onChange = listener;
}

export class SharedLightspeedDevice extends LogitechReceiverEndpoint {
  readonly listIndex = --nextIndex;
  readonly openMouseTransport: "bridge" | undefined;
  readonly key: string | undefined;

  readonly kind: "keyboard" | "mouse";
  readonly modelProductId: number | undefined;
  readonly storageKey: string;

  constructor(
    receiver: LogitechSharedReceiver,
    index: number,
    name: string,
    kind: "keyboard" | "mouse",
    modelProductId: number | undefined,
    storageKey: string,
  ) {
    super(receiver, index, name);
    this.kind = kind;
    this.modelProductId = modelProductId;
    this.storageKey = storageKey;
    const physical = receiver.device as BridgeDevice;
    this.openMouseTransport = physical.openMouseTransport;
    this.key = physical.key;
  }
}

class ReceiverSession {
  readonly receiver: LogitechSharedReceiver;
  readonly devices = new Map<number, SharedLightspeedDevice>();
  private readonly links = new Map<number, LogitechReceiverLink>();
  private readonly probes = new Map<number, AbortController>();
  private scan: Promise<void> | null = null;
  private scanned = false;
  private disposed = false;

  readonly primary: HIDDevice;
  readonly interfaces: readonly HIDDevice[];
  readonly id: string;

  constructor(primary: HIDDevice, interfaces: readonly HIDDevice[], id: string) {
    this.primary = primary;
    this.interfaces = interfaces;
    this.id = id;
    const traceRequest = diagnosticsEnabled ? (event: LogitechReceiverTrace) => trace(primary, event) : undefined;
    this.receiver = new LogitechSharedReceiver(primary, interfaces, link => this.onLink(link), traceRequest);
  }

  discover(retry: boolean): Promise<void> {
    if (this.scan) return this.scan;
    if (this.scanned && !retry) return Promise.resolve();
    this.scan = this.scanSlots(retry).then(
      () => { this.scanned = true; },
      () => {
        this.scanned = false;
        trace(this.primary, { outcome: "open-failed" });
      },
    ).finally(() => { this.scan = null; });
    return this.scan;
  }

  private async scanSlots(retry: boolean): Promise<void> {
    await this.receiver.open();
    for (const index of LogitechSharedReceiver.slots) {
      if (this.disposed) return;
      if (this.probes.has(index) || this.devices.get(index)?.isOnline) continue;
      if (!retry && this.devices.has(index)) continue;
      await this.probe(index);
    }
  }

  private hideSlot(index: number): void {
    hideKeyboardSlot([this.primary, ...this.interfaces], index);
  }

  private async probe(index: number, retry = false): Promise<void> {
    const probe = new AbortController();
    this.probes.set(index, probe);
    try {
      const pairing = await this.receiver.readPairingSlot(index, probe.signal);
      if (pairing?.kind === "keyboard") this.hideSlot(index);
      let identity = probe.signal.aborted ? null : await this.receiver.discover(index, probe.signal);
      if (!identity && retry && !probe.signal.aborted) {
        identity = await this.receiver.discover(index, probe.signal);
      }
      if (probe.signal.aborted) return;

      // Prefer the receiver's radio WPID, which remains available in sleep and
      // does not change when the device reports additional transport IDs.
      const wpid = pairing?.wpid || this.links.get(index)?.wpid;
      const modelIds = [...new Set([...(identity?.modelIds ?? []), ...(wpid ? [wpid] : [])])];
      const keyboardId = wpid && LOGITECH_KEYBOARD_PRODUCTS.has(wpid)
        ? wpid : modelIds.find(id => LOGITECH_KEYBOARD_PRODUCTS.has(id));
      const unknownDevice = identity !== null && !identity.hasDpi && pairing?.kind !== "mouse";
      if (keyboardId !== undefined || unknownDevice) this.hideSlot(index);
      const knownMouse = pairing?.kind === "mouse" && wpid === G502_X_PLUS_WPID;
      const kind = keyboardId !== undefined ? "keyboard" : identity?.hasDpi || knownMouse ? "mouse" : null;
      const online = kind === "mouse" ? identity?.hasDpi === true : identity !== null;
      trace(this.primary, { slot: index, wpid, driver: kind, outcome: online ? "online" : pairing ? "paired" : identity ? "unsupported" : "no-answer" });
      if (!kind || modelIds.length === 0) {
        const previous = this.devices.get(index);
        if (previous && identity) {
          this.devices.delete(index);
          previous.setOnline(false);
          await previous.close();
          onChange(previous, true);
        }
        return;
      }

      const model = wpid ?? keyboardId ?? identity?.modelIds[0];
      const key = `${this.id}:slot:${index}:${kind}:${model}`;
      const previous = this.devices.get(index);
      if (previous?.storageKey === key) {
        const changed = previous.isOnline !== online;
        previous.setOnline(online);
        if (changed) onChange(previous);
        return;
      }
      if (previous) {
        previous.setOnline(false);
        await previous.close();
      }
      if (probe.signal.aborted) return;
      const name = kind === "keyboard" ? LOGITECH_KEYBOARD_PRODUCTS.get(keyboardId!)!.name
        : identity?.name || (knownMouse ? G502_X_PLUS_NAME : this.primary.productName);
      const device = new SharedLightspeedDevice(this.receiver, index, name, kind, keyboardId, key);
      device.setOnline(online);
      this.devices.set(index, device);
      // The initial inventory already awaits this probe.
      if (retry || previous) onChange(device);
    } finally {
      if (this.probes.get(index) === probe) this.probes.delete(index);
    }
  }

  async retrySlot(device: SharedLightspeedDevice): Promise<boolean> {
    if (this.disposed || this.devices.get(device.slot) !== device) return false;
    this.probes.get(device.slot)?.abort();
    await this.probe(device.slot);
    return device.isOnline;
  }

  private onLink(link: LogitechReceiverLink): void {
    if (this.disposed) return;
    const previousLink = this.links.get(link.index);
    if (previousLink?.online === link.online && previousLink.wpid === link.wpid) return;
    this.links.set(link.index, link);
    trace(this.primary, { slot: link.index, wpid: link.wpid, outcome: link.online ? "link-up" : "link-down" });
    const device = this.devices.get(link.index);
    if (!link.online || (previousLink && previousLink.wpid !== link.wpid)) {
      this.probes.get(link.index)?.abort();
      device?.setOnline(false);
      if (device) onChange(device);
    }
    if (link.online) {
      this.probes.get(link.index)?.abort();
      void this.probe(link.index, true);
    }
  }

  async close(): Promise<void> {
    this.disposed = true;
    for (const probe of this.probes.values()) probe.abort();
    for (const device of this.devices.values()) device.setOnline(false);
    await Promise.all([...this.devices.values()].map(device => device.close()));
    await this.receiver.close();
  }
}

/** Match separate command interfaces only when they identify a single receiver. */
function receiverInterfaces(devices: HIDDevice[]): Array<{ primary: HIDDevice; interfaces: HIDDevice[] }> {
  const members = devices.map(device => ({ device, reports: logitechReceiverReportIds(device) }));
  const dual = members.filter(({ reports }) => reports.has(SHORT) && reports.has(LONG));
  const shorts = members.filter(({ reports }) => reports.has(SHORT) && !reports.has(LONG));
  const longs = members.filter(({ reports }) => reports.has(LONG) && !reports.has(SHORT));
  if (dual.length === 0 && longs.length === 1 && shorts.length === 1) {
    return [{ primary: longs[0].device, interfaces: [shorts[0].device] }];
  }
  const commands = [...dual, ...longs];
  return (commands.length ? commands : shorts).map(({ device }) => ({ primary: device, interfaces: [] }));
}

function sessionId(primary: HIDDevice): string {
  const key = receiverKey(primary);
  if ((primary as BridgeDevice).openMouseTransport === "bridge") return `lightspeed:${key}`;
  // WebHID exposes separate objects even for two identical command handles.
  // Distinguish those in this tab. The first handle keeps the base key after a
  // reload; the browser provides no persistent ID for identical receivers.
  let instance = 1;
  const ids = new Set([...sessions.values()].map(session => session.id));
  while (ids.has(`lightspeed:${key}:${instance}`)) instance += 1;
  return `lightspeed:${key}:${instance}`;
}

export function expandSharedLightspeed(devices: HIDDevice[], retry = false): Promise<HIDDevice[]> {
  const next = expansion.then(() => scanSharedLightspeed(devices, retry));
  expansion = next.catch(() => undefined);
  return next;
}

async function scanSharedLightspeed(devices: HIDDevice[], retry: boolean): Promise<HIDDevice[]> {
  const buckets = new Map<string, HIDDevice[]>();
  for (const device of devices.filter(isSharedLightspeedReceiver)) {
    const key = receiverKey(device);
    const bucket = buckets.get(key) ?? [];
    buckets.set(key, [...bucket, device]);
  }
  const managed = new Set<HIDDevice>();
  const scans: Array<Promise<SharedLightspeedDevice[]>> = [];
  for (const bucket of buckets.values()) {
    const receivers = receiverInterfaces(bucket);
    if (!receivers.length) continue;
    for (const device of bucket) managed.add(device);
    for (const { primary, interfaces } of receivers) {
      // A late-authorized long interface can turn an earlier short handle
      // into a companion. Release its previous lease before the new scan.
      const retired: ReceiverSession[] = [];
      for (const member of interfaces) {
        const previous = sessions.get(member);
        if (!previous) continue;
        sessions.delete(member);
        await previous.close();
        retired.push(previous);
      }
      let session = sessions.get(primary);
      const currentInterfaces = session?.interfaces;
      if (session && currentInterfaces && (currentInterfaces.length !== interfaces.length || interfaces.some(device => !currentInterfaces.includes(device)))) {
        sessions.delete(primary);
        await session.close();
        retired.push(session);
        session = undefined;
      }
      if (!session) {
        session = new ReceiverSession(primary, interfaces, retired[0]?.id ?? sessionId(primary));
        sessions.set(primary, session);
      }
      const current = session;
      scans.push(current.discover(retry).then(() => {
        for (const previous of retired) for (const device of previous.devices.values()) onChange(device, true);
        return [...current.devices.values()].sort((a, b) => a.slot - b.slot);
      }));
    }
  }
  return [...devices.filter(device => !managed.has(device)), ...(await Promise.all(scans)).flat()];
}

export function retrySharedLightspeedDevice(device: SharedLightspeedDevice): Promise<boolean> {
  const session = sessions.get(device.receiver.device);
  return session?.retrySlot(device) ?? Promise.resolve(false);
}

export function forgetSharedLightspeedInterface(device: HIDDevice): boolean {
  let removed = false;
  for (const [primary, session] of sessions) {
    if (primary !== device && !session.interfaces.includes(device)) continue;
    sessions.delete(primary);
    void session.close();
    removed = true;
  }
  return removed;
}

export async function closeSharedLightspeedReceivers(): Promise<void> {
  const opened = [...sessions.values()];
  sessions.clear();
  await Promise.all(opened.map(session => session.close()));
}
