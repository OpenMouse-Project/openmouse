const RECEIVER = "Attack Shark mouse (2.4 GHz receiver)";
const WIRED = "Attack Shark mouse (wired)";

const OLD_NAMES: Readonly<Record<string, readonly string[]>> = {
  "Attack Shark R1": [RECEIVER, WIRED],
  "Attack Shark X3": ["Attack Shark R1", RECEIVER, WIRED],
  "Attack Shark X6": ["Attack Shark R1", RECEIVER, WIRED],
  "Attack Shark X11": [RECEIVER, WIRED],
  [RECEIVER]: ["Attack Shark R1"],
};

export function oldDeviceNames(name: string): readonly string[] {
  return OLD_NAMES[name] ?? [];
}

export function savedNameFits(saved: string, name: string, others: readonly string[] = []): boolean {
  return saved === name || (oldDeviceNames(name).includes(saved) && !others.includes(saved));
}

export function savedDeviceIds(saved: readonly string[], id: string, connected: readonly string[] = []): string[] {
  if (saved.includes(id)) return [id];
  const split = id.indexOf(":") + 1;
  return oldDeviceNames(id.slice(split))
    .map((name) => id.slice(0, split) + name)
    .filter((old) => saved.includes(old) && !connected.includes(old));
}
