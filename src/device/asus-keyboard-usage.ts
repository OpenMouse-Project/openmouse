/** True when the mouse's `keyboard` action can store this usage. */
export function isAsusKeyboardUsage(usage: number): boolean {
  return Number.isInteger(usage) && usage >= 0x04 && usage <= 0xff;
}
