import { displayText } from "../i18n/index";
import { lightingColorPresetsLabel, lightingCustomColorsCopy } from "../i18n/lighting";
import { useUiLocale } from "./ui-locale";
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { clamp, hexToHsv, hsvToHex, hexToRgb, rgbToHsv, type Hsv } from "./color-math";

const HUE_STOPS = ["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ff0000"];

/** The seven presets Gear Link shows under "标准颜色". */
export const STANDARD_COLORS: readonly string[] = ["#ff0000", "#ff7f00", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff"];

/** Gear Link keeps custom swatches locally; the device never stores them. */
const CUSTOM_COLORS_KEY = "openmouse.lighting.customColors";
export const CUSTOM_COLOR_SLOTS = 14;

const customColorListeners = new Set<() => void>();
let customColorCache: string[] | null = null;

function readCustomColors(): string[] {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(CUSTOM_COLORS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const colors: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "string") continue;
      const normalized = entry.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(normalized) || colors.includes(normalized)) continue;
      colors.push(normalized);
      if (colors.length >= CUSTOM_COLOR_SLOTS) break;
    }
    return colors;
  } catch {
    return [];
  }
}

function getCustomColors(): string[] {
  if (customColorCache === null) customColorCache = readCustomColors();
  return customColorCache;
}

function subscribeCustomColors(listener: () => void): () => void {
  customColorListeners.add(listener);
  return () => {
    customColorListeners.delete(listener);
  };
}

function writeCustomColors(next: string[]): void {
  customColorCache = next;
  try {
    localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(next));
  } catch {
    // Private-mode storage failures just drop the palette.
  }
  customColorListeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== CUSTOM_COLORS_KEY) return;
    customColorCache = null;
    customColorListeners.forEach((listener) => listener());
  });
}

