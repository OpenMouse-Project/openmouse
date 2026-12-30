import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

/**
 * Starlight X (SLX) helpers for the Finalmouse family.
 *
 * The wire protocol lives in `@openmouse/protocol/finalmouse`; this module
 * only reads the status fields the SLX-capable driver fills in. The numeric
 * mirrors below must match the protocol package (command 31/53/55/57+,
 * xpanel 2.6.2) — they are duplicated here instead of imported so the app
 * still compiles against a protocol release that predates SLX support.
 * Runtime calls always go through `SlxClient` feature detection, so old
 * drivers simply report their methods missing.
 */

/** 0 = mechanical switch, 1 = TMR analog (xpanel click-mode reply order). */
export const SLX_CLICK_MECHANICAL = 0;
export const SLX_CLICK_ANALOG = 1;

export const SLX_RELEASE_NORMAL = 0;
export const SLX_RELEASE_EARLY = 1;
export const SLX_RELEASE_LATE = 2;

export const SLX_CLICK_INTENT_ON = 0;
export const SLX_CLICK_INTENT_OFF = 1;
export const SLX_ULTRACLICK_FLAG = 2;
export const SLX_ULTRACLICK_STEPS = 10;
export type SlxClickChoice = number | "ultraclick";
export type SlxClickScope = "left" | "right" | "both";

export const SLX_INDICATOR_TMR_DS = 4;

/** Actuation range in 0.01 mm steps, and rapid-trigger range in µm. */
export const SLX_TMR = {
  actuationMinSteps: 1,
  actuationMaxSteps: 40,
  rtMinUm: 150,
  rtMaxUm: 250,
  rtStepUm: 10,
  rtRecommendedUm: 220,
} as const;

export interface SlxStatusFields {
  finalmouseIsSlx?: boolean | null;
  finalmouseUltraclickSupported?: boolean | null;
  finalmouseClickModeL?: number | null;
  finalmouseClickModeR?: number | null;
  finalmouseClickReleaseL?: number | null;
  finalmouseClickReleaseR?: number | null;
  finalmouseClickIntentL?: number | null;
  finalmouseClickIntentR?: number | null;
  finalmouseTmrThrL?: number | null;
  finalmouseTmrThrR?: number | null;
  finalmouseTmrHystL?: number | null;
  finalmouseTmrHystR?: number | null;
  finalmouseTmrMspL?: number | null;
  finalmouseTmrMspR?: number | null;
  finalmousePawLodMm?: number | null;
  finalmousePawLodCustom?: boolean | null;
  finalmouseProfileCount?: number | null;
  finalmouseProfileActive?: number | null;
  finalmouseProfileEnabledMask?: number | null;
  finalmouseProfileNames?: Record<number, string> | null;
  finalmouseIndicatorColor?: { r: number; g: number; b: number } | null;
}

export type SlxStatus = MouseStatus & SlxStatusFields;

function fields(status: MouseStatus | null | undefined): SlxStatusFields {
  return (status ?? {}) as SlxStatusFields;
}

export function isSlxStatus(status: MouseStatus | null | undefined): boolean {
  return fields(status).finalmouseIsSlx === true;
}

export function slxClickChoice(mode: number, intent: number | null | undefined): SlxClickChoice {
  return mode === SLX_CLICK_ANALOG && (intent === SLX_ULTRACLICK_FLAG
    || intent === (SLX_ULTRACLICK_FLAG | SLX_CLICK_INTENT_OFF)) ? "ultraclick" : mode;
}

export function slxTravelKnown(status: MouseStatus | null | undefined): boolean {
  const f = fields(status);
  const steps = [f.finalmouseTmrThrL, f.finalmouseTmrThrR];
  return steps.every(step => step != null && Number.isInteger(step) && step >= 0 && step <= SLX_TMR.actuationMaxSteps)
    && steps.some(step => step !== 0);
}

export function slxResetEditable(status: MouseStatus | null | undefined, scope: SlxClickScope): boolean {
  const f = fields(status);
  const valid = (um: number, step: number | null | undefined) => (um === 0 && step === 0)
    || (Number.isInteger(um) && um >= SLX_TMR.rtMinUm && um <= SLX_TMR.rtMaxUm);
  return f.finalmouseTmrHystL != null && f.finalmouseTmrHystR != null
    && (scope !== "right" || valid(f.finalmouseTmrHystL, f.finalmouseTmrThrL))
    && (scope !== "left" || valid(f.finalmouseTmrHystR, f.finalmouseTmrThrR));
}

export function slxUltraclickBlock(status: MouseStatus | null | undefined): "driver" | "firmware" | "readings" | "calibration" | null {
  const f = fields(status);
  if (!f.finalmouseIsSlx || f.finalmouseUltraclickSupported === undefined) return "driver";
  if (f.finalmouseUltraclickSupported === false) return "firmware";
  const tmr = slxTmr(status);
  if (!f.finalmouseUltraclickSupported || !tmr
    || ![tmr.modeL, tmr.modeR].every(mode => mode === 0 || mode === 1)
    || ![tmr.intL, tmr.intR].every(flag => flag != null && [0, 1, 2, 3].includes(flag))
    || ![tmr.relL, tmr.relR].every(rel => rel != null && [0, 1, 2].includes(rel))) return "readings";
  if (tmr.thrL === 0 && tmr.thrR === 0) return "calibration";
  return slxTravelKnown(status) ? null : "readings";
}

