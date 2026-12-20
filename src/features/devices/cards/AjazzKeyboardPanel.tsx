import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cachedBatterySamples, type BatterySample } from "../battery-history";
import {
  AJAZZ_AK820_PRO_BRIGHTNESS_MAX,
  AJAZZ_AK820_PRO_BRIGHTNESS_MIN,
  AJAZZ_AK820_PRO_DEFAULT_SYSTEM,
  AJAZZ_AK820_PRO_DIRECTIONS,
  AJAZZ_AK820_PRO_EFFECTS,
  AJAZZ_AK820_PRO_KEYS,
  AJAZZ_AK820_PRO_SLEEP_TIMERS,
  AJAZZ_AK820_PRO_SPEED_MAX,
  AJAZZ_AK820_PRO_SPEED_MIN,
  AJAZZ_AK820_PRO_VENDOR_ID,
  AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
  AJAZZ_SCREEN_BLOCK_BYTES,
  AJAZZ_SCREEN_MAX_FRAMES,
  AJAZZ_SCREEN_SIZE,
  ajazzRgbaToRgb565,
  type AjazzAk820ProLighting,
  type AjazzKeyBinding,
  type AjazzKeyDef,
  type AjazzMacroDef,
  type AjazzMacroEvent,
  type AjazzMacroMode,
  type AjazzScreenFrame,
  type AjazzSystemSettings,
} from "@openmouse/keyboard-protocol/ajazz";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t, tp } from "../../../i18n/index";
import { AJAZZ_BATTERY_NAME } from "../../../device/ajazz-keyboard";
import { ColorPicker } from "../../../shared/ColorPicker";
import { OptionMenu, Segmented, StepperSlider } from "../../../shared/ui";

type Locale = Parameters<typeof t>[0];

const KEY_CHOICES: readonly { code: number; label: string }[] = [
  ...Array.from({ length: 26 }, (_, i) => ({ code: 0x04 + i, label: String.fromCharCode(65 + i) })),
  ...Array.from({ length: 9 }, (_, i) => ({ code: 0x1e + i, label: String(i + 1) })),
  { code: 0x27, label: "0" },
  { code: 0x28, label: "Enter" },
  { code: 0x29, label: "Esc" },
  { code: 0x2a, label: "Backspace" },
  { code: 0x2b, label: "Tab" },
  { code: 0x2c, label: "Space" },
  { code: 0x4c, label: "Delete" },
  { code: 0x4a, label: "Home" },
  { code: 0x4d, label: "End" },
  { code: 0x4b, label: "Page Up" },
  { code: 0x4e, label: "Page Down" },
  { code: 0x52, label: "Up" },
  { code: 0x51, label: "Down" },
  { code: 0x50, label: "Left" },
  { code: 0x4f, label: "Right" },
  ...Array.from({ length: 12 }, (_, i) => ({ code: 0x3a + i, label: `F${i + 1}` })),
];

const MEDIA_CHOICES: readonly { usage: number; label: string }[] = [
  { usage: 0xcd, label: "Play/Pause" },
  { usage: 0xb5, label: "Next track" },
  { usage: 0xb6, label: "Previous track" },
  { usage: 0xb7, label: "Stop" },
  { usage: 0xe2, label: "Mute" },
  { usage: 0xe9, label: "Volume up" },
  { usage: 0xea, label: "Volume down" },
];

const SHIFTED_CHARS: Record<string, number> = {
  "!": 0x1e, "@": 0x1f, "#": 0x20, "$": 0x21, "%": 0x22, "^": 0x23, "&": 0x24, "*": 0x25, "(": 0x26, ")": 0x27,
  "_": 0x2d, "+": 0x2e, "{": 0x2f, "}": 0x30, "|": 0x31, ":": 0x33, '"': 0x34, "~": 0x35, "<": 0x36, ">": 0x37, "?": 0x38,
};

const PLAIN_CHARS: Record<string, number> = {
  " ": 0x2c, "-": 0x2d, "=": 0x2e, "[": 0x2f, "]": 0x30, "\\": 0x31, ";": 0x33, "'": 0x34, "`": 0x35, ",": 0x36, ".": 0x37, "/": 0x38,
};

function textToMacroEvents(text: string, holdMs = 15): AjazzMacroEvent[] {
  const out: AjazzMacroEvent[] = [];
  for (const ch of text) {
    let code: number | null = null;
    let shift = false;
    if (ch >= "a" && ch <= "z") code = 0x04 + (ch.charCodeAt(0) - 97);
    else if (ch >= "A" && ch <= "Z") { code = 0x04 + (ch.charCodeAt(0) - 65); shift = true; }
    else if (ch >= "1" && ch <= "9") code = 0x1e + (ch.charCodeAt(0) - 49);
    else if (ch === "0") code = 0x27;
    else if (ch === "\n") code = 0x28;
    else if (ch === "\t") code = 0x2b;
    else if (PLAIN_CHARS[ch] !== undefined) code = PLAIN_CHARS[ch]!;
    else if (SHIFTED_CHARS[ch] !== undefined) { code = SHIFTED_CHARS[ch]!; shift = true; }
    if (code === null) continue;
    if (shift) { out.push({ kind: "keyDown", code: 0xe1 }, { kind: "delay", ms: holdMs }); }
    out.push({ kind: "keyDown", code }, { kind: "delay", ms: holdMs }, { kind: "keyUp", code }, { kind: "delay", ms: holdMs });
    if (shift) { out.push({ kind: "keyUp", code: 0xe1 }, { kind: "delay", ms: holdMs }); }
  }
  return out;
}

function drawFitted(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  fit: "crop" | "pad" | "stretch",
): void {
  const S = AJAZZ_SCREEN_SIZE;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, S, S);
  if (fit === "stretch") {
    ctx.drawImage(source, 0, 0, sw, sh, 0, 0, S, S);
  } else if (fit === "pad") {
    const scale = Math.min(S / sw, S / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, 0, 0, sw, sh, (S - dw) / 2, (S - dh) / 2, dw, dh);
  } else {
    const side = Math.min(sw, sh);
    ctx.drawImage(source, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, S, S);
  }
}