function fitCanvas(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number): void {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(cssWidth * ratio));
  const height = Math.max(1, Math.round(cssHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawSv(canvas: HTMLCanvasElement | null, hue: number): void {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  fitCanvas(canvas, rect.width, rect.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = `hsl(${hue}, 100%, 50%)`;
  ctx.fillRect(0, 0, rect.width, rect.height);
  const saturation = ctx.createLinearGradient(0, 0, rect.width, 0);
  saturation.addColorStop(0, "#ffffff");
  saturation.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = saturation;
  ctx.fillRect(0, 0, rect.width, rect.height);
  const value = ctx.createLinearGradient(0, 0, 0, rect.height);
  value.addColorStop(0, "rgba(0, 0, 0, 0)");
  value.addColorStop(1, "#000000");
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, rect.width, rect.height);
}

function drawHue(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  fitCanvas(canvas, rect.width, rect.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const gradient = ctx.createLinearGradient(0, 0, rect.width, 0);
  HUE_STOPS.forEach((stop, index) => gradient.addColorStop(index / (HUE_STOPS.length - 1), stop));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, rect.width, rect.height);
}

export function ColorPicker({
  id,
  value,
  disabled,
  ariaLabel,
  onChange,
  presets,
  customSlots = 0,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (hex: string) => void;
  /** Standard swatches above the hex field; none by default. */
  presets?: readonly string[];
  /** Number of locally stored custom swatches; none by default. */
  customSlots?: number;
}): ReactNode {
  const __uiLocale = useUiLocale();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [hexText, setHexText] = useState(value);
  const customColors = useSyncExternalStore(subscribeCustomColors, getCustomColors);
  const dragging = useRef<"sv" | "hue" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const svCanvas = useRef<HTMLCanvasElement>(null);
  const hueCanvas = useRef<HTMLCanvasElement>(null);
  // Read by the ResizeObserver so its effect does not have to re-subscribe on
  // every hue change during a drag.
  const hueRef = useRef(hsv.hue);
  hueRef.current = hsv.hue;

  useEffect(() => {
    if (dragging.current) return;
    setHsv(hexToHsv(value));
    setHexText(value);
  }, [value]);

  useEffect(() => {
    drawSv(svCanvas.current, hsv.hue);
    drawHue(hueCanvas.current);
  }, [hsv.hue]);

  useEffect(() => {
    const element = root.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (element.getBoundingClientRect().width > 0) {
        drawSv(svCanvas.current, hueRef.current);
        drawHue(hueCanvas.current);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hex = hsvToHex(hsv);
  const customCopy = lightingCustomColorsCopy(__uiLocale);
  const normalizedHex = hex.toLowerCase();
  const customSaved = customColors.includes(normalizedHex);

  const pickColor = (nextHex: string): void => {
    const next = hexToHsv(nextHex);
    setHsv(next);
    setHexText(nextHex);
    if (nextHex !== value) onChange(nextHex);
  };

  const addCustomColor = (): void => {
    if (customColors.length >= customSlots || customSaved) return;
    writeCustomColors([...customColors, normalizedHex]);
  };

  const removeCustomColor = (): void => {
    writeCustomColors(customColors.filter((entry) => entry !== normalizedHex));
  };

  const track = (area: "sv" | "hue") => (event: PointerEvent<HTMLElement>): void => {
    if (disabled) return;
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    const x = rect.width > 0 ? clamp((event.clientX - rect.left) / rect.width, 0, 1) : 0;
    const y = rect.height > 0 ? clamp((event.clientY - rect.top) / rect.height, 0, 1) : 0;
    const next: Hsv = area === "sv"
      ? { ...hsv, saturation: x, value: 1 - y }
      : { ...hsv, hue: clamp(x * 360, 0, 359.999) };
    setHsv(next);
    setHexText(hsvToHex(next));
    return;
  };

  const finish = (area: "sv" | "hue") => (event: PointerEvent<HTMLElement>): void => {
    if (dragging.current !== area) return;
    dragging.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const committed = hsvToHex(hsv);
    if (committed !== value) onChange(committed);
  };

  return (
    <div className={`lighting-color-picker${disabled ? " is-disabled" : ""}`} ref={root}>
      <input type="hidden" id={id} value={hex} aria-label={displayText(__uiLocale, ariaLabel)} readOnly />
      <div
        className="lighting-color-panel"
        onPointerDown={(event) => {
          if (disabled || dragging.current) return;
          dragging.current = "sv";
          event.currentTarget.setPointerCapture(event.pointerId);
          track("sv")(event);
        }}
        onPointerMove={(event) => {
          if (dragging.current === "sv") track("sv")(event);
        }}
        onPointerUp={finish("sv")}
        onPointerCancel={finish("sv")}
      >
        <canvas className="lighting-sv-canvas" width={220} height={150} aria-hidden="true" ref={svCanvas} />
        <i
          className="lighting-sv-thumb"
          aria-hidden="true"
          style={{ left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.value) * 100}%` }}
        />
      </div>
      <div
        className="lighting-hue-bar"
        onPointerDown={(event) => {
          if (disabled || dragging.current) return;
          dragging.current = "hue";
          event.currentTarget.setPointerCapture(event.pointerId);
          track("hue")(event);
        }}
        onPointerMove={(event) => {
          if (dragging.current === "hue") track("hue")(event);
        }}
        onPointerUp={finish("hue")}
        onPointerCancel={finish("hue")}
      >
        <canvas className="lighting-hue-canvas" width={220} height={14} aria-hidden="true" ref={hueCanvas} />
        <i className="lighting-hue-thumb" aria-hidden="true" style={{ left: `${(hsv.hue / 360) * 100}%` }} />
      </div>
      {presets && presets.length > 0 ? (
        <div className="lighting-color-presets" role="group" aria-label={lightingColorPresetsLabel(__uiLocale)}>
          <span className="lighting-color-presets-label">{lightingColorPresetsLabel(__uiLocale)}</span>
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              className="lighting-color-preset"
              style={{ background: preset }}
              aria-label={preset}
              aria-pressed={hex.toLowerCase() === preset}
              disabled={disabled}
              onClick={() => pickColor(preset)}
            />
          ))}
        </div>
      ) : null}
      {customSlots > 0 ? (
        <div className="lighting-custom-colors">
          <div className="lighting-custom-head">
            <span>{customCopy.title}</span>
            <div className="lighting-custom-actions">
              <button
                type="button"
                aria-label={customCopy.add}
                title={customCopy.add}
                disabled={disabled || customColors.length >= customSlots || customSaved}
                onClick={addCustomColor}
              >+</button>
              <button
                type="button"
                aria-label={customCopy.remove}
                title={customCopy.remove}
                disabled={disabled || !customSaved}
                onClick={removeCustomColor}
              >×</button>
            </div>
          </div>
          <div className="lighting-custom-grid" role="group" aria-label={customCopy.title}>
            {Array.from({ length: customSlots }, (_, index) => {
              const color = customColors[index];
              return color ? (
                <button
                  key={index}
                  type="button"
                  className="lighting-custom-swatch"
                  style={{ background: color }}
                  aria-label={color}
                  aria-pressed={normalizedHex === color}
                  disabled={disabled}
                  onClick={() => pickColor(color)}
                />
              ) : (
                <span key={index} className="lighting-custom-swatch is-empty" aria-hidden="true" />
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="lighting-color-actions">
        <span className="lighting-color-swatch" aria-hidden="true" style={{ background: hex }} />
        <input
          className="lighting-color-hex"
          type="text"
          maxLength={7}
          spellcheck={false}
          autoComplete="off"
          value={hexText}
          disabled={disabled}
          aria-label={`${ariaLabel} hex value`}
          onChange={(event) => setHexText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          onBlur={() => {
            const rgb = hexToRgb(hexText);
            if (!rgb) {
              setHexText(hex);
              return;
            }
            const next = rgbToHsv(rgb[0], rgb[1], rgb[2]);
            setHsv(next);
            const committed = hsvToHex(next);
            setHexText(committed);
            if (committed !== value) onChange(committed);
          }}
        />
      </div>
    </div>
  );
}
