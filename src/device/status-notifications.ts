/** Which device status changes deserve a toast. The official Gear Link
    notification baseline lists DPI change, battery and microphone volume;
    a mouse only has the first two. */

export interface StatusNotifyState {
  /** The HIDDevice the sample came from; a different device restarts the baseline. */
  device: unknown;
  dpi: number;
  batteryPercent: number | null;
}

export type StatusNotifyEvent =
  | { kind: "dpi"; from: number; to: number }
  | { kind: "battery-low"; percent: number }
  | { kind: "battery-critical"; percent: number };

export const BATTERY_LOW_PERCENT = 20;
export const BATTERY_CRITICAL_PERCENT = 10;

/** Compare one polled status against the last sample. The first sample and
    the first sample after a device change only set the baseline. Battery
    events fire when the level crosses a threshold downwards, so a level that
    stays put never repeats, and charging back above the threshold re-arms it. */
export function diffStatus(
  previous: StatusNotifyState | null,
  device: unknown,
  status: { dpi: number; batteryPercent: number | null },
): { state: StatusNotifyState; events: StatusNotifyEvent[] } {
  const state: StatusNotifyState = { device, dpi: status.dpi, batteryPercent: status.batteryPercent };
  if (!previous || previous.device !== device) return { state, events: [] };
  const events: StatusNotifyEvent[] = [];
  if (previous.dpi > 0 && state.dpi > 0 && previous.dpi !== state.dpi) {
    events.push({ kind: "dpi", from: previous.dpi, to: state.dpi });
  }
  const before = previous.batteryPercent;
  const after = state.batteryPercent;
  if (before !== null && after !== null && after < before) {
    if (before > BATTERY_CRITICAL_PERCENT && after <= BATTERY_CRITICAL_PERCENT) {
      events.push({ kind: "battery-critical", percent: after });
    } else if (before > BATTERY_LOW_PERCENT && after <= BATTERY_LOW_PERCENT) {
      events.push({ kind: "battery-low", percent: after });
    }
  }
  return { state, events };
}
