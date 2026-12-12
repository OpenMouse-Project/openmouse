/**
 * Where each programmable button sits on a mouse's top-down artwork, for the
 * button-assignment picture. Positions are fractions of the image (0..1 from the
 * top left), measured from the artwork the app shows.
 */

export interface ButtonSpot {
  /** The button's slot in the onboard profile: 0 left, 1 right, 2 wheel, 3 back, 4 forward. */
  button: number;
  label: string;
  x: number;
  y: number;
  side: "left" | "right" | "top";
  /** Primary clicks are not offered for remapping, so the mouse stays usable. */
  locked: boolean;
}

export interface ButtonMapLayout {
  aspect: number;
  spots: readonly ButtonSpot[];
}

function spots(positions: Record<"left" | "right" | "wheel" | "back" | "forward", [number, number]>): ButtonSpot[] {
  return [
    { button: 0, label: "Primary click", x: positions.left[0], y: positions.left[1], side: "left", locked: true },
    { button: 1, label: "Secondary click", x: positions.right[0], y: positions.right[1], side: "right", locked: true },
    { button: 2, label: "Middle click", x: positions.wheel[0], y: positions.wheel[1], side: "top", locked: false },
    { button: 4, label: "Forward", x: positions.forward[0], y: positions.forward[1], side: "left", locked: false },
    { button: 3, label: "Back", x: positions.back[0], y: positions.back[1], side: "left", locked: false },
  ];
}

const PRO_X3: ButtonMapLayout = {
  aspect: 2500 / 2160,
  spots: spots({ left: [0.43, 0.3], right: [0.575, 0.3], wheel: [0.5, 0.272], forward: [0.3475, 0.399], back: [0.351, 0.544] }),
};

const PRO_X2: ButtonMapLayout = {
  aspect: 4886 / 2748,
  spots: spots({ left: [0.445, 0.302], right: [0.55, 0.302], wheel: [0.5015, 0.293], forward: [0.4015, 0.4], back: [0.404, 0.533] }),
};

const LAYOUTS: Record<string, ButtonMapLayout> = {
  PROX3SUPERSTRIKE: PRO_X3,
  PROX2SUPERSTRIKE: PRO_X2,
};

export interface PictureLayout {
  aspect: number;
  points: Readonly<Partial<Record<number, readonly [number, number]>>>;
}

type Point = readonly [number, number];

function picture(left: Point, right: Point, wheel: Point, sides?: readonly [back: Point, forward: Point], dpi?: Point, aspect = 1): PictureLayout {
  return { aspect, points: { 0: left, 1: right, 2: wheel, ...(sides ? { 3: sides[0], 4: sides[1] } : {}), ...(dpi ? { 5: dpi } : {}) } };
}

const PICTURES: Record<string, PictureLayout> = {
  "logitech-g203.png": picture([0.39, 0.33], [0.62, 0.33], [0.503, 0.316], [[0.281, 0.608], [0.281, 0.48]], [0.503, 0.457]),
  "logitech-g-pro.png": picture([0.392, 0.31], [0.62, 0.31], [0.503, 0.292], [[0.276, 0.595], [0.276, 0.465]], [0.5, 0.44]),
  "logitech-g303.png": picture([0.39, 0.338], [0.62, 0.338], [0.505, 0.351], [[0.268, 0.62], [0.278, 0.486]], [0.5, 0.508]),
  "logitech-g305.png": picture([0.378, 0.23], [0.635, 0.23], [0.503, 0.216], [[0.249, 0.54], [0.249, 0.405]], [0.503, 0.368]),
  "logitech-g309.png": picture([0.378, 0.216], [0.622, 0.216], [0.5, 0.222], [[0.27, 0.54], [0.27, 0.405]], [0.5, 0.384]),
  "logitech-g403.png": picture([0.392, 0.33], [0.622, 0.33], [0.508, 0.338], [[0.319, 0.64], [0.319, 0.486]], [0.508, 0.476]),
  "logitech-g703.png": picture([0.392, 0.243], [0.622, 0.243], [0.508, 0.251], [[0.314, 0.589], [0.3, 0.432]], [0.511, 0.405]),
  "logitech-g-pro-2.png": picture([0.392, 0.222], [0.608, 0.222], [0.5, 0.222], [[0.286, 0.532], [0.281, 0.384]]),
  "logitech-pro-x-superlight-2c.png": picture([0.33, 0.249], [0.67, 0.249], [0.5, 0.268], [[0.182, 0.538], [0.17, 0.403]], undefined, 0.631),
  "logitech-g402.png": picture([0.405, 0.303], [0.63, 0.303], [0.519, 0.324]),
  "logitech-g502.png": picture([0.446, 0.384], [0.635, 0.384], [0.535, 0.405]),
  "logitech-g502-x.png": picture([0.419, 0.357], [0.635, 0.357], [0.53, 0.351]),
  "logitech-g502-x-plus.png": picture([0.419, 0.284], [0.657, 0.284], [0.538, 0.284]),
  "logitech-g903.png": picture([0.378, 0.216], [0.622, 0.216], [0.497, 0.23]),
};

