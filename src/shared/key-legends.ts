import { hidKeyForCode } from "../features/profiles/hid-keys.ts";

export type KeyLegends = Readonly<Record<number, string>>;

export const QWERTZ: KeyLegends = {
  0x1c: "Z", 0x1d: "Y",
  0x2d: "ß", 0x2e: "´", 0x2f: "ü", 0x30: "+", 0x31: "#",
  0x33: "ö", 0x34: "ä", 0x35: "^", 0x38: "-",
};

export const AZERTY: KeyLegends = {
  0x1e: "&", 0x1f: "é", 0x20: "\"", 0x21: "'", 0x22: "(", 0x23: "-",
  0x24: "è", 0x25: "_", 0x26: "ç", 0x27: "à", 0x2d: ")", 0x2e: "=", 0x35: "²",
  0x04: "Q", 0x14: "A", 0x1a: "Z", 0x1d: "W",
  0x10: ",", 0x33: "M", 0x36: ";", 0x37: ":", 0x38: "!",
  0x2f: "^", 0x30: "$", 0x31: "*", 0x34: "ù",
};

const US = new Map<number, string>([
  ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"].map((legend, index): [number, string] => [0x04 + index, legend]),
  [0x2d, "-"], [0x2e, "="], [0x2f, "["], [0x30, "]"], [0x31, "\\"], [0x33, ";"], [0x34, "'"], [0x35, "`"],
  [0x36, ","], [0x37, "."], [0x38, "/"], [0x64, "<"],
]);

const isDigitKey = (usage: number): boolean => usage >= 0x1e && usage <= 0x27;

export function capLegend(text: string): string {
  const upper = text.toUpperCase();
  return upper.toLowerCase() === text ? upper : text;
}

const printed = (usage: number, text: string): string => (isDigitKey(usage) ? text : capLegend(text));
const printedAll = (legends: KeyLegends): KeyLegends =>
  Object.fromEntries(Object.entries(legends).map(([usage, text]) => [usage, printed(Number(usage), text)]));

const LAYOUTS: readonly { legends: KeyLegends; tells: KeyLegends }[] = [
  { legends: printedAll(QWERTZ), tells: { 0x1c: "Z", 0x1d: "Y", 0x2d: "ß" } },
  { legends: printedAll(AZERTY), tells: { 0x04: "Q", 0x14: "A", 0x1a: "Z", 0x1d: "W", 0x33: "M" } },
];
const layoutOf = (typed: KeyLegends) => LAYOUTS.find(({ tells }) =>
  Object.entries(tells).some(([usage, legend]) => typed[Number(usage)] === legend));

export function learnLegend(typed: KeyLegends, usage: number, legend: string): KeyLegends {
  const known = layoutOf(typed);
  const told = layoutOf({ [usage]: legend });
  const letterMovedBack = known && usage in known.tells && /^[A-Z]$/.test(legend) && legend === US.get(usage);
  if (known && (told ? told !== known : letterMovedBack)) return { [usage]: legend };
  const others = Object.entries(typed).filter(([key, text]) => text !== legend || Number(key) === 0x64 || usage === 0x64);
  return { ...Object.fromEntries(others), [usage]: legend };
}

export const legendsFrom = (typed: KeyLegends): KeyLegends => ({ ...layoutOf(typed)?.legends, ...typed });

let legends: KeyLegends = {};

export function setKeyLegends(next: KeyLegends): void {
  legends = next;
}

export const usLegend = (usage: number): string | null => US.get(usage) ?? null;
export const keyLegend = (usage: number): string | null => legends[usage] ?? usLegend(usage);

export function usageTyping(...wanted: string[]): number | null {
  for (const usages of [Object.keys(legends).map(Number), [...US.keys()]]) {
    for (const legend of wanted) {
      const usage = usages.find((key) => keyLegend(key) === legend);
      if (usage !== undefined) return usage;
    }
  }
  return null;
}

export const typingKeyUsage = (code: string): number | null => {
  const usage = code === "IntlBackslash" ? 0x64 : hidKeyForCode(code);
  return usage !== null && US.has(usage) ? usage : null;
};

type LayoutMap = Iterable<[string, string]>;
type LayoutApi = { getLayoutMap?: () => Promise<LayoutMap> };

export function legendsFromLayoutMap(map: LayoutMap): KeyLegends {
  const found: Record<number, string> = {};
  for (const [code, text] of map) {
    const usage = typingKeyUsage(code);
    if (usage !== null && [...text].length === 1) found[usage] = printed(usage, text);
  }
  return found;
}

const STORAGE_KEY = "openmouse.key-legends";

function loadTyped(): KeyLegends {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return Object.fromEntries(Object.entries(saved ?? {})
      .filter(([usage, text]) => US.has(Number(usage)) && typeof text === "string" && [...text].length === 1));
  } catch {
    return {};
  }
}

function saveTyped(typed: KeyLegends): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(typed));
  } catch {
    return;
  }
}

export function watchKeyLegends(onChange: () => void): () => void {
  const api = (navigator as { keyboard?: LayoutApi }).keyboard;
  const apply = (next: KeyLegends): void => {
    setKeyLegends(next);
    onChange();
  };
  let typed = loadTyped();
  let stopped = false;
  let afterDeadKey = false;
  const readLayout = async (): Promise<void> => {
    const map = await api?.getLayoutMap?.().catch(() => null);
    if (map && !stopped) apply(legendsFromLayoutMap(map));
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Dead") afterDeadKey = true;
    if (event.isComposing || [...event.key].length !== 1) return;
    const composed = afterDeadKey;
    afterDeadKey = false;
    const usage = typingKeyUsage(event.code);
    const shifted = event.shiftKey || event.getModifierState("CapsLock");
    if (usage === null || composed || (shifted && !/^[a-z]$/i.test(event.key))
      || event.altKey || event.metaKey || event.getModifierState("AltGraph")) return;
    const legend = printed(usage, event.key);
    const stale = Object.entries(typed).some(([key, text]) => text === legend && Number(key) !== usage && Number(key) !== 0x64);
    if (legend === keyLegend(usage) && (!stale || usage === 0x64)) return;
    if (api?.getLayoutMap) {
      void readLayout();
      return;
    }
    typed = learnLegend(typed, usage, legend);
    saveTyped(typed);
    apply(legendsFrom(typed));
  };
  if (api?.getLayoutMap) void readLayout();
  else apply(legendsFrom(typed));
  window.addEventListener("keydown", onKey, true);
  return () => {
    stopped = true;
    window.removeEventListener("keydown", onKey, true);
  };
}
