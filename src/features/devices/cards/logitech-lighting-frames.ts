import type { LogitechRgbColor } from "@openmouse/keyboard-protocol/logitech";

interface LedPosition { zone: number; x: number; y: number }
type Rows = readonly (readonly { zone: number }[])[];

export const LOGITECH_RAINBOW_STEPS = 12;
const rainbow = [
  [255, 0, 0], [255, 128, 0], [255, 255, 0], [128, 255, 0],
  [0, 255, 0], [0, 255, 128], [0, 255, 255], [0, 128, 255],
  [0, 0, 255], [128, 0, 255], [255, 0, 255], [255, 0, 128],
] as const;

export function logitechLedPositions(rows: Rows, available: readonly number[]): LedPosition[] {
  const present = new Set(available);
  return rows.flatMap((row, y) => row.flatMap(({ zone }, x) => present.has(zone)
    ? [{ zone, x: x / Math.max(1, row.length - 1), y: y / Math.max(1, rows.length - 1) }] : []));
}

export function logitechFormColor(value: FormDataEntryValue | null): LogitechRgbColor {
  const rgb = Number.parseInt(String(value).slice(1), 16);
  return { red: rgb >> 16, green: (rgb >> 8) & 255, blue: rgb & 255 };
}

export function auroraColors(positions: readonly LedPosition[], start: LogitechRgbColor, end: LogitechRgbColor) {
  return positions.map(({ zone, x }) => {
    const mix = (first: number, last: number) => Math.round(first + (last - first) * x);
    return { zone, red: mix(start.red, end.red), green: mix(start.green, end.green), blue: mix(start.blue, end.blue) };
  });
}

export function circularFrames(positions: readonly LedPosition[]) {
  const bands = positions.map(({ zone, x, y }) => {
    const turns = Math.atan2(y - 0.5, (x - 0.5) * 2.4) / (2 * Math.PI);
    return { zone, band: Math.round(turns * rainbow.length) + rainbow.length };
  });
  return (phase: number) => bands.map(({ zone, band }) => {
    const [red, green, blue] = rainbow[(band + rainbow.length - phase) % rainbow.length]!;
    return { zone, red, green, blue };
  });
}