export function slxEnablesUltraclick(live: MouseStatus | null | undefined, next: SlxStatusFields): boolean {
  const f = fields(live);
  const flagged = (intent: number | null | undefined) => intent != null && (intent & SLX_ULTRACLICK_FLAG) !== 0;
  const enables = (mode?: number | null, intent?: number | null, liveMode?: number | null, liveIntent?: number | null) =>
    flagged(intent) && (!flagged(liveIntent) || (mode === SLX_CLICK_ANALOG && liveMode !== SLX_CLICK_ANALOG));
  return enables(next.finalmouseClickModeL, next.finalmouseClickIntentL, f.finalmouseClickModeL, f.finalmouseClickIntentL)
    || enables(next.finalmouseClickModeR, next.finalmouseClickIntentR, f.finalmouseClickModeR, f.finalmouseClickIntentR);
}

export function slxHasUltraclick(status: MouseStatus | null | undefined, scope: SlxClickScope): boolean {
  const tmr = slxTmr(status);
  return !!tmr && ((scope !== "right" && slxClickChoice(tmr.modeL, tmr.intL) === "ultraclick")
    || (scope !== "left" && slxClickChoice(tmr.modeR, tmr.intR) === "ultraclick"));
}

export function slxButtonWritesBlocked(status: MouseStatus | null | undefined): boolean {
  const tmr = slxTmr(status);
  if (!tmr || ![tmr.modeL, tmr.modeR].every(mode => mode === 0 || mode === 1)) return true;
  const flags = [tmr.intL, tmr.intR];
  if (flags.some(flag => flag != null && ![0, 1, 2, 3].includes(flag))) return true;
  return flags.some(flag => flag != null && flag > SLX_CLICK_INTENT_OFF) && slxUltraclickBlock(status) === "driver";
}

export function slxTmr(status: MouseStatus | null | undefined): {
  modeL: number;
  modeR: number;
  relL: number | null;
  relR: number | null;
  intL: number | null;
  intR: number | null;
  thrL: number | null;
  thrR: number | null;
  hystL: number | null;
  hystR: number | null;
  mspL: number | null;
  mspR: number | null;
} | null {
  const f = fields(status);
  if (f.finalmouseClickModeL == null || f.finalmouseClickModeR == null) return null;
  return {
    modeL: f.finalmouseClickModeL,
    modeR: f.finalmouseClickModeR,
    relL: f.finalmouseClickReleaseL ?? null,
    relR: f.finalmouseClickReleaseR ?? null,
    intL: f.finalmouseClickIntentL ?? null,
    intR: f.finalmouseClickIntentR ?? null,
    thrL: f.finalmouseTmrThrL ?? null,
    thrR: f.finalmouseTmrThrR ?? null,
    hystL: f.finalmouseTmrHystL ?? null,
    hystR: f.finalmouseTmrHystR ?? null,
    mspL: f.finalmouseTmrMspL ?? null,
    mspR: f.finalmouseTmrMspR ?? null,
  };
}

export function slxProfiles(status: MouseStatus | null | undefined): {
  count: number;
  active: number;
  enabledMask: number | null;
  names: Record<number, string>;
} | null {
  const f = fields(status);
  if (f.finalmouseProfileCount == null || f.finalmouseProfileActive == null) return null;
  return {
    count: f.finalmouseProfileCount,
    active: f.finalmouseProfileActive,
    enabledMask: f.finalmouseProfileEnabledMask ?? null,
    names: f.finalmouseProfileNames ?? {},
  };
}

export interface SlxClient {
  setClickMode?(modeL: number, modeR: number, relL?: number, relR?: number, intL?: number, intR?: number): Promise<unknown>;
  setTmrActuation?(actuationMmL: number, actuationMmR: number, rtUmL?: number, rtUmR?: number): Promise<unknown>;
  setPawLodMm?(mm: number): Promise<number>;
  setActiveProfile?(index: number): Promise<number>;
  setProfileName?(index: number, name: string): Promise<string>;
  setProfileEnabled?(index: number, enabled: boolean): Promise<boolean>;
  setIndicatorColor?(r: number, g: number, b: number): Promise<unknown>;
}

export function slxClientOf(client: unknown): SlxClient | null {
  if (!client || typeof client !== "object") return null;
  const candidate = client as SlxClient;
  return typeof candidate.setClickMode === "function"
    || typeof candidate.setTmrActuation === "function"
    || typeof candidate.setPawLodMm === "function"
    || typeof candidate.setActiveProfile === "function"
    ? candidate
    : null;
}

/** Steps (0.01 mm units) to millimetres for display. */
export function tmrStepsToMm(steps: number): number {
  return Math.min(0.4, Math.max(0.01, Math.round(steps) / 100));
}

export function tmrMmToSteps(mm: number): number {
  return Math.min(SLX_TMR.actuationMaxSteps, Math.max(SLX_TMR.actuationMinSteps, Math.round(mm * 100)));
}
