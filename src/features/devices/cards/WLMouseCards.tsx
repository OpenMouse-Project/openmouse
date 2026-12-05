import { useEffect, useState, type ReactNode } from "react";
import {
  WLMOUSE_BEAST_X_V2_SCREEN,
  wlmouseDetectImageFormat,
  type WLMouseBhopDirection,
  type WLMouseDongleDefaultScreen,
  type WLMouseDynamicDpi,
  type WLMouseLodMode,
  type WLMouseMacro,
  type WLMouseMacroEvent,
} from "@openmouse/protocol/wlmouse";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { t } from "../../../i18n/index";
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

export function WLMouseDongleScreenCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const screen = snapshot.status?.wlmouse?.dongleScreen;
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  if (!screen) return null;

  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy || transferBusy;
  const staged = snapshot.pending.keys.some((key) => key.startsWith("wlmouse-dongle-"));

  async function handleFiles(fileList: FileList | null): Promise<void> {
    if (!fileList || fileList.length === 0) return;
    setTransferBusy(true);
    setTransferError(null);
    try {
      const files = Array.from(fileList).slice(0, WLMOUSE_BEAST_X_V2_SCREEN.maxSlots);
      const images = await Promise.all(files.map(async (file) => {
        const data = new Uint8Array(await file.arrayBuffer());
        return {
          width: screen!.width,
          height: screen!.height,
          format: wlmouseDetectImageFormat(data, file.type),
          data,
        };
      }));
      await control.uploadWLMouseDongleImages(images);
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : String(error));
    } finally {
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
            accept="image/gif,image/jpeg,image/png"
            multiple
            hidden
            disabled={busy}
            onChange={(event) => {
              void handleFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <small className="setting-note">{t(locale, "wl.uploadNote")}</small>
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

export function WLMouseMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const macroSlots = snapshot.status?.wlmouse?.macroSlots ?? 0;
  const [slot, setSlot] = useState(1);
  const [macros, setMacros] = useState<Array<WLMouseMacro | null>>([]);
  const [name, setName] = useState("Macro1");
  const [events, setEvents] = useState<WLMouseMacroEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (macroSlots < 1) return null;
  const locale = snapshot.preferences.locale;
  const disabled = busy || snapshot.settingInProgress || snapshot.settingsPending;

  function selectSlot(nextSlot: number, source: Array<WLMouseMacro | null> = macros): void {
    setSlot(nextSlot);
    const existing = source[nextSlot - 1];
    setName(existing?.name ?? `Macro${nextSlot}`);
    setEvents(existing ? [...existing.events] : []);
  }

  async function handleLoad(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const loaded = await control.loadWLMouseMacros() as Array<WLMouseMacro | null>;
      setMacros(loaded);
      selectSlot(slot, loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await control.saveWLMouseMacro(slot, name, events as unknown as Array<Record<string, unknown>>);
      const next = [...macros];
      next[slot - 1] = { slot, name, events: [...events] };
      setMacros(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await control.deleteWLMouseMacro(slot);
      const next = [...macros];
      next[slot - 1] = null;
      setMacros(next);
      setEvents([]);
      setName(`Macro${slot}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article id="wlmouse-macros" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "wl.macrosTitle")}</h2></div></div>
      <div className="field-label spaced">
        <button type="button" className="om-btn" disabled={disabled} onClick={() => void handleLoad()}>
          {t(locale, "wl.loadMacros")}
        </button>
      </div>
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
        <ul className="setting-note">
          {events.map((step, index) => (
            <li key={index}>
              {step.type === "delay"
                ? `${step.ms} ms`
                : step.type === "scroll"
                  ? `${step.type} ${step.direction}`
                  : "button" in step
                    ? `${step.type} ${step.button}`
                    : `${step.type} 0x${step.keyCode.toString(16)}`}
            </li>
          ))}
        </ul>
      )}
      <div className="field-label spaced">
        <button type="button" className="om-btn" disabled={disabled || events.length === 0} onClick={() => void handleSave()}>
          {t(locale, "wl.macroSave")}
        </button>
        <button type="button" className="om-btn is-danger" disabled={disabled} onClick={() => void handleDelete()}>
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
