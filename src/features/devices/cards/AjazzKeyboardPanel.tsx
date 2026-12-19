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
import { displayText, t } from "../../../i18n/index";
import { ColorPicker } from "../../../shared/ColorPicker";
import { OptionMenu, Segmented, StepperSlider } from "../../../shared/ui";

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
  { usage: 0xcd, label: "Play / Pause" },
  { usage: 0xb5, label: "Next Track" },
  { usage: 0xb6, label: "Previous Track" },
  { usage: 0xb7, label: "Stop" },
  { usage: 0xe2, label: "Mute" },
  { usage: 0xe9, label: "Volume +" },
  { usage: 0xea, label: "Volume -" },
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

function describeBinding(binding: AjazzKeyBinding | undefined, macros: readonly AjazzMacroDef[], isRu: boolean): string {
  if (!binding || binding.kind === "default") return isRu ? "По умолчанию" : "Factory default";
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
    return MEDIA_CHOICES.find((m) => m.usage === binding.usage)?.label ?? `Media 0x${binding.usage.toString(16)}`;
  }
  if (binding.kind === "mouse") {
    return binding.button === 1 ? "Mouse Left" : binding.button === 2 ? "Mouse Right" : "Mouse Middle";
  }
  const m = macros.find((entry) => entry.id === binding.macroId);
  return `Macro: ${m?.name ?? `#${binding.macroId + 1}`}`;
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
  locale: string;
}): ReactNode {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const isRu = locale === "ru";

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
        <h2 id="ajazz-battery-title">{t(locale as Parameters<typeof t>[0], "ov.historyTitle")}</h2>
        <span className="om-meta">{t(locale as Parameters<typeof t>[0], "ov.historyMeta")}</span>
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
              aria-label={t(locale as Parameters<typeof t>[0], "ov.historyTitle")}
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
              ? t(locale as Parameters<typeof t>[0], "ov.historyEmpty")
              : (isRu ? "Подключено по USB-кабелю" : "Connected over USB cable")}
          </strong>
          <p>
            {isWireless
              ? t(locale as Parameters<typeof t>[0], "ov.historyEmptyBody")
              : (isRu
                ? "Уровень заряда и график батареи записываются автоматически при работе через 2.4 ГГц ресивер."
                : "Battery level and history are recorded automatically when connected over the 2.4 GHz receiver.")}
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
  const isRu = locale === "ru";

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
    setScreenNote(isRu ? "Ищу интерфейс экрана 0xFF68…" : "Finding 0xFF68 screen interface…");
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
        setScreenNote(isRu
          ? "Интерфейс экрана (0xFF68, 4096 байт) не выбран."
          : "Screen interface (0xFF68, 4096-byte) was not selected.");
        return;
      }
      setScreenNote(isRu ? `Загружаю ${screenFrames.length} кадр(ов) на экран…` : `Uploading ${screenFrames.length} frame(s) to TFT screen…`);
      const ok = await control.runKeyboardCommand({ kind: "ajazzUploadScreen", frames: screenFrames, screenDevice }, session);
      if (ok) {
        setScreenNote(isRu ? "Готово! Изображение загружено на экран." : "Done! Uploaded to the TFT screen.");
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
                  {isRu
                    ? "RGB-подсветка (включая поклавишную), ремап клавиш, макросы, 1.14\" TFT-экран, часы и питание."
                    : "RGB lighting (including per-key), key remapping, macros, 1.14\" TFT screen, clock sync, and power."}
                </small>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy || state?.transport === "vendor"}
                  onClick={() => void control.applyKeyboardCommand({ kind: "ajazzSyncClock" })}
                >
                  {isRu ? "Синхр. часы" : "Sync clock"}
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
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{isRu ? "Подсветка" : "Lighting"}</div>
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
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{isRu ? "Таймер сна" : "Auto-sleep"}</div>
                <div style={{ fontSize: "15px", fontWeight: 600, marginTop: "4px" }}>
                  {AJAZZ_AK820_PRO_SLEEP_TIMERS.find((s) => s.id === (system?.sleep ?? state?.sleepTimer ?? 2))?.name ?? "5 min"}
                </div>
                <div style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>
                  {isRu ? `Отклик: ${system?.response ?? 2}/5` : `Response: ${system?.response ?? 2}/5`}
                </div>
              </div>

              <div style={{ padding: "12px", borderRadius: "10px", background: "var(--well, rgba(255,255,255,0.04))", border: "1px solid var(--border, rgba(255,255,255,0.08))" }}>
                <div style={{ fontSize: "11px", opacity: 0.7 }}>{isRu ? "Раскладка и макросы" : "Keymap & Macros"}</div>
                <div style={{ fontSize: "15px", fontWeight: 600, marginTop: "4px" }}>
                  {`${Object.values(keymapNormal).filter((b) => b.kind !== "default").length + Object.values(keymapFn).filter((b) => b.kind !== "default").length} / ${macros.length}`}
                </div>
                <div style={{ fontSize: "11px", opacity: 0.65, marginTop: "2px" }}>
                  {isRu ? "клавиш / макросов" : "remaps / macros"}
                </div>
              </div>
            </div>
          </article>

          <AjazzBatteryHistory
            deviceName="AJAZZ AK820 Pro"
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
                  {isRu
                    ? "21 режим подсветки. Прошивка AK820 Pro не читает текущее состояние обратно — показаны последние применённые настройки."
                    : "21 lighting modes. AK820 Pro firmware is write-only for lighting; values reflect the last settings applied here."}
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
                      <span>{isRu ? "Цветной режим" : "Colour mode"}</span>
                      <Segmented
                        id="ajazz-led-rainbow"
                        ariaLabel={isRu ? "Цветной режим" : "Colour mode"}
                        disabled={busy}
                        value={lighting.rainbow ? "rainbow" : "custom"}
                        options={[
                          { value: "rainbow", label: isRu ? "Радуга" : "Rainbow" },
                          { value: "custom", label: isRu ? "Свой цвет" : "Custom" },
                        ]}
                        onChange={(next) => void updateLighting({ rainbow: next === "rainbow" })}
                      />
                    </div>

                    {!lighting.rainbow ? (
                      <div className="keyboard-field">
                        <span>{isRu ? "Цвет" : "Color"}</span>
                        <ColorPicker
                          id="ajazz-led-color"
                          ariaLabel={isRu ? "Цвет" : "Color"}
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
                      <span>{isRu ? "Направление" : "Direction"}</span>
                      <Segmented
                        id="ajazz-led-direction"
                        ariaLabel={isRu ? "Направление" : "Direction"}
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
                <h2>{isRu ? "Поклавишная RGB-подсветка (Custom)" : "Per-Key RGB (Custom)"}</h2>
                <small className="setting-note">
                  {isLegacyWired
                    ? (isRu
                      ? "Выбери цвет кисти, кликай по клавишам ниже и нажми «Применить поклавишную RGB»."
                      : "Pick a brush colour, click keys below to paint them, then click Apply Per-Key RGB.")
                    : (isRu
                      ? "Поклавишная RGB доступна только по USB-кабелю (прошивка 2.4 ГГц не поддерживает загрузку таблицы цветов)."
                      : "Per-key RGB is only supported over wired USB (the 2.4 GHz dongle does not support color-table uploads).")}
                </small>
              </div>
            </div>
            <div className="keyboard-fields">
              <div className="keyboard-field">
                <span>{isRu ? "Цвет кисти" : "Brush color"}</span>
                <ColorPicker
                  id="ajazz-perkey-brush"
                  ariaLabel={isRu ? "Цвет кисти" : "Brush color"}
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
                  {isRu ? "Залить все" : "Fill all"}
                </button>
                <button
                  type="button"
                  className="om-btn"
                  disabled={busy || !isLegacyWired}
                  onClick={() => setPerKeyDraft({})}
                >
                  {isRu ? "Очистить" : "Clear all"}
                </button>
                <button
                  type="button"
                  className="om-btn is-primary"
                  disabled={busy || !isLegacyWired}
                  onClick={() => void control.applyKeyboardCommand({ kind: "ajazzPerKeyColors", colors: perKeyDraft })}
                >
                  {isRu ? "Применить поклавишную RGB" : "Apply Per-Key RGB"}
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
              <h2>{isRu ? "Переназначение клавиш" : "Key Remapping"}</h2>
              <small className="setting-note">
                {isRu
                  ? "Выбери слой и клавишу, задай действие и нажми «Записать раскладку». Работает по USB и 2.4 ГГц."
                  : "Pick a layer and key, assign an action, then click Apply Keymap. Works over USB and 2.4 GHz."}
              </small>
            </div>
            <button
              type="button"
              className="om-btn is-primary"
              disabled={busy || state?.transport === "vendor"}
              onClick={applyKeymapAndMacros}
            >
              {isRu ? "Записать раскладку" : "Apply Keymap"}
            </button>
          </div>
          <div className="keyboard-fields">
            <div className="keyboard-field">
              <span>{isRu ? "Слой" : "Layer"}</span>
              <Segmented
                id="ajazz-layer"
                ariaLabel={isRu ? "Слой" : "Layer"}
                value={layer}
                options={[
                  { value: "normal", label: isRu ? "Основной (Normal)" : "Normal" },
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
                  {isRu ? `Клавиша: ${selectedKey.name}` : `Selected key: ${selectedKey.name}`}
                  {" — "}
                  {describeBinding(activeLayerMap[selectedKey.keyIndex], macros, isRu)}
                </strong>
                {layer === "fn" && selectedKey.fnLocked ? (
                  <small className="setting-note">
                    {isRu ? "Эта клавиша заблокирована прошивкой на Fn-слое." : "This key is locked by firmware on the Fn layer."}
                  </small>
                ) : (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      className="om-btn"
                      onClick={() => setActiveBinding(selectedKey.keyIndex, { kind: "default" })}
                    >
                      {isRu ? "По умолчанию" : "Factory default"}
                    </button>
                    <OptionMenu
                      id="ajazz-bind-key"
                      ariaLabel="Key"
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
                      ariaLabel="Media"
                      value={activeLayerMap[selectedKey.keyIndex]?.kind === "consumer"
                        ? String((activeLayerMap[selectedKey.keyIndex] as { kind: "consumer"; usage: number }).usage)
                        : ""}
                      options={[
                        { value: "", label: isRu ? "Медиа…" : "Media…" },
                        ...MEDIA_CHOICES.map((m) => ({ value: String(m.usage), label: m.label })),
                      ]}
                      onChange={(val) => {
                        if (val) setActiveBinding(selectedKey.keyIndex, { kind: "consumer", usage: Number(val) });
                      }}
                    />
                    {macros.length > 0 ? (
                      <OptionMenu
                        id="ajazz-bind-macro"
                        ariaLabel="Macro"
                        value={activeLayerMap[selectedKey.keyIndex]?.kind === "macro"
                          ? String((activeLayerMap[selectedKey.keyIndex] as { kind: "macro"; macroId: number }).macroId)
                          : ""}
                        options={[
                          { value: "", label: isRu ? "Назначить макрос…" : "Assign macro…" },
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
              <h2>{isRu ? "Встроенные макросы" : "Onboard Macros"}</h2>
              <small className="setting-note">
                {isRu
                  ? "Создай макросы здесь, назначь их на клавишу во вкладке «Кнопки» и загрузи в память клавиатуры."
                  : "Create macros here, bind them to a key in the Buttons tab, and upload to onboard memory."}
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
                {isRu ? "+ Новый макрос" : "+ New macro"}
              </button>
              <button
                type="button"
                className="om-btn is-primary"
                disabled={busy || state?.transport === "vendor" || macros.length === 0}
                onClick={applyKeymapAndMacros}
              >
                {isRu ? "Загрузить макросы" : "Upload Macros"}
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
              <small className="setting-note">{isRu ? "Пока нет ни одного макроса." : "No macros yet."}</small>
            )}

            {activeMacro ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", paddingTop: "8px" }}>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    value={activeMacro.name}
                    onChange={(e) => updateMacro(activeMacro.id, (m) => ({ ...m, name: e.currentTarget.value }))}
                    placeholder="Macro name"
                    style={{ padding: "6px 10px", borderRadius: "6px" }}
                  />
                  <Segmented
                    id="ajazz-macro-mode"
                    ariaLabel="Macro mode"
                    value={activeMacro.mode}
                    options={[
                      { value: "once", label: isRu ? "1 раз" : "Once" },
                      { value: "repeat", label: isRu ? "N раз" : "Repeat" },
                      { value: "toggle", label: isRu ? "Переключатель" : "Toggle" },
                      { value: "hold", label: isRu ? "Пока нажата" : "Hold" },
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
                    {isRu ? "Удалить" : "Delete"}
                  </button>
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    type="text"
                    value={macroText}
                    onChange={(e) => setMacroText(e.currentTarget.value)}
                    placeholder={isRu ? "Текст (ASCII)…" : "Type ASCII text…"}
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
                    {isRu ? "+ Текст" : "+ Add text"}
                  </button>

                  <OptionMenu
                    id="ajazz-macro-tap-key"
                    ariaLabel="Tap key"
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
                    {isRu ? "+ Нажатие" : "+ Key tap"}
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
                    {isRu ? "+ Пауза (мс)" : "+ Delay (ms)"}
                  </button>
                  <button
                    type="button"
                    className="om-btn"
                    onClick={() => updateMacro(activeMacro.id, (m) => ({ ...m, events: [] }))}
                  >
                    {isRu ? "Очистить шаги" : "Clear steps"}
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
                <h2>{isRu ? "Система и питание" : "System & Power"}</h2>
              </div>
            </div>
            <div className="keyboard-fields">
              <div className="keyboard-field">
                <span>{isRu ? "Таймер сна" : "Auto-sleep"}</span>
                <Segmented
                  id="ajazz-sleep-timer"
                  ariaLabel={isRu ? "Таймер сна" : "Auto-sleep"}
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
                label={isRu ? "Отклик / Debounce (1 — быстрый, 5 — плавный)" : "Key response / Debounce (1 fast – 5 slow)"}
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
                ["blockWin", isRu ? "Блокировать Win" : "Block Win key"],
                ["blockAltF4", isRu ? "Блокировать Alt+F4" : "Block Alt+F4"],
                ["blockAltTab", isRu ? "Блокировать Alt+Tab" : "Block Alt+Tab"],
                ["fnToggle", isRu ? "Fn как переключатель" : "Fn layer toggle"],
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
                <h2>{isRu ? "1.14\" TFT-экран (128×128)" : "1.14\" TFT Screen (128×128)"}</h2>
                <small className="setting-note">
                  {isLegacyWired
                    ? (isRu
                      ? "Загрузка статичных картинок (PNG/JPG/WebP) и анимированных GIF на встроенный экран (только по USB)."
                      : "Upload still images (PNG/JPG/WebP) or animated GIFs to the built-in TFT screen (USB cable only).")
                    : (isRu
                      ? "Загрузка картинок/GIF на экран поддерживается только по USB-кабелю."
                      : "Screen image/GIF upload is only supported over wired USB.")}
                </small>
              </div>
              <button
                type="button"
                className="om-btn"
                disabled={busy || state?.transport === "vendor"}
                onClick={() => void control.applyKeyboardCommand({ kind: "ajazzSyncClock" })}
              >
                {isRu ? "Синхронизировать часы" : "Sync clock"}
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
                    ariaLabel="Fit mode"
                    value={screenFit}
                    options={[
                      { value: "crop", label: isRu ? "Обрезать" : "Crop" },
                      { value: "pad", label: isRu ? "Вписать" : "Pad" },
                      { value: "stretch", label: isRu ? "Растянуть" : "Stretch" },
                    ]}
                    onChange={(v) => setScreenFit(v as "crop" | "pad" | "stretch")}
                  />
                  <button
                    type="button"
                    className="om-btn is-primary"
                    disabled={busy || !isLegacyWired || !screenFrames}
                    onClick={() => void handleUploadScreen()}
                  >
                    {isRu
                      ? `Загрузить на экран${screenFrames ? ` (${screenFrames.length} кадр.)` : ""}`
                      : `Upload to TFT Screen${screenFrames ? ` (${screenFrames.length} frames)` : ""}`}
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
