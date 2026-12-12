import { useEffect, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import {
  WLMOUSE_BEAST_X_V2_SCREEN,
  wlmouseDetectImageFormat,
  type WLMouseBhopDirection,
  type WLMouseDongleDefaultScreen,
  type WLMouseDongleImage,
  type WLMouseDynamicDpi,
  type WLMouseLodMode,
  type WLMouseMacro,
  type WLMouseMacroEvent,
  type WLMouseMacroMouseButton,
} from "@openmouse/protocol/wlmouse";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { keyNameForUsage } from "../../../device/redragon-macros";
import {
  wlmouseCoverCrop,
  wlmouseEditMacroStep,
  wlmouseGifSize,
  wlmouseMacroPartner,
  wlmouseMoveStep,
  wlmouseRemoveMacroStep,
} from "../../../device/wlmouse";
import { t, tp, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { hidKeyUsage, isModifierCode } from "../../../shared/hid-keys";
import { OptionMenu, Segmented, StepperSlider, SwitchRow } from "../../../shared/ui";

export function WLMouseSensorCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const wl = snapshot.status?.wlmouse;
  if (!wl || (wl.lodMode == null && wl.bhopWheel == null && wl.sensorPosition == null)) return null;
  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy;
  const staged = snapshot.pending.keys.some((key) =>
    key === "wlmouse-lod-mode" || key === "wlmouse-bhop-wheel" || key === "wlmouse-sensor-position");

  return (
    <article
      id="wlmouse-sensor-extras"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="wlmouse-lod-mode wlmouse-bhop-wheel wlmouse-sensor-position"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "wl.sensorExtras")}</h2></div></div>

      {wl.lodMode != null ? (
        <div className="field-label spaced">
          <span>{t(locale, "wl.lodMode")}</span>
          <Segmented
            ariaLabel={t(locale, "wl.lodMode")}
            options={[
              { value: "standard", label: t(locale, "wl.lodStandard") },
              { value: "precise", label: t(locale, "wl.lodPrecise") },
            ]}
            value={wl.lodMode}
            disabled={busy}
            onChange={(mode) => control.applyWLMouseLodMode(mode as WLMouseLodMode)}
          />
        </div>
      ) : null}

      {wl.sensorPosition != null ? (
        <div className="field-label spaced">
          <span>{t(locale, "wl.sensorPos")}</span>
          <StepperSlider
            id="wlmouse-sensor-pos-x"
            label={t(locale, "wl.sensorPosX")}
            value={wl.sensorPosition.x}
            min={-5}
            max={5}
            step={1}
            scale={["-5", "0", "+5"]}
            formatValue={(v) => String(v)}
            disabled={busy}
            pendingKey="wlmouse-sensor-position"
            onCommit={(x) => control.applyWLMouseSensorPosition({ x, y: wl.sensorPosition!.y })}
          />
          <StepperSlider
            id="wlmouse-sensor-pos-y"
            label={t(locale, "wl.sensorPosY")}
            value={wl.sensorPosition.y}
            min={-5}
            max={5}
            step={1}
            scale={["-5", "0", "+5"]}
            formatValue={(v) => String(v)}
            disabled={busy}
            pendingKey="wlmouse-sensor-position"
            onCommit={(y) => control.applyWLMouseSensorPosition({ x: wl.sensorPosition!.x, y })}
          />
          <button
            type="button"
            className="om-btn"
            disabled={busy || (wl.sensorPosition.x === 0 && wl.sensorPosition.y === 0)}
            onClick={() => control.applyWLMouseSensorPosition({ x: 0, y: 0 })}
          >
            {t(locale, "wl.restore")}
          </button>
        </div>
      ) : null}

      {wl.bhopWheel != null ? (
        <div className="field-label spaced">
          <SwitchRow
            id="wlmouse-bhop-toggle"
            label={t(locale, "wl.bhopWheel")}
            value={wl.bhopWheel.enabled}
            disabled={busy}
            onChange={(enabled) => control.applyWLMouseBhopWheel({ ...wl.bhopWheel!, enabled })}
          />
          {wl.bhopWheel.enabled ? (
            <>
              <OptionMenu
                id="wlmouse-bhop-dir"
                ariaLabel={t(locale, "wl.bhopDirection")}
                options={[
                  { value: "both", label: t(locale, "wl.bhopBoth") },
                  { value: "up", label: t(locale, "wl.bhopUp") },
                  { value: "down", label: t(locale, "wl.bhopDown") },
                ]}
                value={wl.bhopWheel.direction}
                disabled={busy}
                onChange={(direction) => control.applyWLMouseBhopWheel({
                  ...wl.bhopWheel!,
                  direction: direction as WLMouseBhopDirection,
                })}
              />
              <StepperSlider
                id="wlmouse-bhop-window"
                label={t(locale, "wl.bhopWindow")}
                value={wl.bhopWheel.windowMs}
                min={0}
                max={750}
                step={10}
                scale={["0 ms", "375 ms", "750 ms"]}
                formatValue={(shown) => `${shown} ms`}
                disabled={busy}
                pendingKey="wlmouse-bhop-wheel"
                onCommit={(windowMs) => control.applyWLMouseBhopWheel({ ...wl.bhopWheel!, windowMs })}
              />
            </>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function WLMouseDynamicDpiCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const config = snapshot.status?.wlmouse?.dynamicDpi;
  const [draft, setDraft] = useState<WLMouseDynamicDpi | null>(config ? structuredClone(config) : null);
  const signature = JSON.stringify(config);
  useEffect(() => {
    setDraft(config ? structuredClone(config) : null);
  }, [signature]);
  if (!draft || !config) return null;

  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy;
  const valid = draft.points.length > 0 && draft.points.every((point, index) =>
    Number.isInteger(point.speed) && point.speed >= 0 && point.speed <= 250
    && Number.isFinite(point.ratio) && point.ratio >= 0.1 && point.ratio <= 8
    && (index === 0 || point.speed > draft.points[index - 1]!.speed));

  return (
    <article className="setting-card keychron-dynamic-card">
      <div className="setting-heading"><div><h2>{t(locale, "perf.dynSens")}</h2></div></div>
      <SwitchRow
        label={t(locale, "perf.dynSens")}
        value={draft.enabled}
        disabled={busy}
        onChange={(enabled) => setDraft({ ...draft, enabled })}
      />
      <div className="keychron-dynamic-layout">
        <div className="magnetic-travel">
          <svg viewBox="0 0 600 180" role="img" aria-label={t(locale, "perf.dynSensCurve")}>
            {[0, 2, 4, 6, 8].map((ratio) => (
              <g key={ratio}>
                <line className="magnetic-travel-gridline" x1="32" x2="598" y1={160 - ratio / 8 * 150} y2={160 - ratio / 8 * 150} />
                <text x="0" y={164 - ratio / 8 * 150}>{ratio}</text>
              </g>
            ))}
            <polyline
              className="magnetic-travel-line"
              points={draft.points.map((p) => `${32 + p.speed / 250 * 566},${160 - p.ratio / 8 * 150}`).join(" ")}
            />
          </svg>
        </div>
        <table className="keychron-curve-table">
          <thead>
            <tr>
              <th>{t(locale, "perf.dynSensSpeed")}</th>
              <th>{t(locale, "wl.dynDpiRatio")}</th>
            </tr>
          </thead>
          <tbody>
            {draft.points.map((point, index) => (
              <tr key={index}>
                <td>
                  <input
                    type="number"
                    aria-label={`${t(locale, "perf.dynSensSpeed")} ${index + 1}`}
                    min={0}
                    max={250}
                    step={1}
                    value={point.speed}
                    disabled={busy}
                    onChange={(event) => {
                      const speed = Number(event.currentTarget.value);
                      setDraft({
                        ...draft,
                        points: draft.points.map((p, i) => (i === index ? { ...p, speed } : p)),
                      });
                    }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    aria-label={`${t(locale, "wl.dynDpiRatio")} ${index + 1}`}
                    min={0.1}
                    max={8}
                    step={0.1}
                    value={point.ratio}
                    disabled={busy}
                    onChange={(event) => {
                      const ratio = Number(event.currentTarget.value);
                      setDraft({
                        ...draft,
                        points: draft.points.map((p, i) => (i === index ? { ...p, ratio } : p)),
                      });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="om-btn"
        disabled={!valid || busy}
        onClick={() => control.applyWLMouseDynamicDpi(draft)}
      >
        {t(locale, "common.apply")}
      </button>
    </article>
  );
}

async function prepareDongleImage(file: File, locale: InterfaceLocale): Promise<WLMouseDongleImage> {
  const { width, height } = WLMOUSE_BEAST_X_V2_SCREEN;
  const data = new Uint8Array(await file.arrayBuffer());
  const format = wlmouseDetectImageFormat(data, file.type);
  if (format === "gif") {
    const size = wlmouseGifSize(data);
    if (size?.width !== width || size.height !== height) {
      throw new Error(tp(locale, "wl.gifSize", { name: file.name, width, height }));
    }
    return { width, height, format, data };
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(tp(locale, "wl.imageUnreadable", { name: file.name }));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const crop = wlmouseCoverCrop(bitmap.width, bitmap.height, width, height);
  canvas.getContext("2d")?.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
  bitmap.close();
  const type = format === "jpeg" ? "image/jpeg" : "image/png";
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) throw new Error(tp(locale, "wl.imageUnreadable", { name: file.name }));
  return { width, height, format: format === "jpeg" ? "jpeg" : "png", data: new Uint8Array(await blob.arrayBuffer()) };
}

export function WLMouseDongleScreenCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const screen = snapshot.status?.wlmouse?.dongleScreen;
  const [transferBusy, setTransferBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  if (!screen) return null;

  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy || transferBusy;
  const staged = snapshot.pending.keys.some((key) => key.startsWith("wlmouse-dongle-"));

  async function handleFiles(fileList: FileList | null): Promise<void> {
    if (!fileList || fileList.length === 0) return;
    setTransferError(null);
    if (fileList.length > WLMOUSE_BEAST_X_V2_SCREEN.maxSlots) {
      setTransferError(tp(locale, "wl.uploadTooMany", { n: WLMOUSE_BEAST_X_V2_SCREEN.maxSlots }));
      return;
    }
    setTransferBusy(true);
    try {
      const images = await Promise.all(Array.from(fileList, (file) => prepareDongleImage(file, locale)));
      setProgress(0);
      await control.uploadWLMouseDongleImages(images, setProgress);
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : String(error));
    } finally {
      setProgress(null);
      setTransferBusy(false);
    }
  }

  async function handleDelete(): Promise<void> {
    setTransferBusy(true);
    setTransferError(null);
    try {
      await control.deleteWLMouseDongleImages();
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  }

  return (
    <article
      id="wlmouse-dongle-screen"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="wlmouse-dongle-screen-enabled wlmouse-dongle-default-screen wlmouse-dongle-double-tap"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "wl.dongleScreen")}</h2></div></div>

      <SwitchRow
        id="wlmouse-dongle-screen-effect"
        label={t(locale, "wl.screenEffect")}
        value={screen.enabled}
        disabled={busy}
        onChange={(enabled) => control.applyWLMouseDongleScreenEnabled(enabled)}
      />

      <div className="field-label spaced">
        <span>{t(locale, "wl.defaultScreen")}</span>
        <OptionMenu
          id="wlmouse-dongle-default-screen"
          ariaLabel={t(locale, "wl.defaultScreen")}
          options={[
            { value: "mouse-stats", label: t(locale, "wl.screenMouseStats") },
            { value: "usb-monitor", label: t(locale, "wl.screenUsbMonitor") },
            { value: "media", label: t(locale, "wl.screenMedia") },
          ]}
          value={screen.defaultScreen}
          disabled={busy}
          onChange={(value) => control.applyWLMouseDongleDefaultScreen(value as WLMouseDongleDefaultScreen)}
        />
      </div>

      <SwitchRow
        id="wlmouse-dongle-double-tap"
        label={t(locale, "wl.doubleTap")}
        value={screen.doubleTapEnabled}
        disabled={busy}
        onChange={(enabled) => control.applyWLMouseDongleDoubleTap(enabled)}
      />
      <small className="setting-note">{t(locale, "wl.doubleTapNote")}</small>

      <div className="field-label spaced">
        <label className="om-btn">
          {t(locale, "wl.uploadImages")}
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            disabled={busy}
            onChange={(event) => {
              void handleFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <small className="setting-note">
          {tp(locale, "wl.uploadNote", {
            n: WLMOUSE_BEAST_X_V2_SCREEN.maxSlots,
            width: WLMOUSE_BEAST_X_V2_SCREEN.width,
            height: WLMOUSE_BEAST_X_V2_SCREEN.height,
          })}
        </small>
        {progress !== null ? (
          <>
            <progress max={1} value={progress} aria-label={t(locale, "wl.uploadImages")} />
            <small className="setting-note">{tp(locale, "wl.uploadProgress", { n: Math.round(progress * 100) })}</small>
          </>
        ) : null}
        <button
          type="button"
          className="om-btn is-danger"
          disabled={busy}
          onClick={() => void handleDelete()}
        >
          {t(locale, "wl.deleteImages")}
        </button>
        {transferError ? <small className="setting-note">{transferError}</small> : null}
      </div>
    </article>
  );
}

const WL_MACRO_BUTTONS: readonly WLMouseMacroMouseButton[] = ["Left", "Right", "Middle", "Back", "Forward"];
const WL_BUTTON_LABEL: Record<WLMouseMacroMouseButton, I18nKey> = {
  Left: "wl.btnLeft",
  Right: "wl.btnRight",
  Middle: "wl.btnMiddle",
  Back: "wl.btnBack",
  Forward: "wl.btnForward",
};
const WL_STEP_LABEL: Record<WLMouseMacroEvent["type"], I18nKey> = {
  keyDown: "wl.stepKeyDown",
  keyUp: "wl.stepKeyUp",
  mouseDown: "wl.stepMouseDown",
  mouseUp: "wl.stepMouseUp",
  scroll: "wl.stepScroll",
  delay: "wl.stepDelay",
};

export function WLMouseMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const macroSlots = snapshot.status?.wlmouse?.macroSlots ?? 0;
  const [slot, setSlot] = useState(1);
  const [macros, setMacros] = useState<Array<WLMouseMacro | null> | null>(null);
  const [name, setName] = useState("Macro1");
  const [events, setEvents] = useState<WLMouseMacroEvent[]>([]);
  const [capturing, setCapturing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (capturing === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setCapturing(null);
        return;
      }
      const keyCode = isModifierCode(event.code) ? null : hidKeyUsage(event.code);
      if (keyCode === null) return;
      setEvents((current) => {
        const step = current[capturing];
        return step && (step.type === "keyDown" || step.type === "keyUp")
          ? wlmouseEditMacroStep(current, capturing, { type: step.type, keyCode })
          : current;
      });
      setCapturing(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturing]);

  if (macroSlots < 1) return null;
  const locale = snapshot.preferences.locale;
  const disabled = busy || snapshot.settingInProgress || snapshot.settingsPending;
  const stored = macros?.[slot - 1] ?? null;

  function selectSlot(nextSlot: number, source: Array<WLMouseMacro | null> | null = macros): void {
    setSlot(nextSlot);
    setCapturing(null);
    const existing = source?.[nextSlot - 1];
    setName(existing?.name ?? `Macro${nextSlot}`);
    setEvents(existing ? [...existing.events] : []);
  }

  function updateStep(index: number, next: WLMouseMacroEvent): void {
    setEvents(wlmouseEditMacroStep(events, index, next));
  }

  async function run(work: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const handleLoad = () => run(async () => {
    const loaded = await control.loadWLMouseMacros();
    setMacros(loaded);
    selectSlot(slot, loaded);
  });

  const handleSave = () => run(async () => {
    if (!macros) return;
    if (stored && !window.confirm(tp(locale, "wl.macroOverwrite", { n: slot }))) return;
    await control.saveWLMouseMacro(slot, name, events);
    const next = [...macros];
    next[slot - 1] = { slot, name, events: [...events] };
    setMacros(next);
  });

  const handleDelete = () => run(async () => {
    if (!macros || !stored) return;
    if (!window.confirm(tp(locale, "wl.macroDeleteConfirm", { n: slot }))) return;
    await control.deleteWLMouseMacro(slot);
    const next = [...macros];
    next[slot - 1] = null;
    setMacros(next);
    setEvents([]);
    setName(`Macro${slot}`);
  });

  return (
    <article id="wlmouse-macros" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "wl.macrosTitle")}</h2></div></div>
      <div className="field-label spaced">
        <button type="button" className="om-btn" disabled={disabled} onClick={() => void handleLoad()}>
          {t(locale, "wl.loadMacros")}
        </button>
      </div>
      {macros === null ? <small className="setting-note">{t(locale, "wl.macroLoadFirst")}</small> : null}
      <div className="field-label spaced">
        <span>{t(locale, "wl.macroSlot")}</span>
        <Segmented
          ariaLabel={t(locale, "wl.macroSlot")}
          options={Array.from({ length: macroSlots }, (_, index) => ({
            value: index + 1,
            label: `${index + 1}`,
          }))}
          value={slot}
          disabled={disabled}
          onChange={(next) => selectSlot(Number(next))}
        />
      </div>
      <label className="field-label spaced">
        <span>{t(locale, "wl.macroName")}</span>
        <input
          type="text"
          value={name}
          disabled={disabled}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </label>
      <div className="field-label spaced">
        <button
          type="button"
          className="om-btn"
          disabled={disabled}
          onClick={() => setEvents([...events, { type: "keyDown", keyCode: 0x04 }, { type: "delay", ms: 50 }, { type: "keyUp", keyCode: 0x04 }])}
        >
          {t(locale, "wl.macroAddKey")}
        </button>
        <button
          type="button"
          className="om-btn"
          disabled={disabled}
          onClick={() => setEvents([...events, { type: "mouseDown", button: "Left" }, { type: "delay", ms: 50 }, { type: "mouseUp", button: "Left" }])}
        >
          {t(locale, "wl.macroAddClick")}
        </button>
        <button
          type="button"
          className="om-btn"
          disabled={disabled}
          onClick={() => setEvents([...events, { type: "delay", ms: 50 }])}
        >
          {t(locale, "wl.macroAddDelay")}
        </button>
      </div>
      {events.length === 0 ? (
        <small className="setting-note">{t(locale, "wl.macroEmpty")}</small>
      ) : (
        <div className="macro-steps">
          {events.map((step, index) => (
            <div className="macro-step" key={`${slot}-${index}`}>
              <span className="macro-step-index">{index + 1}</span>
              <span>{t(locale, WL_STEP_LABEL[step.type])}</span>
              {step.type === "keyDown" || step.type === "keyUp" ? (
                <button
                  type="button"
                  className="om-btn"
                  disabled={disabled}
                  aria-label={t(locale, "wl.macroKey")}
                  onClick={() => setCapturing(capturing === index ? null : index)}
                >
                  {capturing === index ? t(locale, "adv.pressKey") : keyNameForUsage(step.keyCode)}
                </button>
              ) : null}
              {step.type === "mouseDown" || step.type === "mouseUp" ? (
                <select
                  aria-label={t(locale, "wl.macroButton")}
                  value={step.button}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    type: step.type,
                    button: event.currentTarget.value as WLMouseMacroMouseButton,
                  })}
                >
                  {WL_MACRO_BUTTONS.map((button) => (
                    <option key={button} value={button}>{t(locale, WL_BUTTON_LABEL[button])}</option>
                  ))}
                </select>
              ) : null}
              {step.type === "scroll" ? (
                <select
                  aria-label={t(locale, "wl.stepScroll")}
                  value={step.direction}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    type: "scroll",
                    direction: event.currentTarget.value as "up" | "down",
                  })}
                >
                  <option value="up">{t(locale, "wl.bhopUp")}</option>
                  <option value="down">{t(locale, "wl.bhopDown")}</option>
                </select>
              ) : null}
              {step.type === "delay" ? (
                <label>
                  <input
                    type="number"
                    aria-label={t(locale, "wl.stepDelay")}
                    min={0}
                    max={65535}
                    step={1}
                    value={step.ms}
                    disabled={disabled}
                    onChange={(event) => updateStep(index, {
                      type: "delay",
                      ms: Math.min(65535, Math.max(0, Math.round(Number(event.currentTarget.value) || 0))),
                    })}
                  />
                  {" ms"}
                </label>
              ) : null}
              <button
                type="button"
                className="ksnake-macro-delete incott-macro-move"
                disabled={disabled || index === 0 || wlmouseMacroPartner(events, index) === index - 1}
                onClick={() => setEvents(wlmouseMoveStep(events, index, -1))}
                aria-label={tp(locale, "macro.incottMoveUp", { n: index + 1 })}
                title={tp(locale, "macro.incottMoveUp", { n: index + 1 })}
              >
                <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ksnake-macro-delete incott-macro-move"
                disabled={disabled || index === events.length - 1 || wlmouseMacroPartner(events, index) === index + 1}
                onClick={() => setEvents(wlmouseMoveStep(events, index, 1))}
                aria-label={tp(locale, "macro.incottMoveDown", { n: index + 1 })}
                title={tp(locale, "macro.incottMoveDown", { n: index + 1 })}
              >
                <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ksnake-macro-delete"
                disabled={disabled}
                onClick={() => {
                  setCapturing(null);
                  setEvents(wlmouseRemoveMacroStep(events, index));
                }}
                aria-label={tp(locale, "wl.macroRemoveStep", { n: index + 1 })}
                title={tp(locale, "wl.macroRemoveStep", { n: index + 1 })}
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="field-label spaced">
        <button
          type="button"
          className="om-btn"
          disabled={disabled || macros === null || events.length === 0}
          onClick={() => void handleSave()}
        >
          {t(locale, "wl.macroSave")}
        </button>
        <button
          type="button"
          className="om-btn is-danger"
          disabled={disabled || stored === null}
          onClick={() => void handleDelete()}
        >
          {t(locale, "wl.macroDelete")}
        </button>
      </div>
      {error ? <small className="setting-note">{error}</small> : null}
    </article>
  );
}

export function WLMouseResetCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  if (!snapshot.status?.wlmouse) return null;
  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy;
  return (
    <article id="wlmouse-reset" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "wl.resetCard")}</h2></div></div>
      <p className="setting-note">{t(locale, "wl.resetNote")}</p>
      <div className="field-label spaced">
        <button type="button" className="om-btn" disabled={busy} onClick={control.stageWLMouseResetProfile}>
          {t(locale, "wl.resetProfile")}
        </button>
        <button type="button" className="om-btn is-danger" disabled={busy} onClick={control.stageWLMouseFactoryReset}>
          {t(locale, "magnetic.factoryReset")}
        </button>
      </div>
    </article>
  );
}