const LOGITECH_VENDOR_ID = 0x046d;
const G502_X_PRODUCT_IDS = new Set([0xc099, 0xc098, 0xc095]);
const G502_X_MODEL_NAMES = new Set(["G502 X", "G502 X LIGHTSPEED", "G502 X PLUS"]);
const ONBOARD_PROFILE_BUTTON_NAMES = ["Left click", "Right click", "Wheel click", "Back", "Forward", "DPI Shift", "DPI up", "DPI down"];
const G502_X_ENGRAVED_BUTTON_NAMES: Readonly<Record<number, string>> = {
  7: "DPI down",
  8: "DPI up",
  10: "Horizontal scroll left",
  11: "Horizontal scroll right",
};
const G502_X_ENGRAVED_NUMBER_BY_PROFILE_SLOT: Readonly<Record<number, number>> = {
  4: 6,
  5: 5,
  6: 10,
  7: 11,
  8: 9,
  9: 8,
  10: 7,
};

function isG502XDevice(
  vendorId: number | undefined,
  productId: number | undefined,
  deviceName?: string | null,
): boolean {
  const modelName = deviceName?.trim().replace(/\s+/g, " ").toUpperCase();
  return vendorId === LOGITECH_VENDOR_ID && (
    G502_X_PRODUCT_IDS.has(productId ?? -1)
    || (modelName !== undefined && G502_X_MODEL_NAMES.has(modelName))
  );
}

/** Maps an onboard-profile slot to the engraved G number shown to users. */
export function engravedButtonNumberForProfileSlot(
  slot: number,
  vendorId: number | undefined,
  productId: number | undefined,
  deviceName?: string | null,
): number {
  if (isG502XDevice(vendorId, productId, deviceName)) {
    return G502_X_ENGRAVED_NUMBER_BY_PROFILE_SLOT[slot] ?? slot + 1;
  }
  return slot + 1;
}

/** Returns the familiar onboard name for a slot, correcting the G502 X DPI labels. */
export function engravedButtonNameForProfileSlot(
  slot: number,
  vendorId: number | undefined,
  productId: number | undefined,
  deviceName?: string | null,
): string | null {
  const number = engravedButtonNumberForProfileSlot(slot, vendorId, productId, deviceName);
  if (isG502XDevice(vendorId, productId, deviceName)) {
    return G502_X_ENGRAVED_BUTTON_NAMES[number] ?? ONBOARD_PROFILE_BUTTON_NAMES[number - 1] ?? null;
  }
  return ONBOARD_PROFILE_BUTTON_NAMES[slot] ?? null;
}

export const ART_TOP = 0.14;

export function pictureFor(artwork: string | null): PictureLayout | null {
  return PICTURES[artwork?.split("/").pop() ?? ""] ?? null;
}

export function pictureSpots(listed: readonly ButtonSpot[], layout: PictureLayout | null): ButtonSpot[] {
  const scale = 1 - ART_TOP;
  return listed.flatMap((spot) => {
    const point = layout?.points[spot.button];
    if (!point) return [];
    const side = spot.button === 2 ? "top" : spot.button === 1 || spot.button === 5 ? "right" : "left";
    return [{ ...spot, x: 0.5 + (point[0] - 0.5) * scale, y: ART_TOP + point[1] * scale, side }];
  });
}

export function listSpots(buttons: readonly number[], name: (button: number) => string): ButtonSpot[] {
  return [...buttons].sort((a, b) => a - b).map((button) => ({ button, label: name(button), x: 0, y: 0, side: "left", locked: button <= 1 }));
}

export function buttonMapLayoutFor(deviceName: string): ButtonMapLayout | null {
  return LAYOUTS[deviceName.replace(/\s+/g, "").toUpperCase()] ?? null;
}
