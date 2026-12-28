export const UNIDENTIFIED_SHARK = "Attack Shark mouse (2.4 GHz receiver)";
const R1 = "Attack Shark R1";
const R1_SEEN_KEY = "openmouse-attackshark-r1-seen";

const OLD_NAMES: Readonly<Record<string, readonly string[]>> = {
  [R1]: [UNIDENTIFIED_SHARK],
  "Attack Shark X3": [UNIDENTIFIED_SHARK, R1],
  "Attack Shark X6": [UNIDENTIFIED_SHARK, R1],
  "Attack Shark X11": [UNIDENTIFIED_SHARK],
};

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function noteIdentifiedMouse(name: string): void {
  if (name !== R1) return;
  try {
    storage()?.setItem(R1_SEEN_KEY, "1");
  } catch {
    return;
  }
}

function r1Seen(): boolean {
  return storage()?.getItem(R1_SEEN_KEY) === "1";
}

export function oldDeviceNames(name: string): readonly string[] {
  const names = OLD_NAMES[name] ?? [];
  return names.includes(R1) && r1Seen() ? names.filter((old) => old !== R1) : names;
}

export function oldHistoryNames(name: string): readonly string[] {
  if (name !== UNIDENTIFIED_SHARK) return oldDeviceNames(name).filter((old) => old !== UNIDENTIFIED_SHARK);
  return r1Seen() ? [] : [R1];
}

export function sharesReceiverName(left: string, right: string): boolean {
  const family = [UNIDENTIFIED_SHARK, ...Object.keys(OLD_NAMES)];
  return family.includes(left) && family.includes(right);
}

export function savedNameFits(saved: string, name: string): boolean {
  return saved === name || oldDeviceNames(name).includes(saved);
}

export function savedDeviceIds(saved: readonly string[], id: string): string[] {
  const split = id.indexOf(":") + 1;
  return [id, ...oldDeviceNames(id.slice(split)).map((name) => id.slice(0, split) + name)].filter((entry) => saved.includes(entry));
}
