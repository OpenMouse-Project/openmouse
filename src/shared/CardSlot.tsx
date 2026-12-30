import {
  Activity, Battery, BatteryLow, Cog, Command, Cpu, Crosshair, Disc3, FlaskConical, Gauge, Hand, Keyboard, Layers, Lightbulb, Magnet,
  Moon, Mouse, MousePointerClick, Palette, Radar, Rocket, ScanEye, ShieldCheck, SlidersHorizontal, Sparkles,
  Spline, Timer, ToggleRight, Usb, Wifi, Zap, Link, RotateCcw, RotateCw, type LucideIcon,
} from "lucide-react";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { FEATURE_ICONS } from "./ui";

const GLYPHS: Readonly<Record<string, LucideIcon>> = {
  dpi: Crosshair,
  polling: Activity,
  sensor: ScanEye,
  "wallhack-scanning": Radar,
  "wallhack-curves": Spline,
  "atk-sensor": ScanEye,
  lightforce: Zap,
  "finalmouse-tmr": Magnet,
  "ninjutso-sensor": ScanEye,
  "ninjutso-click": MousePointerClick,
  processing: Cpu,
  eggfilter: SlidersHorizontal,
  eggsensor: ScanEye,
  eggpolling: FlaskConical,
  eggcpi: Layers,
  "power-mode": Rocket,
  debounce: Timer,
  eggspdt: ToggleRight,
  egghanded: Hand,
  eggbuttons: Mouse,
  razerbuttons: Mouse,
  "mxmaster-buttons": Mouse,
  "atk-buttons": Mouse,
  "button-mapping": Mouse,
  "ksnake-scroll": Disc3,
  "ksnake-macros": Command,
  "wallhack-macros": Command,
  "incott-macros": Command,
  "x11-macros": Command,
  "x11-shortcut": Keyboard,
  signal: Wifi,
  sleep: Moon,
  lighting: Lightbulb,
  "lighting-tab": Lightbulb,
  lowpower: BatteryLow,
  "finalmouse-pp": Gauge,
  finalmouse: Cog,
  "finalmouse-profiles": Layers,
  incott: Cog,
  "lunafury-buttons": Mouse,
  "lunafury-wheel": ShieldCheck,
  "lunafury-bottom-button": ToggleRight,
  "lunafury-receiver-light": Usb,
  "dongle-led": Usb,
  "receiver-leds": Usb,
  "atk-profile": Layers,
  "atk-receiver": Usb,
  "atk-dongle": Usb,
  "onboard-profile": Layers,
  "angle-tuning": RotateCw,
  // Surface calibration adjusts the sensor's tracking surface, so it reuses the
  // upstream sensor glyph instead of the profile layers.
  "surface-calibration": ScanEye,
  // Power settings cover sleep, low-battery warning and charge lighting.
  power: Battery,
  "dpi-indicator": Palette,
  pulsarpro: Sparkles,
  "keychron-dynamic": Activity,
  "keychron-pairing": Link,
  "keychron-reset": RotateCcw,
  "extra-protocol-adv": RotateCcw,
  "keychron-receiver-buttons": Usb,
  "keychron-receiver-lighting": Lightbulb,
};


export function iconForCard(key: string): LucideIcon | null {
  const exact = GLYPHS[key];
  if (exact) return exact;
  for (const [pattern, icon] of FEATURE_ICONS) if (pattern.test(key)) return icon;
  return null;
}
const WIDE = new Set(["dpi", "eggpolling", "eggcpi", "eggbuttons", "ksnake-macros", "wallhack-macros", "incott-macros", "x11-macros", "lighting-tab", "receiver-leds", "button-mapping", "keychron-dynamic", "keychron-receiver-buttons"]);

export function slotCards(cards: readonly ReactNode[]): ReactNode[] {
  return Children.toArray(cards).map((card) => {
    if (!isValidElement(card)) return card;
    const key = String((card as ReactElement).key ?? "").replace(/^\.\$/, "");
    const Glyph = iconForCard(key);
    return (
      <div key={key} className={`card-slot${WIDE.has(key) ? " is-wide" : ""}`} data-card={key}>
        {card}
        {Glyph ? (
          <span className="card-glyph" aria-hidden="true">
            <Glyph strokeWidth={1.8} />
          </span>
        ) : null}
      </div>
    );
  });
}
