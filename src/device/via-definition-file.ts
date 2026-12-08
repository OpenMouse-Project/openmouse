import type { ViaKey } from "@openmouse/keyboard-protocol/via";

/**
 * A VIA definition file uses vendorId/productId strings and KLE keymap rows.
 * The normalized form served by usevia.app carries a combined vendorProductId
 * and a flat key list. This adapter turns the file into that normalized shape.
 */
type UnknownRecord = Record<string, unknown>;

interface KeyGroup {
  key: number;
  option: number;
}

interface BuiltKey {
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  rx: number;
  ry: number;
  x2?: number;
  y2?: number;
  w2?: number;
  h2?: number;
  encoder?: number;
  led?: number;
  decal: boolean;
  group: KeyGroup;
}

interface Layout {
  labels: unknown[];
  keymap: readonly (string | UnknownRecord)[][];
}

interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The label positions KLE uses for each alignment setting. */
const ALIGNMENT: readonly (readonly number[])[] = [
  [0, 6, 2, 8, 9, 11, 3, 5, 1, 4, 7, 10],
  [1, 7, -1, -1, 9, 11, 4, -1, -1, -1, -1, 10],
  [3, -1, 5, -1, 9, 11, -1, -1, 4, -1, -1, 10],
  [4, -1, -1, -1, 9, 11, -1, -1, -1, -1, -1, 10],
  [0, 6, 2, 8, 10, -1, 3, 5, 1, 4, 7, -1],
  [1, 7, -1, -1, 10, -1, 4, -1, -1, -1, -1, -1],
  [3, -1, 5, -1, 10, -1, -1, -1, 4, -1, -1, -1],
  [4, -1, -1, -1, 10, -1, -1, -1, -1, -1, -1, -1],
];

const ROW_COL = 0;
const ENCODER = 4;
const LED = 6;
const GROUP = 8;
const ENCODER_LABEL = /^[eE](\d+)$/;
const LED_LABEL = /^[lL](\d+)$/;

const record = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as UnknownRecord : null;

const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const keyPair = (value: string | undefined): [number, number] | null => {
  if (value === undefined) return null;
  const parts = value.trim().split(/[，,]/);
  if (parts.length !== 2) return null;
  const first = Number.parseInt(parts[0]!, 10);
  const second = Number.parseInt(parts[1]!, 10);
  return Number.isNaN(first) || Number.isNaN(second) ? null : [first, second];
};

function labelsFor(key: string, alignment: number): string[] {
  const positions = ALIGNMENT[Math.min(Math.max(Math.trunc(alignment), 0), ALIGNMENT.length - 1)]!;
  const labels: string[] = [];
  key.split("\n").forEach((label, index) => {
    const position = positions[index];
    if (position !== undefined && position >= 0) labels[position] = label.trim();
  });
  return labels;
}

function keyFromLabel(key: string, alignment: number, decal: boolean): Omit<BuiltKey, "x" | "y" | "w" | "h" | "r" | "rx" | "ry"> {
  const labels = labelsFor(key, alignment);
  const encoderLabel = ENCODER_LABEL.exec(labels[ENCODER] ?? "");
  const ledLabel = LED_LABEL.exec(labels[LED] ?? "");
  const groupLabel = keyPair(labels[GROUP]);
  const rowColLabel = keyPair(labels[ROW_COL]);
  if (!decal && !(encoderLabel && rowColLabel === null) && rowColLabel === null) {
    throw new Error("A layout key is missing its matrix row and column.");
  }
  if (groupLabel !== null && (groupLabel[0] < 0 || groupLabel[1] < 0)) {
    throw new Error("A layout option has a negative group or choice.");
  }
  return {
    row: decal || (encoderLabel !== null && rowColLabel === null) ? -1 : rowColLabel![0],
    col: decal || (encoderLabel !== null && rowColLabel === null) ? -1 : rowColLabel![1],
    ...(encoderLabel ? { encoder: Number(encoderLabel[1]) } : {}),
    ...(ledLabel ? { led: Number(ledLabel[1]) } : {}),
    decal,
    group: groupLabel ? { key: groupLabel[0], option: groupLabel[1] } : { key: -1, option: 0 },
  };
}

