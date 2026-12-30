/**
 * Development preview routes accepted by the control app.
 *
 * Keep this as an explicit allowlist: arbitrary query-string values must not
 * be able to disable the real HID startup path.
 */
export const PREVIEW_KEYS = [
  "list",
  "slots",
  "superstrike",
  "superstrike-x3",
  "pulsar",
  "pulsar-pro",
  "pulsar-xs1-8k",
  "pulsar-xs1-unknown",
  "egg-op1",
  "egg-op1-v2",
  "egg-ot",
  "egg-we",
  "egg-xm2we",
  "wlmouse",
  "lamzu",
  "lunafury",
  "attack-shark",
  "attack-shark-x3",
  "kilonova",
  "crdrako",
  "m3k",
  "atk",
  "atk-f1",
  "atk-a9-plus-2-0",
  "orbital",
  "razer",
  "razer-viper-v2",
  "razer-viper-mini",
  "razer-diamondback",
  "razer-cobra",
  "razer-viper-v4",
  "vgn",
  "finalmouse",
  "finalmouse-slx",
  "ninjutso",
  "ninjutso-sora-v1",
  "nape-pro",
  "keychron-g6-he",
  "mx-master-3s",
  "g703",
  "gwolves-pro",
  "rawm-v4-gt",
  "terra-pro",
  "logitech-legacy",
  "steelseries-gen2",
  "incott",
  "angry-miao-infinity-100",
  "angry-miao-infinity-97",
  "angry-miao-infinity-100r2",
  "arbiter-polar-65-pro",
  "arbiter-polar-65",
  "glorious-gmmk2-65-iso",
  "glorious-gmmk3-he-75",
  "mchose-ace68-air",
  "redragon-k721wrb",
  "asus-mini",
] as const;

export type PreviewMode = typeof PREVIEW_KEYS[number];
/** Keyboard previews have no mouse status; they run a stand-in keyboard client instead. */
export type KeyboardPreviewMode = "arbiter-polar-65-pro" | "arbiter-polar-65" | "glorious-gmmk2-65-iso" | "glorious-gmmk3-he-75" | "mchose-ace68-air" | "redragon-k721wrb";
export type FixturePreviewMode = Exclude<PreviewMode, "list" | "slots" | "superstrike" | "superstrike-x3" | KeyboardPreviewMode>;

export function previewsEnabled(buildChannel: string, viteDev: boolean): boolean {
  return viteDev || buildChannel === "insiders";
}

/** Returns only trusted literals, breaking the data flow from the URL value. */
export function parsePreviewMode(value: string | null): PreviewMode | null {
  switch (value) {
    case "list": return "list";
    case "slots": return "slots";
    case "superstrike": return "superstrike";
    case "superstrike-x3": return "superstrike-x3";
    case "pulsar": return "pulsar";
    case "pulsar-pro": return "pulsar-pro";
    case "pulsar-xs1-8k": return "pulsar-xs1-8k";
    case "pulsar-xs1-unknown": return "pulsar-xs1-unknown";
    case "egg-op1": return "egg-op1";
    case "egg-op1-v2": return "egg-op1-v2";
    case "egg-ot": return "egg-ot";
    case "egg-we": return "egg-we";
    case "egg-xm2we": return "egg-xm2we";
    case "wlmouse": return "wlmouse";
    case "lamzu": return "lamzu";
    case "lunafury": return "lunafury";
    case "attack-shark-x3": return "attack-shark-x3";
    case "attack-shark": return "attack-shark";
    case "kilonova": return "kilonova";
    case "crdrako": return "crdrako";
    case "m3k": return "m3k";
    case "atk": return "atk";
    case "atk-f1": return "atk-f1";
    case "atk-a9-plus-2-0": return "atk-a9-plus-2-0";
    case "orbital": return "orbital";
    case "razer": return "razer";
    case "razer-viper-v2": return "razer-viper-v2";
    case "razer-viper-mini": return "razer-viper-mini";
    case "razer-diamondback": return "razer-diamondback";
    case "razer-cobra": return "razer-cobra";
    case "razer-viper-v4": return "razer-viper-v4";
    case "terra-pro": return "terra-pro";
    case "vgn": return "vgn";
    case "finalmouse": return "finalmouse";
    case "finalmouse-slx": return "finalmouse-slx";
    case "ninjutso": return "ninjutso";
    case "ninjutso-sora-v1": return "ninjutso-sora-v1";
    case "keychron-g6-he": return "keychron-g6-he";
    case "keychron":
    case "keychron-nape":
    case "nape-pro": return "nape-pro";
    case "mx-master-3s": return "mx-master-3s";
    case "g703": return "g703";
    case "gwolves-pro": return "gwolves-pro";
    case "rawm-v4-gt": return "rawm-v4-gt";
    case "logitech-legacy": return "logitech-legacy";
    case "steelseries-gen2": return "steelseries-gen2";
    case "incott": return "incott";
    case "angry-miao-infinity":
    case "am30":
    case "angry-miao-infinity-100": return "angry-miao-infinity-100";
    case "am35":
    case "angry-miao-infinity-97": return "angry-miao-infinity-97";
    case "am30r2":
    case "angry-miao-infinity-100r2": return "angry-miao-infinity-100r2";
    case "arbiter-polar-65-pro": return "arbiter-polar-65-pro";
    case "arbiter-polar-65": return "arbiter-polar-65";
    case "glorious-gmmk2-65-iso": return "glorious-gmmk2-65-iso";
    case "glorious-gmmk3-he-75": return "glorious-gmmk3-he-75";
    case "mchose-ace68-air": return "mchose-ace68-air";
    case "redragon-k721wrb": return "redragon-k721wrb";
    case "asus-mini": return "asus-mini";
    default: return null;
  }
}
