export interface WLMouseDirectLock {
  busy(): boolean;
  hold(label: string): void;
  release(): void;
}

export async function runWLMouseDirect<T>(
  lock: WLMouseDirectLock,
  busyMessage: string,
  label: string,
  work: () => Promise<T>,
  afterWrite?: () => Promise<void>,
): Promise<T> {
  if (lock.busy()) throw new Error(busyMessage);
  lock.hold(label);
  try {
    const result = await work();
    await afterWrite?.();
    return result;
  } finally {
    lock.release();
  }
}

export function wlmouseStandardLodMm(mode: "standard" | "precise", current: number): number {
  return mode === "standard" && ![0.7, 1, 2].includes(current) ? 1 : current;
}

export function wlmouseGifSize(data: Uint8Array): { width: number; height: number } | null {
  if (data.length < 10 || data[0] !== 0x47 || data[1] !== 0x49 || data[2] !== 0x46) return null;
  return { width: data[6]! | (data[7]! << 8), height: data[8]! | (data[9]! << 8) };
}

export function wlmouseCoverCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = Math.min(sourceWidth, Math.round(targetWidth / scale));
  const height = Math.min(sourceHeight, Math.round(targetHeight / scale));
  return { x: Math.floor((sourceWidth - width) / 2), y: Math.floor((sourceHeight - height) / 2), width, height };
}

export function wlmouseMoveStep<T>(steps: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || index >= steps.length || to < 0 || to >= steps.length) return [...steps];
  const next = [...steps];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}
