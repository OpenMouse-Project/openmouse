export const UNIDENTIFIED_SHARK = "Attack Shark mouse (2.4 GHz receiver)";
const WIRED = "Attack Shark mouse (wired)";
const R1 = "Attack Shark R1";
const R1_SEEN_KEY = "openmouse-attackshark-r1-seen";

const OLD_NAMES: Readonly<Record<string, readonly string[]>> = {
  [R1]: [UNIDENTIFIED_SHARK, WIRED],
  "Attack Shark X3": [R1, UNIDENTIFIED_SHARK, WIRED],
  "Attack Shark X6": [R1, UNIDENTIFIED_SHARK, WIRED],
  "Attack Shark X11": [UNIDENTIFIED_SHARK, WIRED],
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

export function oldDeviceNames(name: string): readonly string[] {
  const names = OLD_NAMES[name] ?? [];
  return names.includes(R1) && storage()?.getItem(R1_SEEN_KEY) === "1" ? names.filter((old) => old !== R1) : names;
}

export function savedNameFits(saved: string, name: string): boolean {
  return saved === name || oldDeviceNames(name).includes(saved);
}

export function savedDeviceIds(saved: readonly string[], id: string): string[] {
  const split = id.indexOf(":") + 1;
  return [id, ...oldDeviceNames(id.slice(split)).map((name) => id.slice(0, split) + name)].filter((entry) => saved.includes(entry));
}
