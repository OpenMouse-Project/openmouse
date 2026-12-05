export function readLogitechGameModeSelection(deviceId: string | null, controls: readonly number[]): number[] | null {
  if (!deviceId) return null;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(`openmouse:logitech:game-mode:${deviceId}`) ?? "null");
    if (Array.isArray(stored)) return stored.filter((id): id is number => typeof id === "number" && id !== 0 && controls.includes(id));
  } catch {
    // Browser storage is optional.
  }
  return null;
}

export function saveLogitechGameModeSelection(deviceId: string | null, selection: readonly number[]): void {
  if (!deviceId) return;
  try { localStorage.setItem(`openmouse:logitech:game-mode:${deviceId}`, JSON.stringify(selection)); } catch { /* Optional browser storage. */ }
}