async function decodeImageFileToFrames(
  file: File,
  fit: "crop" | "pad" | "stretch",
): Promise<AjazzScreenFrame[]> {
  const canvas = document.createElement("canvas");
  canvas.width = AJAZZ_SCREEN_SIZE;
  canvas.height = AJAZZ_SCREEN_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  const ImageDecoderCtor = (globalThis as unknown as {
    ImageDecoder?: new (init: { data: ArrayBuffer; type: string }) => {
      tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } };
      decode(opts: { frameIndex: number }): Promise<{ image: VideoFrame }>;
      close(): void;
    };
  }).ImageDecoder;

  if (file.type === "image/gif" && ImageDecoderCtor) {
    const decoder = new ImageDecoderCtor({ data: await file.arrayBuffer(), type: "image/gif" });
    try {
      await decoder.tracks.ready;
      const count = Math.min(decoder.tracks.selectedTrack?.frameCount ?? 1, AJAZZ_SCREEN_MAX_FRAMES);
      const frames: AjazzScreenFrame[] = [];
      for (let i = 0; i < count; i += 1) {
        const { image } = await decoder.decode({ frameIndex: i });
        try {
          drawFitted(ctx, image, image.displayWidth, image.displayHeight, fit);
          const rgba = ctx.getImageData(0, 0, AJAZZ_SCREEN_SIZE, AJAZZ_SCREEN_SIZE).data;
          const durationMs = Math.max(30, Math.min(500, Math.round((image.duration ?? 100_000) / 1000)));
          frames.push({ rgb565: ajazzRgbaToRgb565(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength)), durationMs });
        } finally {
          image.close();
        }
      }
      if (frames.length > 0) return frames;
    } finally {
      decoder.close();
    }
  }

  const bitmap = await createImageBitmap(file);
  try {
    drawFitted(ctx, bitmap, bitmap.width, bitmap.height, fit);
    const rgba = ctx.getImageData(0, 0, AJAZZ_SCREEN_SIZE, AJAZZ_SCREEN_SIZE).data;
    return [{ rgb565: ajazzRgbaToRgb565(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength)), durationMs: 0 }];
  } finally {
    bitmap.close();
  }
}

function describeBinding(binding: AjazzKeyBinding | undefined, macros: readonly AjazzMacroDef[], locale: Locale): string {
  if (!binding || binding.kind === "default") return t(locale, "kb.ajzFactoryDefault");
  if (binding.kind === "key") {
    const mods: string[] = [];
    if (binding.mods & 0x01) mods.push("Ctrl");
    if (binding.mods & 0x02) mods.push("Shift");
    if (binding.mods & 0x04) mods.push("Alt");
    if (binding.mods & 0x08) mods.push("Win");
    const keyLabel = KEY_CHOICES.find((k) => k.code === binding.code)?.label ?? `0x${binding.code.toString(16)}`;
    return [...mods, keyLabel].join("+");
  }
  if (binding.kind === "consumer") {
    return displayText(locale, MEDIA_CHOICES.find((m) => m.usage === binding.usage)?.label ?? `Media 0x${binding.usage.toString(16)}`);
  }
  if (binding.kind === "mouse") {
    return displayText(locale, binding.button === 1 ? "Left click" : binding.button === 2 ? "Right click" : "Middle click");
  }
  const m = macros.find((entry) => entry.id === binding.macroId);
  return `${displayText(locale, "Macro")}: ${m?.name ?? `#${binding.macroId + 1}`}`;
}