function buildKeys(layout: Layout): BuiltKey[] {
  const keys: BuiltKey[] = [];
  let y = 0;
  let r = 0;
  let rx = 0;
  let ry = 0;
  let alignment = 0;

  for (const row of layout.keymap) {
    if (!Array.isArray(row)) continue;
    let x = 0;
    let w = 1;
    let h = 1;
    let decal = false;
    let extra: Pick<BuiltKey, "x2" | "y2" | "w2" | "h2"> = {};
    for (const entry of row) {
      if (typeof entry === "string") {
        keys.push({ ...keyFromLabel(entry, alignment, decal), x: x + rx, y, w, h, r, rx, ry, ...extra });
        x += w;
        w = 1;
        h = 1;
        decal = false;
        extra = {};
        continue;
      }
      const properties = record(entry);
      if (!properties) continue;
      for (const name of ["x2", "y2", "w2", "h2", "r", "rx", "ry", "h", "w"] as const) {
        const value = number(properties[name]);
        if (value === null) continue;
        if (name === "x2" || name === "y2" || name === "w2" || name === "h2") extra[name] = value;
        else if (name === "r") r = value;
        else if (name === "rx") rx = value;
        else if (name === "ry") ry = value;
        else if (name === "w") w = value;
        else h = value;
      }
      if (typeof properties.d === "boolean") decal = properties.d;
      if (typeof properties.a === "number") alignment = properties.a;
      if (number(properties.rx) !== null || number(properties.ry) !== null) y = ry;
      const offsetY = number(properties.y);
      if (offsetY !== null) y += offsetY;
      const offsetX = number(properties.x);
      if (offsetX !== null) x += offsetX;
    }
    y += 1;
  }
  return keys;
}

function rotated(x: number, y: number, rx: number, ry: number, degrees: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180;
  const dx = x - rx;
  const dy = y - ry;
  return { x: rx + dx * Math.cos(radians) - dy * Math.sin(radians), y: ry + dx * Math.sin(radians) + dy * Math.cos(radians) };
}

function bounds(key: BuiltKey): Bounds {
  const x2 = key.x2 ?? 0;
  const y2 = key.y2 ?? 0;
  const w2 = key.w2 ?? key.w;
  const h2 = key.h2 ?? key.h;
  const x0 = Math.min(key.x, key.x + x2);
  const y0 = Math.min(key.y, key.y + y2);
  const x1 = Math.max(key.x + key.w, key.x + x2 + w2);
  const y1 = Math.max(key.y + key.h, key.y + y2 + h2);
  const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => rotated(x!, y!, key.rx, key.ry, key.r));
  return {
    x0: Math.min(...corners.map((point) => point.x)),
    y0: Math.min(...corners.map((point) => point.y)),
    x1: Math.max(...corners.map((point) => point.x)),
    y1: Math.max(...corners.map((point) => point.y)),
  };
}

function pivot(keys: readonly BuiltKey[]): BuiltKey {
  return [...keys].sort((left, right) => (left.y - right.y) || (left.x - right.x))[0]!;
}

function pivotPoint(key: BuiltKey): { x: number; y: number } {
  const x2 = key.x2 ?? 0;
  const y2 = key.y2 ?? 0;
  const second = y2 === 0 ? key.x > key.x + x2 : y2 < 0;
  return second ? { x: key.x + x2, y: key.y + y2 } : { x: key.x, y: key.y };
}

type ServedKey = Omit<ViaKey, "encoder" | "led"> & { ei?: number; li?: number };

function viaKey(key: BuiltKey, dx: number, dy: number): ServedKey {
  return {
    row: key.row,
    col: key.col,
    x: key.x - dx,
    y: key.y - dy,
    w: key.w,
    h: key.h,
    r: key.r,
    rx: key.rx - dx,
    ry: key.ry - dy,
    ...(key.x2 === undefined ? {} : { x2: key.x2 }),
    ...(key.y2 === undefined ? {} : { y2: key.y2 }),
    ...(key.w2 === undefined ? {} : { w2: key.w2 }),
    ...(key.h2 === undefined ? {} : { h2: key.h2 }),
    ...(key.encoder === undefined ? {} : { ei: key.encoder }),
    ...(key.led === undefined ? {} : { li: key.led }),
  };
}

