import { identifyM484Model, inspectM484ManagedBinding, M484_TRIGGER_MODE, type M484BindingMark, type M484Identity, type M484KeymapReset, type M484ManagedKeymap, type M484KeySettings, type M484KeymapLayer } from "@openmouse/keyboard-protocol/redragon";

/** Only classify a known host image, never inferred onboard assignments. */
export function m484BindingMark(image: M484ManagedKeymap, factory: Uint8Array, index: number, layer: M484KeymapLayer = "base"): M484BindingMark {
  return inspectM484ManagedBinding(image, factory, index, layer).mark;
}

/** Display reported settings, not a moving RT actuation threshold. */
export function m484KeyThresholds(key: M484KeySettings, stepMm: number, format: (mm: number) => string) {
  const mm = (steps: number) => format(steps * stepMm);
  const actuation = key.actuationSteps === key.secondaryActuationSteps
    ? mm(key.actuationSteps) : `${mm(key.actuationSteps)}/${mm(key.secondaryActuationSteps)}`;
  const rapid = key.mode === M484_TRIGGER_MODE.off ? "off" as const
    : key.mode === M484_TRIGGER_MODE.independent || key.mode === M484_TRIGGER_MODE.linked ? "on" as const : "unknown" as const;
  const press = mm(key.rapidPressSteps);
  const release = mm(key.rapidReleaseSteps);
  return { actuation, rapid, press, release };
}

/** Board and vendor database name, leaving out a name the model doesn't have. */
export function m484BoardId(board: string, databaseName: string | null): string {
  return [board, databaseName].filter(Boolean).join(" · ");
}

/** A download file name stem for the connected M484 model, e.g. "wraith-w75-v1". */
export function m484FileStem(modelName: string): string {
  return modelName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** A saved image's catalog model name; "M484" if the identity names none. */
export function m484IdentityModelName(identity: M484Identity): string {
  return identifyM484Model(identity)?.name ?? "M484";
}

/** File stem for a saved image's catalog model; "m484" if the identity names none. */
export function m484IdentityFileStem(identity: M484Identity): string {
  return m484FileStem(m484IdentityModelName(identity));
}

/** The reset-shortcut sentence for upload copy; empty when the model has no known shortcut. */
export function m484ResetHint(reset: M484KeymapReset | null, hints: { keymap: string; keyboard: string }): string {
  if (!reset) return "";
  return (reset.resetsSettings ? hints.keyboard : hints.keymap)
    .replace("{shortcut}", reset.shortcut).replace("{seconds}", String(reset.holdSeconds));
}