function VisualKeyboard({
  selectedKeyIndex,
  onSelectKey,
  colorForKey,
  badgeForKey,
}: {
  selectedKeyIndex: number | null;
  onSelectKey: (key: AjazzKeyDef) => void;
  colorForKey?: (key: AjazzKeyDef) => string | undefined;
  badgeForKey?: (key: AjazzKeyDef) => boolean;
}): ReactNode {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        maxWidth: "660px",
        aspectRatio: "640 / 260",
        background: "var(--well, rgba(0,0,0,0.25))",
        borderRadius: "10px",
        border: "1px solid var(--border, rgba(255,255,255,0.1))",
        overflow: "hidden",
      }}
    >
      {AJAZZ_AK820_PRO_KEYS.map((key) => {
        const bg = colorForKey?.(key);
        const isSelected = selectedKeyIndex === key.keyIndex;
        const hasBadge = badgeForKey?.(key) ?? false;
        const leftPct = ((key.x - 85) / 640) * 100;
        const topPct = ((key.y - 10) / 260) * 100;
        const widthPct = (key.w / 640) * 100;
        const heightPct = (key.h / 260) * 100;
        return (
          <button
            key={key.keyIndex}
            type="button"
            title={`${key.name} (#${key.keyIndex})`}
            onClick={() => onSelectKey(key)}
            style={{
              position: "absolute",
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
              padding: 0,
              fontSize: "10px",
              lineHeight: 1,
              borderRadius: "4px",
              cursor: "pointer",
              border: isSelected
                ? "2px solid #fff"
                : hasBadge
                  ? "1px solid var(--accent, #0bbfff)"
                  : "1px solid rgba(255,255,255,0.2)",
              background: bg ?? (hasBadge ? "rgba(11,191,255,0.22)" : "rgba(255,255,255,0.08)"),
              color: "#fff",
              textShadow: "0 1px 2px rgba(0,0,0,0.9)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {key.name}
          </button>
        );
      })}
    </div>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

function maxOutputReportLength(collections: readonly HIDCollectionInfo[] | undefined, usagePage: number): number {
  let max = 0;
  for (const collection of collections ?? []) {
    if (collection.usagePage === usagePage) {
      for (const report of collection.outputReports ?? []) {
        let totalBits = 0;
        for (const item of report.items ?? []) {
          totalBits += (item.reportCount ?? 0) * (item.reportSize ?? 0);
        }
        const bytes = Math.ceil(totalBits / 8);
        if (bytes > max) max = bytes;
      }
    }
    const nested = maxOutputReportLength(collection.children, usagePage);
    if (nested > max) max = nested;
  }
  return max;
}

function isAjazzScreenInterface(device: HIDDevice, productId: number): boolean {
  return device.vendorId === AJAZZ_AK820_PRO_VENDOR_ID
    && device.productId === productId
    && maxOutputReportLength(device.collections, AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE) === AJAZZ_SCREEN_BLOCK_BYTES;
}

function syncMacroBindings(
  layerMap: Readonly<Record<number, AjazzKeyBinding>>,
  macros: readonly AjazzMacroDef[],
): Record<number, AjazzKeyBinding> {
  const byId = new Map(macros.map((m) => [m.id, m]));
  const result: Record<number, AjazzKeyBinding> = {};
  for (const [key, binding] of Object.entries(layerMap)) {
    const idx = Number(key);
    if (binding.kind === "macro") {
      const def = byId.get(binding.macroId);
      if (!def) continue;
      result[idx] = { ...binding, mode: def.mode, count: def.repeatCount };
    } else {
      result[idx] = binding;
    }
  }
  return result;
}

function sparkPath(samples: readonly BatterySample[], width: number, height: number): { line: string; area: string; start: number; end: number } | null {
  if (samples.length < 2) return null;
  const start = samples[0]!.timestamp;
  const end = samples.at(-1)!.timestamp;
  const span = Math.max(1, end - start);
  const x = (time: number): number => ((time - start) / span) * width;
  const y = (percent: number): number => height - (Math.max(0, Math.min(100, percent)) / 100) * height;
  const points = samples.map((sample) => `${x(sample.timestamp).toFixed(1)},${y(sample.percent).toFixed(1)}`);
  const line = `M${points.join(" L")}`;
  const area = `${line} L${width},${height} L0,${height} Z`;
  return { line, area, start, end };
}

function AjazzBatteryHistory({
  deviceName,
  batteryPercent,
  isWireless,
  locale,
}: {
  deviceName: string;
  batteryPercent: number | null;
  isWireless: boolean;
  locale: Locale;
}): ReactNode {
  const [hoverId, setHoverId] = useState<string | null>(null);

  const samples = useMemo(() => {
    try {
      const now = Date.now();
      return cachedBatterySamples(window.localStorage, deviceName, now)
        .filter((s) => s.timestamp >= now - 7 * DAY_MS);
    } catch {
      return [];
    }
  }, [deviceName, batteryPercent]);

  const width = 600;
  const height = 120;
  const path = sparkPath(samples, width, height);
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const tooltipFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const hovered = hoverId ? samples.find((s) => s.id === hoverId) ?? null : null;
  const hoverX = hovered && path ? ((hovered.timestamp - path.start) / Math.max(1, path.end - path.start)) * width : 0;

  return (
    <section className="om-panel om-battery" aria-labelledby="ajazz-battery-title">
      <header className="om-panel-head">
        <h2 id="ajazz-battery-title">{t(locale, "ov.historyTitle")}</h2>
        <span className="om-meta">{t(locale, "ov.historyMeta")}</span>
        {batteryPercent !== null ? (
          <span className="om-end">
            <span className="om-fig is-sm">{batteryPercent}%</span>
          </span>
        ) : null}
      </header>
      {path ? (
        <figure className="om-battery-chart">
          <div className="om-battery-plot">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={t(locale, "ov.historyTitle")}
              onPointerMove={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const time = path.start + Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (path.end - path.start);
                let closest = 0;
                samples.forEach((sample, index) => {
                  if (Math.abs(sample.timestamp - time) < Math.abs(samples[closest]!.timestamp - time)) closest = index;
                });
                setHoverId(samples[closest]?.id ?? null);
              }}
              onPointerLeave={() => setHoverId(null)}
            >
              <line className="om-chart-guide" x1="0" x2={width} y1={height / 2} y2={height / 2} />
              <line className="om-chart-guide" x1="0" x2={width} y1={height * 0.8} y2={height * 0.8} />
              <path className="om-chart-area" d={path.area} />
              <path className="om-chart-line" d={path.line} vectorEffect="non-scaling-stroke" />
              {hovered ? (
                <g aria-hidden="true">
                  <line className="om-battery-cursor" x1={hoverX} x2={hoverX} y1={0} y2={height} />
                  <circle className="om-battery-point" cx={hoverX} cy={height - (hovered.percent / 100) * height} r={4} />
                </g>
              ) : null}
            </svg>
            {hovered ? (
              <div
                className="om-battery-tooltip"
                role="status"
                style={{ left: `clamp(84px, ${(hoverX / width) * 100}%, calc(100% - 84px))` }}
              >
                <strong>{hovered.percent}%</strong>
                <time dateTime={new Date(hovered.timestamp).toISOString()}>{tooltipFormat.format(hovered.timestamp)}</time>
              </div>
            ) : null}
          </div>
          <figcaption className="om-battery-axis">
            <span>{format.format(path.start)}</span>
            <span>{format.format(path.end)}</span>
          </figcaption>
        </figure>
      ) : (
        <div className="om-empty">
          <strong>
            {isWireless
              ? t(locale, "ov.historyEmpty")
              : t(locale, "kb.ajzUsbConnected")}
          </strong>
          <p>
            {isWireless
              ? t(locale, "ov.historyEmptyBody")
              : t(locale, "kb.ajzBatteryHint")}
          </p>
        </div>
      )}
    </section>
  );
}

export function AjazzKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  const [brushColor, setBrushColor] = useState("#00c8ff");
  const [perKeyDraft, setPerKeyDraft] = useState<Record<number, string>>({});
  const [layer, setLayer] = useState<"normal" | "fn">("normal");
  const [selectedKey, setSelectedKey] = useState<AjazzKeyDef | null>(AJAZZ_AK820_PRO_KEYS[0] ?? null);
  const [keymapNormal, setKeymapNormal] = useState<Record<number, AjazzKeyBinding>>({});
  const [keymapFn, setKeymapFn] = useState<Record<number, AjazzKeyBinding>>({});
  const [macros, setMacros] = useState<AjazzMacroDef[]>([]);
  const [selectedMacroId, setSelectedMacroId] = useState<number | null>(null);
  const [macroText, setMacroText] = useState("");
  const [macroTapCode, setMacroTapCode] = useState(0x04);
  const [macroDelayMs, setMacroDelayMs] = useState(50);
  const hydratedRef = useRef(false);

  const initialAjazz = keyboard?.family === "ajazz" ? keyboard.workspace.ajazz : null;
  useEffect(() => {
    if (!initialAjazz || hydratedRef.current) return;
    hydratedRef.current = true;
    setPerKeyDraft(initialAjazz.perKeyColors ?? {});
    setKeymapNormal(initialAjazz.keymapNormal ?? {});
    setKeymapFn(initialAjazz.keymapFn ?? {});
    setMacros(initialAjazz.macros ?? []);
  }, [initialAjazz]);

  // Screen upload state
  const [screenFit, setScreenFit] = useState<"crop" | "pad" | "stretch">("crop");
  const [screenFile, setScreenFile] = useState<File | null>(null);
  const [screenFrames, setScreenFrames] = useState<AjazzScreenFrame[] | null>(null);
  const [screenNote, setScreenNote] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setScreenFrames(null);
    setScreenNote(null);
    if (!screenFile) return;
    let cancelled = false;
    void decodeImageFileToFrames(screenFile, screenFit)
      .then((frames) => {
        if (cancelled) return;
        setScreenFrames(frames);
        setScreenNote(null);
        const canvas = previewCanvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (ctx && frames[0]) {
          const imgData = ctx.createImageData(AJAZZ_SCREEN_SIZE, AJAZZ_SCREEN_SIZE);
          const src = frames[0].rgb565;
          for (let i = 0; i < AJAZZ_SCREEN_SIZE * AJAZZ_SCREEN_SIZE; i += 1) {
            const v = (src[i * 2] ?? 0) | ((src[i * 2 + 1] ?? 0) << 8);
            imgData.data[i * 4] = ((v >> 11) & 0x1f) << 3;
            imgData.data[i * 4 + 1] = ((v >> 5) & 0x3f) << 2;
            imgData.data[i * 4 + 2] = (v & 0x1f) << 3;
            imgData.data[i * 4 + 3] = 255;
          }
          ctx.putImageData(imgData, 0, 0);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setScreenFrames(null);
          setScreenNote(err instanceof Error ? err.message : String(err));
        }
      });
    return () => { cancelled = true; };
  }, [screenFile, screenFit]);

  const isWirelessHook = keyboard?.family === "ajazz" && keyboard.workspace.ajazz?.transport === "wireless";
  useEffect(() => {
    if (!isWirelessHook) return;
    const id = window.setInterval(() => {
      void control.applyKeyboardCommand({ kind: "refresh" });
    }, 60_000);
    return () => window.clearInterval(id);
  }, [isWirelessHook]);

  if (!keyboard || keyboard.family !== "ajazz") return null;

  const locale = snapshot.preferences.locale;
  const tab = snapshot.workspaceTab;
  const state = keyboard.workspace.ajazz;
  const busy = keyboard.trigger.busy;
  const notReported = t(locale, "kb.notReported");

  const lighting: AjazzAk820ProLighting | null = state?.lighting ?? null;
  const system: AjazzSystemSettings = state?.system ?? AJAZZ_AK820_PRO_DEFAULT_SYSTEM;
  const isLegacyWired = state?.transport === "legacy";
  const isWireless = state?.transport === "wireless";

  const updateLighting = (patch: Partial<AjazzAk820ProLighting>): Promise<void> => {
    if (!lighting) return Promise.resolve();
    return control.applyKeyboardCommand({ kind: "ajazzLighting", lighting: { ...lighting, ...patch } });
  };

  const updateSystem = (patch: Partial<AjazzSystemSettings>): Promise<void> => {
    return control.applyKeyboardCommand({ kind: "ajazzSystem", settings: { ...system, ...patch } });
  };

  const activeLayerMap = layer === "normal" ? keymapNormal : keymapFn;
  const setActiveBinding = (keyIndex: number, binding: AjazzKeyBinding) => {
    if (layer === "normal") {
      setKeymapNormal((prev) => ({ ...prev, [keyIndex]: binding }));
    } else {
      setKeymapFn((prev) => ({ ...prev, [keyIndex]: binding }));
    }
  };

  const activeMacro = macros.find((m) => m.id === selectedMacroId) ?? null;

  const updateMacro = (id: number, updater: (m: AjazzMacroDef) => AjazzMacroDef) => {
    const current = macros.find((m) => m.id === id);
    if (!current) return;
    const nextDef = updater(current);
    setMacros((prev) => prev.map((m) => (m.id === id ? nextDef : m)));
    if (nextDef.mode !== current.mode || nextDef.repeatCount !== current.repeatCount) {
      const syncLayer = (prev: Record<number, AjazzKeyBinding>): Record<number, AjazzKeyBinding> => {
        let changed = false;
        const out: Record<number, AjazzKeyBinding> = { ...prev };
        for (const [k, b] of Object.entries(prev)) {
          if (b.kind === "macro" && b.macroId === id && (b.mode !== nextDef.mode || b.count !== nextDef.repeatCount)) {
            out[Number(k)] = { ...b, mode: nextDef.mode, count: nextDef.repeatCount };
            changed = true;
          }
        }
        return changed ? out : prev;
      };
      setKeymapNormal(syncLayer);
      setKeymapFn(syncLayer);
    }
  };

  const applyKeymapAndMacros = () => {
    const syncedNormal = syncMacroBindings(keymapNormal, macros);
    const syncedFn = syncMacroBindings(keymapFn, macros);
    setKeymapNormal(syncedNormal);
    setKeymapFn(syncedFn);
    void control.applyKeyboardCommand({
      kind: "ajazzKeymapAndMacros",
      normal: syncedNormal,
      fn: syncedFn,
      macros,
    });
  };

  const handleUploadScreen = async () => {
    if (!screenFrames || screenFrames.length === 0) return;
    const session = control.keyboardSession();
    setScreenNote(t(locale, "kb.ajzScreenFinding"));
    try {
      const hid = navigator.hid;
      if (!hid) throw new Error("WebHID is not supported in this browser.");
      const granted = await hid.getDevices();
      let screenDevice = granted.find((d) => isAjazzScreenInterface(d, keyboard.productId));
      if (!screenDevice) {
        const picked = await hid.requestDevice({
          filters: [{
            vendorId: AJAZZ_AK820_PRO_VENDOR_ID,
            productId: keyboard.productId,
            usagePage: AJAZZ_AK820_PRO_VENDOR_USAGE_PAGE,
          }],
        });
        screenDevice = picked.find((d) => isAjazzScreenInterface(d, keyboard.productId));
      }
      if (!screenDevice) {
        setScreenNote(t(locale, "kb.ajzScreenNotSelected"));
        return;
      }
      setScreenNote(tp(locale, "kb.ajzScreenUploading", { n: screenFrames.length }));
      const ok = await control.runKeyboardCommand({ kind: "ajazzUploadScreen", frames: screenFrames, screenDevice }, session);
      if (ok) {
        setScreenNote(t(locale, "kb.ajzScreenDone"));
      } else {
        setScreenNote(null);
      }
    } catch (err) {
      setScreenNote(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${tab}`}>
      {keyboard.trigger.statusText ? (
        <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output>
      ) : null}

      {tab === "overview" ? (
        <>
          <article id="keyboard-card" className="setting-card keyboard-workspace-card is-wide">
            <div className="setting-heading">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <h2 style={{ margin: 0 }}>{keyboard.name}</h2>
                  <span
                    style={{
                      fontSize: "12px",
                      padding: "2px 8px",
                      borderRadius: "999px",
                      background: "rgba(11,191,255,0.16)",
                      border: "1px solid rgba(11,191,255,0.35)",
                    }}
                  >
                    {displayText(locale, keyboard.identity.firmwareVersion ?? notReported)}
                  </span>
                  {state?.batteryPercent != null ? (
                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: "999px",
                        background: state.batteryPercent <= 20 ? "rgba(255,80,80,0.2)" : "rgba(56,217,130,0.18)",
                        border: state.batteryPercent <= 20 ? "1px solid rgba(255,80,80,0.45)" : "1px solid rgba(56,217,130,0.4)",
                      }}
                    >
                      🔋 {state.batteryPercent}%
                    </span>
                  ) : null}
                </div>
                <small className="setting-note">
                  {t(locale, "kb.ajzSummary")}
                </small>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy || state?.transport === "vendor"}
                  onClick={() => void control.applyKeyboardCommand({ kind: "ajazzSyncClock" })}
                >
                  {t(locale, "kb.ajzSyncClock")}
                </button>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy}
                  onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}
                >
                  {t(locale, "kb.refresh")}
                </button>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "10px",
                marginTop: "12px",
              }}
            >
              <div style={{ padding: "12px", borderRadius: "10px", background: "var(--well, rgba(255,255,255,0.04))", border: "1px solid var(--border, rgba(255,255,255,0.08))" }}>
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{displayText(locale, "Lighting")}</div>
                <div style={{ fontSize: "15px", fontWeight: 600, marginTop: "4px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <span
                    style={{
                      width: "10px",
                      height: "10px",
                      borderRadius: "50%",
                      background: lighting?.rainbow
                        ? "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)"
                        : (lighting?.color ?? "#888"),
                      display: "inline-block",
                    }}
                  />
                  {AJAZZ_AK820_PRO_EFFECTS.find((e) => e.id === lighting?.effect)?.name ?? "—"}
                </div>
                <div style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>
                  {lighting ? `${Math.round((lighting.brightness / AJAZZ_AK820_PRO_BRIGHTNESS_MAX) * 100)}%` : "—"}
                </div>
              </div>

              <div style={{ padding: "12px", borderRadius: "10px", background: "var(--well, rgba(255,255,255,0.04))", border: "1px solid var(--border, rgba(255,255,255,0.08))" }}>
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{t(locale, "kb.ajzAutoSleep")}</div>
                <div style={{ fontSize: "15px", fontWeight: 600, marginTop: "4px" }}>
                  {AJAZZ_AK820_PRO_SLEEP_TIMERS.find((s) => s.id === (system?.sleep ?? state?.sleepTimer ?? 2))?.name ?? "5 min"}
                </div>
                <div style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>
                  {tp(locale, "kb.ajzResponse", { n: system?.response ?? 2 })}
                </div>
              </div>

              <div style={{ padding: "12px", borderRadius: "10px", background: "var(--well, rgba(255,255,255,0.04))", border: "1px solid var(--border, rgba(255,255,255,0.08))" }}>
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{t(locale, "kb.ajzKeymapMacros")}</div>
                <div style={{ fontSize: "15px", fontWeight: 600, marginTop: "4px" }}>
                  {`${Object.values(keymapNormal).filter((b) => b.kind !== "default").length + Object.values(keymapFn).filter((b) => b.kind !== "default").length} / ${macros.length}`}
                </div>
                <div style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>
                  {t(locale, "kb.ajzRemapsMacros")}
                </div>
              </div>
            </div>
          </article>

          <AjazzBatteryHistory
            deviceName={AJAZZ_BATTERY_NAME}
            batteryPercent={state?.batteryPercent ?? null}
            isWireless={isWireless}
            locale={locale}
          />
        </>
      ) : null}

      {tab === "lighting" ? (
        <>
          <article className="setting-card keyboard-workspace-card is-wide">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.htLightingTitle")}</h2>
                <small className="setting-note">
                  {t(locale, "kb.ajzLightingNote")}
                </small>
              </div>
            </div>
            {lighting ? (
              <div className="keyboard-fields">
                <div className="keyboard-field">
                  <span>{t(locale, "kb.htEffect")}</span>
                  <OptionMenu
                    id="ajazz-led-effect"
                    ariaLabel={t(locale, "kb.htEffect")}
                    disabled={busy}
                    value={String(lighting.effect)}
                    options={AJAZZ_AK820_PRO_EFFECTS.map((entry) => ({
                      value: String(entry.id),
                      label: displayText(locale, entry.name),
                    }))}
                    onChange={(next) => void updateLighting({ effect: Number(next) })}
                  />
                </div>

                {lighting.effect !== 0x80 ? (
                  <>
                    <div className="keyboard-field">
                      <span>{t(locale, "kb.ajzColourMode")}</span>
                      <Segmented
                        id="ajazz-led-rainbow"
                        ariaLabel={t(locale, "kb.ajzColourMode")}
                        disabled={busy}
                        value={lighting.rainbow ? "rainbow" : "custom"}
                        options={[
                          { value: "rainbow", label: displayText(locale, "Rainbow") },
                          { value: "custom", label: displayText(locale, "Custom") },
                        ]}
                        onChange={(next) => void updateLighting({ rainbow: next === "rainbow" })}
                      />
                    </div>

                    {!lighting.rainbow ? (
                      <div className="keyboard-field">
                        <span>{displayText(locale, "Color")}</span>
                        <ColorPicker
                          id="ajazz-led-color"
                          ariaLabel={displayText(locale, "Color")}
                          value={lighting.color}
                          disabled={busy}
                          onChange={(color) => void updateLighting({ color })}
                        />
                      </div>
                    ) : null}

                    <StepperSlider
                      id="ajazz-led-brightness"
                      label={t(locale, "kb.htBrightness")}
                      disabled={busy}
                      min={AJAZZ_AK820_PRO_BRIGHTNESS_MIN}
                      max={AJAZZ_AK820_PRO_BRIGHTNESS_MAX}
                      step={1}
                      scale={["0%", "", "100%"]}
                      formatValue={(v) => `${Math.round((v / AJAZZ_AK820_PRO_BRIGHTNESS_MAX) * 100)}%`}
                      value={lighting.brightness}
                      onCommit={(brightness) => updateLighting({ brightness })}
                    />

                    <StepperSlider
                      id="ajazz-led-speed"
                      label={t(locale, "light.speed")}
                      disabled={busy}
                      min={AJAZZ_AK820_PRO_SPEED_MIN}
                      max={AJAZZ_AK820_PRO_SPEED_MAX}
                      step={1}
                      scale={["0", "", "5"]}
                      formatValue={(v) => String(v)}
                      value={lighting.speed}
                      onCommit={(speed) => updateLighting({ speed })}
                    />

                    <div className="keyboard-field">
                      <span>{displayText(locale, "Direction")}</span>
                      <Segmented
                        id="ajazz-led-direction"
                        ariaLabel={displayText(locale, "Direction")}
                        disabled={busy}
                        value={lighting.direction}
                        options={AJAZZ_AK820_PRO_DIRECTIONS.map((dir) => ({
                          value: dir.id,
                          label: displayText(locale, dir.name),
                        }))}
                        onChange={(direction) => void updateLighting({ direction })}
                      />
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </article>

          <article className="setting-card keyboard-workspace-card is-wide">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.ajzPerKeyTitle")}</h2>
                <small className="setting-note">
                  {isLegacyWired
                    ? t(locale, "kb.ajzPerKeyHint")
                    : t(locale, "kb.ajzPerKeyWired")}
                </small>
              </div>
            </div>
            <div className="keyboard-fields">
              <div className="keyboard-field">
                <span>{t(locale, "kb.ajzBrush")}</span>
                <ColorPicker
                  id="ajazz-perkey-brush"
                  ariaLabel={t(locale, "kb.ajzBrush")}
                  value={brushColor}
                  disabled={busy || !isLegacyWired}
                  onChange={setBrushColor}
                />
              </div>
              <VisualKeyboard
                selectedKeyIndex={null}
                onSelectKey={(k) => setPerKeyDraft((prev) => ({ ...prev, [k.lightIndex]: brushColor }))}
                colorForKey={(k) => perKeyDraft[k.lightIndex]}
              />
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy || !isLegacyWired}
                  onClick={() => {
                    const all: Record<number, string> = {};
                    for (const k of AJAZZ_AK820_PRO_KEYS) all[k.lightIndex] = brushColor;
                    setPerKeyDraft(all);
                  }}
                >
                  {t(locale, "kb.ajzFillAll")}
                </button>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy || !isLegacyWired}
                  onClick={() => setPerKeyDraft({})}
                >
                  {t(locale, "kb.ajzClearAll")}
                </button>
                <button
                  type="button"
                  className="om-btn is-primary"
                  disabled={busy || !isLegacyWired}
                  onClick={() => void control.applyKeyboardCommand({ kind: "ajazzPerKeyColors", colors: perKeyDraft })}
                >
                  {t(locale, "kb.ajzApplyPerKey")}
                </button>
              </div>
            </div>
          </article>
        </>
      ) : null}

      {tab === "buttons" ? (
        <article className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{displayText(locale, "Key remapping")}</h2>
              <small className="setting-note">
                {t(locale, "kb.ajzRemapHint")}
              </small>
            </div>
            <button
              type="button"
              className="om-btn is-primary"
              disabled={busy || state?.transport === "vendor"}
              onClick={applyKeymapAndMacros}
            >
              {t(locale, "kb.ajzApplyKeymap")}
            </button>
          </div>
          <div className="keyboard-fields">
            <div className="keyboard-field">
              <span>{displayText(locale, "Layer")}</span>
              <Segmented
                id="ajazz-layer"
                ariaLabel={displayText(locale, "Layer")}
                value={layer}
                options={[
                  { value: "normal", label: displayText(locale, "Normal") },
                  { value: "fn", label: "Fn" },
                ]}
                onChange={(v) => setLayer(v as "normal" | "fn")}
              />
            </div>

            <VisualKeyboard
              selectedKeyIndex={selectedKey?.keyIndex ?? null}
              onSelectKey={(k) => setSelectedKey(k)}
              badgeForKey={(k) => {
                const b = activeLayerMap[k.keyIndex];
                return b !== undefined && b.kind !== "default";
              }}
            />

            {selectedKey ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", paddingTop: "8px" }}>
                <strong>
                  {tp(locale, "kb.ajzSelectedKey", { name: selectedKey.name })}
                  {" · "}
                  {describeBinding(activeLayerMap[selectedKey.keyIndex], macros, locale)}
                </strong>
                {layer === "fn" && selectedKey.fnLocked ? (
                  <small className="setting-note">
                    {t(locale, "kb.ajzFnLocked")}
                  </small>
                ) : (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      className="om-btn"
                      onClick={() => setActiveBinding(selectedKey.keyIndex, { kind: "default" })}
                    >
                      {t(locale, "kb.ajzFactoryDefault")}
                    </button>
                    <OptionMenu
                      id="ajazz-bind-key"
                      ariaLabel={displayText(locale, "Key")}
                      value={String(activeLayerMap[selectedKey.keyIndex]?.kind === "key"
                        ? (activeLayerMap[selectedKey.keyIndex] as { kind: "key"; code: number }).code
                        : selectedKey.code)}
                      options={KEY_CHOICES.map((k) => ({ value: String(k.code), label: k.label }))}
                      onChange={(code) => {
                        const cur = activeLayerMap[selectedKey.keyIndex];
                        const mods = cur?.kind === "key" ? cur.mods : 0;
                        setActiveBinding(selectedKey.keyIndex, { kind: "key", mods, code: Number(code) });
                      }}
                    />
                    {([
                      [0x01, "Ctrl"],
                      [0x02, "Shift"],
                      [0x04, "Alt"],
                      [0x08, "Win"],
                    ] as const).map(([bit, label]) => {
                      const cur = activeLayerMap[selectedKey.keyIndex];
                      const active = cur?.kind === "key" && (cur.mods & bit) !== 0;
                      return (
                        <button
                          key={bit}
                          type="button"
                          className={`om-btn${active ? " is-primary" : ""}`}
                          onClick={() => {
                            const code = cur?.kind === "key" ? cur.code : selectedKey.code;
                            const mods = (cur?.kind === "key" ? cur.mods : 0) ^ bit;
                            setActiveBinding(selectedKey.keyIndex, { kind: "key", mods, code });
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                    <OptionMenu
                      id="ajazz-bind-media"
                      ariaLabel={displayText(locale, "Media")}
                      value={activeLayerMap[selectedKey.keyIndex]?.kind === "consumer"
                        ? String((activeLayerMap[selectedKey.keyIndex] as { kind: "consumer"; usage: number }).usage)
                        : ""}
                      options={[
                        { value: "", label: t(locale, "kb.ajzMediaPick") },
                        ...MEDIA_CHOICES.map((m) => ({ value: String(m.usage), label: displayText(locale, m.label) })),
                      ]}
                      onChange={(val) => {
                        if (val) setActiveBinding(selectedKey.keyIndex, { kind: "consumer", usage: Number(val) });
                      }}
                    />
                    {macros.length > 0 ? (
                      <OptionMenu
                        id="ajazz-bind-macro"
                        ariaLabel={displayText(locale, "Macro")}
                        value={activeLayerMap[selectedKey.keyIndex]?.kind === "macro"
                          ? String((activeLayerMap[selectedKey.keyIndex] as { kind: "macro"; macroId: number }).macroId)
                          : ""}
                        options={[
                          { value: "", label: t(locale, "kb.ajzAssignMacro") },
                          ...macros.map((m) => ({ value: String(m.id), label: m.name })),
                        ]}
                        onChange={(val) => {
                          if (!val) return;
                          const m = macros.find((entry) => entry.id === Number(val));
                          if (m) {
                            setActiveBinding(selectedKey.keyIndex, {
                              kind: "macro",
                              macroId: m.id,
                              mode: m.mode,
                              count: m.repeatCount,
                            });
                          }
                        }}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </article>
      ) : null}

      {tab === "macro" ? (
        <article className="setting-card keyboard-workspace-card is-wide">
          <div className="setting-heading">
            <div>
              <h2>{t(locale, "kb.ajzMacrosTitle")}</h2>
              <small className="setting-note">
                {t(locale, "kb.ajzMacrosHint")}
              </small>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="om-btn"
                onClick={() => {
                  const used = new Set(macros.map((m) => m.id));
                  let id = 0;
                  while (used.has(id)) id += 1;
                  const created: AjazzMacroDef = {
                    id,
                    name: `Macro ${id + 1}`,
                    mode: "once",
                    repeatCount: 1,
                    events: [],
                  };
                  setMacros((prev) => [...prev, created]);
                  setSelectedMacroId(id);
                }}
              >
                {t(locale, "kb.ajzNewMacro")}
              </button>
              <button
                type="button"
                className="om-btn is-primary"
                disabled={busy || state?.transport === "vendor" || macros.length === 0}
                onClick={applyKeymapAndMacros}
              >
                {t(locale, "kb.ajzUploadMacros")}
              </button>
            </div>
          </div>

          <div className="keyboard-fields">
            {macros.length > 0 ? (
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {macros.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`om-btn${selectedMacroId === m.id ? " is-primary" : ""}`}
                    onClick={() => setSelectedMacroId(m.id)}
                  >
                    {m.name} ({m.events.length})
                  </button>
                ))}
              </div>
            ) : (
              <small className="setting-note">{displayText(locale, "No macros yet.")}</small>
            )}

            {activeMacro ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", paddingTop: "8px" }}>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    value={activeMacro.name}
                    onChange={(e) => updateMacro(activeMacro.id, (m) => ({ ...m, name: e.currentTarget.value }))}
                    placeholder={displayText(locale, "Macro name")}
                    style={{ padding: "6px 10px", borderRadius: "6px" }}
                  />
                  <Segmented
                    id="ajazz-macro-mode"
                    ariaLabel={t(locale, "kb.ajzMacroMode")}
                    value={activeMacro.mode}
                    options={[
                      { value: "once", label: displayText(locale, "Once") },
                      { value: "repeat", label: displayText(locale, "Repeat") },
                      { value: "toggle", label: displayText(locale, "Toggle") },
                      { value: "hold", label: displayText(locale, "Hold") },
                    ]}
                    onChange={(mode) => updateMacro(activeMacro.id, (m) => ({ ...m, mode: mode as AjazzMacroMode }))}
                  />
                  {activeMacro.mode === "repeat" ? (
                    <input
                      type="number"
                      min={1}
                      max={253}
                      value={activeMacro.repeatCount}
                      onChange={(e) => updateMacro(activeMacro.id, (m) => ({ ...m, repeatCount: Math.max(1, Math.min(253, Number(e.currentTarget.value) || 1)) }))}
                      style={{ width: "70px", padding: "6px 8px", borderRadius: "6px" }}
                    />
                  ) : null}
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => {
                      const deletedId = activeMacro.id;
                      const removeDeleted = (prev: Record<number, AjazzKeyBinding>): Record<number, AjazzKeyBinding> => {
                        const out: Record<number, AjazzKeyBinding> = {};
                        for (const [k, b] of Object.entries(prev)) {
                          if (b.kind === "macro" && b.macroId === deletedId) continue;
                          out[Number(k)] = b;
                        }
                        return out;
                      };
                      setMacros((prev) => prev.filter((m) => m.id !== deletedId));
                      setKeymapNormal(removeDeleted);
                      setKeymapFn(removeDeleted);
                      setSelectedMacroId(null);
                    }}
                  >
                    {displayText(locale, "Delete")}
                  </button>
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    value={macroText}
                    onChange={(e) => setMacroText(e.currentTarget.value)}
                    placeholder={t(locale, "kb.ajzTypeText")}
                    style={{ padding: "6px 10px", borderRadius: "6px" }}
                  />
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => {
                      const evs = textToMacroEvents(macroText);
                      if (evs.length > 0) {
                        updateMacro(activeMacro.id, (m) => ({ ...m, events: [...m.events, ...evs] }));
                        setMacroText("");
                      }
                    }}
                  >
                    {t(locale, "kb.ajzAddText")}
                  </button>

                  <OptionMenu
                    id="ajazz-macro-tap-key"
                    ariaLabel={t(locale, "kb.ajzTapKey")}
                    value={String(macroTapCode)}
                    options={KEY_CHOICES.map((k) => ({ value: String(k.code), label: k.label }))}
                    onChange={(v) => setMacroTapCode(Number(v))}
                  />
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => updateMacro(activeMacro.id, (m) => ({
                      ...m,
                      events: [
                        ...m.events,
                        { kind: "keyDown", code: macroTapCode },
                        { kind: "delay", ms: 15 },
                        { kind: "keyUp", code: macroTapCode },
                        { kind: "delay", ms: 15 },
                      ],
                    }))}
                  >
                    {t(locale, "kb.ajzAddTap")}
                  </button>

                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={macroDelayMs}
                    onChange={(e) => setMacroDelayMs(Math.max(1, Number(e.currentTarget.value) || 15))}
                    style={{ width: "75px", padding: "6px 8px", borderRadius: "6px" }}
                  />
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => updateMacro(activeMacro.id, (m) => ({
                      ...m,
                      events: [...m.events, { kind: "delay", ms: macroDelayMs }],
                    }))}
                  >
                    {t(locale, "kb.ajzAddDelay")}
                  </button>
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => updateMacro(activeMacro.id, (m) => ({ ...m, events: [] }))}
                  >
                    {t(locale, "kb.ajzClearSteps")}
                  </button>
                </div>

                <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", fontSize: "12px", opacity: 0.85 }}>
                  {activeMacro.events.slice(0, 60).map((ev, i) => (
                    <span
                      key={i}
                      style={{ padding: "2px 6px", borderRadius: "4px", background: "rgba(255,255,255,0.08)" }}
                    >
                      {ev.kind === "delay"
                        ? `${ev.ms}ms`
                        : ev.kind === "keyDown"
                          ? `↓${KEY_CHOICES.find((k) => k.code === ev.code)?.label ?? ev.code.toString(16)}`
                          : ev.kind === "keyUp"
                            ? `↑${KEY_CHOICES.find((k) => k.code === ev.code)?.label ?? ev.code.toString(16)}`
                            : ev.kind}
                    </span>
                  ))}
                  {activeMacro.events.length > 60 ? <span>…+{activeMacro.events.length - 60}</span> : null}
                </div>
              </div>
            ) : null}
          </div>
        </article>
      ) : null}

      {tab === "advanced" ? (
        <>
          <article className="setting-card keyboard-workspace-card is-wide">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.ajzSystemPower")}</h2>
              </div>
            </div>
            <div className="keyboard-fields">
              <div className="keyboard-field">
                <span>{t(locale, "kb.ajzAutoSleep")}</span>
                <Segmented
                  id="ajazz-sleep-timer"
                  ariaLabel={t(locale, "kb.ajzAutoSleep")}
                  disabled={busy || state?.transport === "vendor"}
                  value={system.sleep}
                  options={AJAZZ_AK820_PRO_SLEEP_TIMERS.map((opt) => ({
                    value: opt.id,
                    label: displayText(locale, opt.name),
                  }))}
                  onChange={(sleep) => void updateSystem({ sleep })}
                />
              </div>

              <StepperSlider
                id="ajazz-response-level"
                label={t(locale, "kb.ajzResponseLevel")}
                disabled={busy || state?.transport === "vendor"}
                min={1}
                max={5}
                step={1}
                scale={["1", "", "5"]}
                formatValue={(v) => String(v)}
                value={system.response}
                onCommit={(response) => updateSystem({ response })}
              />

              {([
                ["blockWin", t(locale, "kb.ajzBlockWin")],
                ["blockAltF4", t(locale, "kb.ajzBlockAltF4")],
                ["blockAltTab", t(locale, "kb.ajzBlockAltTab")],
                ["fnToggle", t(locale, "kb.ajzFnToggle")],
              ] as const).map(([field, label]) => (
                <div key={field} className="keyboard-field">
                  <span>{label}</span>
                  <Segmented
                    id={`ajazz-sys-${field}`}
                    ariaLabel={label}
                    disabled={busy || state?.transport === "vendor"}
                    value={system[field] ? "on" : "off"}
                    options={[
                      { value: "off", label: t(locale, "common.off") },
                      { value: "on", label: t(locale, "common.on") },
                    ]}
                    onChange={(v) => void updateSystem({ [field]: v === "on" })}
                  />
                </div>
              ))}
            </div>
          </article>

          <article className="setting-card keyboard-workspace-card is-wide">
            <div className="setting-heading">
              <div>
                <h2>{t(locale, "kb.ajzScreenTitle")}</h2>
                <small className="setting-note">
                  {isLegacyWired
                    ? t(locale, "kb.ajzScreenHint")
                    : t(locale, "kb.ajzScreenWired")}
                </small>
              </div>
              <button
                type="button"
                className="om-btn"
                disabled={busy || state?.transport === "vendor"}
                onClick={() => void control.applyKeyboardCommand({ kind: "ajazzSyncClock" })}
              >
                {t(locale, "kb.ajzSyncClock")}
              </button>
            </div>

            <div className="keyboard-fields">
              <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
                <canvas
                  ref={previewCanvasRef}
                  width={AJAZZ_SCREEN_SIZE}
                  height={AJAZZ_SCREEN_SIZE}
                  style={{
                    width: "128px",
                    height: "128px",
                    background: "#000",
                    borderRadius: "8px",
                    border: "1px solid rgba(255,255,255,0.2)",
                  }}
                />
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={busy || !isLegacyWired}
                    onChange={(e) => setScreenFile(e.currentTarget.files?.[0] ?? null)}
                  />
                  <Segmented
                    id="ajazz-screen-fit"
                    ariaLabel={t(locale, "kb.ajzFitMode")}
                    value={screenFit}
                    options={[
                      { value: "crop", label: t(locale, "kb.ajzCrop") },
                      { value: "pad", label: t(locale, "kb.ajzPad") },
                      { value: "stretch", label: t(locale, "kb.ajzStretch") },
                    ]}
                    onChange={(v) => setScreenFit(v as "crop" | "pad" | "stretch")}
                  />
                  <button
                    type="button"
                    className="om-btn is-primary"
                    disabled={busy || !isLegacyWired || !screenFrames}
                    onClick={() => void handleUploadScreen()}
                  >
                    {t(locale, "kb.ajzScreenUpload")}{screenFrames ? ` (${screenFrames.length})` : ""}
                  </button>
                  {screenNote ? <small className="setting-note">{screenNote}</small> : null}
                </div>
              </div>
            </div>
          </article>
        </>
      ) : null}
    </section>
  );
}