function layoutFromKle(layout: Layout): { width: number; height: number; keys: ServedKey[]; optionKeys: Record<number, Record<number, ServedKey[]>> } {
  const built = buildKeys(layout);
  const defaults = built.filter((key) => key.group.key === -1 || key.group.option === 0);
  if (defaults.length === 0) throw new Error("The layout has no keys.");
  const boxes = defaults.map(bounds);
  const minX = Math.min(...boxes.map((box) => box.x0));
  const minY = Math.min(...boxes.map((box) => box.y0));
  const width = Math.max(...boxes.map((box) => box.x1)) - minX;
  const height = Math.max(...boxes.map((box) => box.y1)) - minY;

  const groups = new Map<number, Map<number, BuiltKey[]>>();
  for (const key of built) {
    if (key.group.key === -1) continue;
    const options = groups.get(key.group.key) ?? new Map<number, BuiltKey[]>();
    options.set(key.group.option, [...(options.get(key.group.option) ?? []), key]);
    groups.set(key.group.key, options);
  }
  const optionKeys: Record<number, Record<number, ServedKey[]>> = {};
  for (const [group, options] of groups) {
    // Some definitions only describe the alternative choices. Use choice 0 as the reference when it exists.
    const baseKeys = options.get(0) ?? options.values().next().value;
    if (!baseKeys || baseKeys.length === 0) continue;
    const base = pivotPoint(pivot(baseKeys));
    optionKeys[group] = {};
    for (const [choice, keys] of options) {
      const delta = choice === 0 ? { x: 0, y: 0 } : { x: pivotPoint(pivot(keys)).x - base.x, y: pivotPoint(pivot(keys)).y - base.y };
      optionKeys[group]![choice] = keys.map((key) => {
        const normalized = viaKey(key, minX, minY);
        // Move the alternative over the default, but keep its rotation origin anchored to the board.
        return { ...normalized, x: normalized.x - delta.x, y: normalized.y - delta.y };
      });
    }
  }

  return {
    width,
    height,
    keys: built.filter((key) => key.group.key === -1).map((key) => viaKey(key, minX, minY)),
    optionKeys,
  };
}

function idNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return null;
  const parsed = /^0x/i.test(text) ? Number.parseInt(text.slice(2), 16) : Number.parseInt(text, 16);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function combinedId(definition: UnknownRecord): number | null {
  const combined = definition.vendorProductId;
  if (typeof combined === "number") return Number.isInteger(combined) && combined >= 0 ? combined : null;
  if (typeof combined === "string") {
    const text = combined.trim();
    const parsed = /^0x/i.test(text) ? Number.parseInt(text.slice(2), 16) : Number(text);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  const vendorId = idNumber(definition.vendorId);
  const productId = idNumber(definition.productId);
  if (vendorId === null || productId === null || vendorId > 0xffff || productId > 0xffff) return null;
  return vendorId * 65536 + productId;
}

/** Returns the definition in the normalized key-list shape, or the input unchanged when it is already there. */
export function normalizeRawViaDefinition(source: unknown): unknown {
  const definition = record(source);
  if (!definition) return source;
  const layouts = record(definition.layouts);
  const keymap = layouts?.keymap;
  const keys = layouts?.keys;
  const normalized: UnknownRecord = { ...definition };
  const vendorProductId = combinedId(definition);
  if (vendorProductId !== null && typeof definition.vendorProductId !== "number") normalized.vendorProductId = vendorProductId;
  if (layouts && !(Array.isArray(keys) && keys.length > 0) && Array.isArray(keymap)) {
    const converted = layoutFromKle({ labels: Array.isArray(layouts.labels) ? layouts.labels : [], keymap: keymap as Layout["keymap"] });
    const { keymap: _keymap, ...rest } = layouts;
    normalized.layouts = { ...rest, ...converted };
  }
  return normalized;
}
