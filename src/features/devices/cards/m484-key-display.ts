import { M484_TRIGGER_MODE, type M484ManagedKeymap, type M484KeySettings, type M484KeymapLayer } from "@openmouse/keyboard-protocol/m484";

export type M484BindingMark = "default" | "remap" | "macro" | "mt" | "dks" | "tgl" | "rs";

/** Only classify a known host image, never inferred onboard assignments. */
export function m484BindingMark(image: M484ManagedKeymap, factory: Uint8Array, index: number, layer: M484KeymapLayer = "base"): M484BindingMark {
  const offset = index * 4;
  const bytes = image[layer].slice(offset, offset + 4);
  if (bytes.every((byte, i) => byte === (layer === "fn" ? 0 : factory[offset + i]))) return "default";
  if (bytes[0] === 0x10) return "macro";
  if (bytes[0] === 0x17) {
    switch (image.advanced[bytes[1]!]![0]) {
      case 1: return "dks";
      case 2: return "mt";
      case 3: return "tgl";
      case 4: return "rs";
    }
  }
  return "remap";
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
