import { displayText } from "../../../i18n/index";
import { useUiLocale } from "../../../shared/ui-locale";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import {
  EGG_BUTTON_MAPPINGS,
  EGG_BUTTON_NAMES,
  EGG_CPI_DOWNSHIFT_OPTIONS,
  EGG_SMOOTHING_TUNING_OPTIONS,
  type EggButtonIndex,
  type EggButtonMapping,
  type EggCpiDownshift,
  type EggSmoothingTuning,
  type EggSpdtMode,
} from "@openmouse/protocol/drivers/endgame/egg-op1-hid";
import {
  RAZER_BUTTON_CONTROL_LABEL,
  RAZER_BUTTON_MAPPINGS,
  RAZER_KEY_MODIFIERS,
  RAZER_LOCKED_BUTTON_CONTROL,
  RAZER_TOGGLE_CONTROLS,
  RAZER_TOGGLE_CONTROL_INFO,
  type RazerButtonControl,
  type RazerButtonMapping,
  type RazerToggleControl,
} from "@openmouse/protocol/razer";
import { hidKeyUsage, isModifierCode } from "../../../shared/hid-keys";
import { teevolutionSensorModeUi } from "@openmouse/protocol/teevolution";
import type { KsnakeMacroProfile, KsnakeMacroStep } from "@openmouse/protocol/ksnake";
import type { WallhackMacroStep } from "@openmouse/protocol/wallhack";
import {
  XIAOMI_BUTTON_NAMES,
  XIAOMI_KEY_CODES,
  XIAOMI_KEY_COMBOS,
  XIAOMI_KEY_MODIFIERS,
  xiaomiBindingLabel,
  type XiaomiMacroEvent,
} from "@openmouse/protocol/xiaomi";
import type { LeobogGm3MacroStep } from "@openmouse/protocol/leobog";
import { isPulsarProProtocol } from "../../../device/traits";
import { isNoirKsnakeStatus } from "../../../device/noir.ts";
import { atkDebounceIsRange, atkDebounceMinMs } from "./atk-capabilities";
import {
  RIVAL650_ACTION_LABELS,
  RIVAL650_BUTTON_LABELS,
  RIVAL650_KEY_LABELS,
  RIVAL650_KEY_NAMES,
  RIVAL650_CUSTOM_ASSIGNMENT,
  rival650ButtonLocked,
} from "../../../device/rival650-buttons.ts";
import type { Rival650ButtonName } from "@openmouse/protocol/steelseries";
import {
  SLX_CLICK_ANALOG,
  SLX_CLICK_INTENT_OFF,
  SLX_CLICK_INTENT_ON,
  SLX_CLICK_MECHANICAL,
  SLX_INDICATOR_TMR_DS,
  SLX_RELEASE_EARLY,
  SLX_RELEASE_LATE,
  SLX_RELEASE_NORMAL,
  SLX_TMR,
  SLX_ULTRACLICK_STEPS,
  isSlxStatus,
  slxButtonWritesBlocked,
  slxClickChoice,
  slxProfiles,
  slxResetEditable,
  slxTmr,
  slxTravelKnown,
  slxUltraclickBlock,
  tmrStepsToMm,
  type SlxClickChoice,
} from "../../../device/finalmouse-slx.ts";
import { lunafurySettingLabel, lunafuryTrackingVisible } from "../../../device/lunafury-labels.ts";
import * as control from "../../../device/controller";
import { StageColorPicker } from "./DpiCard";
import { TravelGraph } from "../TravelGraph";
import { loadRedragonMacroStore, onRedragonMacroStoreChange, saveRedragonMacroStore, syncRedragonStoreWithHardware, toHardwareEvents, toHardwareMacro, REDRAGON_MACRO_MAX_EVENTS, redragonAssignedMacroId, redragonAssignmentKey, pendingRedragonAssignments } from "../../../device/redragon-macros";
import {
  LEOBOG_MACRO_DOM_BUTTON,
  LEOBOG_MACRO_MOUSE_CHOICES,
  leobogMacroAcceptRecordedStep,
  leobogMacroEventFromInput,
  leobogMacroEventTime,
  leobogMacroInputValue,
  leobogMacroIsMouse,
  leobogMacroIsRelease,
  leobogMacroLimits,
  macroPlaybackOf,
  type MacroPlayback,
} from "../../../device/leobog-macro-timing.ts";
import { PULSAR_SLEEP_OPTIONS } from "../../../device/controller";
import { selectableValues, sleepLabel, sleepParts, sleepTotalSeconds, snapCpiToDevice, valuesWithCurrent, KEYCHRON_SLEEP_MAX_HOURS, KEYCHRON_SLEEP_MAX_SECONDS, KEYCHRON_SLEEP_MIN_SECONDS, type CpiLimits } from "../../../device/options";
import { unreported } from "../../../device/workspace-feedback";
import type { ControlSnapshot } from "../../../device/types";
import { t, tp } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { Collapsible, OptionMenu, Segmented, StepperSlider, SwitchButton, SwitchRow } from "../../../shared/ui";

function signalWord(locale: InterfaceLocale, strength: number): string {
  const keys = ["adv.signal0", "adv.signal1", "adv.signal2", "adv.signal3", "adv.signal4"] as const;
  return keys[strength] ? t(locale, keys[strength]) : tp(locale, "adv.signalLevel", { n: strength });
}

function KeychronSleepPicker({
  sleepTimeout,
  disabled,
  locale,
}: {
  sleepTimeout: number;
  disabled: boolean;
  locale: InterfaceLocale;
}): ReactNode {
  const synced = sleepParts(sleepTimeout);
  const [hours, setHours] = useState(synced.hours);
  const [minutes, setMinutes] = useState(synced.minutes);
  const [seconds, setSeconds] = useState(synced.seconds);

  useEffect(() => {
    const next = sleepParts(sleepTimeout);
    setHours(next.hours);
    setMinutes(next.minutes);
    setSeconds(next.seconds);
  }, [sleepTimeout]);

  const total = sleepTotalSeconds(hours, minutes, seconds);
  const dirty = total !== sleepTimeout;

  function commit(): void {
    if (disabled || !dirty) return;
    if (total < KEYCHRON_SLEEP_MIN_SECONDS) {
      control.reportStatus(t(locale, "adv.sleepMin"));
      return;
    }
    if (total > KEYCHRON_SLEEP_MAX_SECONDS) return;
    control.applyPulsarValue("sleep", total);
  }

  function bind(
    value: number,
    setValue: (next: number) => void,
    max: number,
  ) {
    return {
      value,
      disabled,
      min: 0,
      max,
      inputMode: "numeric" as const,
      onChange: (event: { currentTarget: HTMLInputElement }) => {
        const raw = event.currentTarget.value;
        if (raw === "") {
          setValue(0);
          return;
        }
        const next = Number(raw);
        if (!Number.isInteger(next)) return;
        setValue(Math.min(max, Math.max(0, next)));
      },
      onBlur: () => commit(),
      onKeyDown: (event: { key: string; preventDefault: () => void }) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      },
    };
  }

  return (
    <div className="sleep-time-picker" role="group" aria-label={t(locale, "adv.sleepTimeout")}>
      <label>
        <input id="sleep-hours" type="number" aria-label={t(locale, "adv.hours")} {...bind(hours, setHours, KEYCHRON_SLEEP_MAX_HOURS)} />
        <span>{displayText(locale, "h")}</span>
      </label>
      <span className="sleep-time-sep" aria-hidden="true">:</span>
      <label>
        <input id="sleep-minutes" type="number" aria-label={t(locale, "adv.minutes")} {...bind(minutes, setMinutes, 59)} />
        <span>{displayText(locale, "m")}</span>
      </label>
      <span className="sleep-time-sep" aria-hidden="true">:</span>
      <label>
        <input id="sleep-seconds" type="number" aria-label={t(locale, "adv.seconds")} {...bind(seconds, setSeconds, 59)} />
        <span>{displayText(locale, "s")}</span>
      </label>
    </div>
  );
}

export function SignalCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const strength = snapshot.status?.signalStrength;
  const unavailable = strength === null || strength === undefined;
  return (
    <article id="signal-settings" className="setting-card">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.signal")}</h2></div>
        <output id="signal-output">{displayText(locale, unavailable ? "—" : `${strength}/4`)}</output>
      </div>
      <small id="signal-detail" className="setting-note">
        {displayText(locale, unavailable ? t(locale, "adv.signalUnavailable") : signalWord(locale, strength ?? 0))}
      </small>
    </article>
  );
}

export function DongleLedCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.includes("dongle-led");
  if (Array.isArray(status.receiverLedModes)) {
    const modes = status.receiverLedModes;
    // Physical dongle order from left to right corresponds to wire indices [2, 1, 0].
    const slots = [
      { label: "LED 1", wireIndex: 2 },
      { label: "LED 2", wireIndex: 1 },
      { label: "LED 3", wireIndex: 0 },
    ] as const;
    const options = [
      { value: 0, label: t(locale, "adv.ledAlwaysOff") },
      { value: 1, label: t(locale, "adv.ledConnectionQuality") },
      { value: 2, label: t(locale, "adv.ledBatteryLevel") },
      { value: 3, label: t(locale, "adv.ledReportRate") },
    ];
    const rateColors: Record<number, string> = {
      8000: "#00ffff",
      4000: "#00ff00",
      2000: "#ff00ff",
      1000: "#ffa500",
      500: "#e7e717",
      250: "#0000ff",
      125: "#ff0000",
    };
    const batteryColor = (status.batteryPercent ?? 100) >= 75
      ? "#42e81b"
      : (status.batteryPercent ?? 100) > 25
        ? "#ead823"
        : "#f52c17";
    const activeRateColor = rateColors[status.pollingRateHz ?? 1000] ?? "#ffa500";
    const slotDotStyle = (mode: number): { background: string; boxShadow?: string } | undefined => (
      mode === 1
        ? { background: "linear-gradient(135deg, #42e81b, #f5b020, #f52c17)" }
        : mode === 2
          ? { background: batteryColor, boxShadow: `0 0 10px ${batteryColor}` }
          : mode === 3
            ? { background: activeRateColor, boxShadow: `0 0 10px ${activeRateColor}` }
            : undefined
    );
    const legendGroups = [
      {
        title: t(locale, "adv.ledConnectionQuality"),
        gradient: "linear-gradient(180deg, #42e81b, #f5b020, #f52c17)",
        items: [
          { color: "#42e81b", label: t(locale, "adv.ledSignalGood"), active: false },
          { color: "#f5b020", label: t(locale, "adv.ledSignalNormal"), active: false },
          { color: "#f52c17", label: t(locale, "adv.ledSignalPoor"), active: false },
        ],
      },
      {
        title: t(locale, "adv.ledBatteryLevel"),
        gradient: "linear-gradient(180deg, #42e81b, #ead823, #f52c17)",
        items: [
          { color: "#42e81b", label: "100%", active: false },
          { color: "#ead823", label: "75%", active: false },
          { color: "#f52c17", label: "25%", active: false },
        ],
      },
      {
        title: t(locale, "adv.ledReportRate"),
        items: [
          { color: "#00ffff", label: "8000Hz", active: status.pollingRateHz === 8000 },
          { color: "#00ff00", label: "4000Hz", active: status.pollingRateHz === 4000 },
          { color: "#ff00ff", label: "2000Hz", active: status.pollingRateHz === 2000 },
          { color: "#ffa500", label: "1000Hz", active: status.pollingRateHz === 1000 },
          { color: "#e7e717", label: "500Hz", active: status.pollingRateHz === 500 },
          { color: "#0000ff", label: "250Hz", active: status.pollingRateHz === 250 },
          { color: "#ff0000", label: "125Hz", active: status.pollingRateHz === 125 },
        ],
      },
    ];
    return (
      <article id="dongle-led-settings" className={`setting-card${staged ? " is-staged" : ""}`} data-pending-key="dongle-led">
        <div className="setting-heading compact"><div><h2>{t(locale, "adv.dongleLed")}</h2></div></div>
        <p className="field-note">{t(locale, "adv.dongleLedOrderNote")}</p>
        <div className="dl-slots">
          {slots.map(({ label, wireIndex }) => {
            const mode = modes[wireIndex] ?? 0;
            const dotStyle = slotDotStyle(mode);
            return (
              <div key={wireIndex} className="dl-slot">
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                  <span
                    className="dl-led"
                    style={dotStyle}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </div>
                <OptionMenu
                  id={`receiver-led-${wireIndex + 1}`}
                  ariaLabel={`${t(locale, "adv.dongleLed")} ${label}`}
                  options={options}
                  value={mode}
                  onChange={(value) => {
                    const next: [number, number, number] = [modes[0] ?? 0, modes[1] ?? 0, modes[2] ?? 0];
                    next[wireIndex] = value;
                    control.applyReceiverLedModes(next);
                  }}
                />
              </div>
            );
          })}
        </div>
        <div className="dl-legend">
          {legendGroups.map((group) => (
            <div key={group.title}>
              <strong style={{ color: "var(--text-2)" }}>{group.title}</strong>
              <div style={{ display: "flex", gap: 8 }}>
                {group.gradient ? (
                  <span className="dl-bar" style={{ background: group.gradient }} aria-hidden="true" />
                ) : (
                  <span className="dl-bar" aria-hidden="true">
                    {group.items.map((item) => (
                      <span key={item.label} style={{ background: item.color }} />
                    ))}
                  </span>
                )}
                <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 3, fontWeight: 550 }}>
                  {group.items.map((item) => (
                    <span
                      key={item.label}
                      style={item.active ? {
                        color: "var(--text-1)",
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 4,
                        background: "var(--surface-2)",
                        boxShadow: `inset 0 0 0 1px ${item.color}`,
                      } : { color: "var(--text-2)" }}
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </article>
    );
  }
  return (
    <article id="dongle-led-settings" className={`setting-card${staged ? " is-staged" : ""}`} data-pending-key="dongle-led">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.dongleLed")}</h2></div>
        <SwitchButton
          id="dongle-led-toggle"
          label={t(locale, "adv.dongleLed")}
          value={status.dongleLedEnabled}
          onChange={() => control.toggleDongleLed()}
        />
      </div>
    </article>
  );
}

export function DebounceCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  // Use an unselected menu for an echo so the same delay can be selected again.
  const unknown = unreported(snapshot, "debounce");
  // F1 Ultimate mirrors the vendor HUB: on/off plus a 0-20 ms slider. The HUB
  // lists 0/1/2/4/8/15/20; the driver accepts the full range and the
  // read-back rejects anything the firmware refuses. The F1 Pro Max driver
  // accepts only the HUB's values, so it uses the menu below.
  if (!unknown && status.atkSensorMode != null && status.debounceMs != null && atkDebounceIsRange(snapshot.capabilities?.debounceOptions)) {
    const ms = status.debounceMs;
    const minMs = atkDebounceMinMs(status.atkCatalogFeatures);
    const staged = snapshot.pending.keys.includes("debounce");
    return (
      <article id="debounce-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
        <div className="setting-heading compact"><div><h2>{t(locale, "adv.debounce")}</h2></div></div>
        <StepperSlider
          id="atk-debounce-slider"
          label={t(locale, "adv.debounceDelay")}
          toggle={minMs === 0 ? (
            <SwitchRow
              id="atk-debounce-toggle"
              label={t(locale, "adv.keyDebounce")}
              value={ms > 0}
              disabled={snapshot.settingInProgress || snapshot.settingsPending}
              onChange={(next) => control.applyPulsarValue("debounce", next ? 1 : 0)}
            />
          ) : undefined}
          value={ms}
          min={minMs}
          max={20}
          step={1}
          scale={[`${minMs} ms`, "10 ms", "20 ms"]}
          formatValue={(shown) => `${shown} ms`}
          disabled={snapshot.settingInProgress || snapshot.settingsPending}
          pendingKey="debounce"
          onCommit={(next) => control.applyPulsarValue("debounce", next)}
        />
      </article>
    );
  }
  const max = snapshot.traits.directMode
    ? snapshot.capabilities?.debounceMaxMs ?? 20
    : snapshot.capabilities?.teevolutionProfile?.debounce.max ?? 20;
  const offered = snapshot.capabilities?.debounceOptions;
  const options = offered
    ? valuesWithCurrent([...offered], status.debounceMs)
    : Array.from({ length: max + 1 }, (_, ms) => ms);
  const staged = snapshot.pending.keys.includes("debounce");
  const uniformStep = offered && offered.length >= 6
    ? offered[1] - offered[0]
    : 0;
  const isUniformRange = uniformStep > 0
    && offered != null
    && offered.every((ms, i) => i === 0 || ms - offered[i - 1] === uniformStep)
    && status.debounceMs != null
    && status.debounceMs >= offered[0]
    && status.debounceMs <= offered[offered.length - 1];
  if (!unknown && isUniformRange && offered && status.debounceMs != null) {
    const minMs = offered[0];
    const maxMs = offered[offered.length - 1];
    const midMs = minMs + Math.round((maxMs - minMs) / (2 * uniformStep)) * uniformStep;
    return (
      <article id="debounce-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
        <div className="setting-heading compact"><div><h2>{t(locale, "adv.debounce")}</h2></div></div>
        <StepperSlider
          id="debounce-slider"
          label={t(locale, "adv.debounceDelay")}
          value={status.debounceMs}
          min={minMs}
          max={maxMs}
          step={uniformStep}
          scale={[`${minMs} ms`, `${midMs} ms`, `${maxMs} ms`]}
          formatValue={(shown) => `${shown} ms`}
          disabled={snapshot.settingInProgress || snapshot.settingsPending}
          pendingKey="debounce"
          onCommit={(next) => control.applyPulsarValue("debounce", next)}
        />
      </article>
    );
  }
  return (
    <article id="debounce-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.debounce")}</h2></div></div>
      <OptionMenu
        id="debounce-select"
        ariaLabel={t(locale, "adv.debounce")}
        options={options.map((ms) => ({
          value: ms,
          label: `${ms} ms`,
          disabled: offered != null && !offered.includes(ms),
        }))}
        value={unknown ? null : status.debounceMs}
        disabled={status.debounceMs === null || status.debounceMs === undefined || snapshot.settingInProgress || snapshot.settingsPending}
        onChange={(next) => control.applyPulsarValue("debounce", next)}
      />
    </article>
  );
}

export function SleepCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const { traits, capabilities } = snapshot;
  const keychronSleep = status.ui?.family === "keychron-nape";

  let options: ReadonlyArray<readonly [number, string]> = PULSAR_SLEEP_OPTIONS.map(
  ([value]) => [value, sleepLabel(value * 10, locale)] as const,
  );
  // A driver that publishes its own timeouts wins over the Pulsar-unit default,
  // whether or not it is a direct-mode driver.
  if (!keychronSleep && (traits.directMode || capabilities?.sleepOptions)) {
    const offered = capabilities?.sleepOptions ?? [10, 30, 60, 300, 600, 1800];
    const seconds = selectableValues(offered, status.sleepTimeout) ?? offered;
    options = seconds.map((value) => [value, sleepLabel(value, locale)] as const);
  } else if (!keychronSleep && capabilities?.razerSleepOptions != null) {
    // Seconds throughout — sleepLabel, the staged command text and
    // setSleepTimeout all read seconds, which Pulsar's option values are not.
    // Sleep and low power are Viper V3 protocol; the legacy Viper Mini driver
    // does not implement them, hence the capability gate rather than a brand test.
    const seconds = selectableValues(capabilities.razerSleepOptions, status.sleepTimeout);
    if (seconds === null) return null;
    options = seconds.map((value) => [value, sleepLabel(value, locale)] as const);
  } else if (!keychronSleep && traits.teevolution && capabilities?.teevolutionProfile && status.connectionType) {
    options = capabilities.teevolutionProfile.sleepOptions.map(
      (value) => [value, sleepLabel(value * 10, locale)] as const,
    );
  }

  const staged = snapshot.pending.keys.includes("sleep");
  const canDisable = traits.directMode && capabilities?.canDisableSleep === true;
  const asleep = status.sleepTimeout !== null && status.sleepTimeout !== undefined;
  const deepSleep = status.deepSleepMinutes;

  if (deepSleep != null) {
    return (
      <article id="sleep-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
        <div className="setting-heading compact" style={{ gridColumn: "1 / -1" }}>
          <div><h2>{t(locale, "adv.sleep")}</h2></div>
        </div>
        <div className="setting-row" style={{ gridColumn: "1 / -1", paddingInline: 0, borderTop: 0 }}>
          <div className="setting-label">
            <span className="setting-title">{t(locale, "adv.autoSleep")}</span>
            <span className="setting-description">{t(locale, "adv.sleepIdleHint")}</span>
          </div>
          <OptionMenu
            id="sleep-select"
            ariaLabel={t(locale, "adv.sleepTimeout")}
            options={options.map(([value, label]) => ({ value, label }))}
            value={unreported(snapshot, "sleep") ? null : status.sleepTimeout}
            disabled={!asleep || snapshot.settingsPending}
            onChange={(next) => control.applyPulsarValue("sleep", next)}
          />
        </div>
        <div className="setting-row" data-pending-key="deep-sleep" style={{ gridColumn: "1 / -1", paddingInline: 0 }}>
          <div className="setting-label">
            <span className="setting-title">{t(locale, "x11.deepSleep")}</span>
            <span className="setting-description">{t(locale, "adv.deepSleepHint")}</span>
          </div>
          <OptionMenu
            id="deep-sleep-select"
            ariaLabel={t(locale, "x11.deepSleep")}
            options={Array.from({ length: 60 }, (_, i) => ({ value: i + 1, label: sleepLabel((i + 1) * 60, locale) }))}
            value={unreported(snapshot, "deep-sleep") ? null : deepSleep}
            disabled={snapshot.settingsPending}
            onChange={control.applyDeepSleep}
          />
        </div>
      </article>
    );
  }

  return (
    <article id="sleep-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.autoSleep")}</h2></div>
        {canDisable ? (
          <SwitchButton
            id="sleep-toggle"
            label={t(locale, "adv.autoSleep")}
            value={asleep}
            disabled={snapshot.settingsPending}
            onChange={(next) => control.toggleSleep(next)}
          />
        ) : null}
      </div>
      {keychronSleep && asleep ? (
        <KeychronSleepPicker
          sleepTimeout={status.sleepTimeout!}
          disabled={snapshot.settingsPending}
          locale={locale}
        />
      ) : (
        <OptionMenu
          id="sleep-select"
          ariaLabel={t(locale, "adv.sleepTimeout")}
          options={options.map(([value, label]) => ({ value, label }))}
          value={unreported(snapshot, "sleep") ? null : status.sleepTimeout}
          disabled={!asleep || snapshot.settingsPending}
          onChange={(next) => control.applyPulsarValue("sleep", next)}
        />
      )}
    </article>
  );
}

/** K-snake stores the wheel direction in its persistent config block. */
export function KsnakeScrollCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  if (status?.scrollDirection == null || !["ksnake", "keychron-8k"].includes(status.ui?.family ?? "") && !isNoirKsnakeStatus(status)) return null;
  const staged = snapshot.pending.keys.includes("ksnake-scroll-direction");
  return (
    <article id="ksnake-scroll-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.scrollDirection")}</h2></div>
      </div>
      <div className="button-map-list">
        <label className="button-map-row" htmlFor="ksnake-scroll-direction">
          <span className="button-map-control">
            <span className="button-map-index" aria-hidden="true">W</span>
            <span className="button-map-name">{t(locale, "adv.scrollWheel")}</span>
          </span>
          <span className="button-map-connector" aria-hidden="true">{displayText(locale, "to")}</span>
          <span className="button-map-select-wrap">
            <select
              id="ksnake-scroll-direction"
              value={status.scrollDirection}
              disabled={snapshot.settingsPending}
              onChange={(event) => control.applyKsnakeScrollDirection(
                event.currentTarget.value as NonNullable<typeof status.scrollDirection>,
              )}
            >
              <option value="Forward">{t(locale, "conn.forward")}</option>
              <option value="Reverse">{t(locale, "conn.reverse")}</option>
            </select>
          </span>
        </label>
      </div>
      {status.brand === "Keychron" && /Windows|Macintosh|Mac OS X/.test(navigator.userAgent) ?
        <a className="om-btn" href={/Macintosh|Mac OS X/.test(navigator.userAgent)
          ? "x-apple.systempreferences:com.apple.Mouse-Settings.extension" : "ms-settings:mousetouchpad"}>
          {t(locale, "magnetic.openSystem")}
        </a> : null}
      <small className="setting-note">{status.ui?.family === "keychron-8k" ? t(locale, "magnetic.scrollStored") : t(locale, "adv.scrollStored")}</small>
    </article>
  );
}

export function LowPowerCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const options = snapshot.capabilities?.razerLowPowerOptions;
  const percentages = options == null ? null : selectableValues(options, status?.lowBatteryWarning);
  if (!status || percentages === null) return null;
  const ceiling = snapshot.capabilities?.lowPowerPollingCeiling ?? Infinity;
  // The threshold still reads at any rate; the vendor software just refuses to
  // arm it above this one, so the control is disabled rather than hidden.
  const tooFast = status.pollingRateHz > ceiling;
  const staged = snapshot.pending.keys.includes("low-power");
  return (
    <article id="low-power-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.lowPower")}</h2></div></div>
      <OptionMenu
        id="low-power-select"
        ariaLabel={t(locale, "adv.lowPower")}
        options={percentages.map((value) => ({ value, label: `${value}%` }))}
        value={status.lowBatteryWarning}
        disabled={tooFast}
        onChange={(next) => control.applyLowPowerThreshold(next)}
      />
      <small id="low-power-note" className="setting-note">
        {displayText(locale, tooFast
          ? tp(locale, "adv.lowPowerCeiling", { max: ceiling.toLocaleString() })
          : t(locale, "adv.lowPowerNote"))}
      </small>
    </article>
  );
}

export function ProcessingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const ui = status.ui;
  const { traits, capabilities } = snapshot;
  const teevolutionProfile = capabilities?.teevolutionProfile;
  const locked = snapshot.settingsPending;

  const sensorUi = traits.teevolution && teevolutionProfile && status.connectionType
    ? teevolutionSensorModeUi({
      storedMode: status.sensorModeStored ?? 0,
      pollingRateHz: status.pollingRateHz,
      connection: status.connectionType,
    })
    : null;

  const angleSnappingLabel = lunafurySettingLabel(status, locale, "angleSnapping")
    ?? (status.ui?.family === "atk" ? t(locale, "adv.straightLine") : t(locale, "adv.angleSnapping"));

  // BITMOUSE ATK mice name the sampling tiers Basic Mode and ATK Shard
  // Competitive Firmware in ATK Hub; the driver reports them under the
  // shared Eco/High names, so only the labels change here.
  const sensorModeLabel = (mode: NonNullable<typeof status.sensorMode>): string =>
    status.ui?.family === "atk-bitmouse" && mode === "Eco" ? displayText(locale, "Basic Mode")
    : status.ui?.family === "atk-bitmouse" && mode === "High" ? displayText(locale, "ATK Shard Competitive Firmware")
    : mode;

  // WLMouse calls the same sensor setting High-speed mode in its own tool.
  const hyperLabel = lunafurySettingLabel(status, locale, "hyperMode")
    ?? (status.brand === "WLMouse" ? t(locale, "adv.highSpeed") : t(locale, "adv.hyperMode"));
  // Pulsar Pro shows the angle with the rest of its Pro-only settings.
  const angleTuning = isPulsarProProtocol(status) ? null : status.angleTuning;
  // The 8K EGG mice drop Motion Sync at 8,000 Hz and the driver refuses that
  // write outright, so the toggle is disabled rather than left to fail.
  const motionSyncBlocked = snapshot.traits.eggControls
    && status.eggMotionSyncAt8k === false
    && (status.pollingRateHz ?? 0) >= 8000;
  const angleLabel = t(locale, status.brand === "LunaFury" ? "luna.sensorAngle" : "adv.angleTune");

  const performanceLabel = lunafurySettingLabel(status, locale, "performanceMode") ?? (status.brand === "Attack Shark"
    ? t(locale, "adv.huntingShark")
    : status.brand === "VAXEE"
      ? t(locale, "adv.competitive")
      : status.brand === "CRDRAKO" ? t(locale, "adv.competitive") : status.brand === "Teevolution" ? t(locale, "adv.highestPerf") : t(locale, "adv.perfMode"));
  const vaxeeWired = status.brand === "VAXEE" && status.connectionType === "Wired";
  const confirmedVaxeePerformance = snapshot.deviceStatus?.brand === "VAXEE"
    ? snapshot.deviceStatus.performanceMode
    : null;
  const performanceModeDisabled = locked
    || (vaxeeWired && confirmedVaxeePerformance === true)
    || (vaxeeWired && snapshot.gameProfileDraft && confirmedVaxeePerformance === false);

  const hyperModeControl = (
    <SwitchRow
      id="hyper-mode-toggle"
      label={displayText(locale, hyperLabel)}
      value={status.hyperMode}
      hidden={status.hyperMode == null}
      disabled={locked}
      onChange={(next) => control.applyPulsarToggle("hyperMode", next)}
    />
  );

  return (
    <article id="processing-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.processing")}</h2></div></div>

      {sensorUi && teevolutionProfile ? (
        <div id="teevolution-sensor-mode-row" className="field-label spaced">
          <span>{t(locale, "adv.sensorMode")}</span>
          <OptionMenu
            id="teevolution-sensor-mode"
            ariaLabel={t(locale, "adv.sensorMode")}
            options={(["Eco", "High", "Ultra"] as const)
              .filter((mode) => mode === "Ultra" || teevolutionProfile.sensorModes.includes(mode))
              .map((mode) => ({ value: mode, label: mode }))}
            value={sensorUi.mode}
            disabled={!sensorUi.editable || locked}
            onChange={(next) => control.applyTeevolutionSensorMode(
              next as NonNullable<typeof status.sensorMode>,
            )}
          />
          <small id="teevolution-sensor-mode-note" className="setting-note">
            {displayText(locale, sensorUi.editable
              ? t(locale, "adv.ecoNote")
              : tp(locale, "adv.lockedNote", { mode: sensorUi.mode, hz: status.pollingRateHz.toLocaleString(), conn: status.connectionType?.toLowerCase() ?? "" }))}
          </small>
        </div>
      ) : null}

      {status.sensorMode != null && !traits.teevolution ? (
        <div id="sensor-mode-row" className="field-label spaced">
          <span>{t(locale, "adv.sensorSampling")}</span>
          <OptionMenu
            id="sensor-mode"
            ariaLabel={t(locale, "adv.sensorSampling")}
            options={status.brand === "Attack Shark"
              ? (status.sensorMode === "Ultra"
                  ? [{ value: "Eco", label: "LP" }, { value: "High", label: "HP" }, { value: "Ultra", label: t(locale, "adv.sensorSamplingCorded") }]
                  : [{ value: "Eco", label: "LP" }, { value: "High", label: "HP" }])
              : (["Eco", "High", "Ultra"] as const)
                  .filter((mode) => mode !== "Ultra" || status.sensorMode === "Ultra"
                    || snapshot.deviceStatus?.sensorMode === "Ultra"
                    || !status.atkCatalogFeatures?.noAthleticsMax)
                  .map((mode) => ({ value: mode, label: sensorModeLabel(mode) }))}
            value={status.sensorMode}
            disabled={status.sensorModeEditable === false || locked}
            onChange={(next) => control.applySensorMode(
              next as NonNullable<typeof status.sensorMode>,
            )}
          />
        </div>
      ) : null}

      <SwitchRow
        id="motion-sync-toggle"
        label={displayText(locale, lunafurySettingLabel(status, locale, "motionSync") ?? "Motion Sync")}
        title={t(locale, "adv.motionSyncHint")}
        value={status.motionSync}
        hidden={ui?.hideMotionSync === true}
        disabled={motionSyncBlocked || locked}
        onChange={(next) => control.applyPulsarToggle("motionSync", next)}
      />
      {motionSyncBlocked ? (
        <small id="motion-sync-note" className="setting-note">{t(locale, "adv.eggMotionSync8k")}</small>
      ) : null}
      <SwitchRow
        id="angle-snapping-toggle"
        label={displayText(locale, angleSnappingLabel)}
        title={t(locale, "adv.angleSnappingHint")}
        value={status.angleSnapping}
        hidden={ui?.hideAngleSnapping === true || traits.finalmouse}
        disabled={locked}
        onChange={(next) => control.applyPulsarToggle("angleSnapping", next)}
      />
      <SwitchRow
        id="ripple-control-toggle"
        label={displayText(locale, lunafurySettingLabel(status, locale, "rippleControl") ?? "Ripple control")}
        title={t(locale, "adv.rippleControlHint")}
        value={status.rippleControl}
        hidden={ui?.hideRippleControl === true || traits.finalmouse || status.eggSmoothingTuning != null}
        disabled={locked}
        onChange={(next) => control.applyPulsarToggle("rippleControl", next)}
      />
      {status.atkAntiMistouchMs != null ? (
        <AtkAntiMistouchControl
          milliseconds={status.atkAntiMistouchMs}
          busy={snapshot.settingInProgress || locked}
          locale={locale}
        />
      ) : null}
      {status.brand === "LunaFury" ? hyperModeControl : null}
      <SwitchRow
        id="performance-mode-toggle"
        labelId="performance-mode-label"
        label={displayText(locale, performanceLabel)}
        value={status.performanceMode}
        disabled={performanceModeDisabled}
        hidden={status.performanceMode == null || traits.eggFamily || traits.finalmouse || !lunafuryTrackingVisible(status)}
        onChange={(next) => control.applyPulsarToggle("performanceMode", next)}
      />
      {status.brand === "VAXEE" && status.trackingTrajectory != null ? (
        <div id="vaxee-trajectory-row" className="field-label spaced">
          <span>{t(locale, "luna.trackingMode")}</span>
          <OptionMenu
            id="vaxee-trajectory"
            ariaLabel={t(locale, "luna.trackingMode")}
            options={[
              { value: "Smooth", label: t(locale, "kb.mchRtSmooth") },
              { value: "Stable", label: t(locale, "kb.mchRtStable") },
            ]}
            value={status.trackingTrajectory}
            onChange={(next) => control.applyTrackingTrajectory(next as "Smooth" | "Stable")}
          />
        </div>
      ) : null}
      {status.brand !== "LunaFury" ? hyperModeControl : null}
      <SwitchRow
        id="turbo-mode-toggle"
        label={t(locale, status.brand === "Attack Shark" ? "adv.scanRate20k" : "adv.turboMode")}
        value={status.turboMode}
        hidden={status.turboMode == null}
        disabled={status.hyperMode === false || locked}
        onChange={(next) => control.applyPulsarToggle("turboMode", next)}
      />
      <SwitchRow
        id="button-combination-toggle"
        label={t(locale, "adv.buttonCombos")}
        value={status.buttonCombination}
        hidden={status.buttonCombination == null}
        disabled={locked}
        onChange={(next) => control.applyPulsarToggle("buttonCombination", next)}
      />
      <SwitchRow
        id="long-range-mode-toggle"
        label={t(locale, status.brand === "Attack Shark" ? "adv.longDistanceMode" : "adv.ultraRange")}
        value={status.longRangeMode}
        hidden={status.longRangeMode == null}
        disabled={locked}
        onChange={(next) => control.applyPulsarToggle("longRangeMode", next)}
      />
      {angleTuning != null && status.ui?.hideAdvancedAngleTuning !== true ? (
        status.atkSensorMode != null && !capabilities?.angleTuningWritable ? (
          <>
            <StepperSlider
              id="atk-rotation-slider"
              label={t(locale, "adv.sensorRotation")}
              badge={t(locale, "adv.locked")}
              value={0}
              min={-30}
              max={30}
              step={15}
              scale={["−30°", "0°", "+30°"]}
              formatValue={() => "0°"}
              disabled
              pendingKey="atk-rotation"
              onCommit={() => undefined}
            />
            <small className="setting-note">{displayText(locale, "Precise horizontal movement regardless of mouse grip style. Rotation writes touch calibration and stay locked pending a USB capture — calibrate in ATK HUB for now.")}</small>
          </>
        ) : capabilities?.angleTuningWritable
          ? <AngleTuningControl value={angleTuning} label={displayText(locale, angleLabel)} disabled={snapshot.settingInProgress || locked} />
          : (
            <StepperSlider
              id="angle-tune-slider"
              label={displayText(locale, angleLabel)}
              value={angleTuning}
              min={-30}
              max={30}
              step={1}
              scale={["−30°", "0°", "+30°"]}
              formatValue={(shown) => `${shown > 0 ? "+" : ""}${shown}°`}
              disabled
              pendingKey="angle-tuning"
              onCommit={() => undefined}
            />
          )
      ) : null}

      {traits.teevolution && teevolutionProfile ? (
        <div id="teevolution-performance-duration-row" className="field-label spaced">
          <span>{t(locale, "adv.duration")}</span>
          <OptionMenu
            id="teevolution-performance-duration"
            ariaLabel={t(locale, "adv.duration")}
            options={teevolutionProfile.performanceTimeOptions.map((value) => ({
              value,
              label: sleepLabel(value * 10, locale),
            }))}
            value={status.performanceDuration ?? null}
            disabled={status.performanceMode !== true || locked}
            onChange={(next) => control.applyTeevolutionPerformanceDuration(next)}
          />
        </div>
      ) : null}
    </article>
  );
}

/**
 * ATK F1 Ultimate scroll anti-mistouch: on/off plus a 100-1000 ms window
 * slider on the line below, mirroring the vendor HUB layout. Verified
 * 100/500 ms on hardware; the driver accepts 10 ms steps.
 */
function AtkAntiMistouchControl({ milliseconds, busy, locale }: { milliseconds: number; busy: boolean; locale: InterfaceLocale }): ReactNode {
  return (
    <StepperSlider
      id="atk-anti-mistouch-slider"
      label={t(locale, "adv.antiMistouchWindow")}
      toggle={
        <SwitchRow
          id="atk-anti-mistouch-toggle"
          label={t(locale, "adv.antiMistouchMode")}
          value={milliseconds > 0}
          disabled={busy}
          onChange={(next) => void control.applyAtkAntiMistouch(next ? 100 : 0)}
        />
      }
      value={Math.max(100, milliseconds)}
      min={100}
      max={1000}
      step={50}
      scale={["100 ms", "500 ms", "1000 ms"]}
      formatValue={(shown) => `${shown} ms`}
      disabled={milliseconds <= 0 || busy}
      pendingKey="atk-anti-mistouch"
      onCommit={(next) => void control.applyAtkAntiMistouch(next)}
    />
  );
}

function AngleTuningControl({ value, label, disabled }: { value: number; label: string; disabled?: boolean }): ReactNode {
  const __uiLocale = useUiLocale();
  const apply = (next: number): void => control.applyAngleTuning(Math.max(-30, Math.min(30, next)));

  return (
    <StepperSlider
      id="angle-tune-slider"
      label={displayText(__uiLocale, label)}
      value={value}
      min={-30}
      max={30}
      step={1}
      scale={["−30°", "0°", "+30°"]}
      formatValue={(shown) => `${shown > 0 ? "+" : ""}${shown}°`}
      pendingKey="angle-tuning"
      disabled={disabled}
      onCommit={apply}
    />
  );
}

export function DpiLightingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const profile = snapshot.capabilities?.teevolutionProfile;
  const hint = status?.ui?.dpiLighting;
  if (!status || (!hint && !profile)) return null;
  const modes = hint?.modes ?? profile!.dpiLighting.modes;
  const brightnessMin = hint?.brightness.at(0) ?? profile!.dpiLighting.brightness.min;
  const brightnessMax = hint?.brightness.at(-1) ?? profile!.dpiLighting.brightness.max;
  const speedMin = hint?.speed.at(0) ?? profile!.dpiLighting.speed.min;
  const speedMax = hint?.speed.at(-1) ?? profile!.dpiLighting.speed.max;
  const locale = snapshot.preferences.locale;
  const lightMode = status.dpiLedMode ?? 0;
  // Some mice only take a brightness in certain modes (ATK R1: steady only).
  const brightnessModes: readonly number[] | undefined = hint?.brightnessModes;
  const brightnessLocked = lightMode === 0 || (brightnessModes != null && !brightnessModes.includes(lightMode));

  const staged = snapshot.pending.keys.some((key) => key.startsWith("teevolution-dpi-light-") || key === "dpi-light-sleep");
  return (
    <article
      id="teevolution-dpi-lighting"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="teevolution-dpi-light-mode teevolution-dpi-light-brightness teevolution-dpi-light-speed dpi-light-sleep"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.dpiIndicator")}</h2></div></div>
      <div className="field-label">
        <span>{t(locale, "adv.effect")}</span>
        <OptionMenu
          id="teevolution-dpi-light-mode"
          ariaLabel={t(locale, "adv.effect")}
          options={([[0, "adv.ledOff"], [1, "adv.ledSteady"], [2, "adv.ledBreathing"]] as const)
            .filter(([value]) => modes.includes(value))
            .map(([value, label]) => ({ value, label: t(locale, label) }))}
          value={lightMode}
          onChange={(next) => control.applyTeevolutionDpiLighting("mode", next)}
        />
      </div>
      <div className="lod-sliders teevolution-dpi-light-controls">
        <label>
          {t(locale, "adv.brightness")}
          <output id="teevolution-dpi-light-brightness-output">
            {displayText(locale, status.dpiLedBrightness == null ? "—" : status.dpiLedBrightness)}
          </output>
          <span className="glass-slider-rail">
            <input
              id="teevolution-dpi-light-brightness"
              type="range"
              min={brightnessMin}
              max={brightnessMax}
              step={1}
              value={status.dpiLedBrightness ?? brightnessMin}
              disabled={brightnessLocked || status.dpiLedBrightness == null}
              style={{
                "--fill": `${((status.dpiLedBrightness ?? brightnessMin) - brightnessMin)
                  / Math.max(1, brightnessMax - brightnessMin) * 100}%`,
              }}
              onChange={(event) => control.applyTeevolutionDpiLighting("brightness", Number(event.currentTarget.value))}
            />
          </span>
        </label>
        <label>
          {t(locale, "adv.speed")}
          <output id="teevolution-dpi-light-speed-output">
            {displayText(locale, status.dpiLedSpeed == null ? "—" : status.dpiLedSpeed)}
          </output>
          <span className="glass-slider-rail">
            <input
              id="teevolution-dpi-light-speed"
              type="range"
              min={speedMin}
              max={speedMax}
              step={1}
              value={status.dpiLedSpeed ?? speedMin}
              disabled={lightMode !== 2 || status.dpiLedSpeed == null}
              style={{
                "--fill": `${((status.dpiLedSpeed ?? speedMin) - speedMin)
                  / Math.max(1, speedMax - speedMin) * 100}%`,
              }}
              onChange={(event) => control.applyTeevolutionDpiLighting("speed", Number(event.currentTarget.value))}
            />
          </span>
        </label>
      </div>
      {hint?.sleepTimeouts?.length && status.dpiLedSleepTimeout != null ? (
        <div className="field-label spaced">
          <span>{t(locale, "adv.autoSleep")}</span>
          <OptionMenu
            id="dpi-light-sleep-timeout"
            ariaLabel={t(locale, "adv.autoSleep")}
            options={hint.sleepTimeouts.map((seconds) => ({
              value: seconds,
              label: sleepLabel(seconds, locale),
            }))}
            value={status.dpiLedSleepTimeout}
            onChange={(next) => control.applyDpiLightingSleepTimeout(next)}
          />
        </div>
      ) : null}
      <small className="setting-note">{t(locale, "adv.dpiStageNote")}</small>
    </article>
  );
}

export function NinjutsoSensorCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const disabled = snapshot.settingsPending;
  const systemLocked = status.ninjutsoSystemModes?.length === 2
    && (status.pollingRateHz > 1000 || status.connectionType === "Wired");
  const opticalLocked = status.ninjutsoSystemMode === "Ultra";

  return (
    <article
      id="ninjutso-sensor-settings"
          className="setting-card"
          data-pending-key="ninjutso-system ninjutso-optical"
        >
          <div className="setting-heading"><div><h2>{t(locale, "adv.sensorPerf")}</h2></div></div>
          {status.ninjutsoSystemModes?.length ? (
            <div id="ninjutso-system-row">
              <div className="setting-heading tight"><div><h2>{t(locale, "adv.systemMode")}</h2></div></div>
              <Segmented
                id="ninjutso-system-options"
                className="three"
                ariaLabel={t(locale, "adv.systemMode")}
                options={status.ninjutsoSystemModes.map((value) => ({ value, label: value }))}
                value={status.ninjutsoSystemMode}
                disabled={disabled || systemLocked}
                onChange={(value) => control.applyNinjutsoSetting("system", value)}
              />
            </div>
          ) : null}
          {status.ninjutsoOpticalEngine ? (
            <div id="ninjutso-optical-row" className="lighting-speed-row">
              <div className="setting-heading tight"><div><h2>{displayText(locale, "Optical Engine")}</h2></div></div>
              <Segmented
                id="ninjutso-optical-options"
                className="two"
                ariaLabel={displayText(locale, "Optical Engine")}
                options={["Standard", "Burst"].map((value) => ({ value, label: value }))}
                value={status.ninjutsoOpticalEngine}
                disabled={disabled || opticalLocked}
                onChange={(value) => control.applyNinjutsoSetting("optical", value)}
              />
            </div>
          ) : null}
          <small className="setting-note">
            {t(locale, "adv.opticalNote")}
          </small>
    </article>
  );
}

export function NinjutsoClickCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const disabled = snapshot.settingsPending;
  return (
    <article
      id="ninjutso-click-settings"
          className="setting-card"
          data-pending-key="ninjutso-hyper ninjutso-slam"
        >
          <div className="setting-heading"><div><h2>{t(locale, "adv.clickBehavior")}</h2></div></div>
          <SwitchRow
            id="ninjutso-hyper-toggle"
            label={displayText(locale, "HyperClick")}
            value={status.ninjutsoHyperClick}
            hidden={status.ninjutsoHyperClick == null}
            disabled={disabled}
            onChange={(next) => control.applyNinjutsoSetting("hyper", next)}
          />
          {status.ninjutsoSlamClick ? (
            <div id="ninjutso-slam-row" className="lighting-speed-row">
              <div className="setting-heading tight"><div><h2>{displayText(locale, "Slam-Click")}</h2></div></div>
              <Segmented
                id="ninjutso-slam-options"
                className="three"
                ariaLabel={displayText(locale, "Slam-Click")}
                options={["Low", "Medium", "High"].map((value) => ({ value, label: value }))}
                value={status.ninjutsoSlamClick}
                disabled={disabled}
                onChange={(value) => control.applyNinjutsoSetting("slam", value)}
              />
            </div>
          ) : null}
          <small className="setting-note">
            {t(locale, "adv.clickNote")}
          </small>
    </article>
  );
}

export function IncottCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const staged = snapshot.pending.keys.some((key) => key.startsWith("incott-"));
  const times = status.incottFireKeyTimes ?? 1;
  const interval = status.incottFireKeyIntervalMs ?? 0;
  return (
    <article
      id="incott-settings"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="incott-receiver-led incott-fire-key"
    >
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.receiverRapidFire")}</h2></div>
      </div>
      {/* Absent over the cable: there is no dongle to light up. */}
      {status.incottReceiverLedMode != null ? (
        <div className="field-label">
          <span>{t(locale, "adv.dongleLed")}</span>
          <OptionMenu
            id="incott-receiver-led"
            ariaLabel={t(locale, "adv.dongleLed")}
            options={[
              { value: 0, label: t(locale, "adv.ledConnectRate") },
              { value: 1, label: t(locale, "adv.ledBatteryStatus") },
              { value: 2, label: t(locale, "adv.ledBatteryWarning") },
            ]}
            value={status.incottReceiverLedMode}
            onChange={(next) => control.applyIncottReceiverLed(next)}
          />
        </div>
      ) : null}
      {status.incottFireKeyTimes != null ? (
        <>
          <div className="field-label spaced">
            <span>{t(locale, "adv.fireKeyTimes")}</span>
            <OptionMenu
              id="incott-fire-key-times"
              ariaLabel={t(locale, "adv.fireKeyTimes")}
              options={[
                // 0 is not "off": it fires continuously while the button is
                // held and stops on release.
                { value: 0, label: t(locale, "adv.fireKeyHold") },
                { value: 1, label: "1" },
                { value: 2, label: "2" },
                { value: 3, label: "3" },
              ]}
              value={times}
              onChange={(next) => control.applyIncottFireKey(next, interval)}
            />
          </div>
          <label className="field-label spaced">
            {t(locale, "adv.fireKeyInterval")}
            <input
              id="incott-fire-key-interval"
              type="number"
              min={0}
              max={255}
              step={1}
              value={interval}
              onChange={(event) => {
                const next = Number(event.currentTarget.value);
                if (Number.isFinite(next)) {
                  control.applyIncottFireKey(times, Math.min(255, Math.max(0, Math.round(next))));
                }
              }}
            />
          </label>
        </>
      ) : null}
    </article>
  );
}

export function FinalmouseCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const slx = isSlxStatus(status);
  const slxColor = status.finalmouseIndicatorColor ?? null;
  const colorHex = slxColor
    ? `#${[slxColor.r, slxColor.g, slxColor.b].map((c) => c.toString(16).padStart(2, "0")).join("")}`
    : "#ffffff";
  const staged = snapshot.pending.keys.some((key) => key.startsWith("finalmouse-"));
  const ledOptions = slx
    ? [
      { value: 0, label: t(locale, "adv.ledOff") },
      { value: 1, label: t(locale, "adv.batteryIndicator") },
      { value: 2, label: t(locale, "adv.customColor") },
      { value: SLX_INDICATOR_TMR_DS, label: "TMR-DS" },
    ]
    : [
      { value: 0, label: t(locale, "adv.ledOff") },
      { value: 1, label: t(locale, "adv.batteryIndicator") },
      { value: 2, label: t(locale, "adv.solidWhite") },
    ];
  return (
    <article
      id="finalmouse-settings"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="finalmouse-dongle-led finalmouse-tournament-scroll finalmouse-tournament-timeout"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.dongleTournament")}</h2></div></div>
      <div className="field-label">
        <span>{t(locale, "adv.dongleLed")}</span>
        <OptionMenu
          id="finalmouse-dongle-led"
          ariaLabel={t(locale, "adv.dongleLed")}
          options={ledOptions}
          value={status.finalmouseDongleLedMode ?? 0}
          onChange={(next) => control.applyFinalmouseSetting("dongleLed", next)}
        />
      </div>
      {slx && status.finalmouseDongleLedMode === 2 ? (
        <div className="field-label spaced">
          <span>{t(locale, "adv.customColor")}</span>
          <StageColorPicker
            color={colorHex}
            label={t(locale, "adv.customColor")}
            disabled={snapshot.settingInProgress}
            onCommit={(value) => {
              const hex = value.replace("#", "");
              if (hex.length === 6) {
                control.applyFinalmouseIndicatorColor(
                  Number.parseInt(hex.slice(0, 2), 16),
                  Number.parseInt(hex.slice(2, 4), 16),
                  Number.parseInt(hex.slice(4, 6), 16),
                );
              }
            }}
          />
        </div>
      ) : null}
      <div className="field-label spaced">
        <span>{t(locale, "adv.tournamentScroll")}</span>
        <OptionMenu
          id="finalmouse-tournament-scroll"
          ariaLabel={t(locale, "adv.tournamentScroll")}
          options={[
            { value: 0, label: t(locale, "adv.ledOff") },
            { value: 1, label: t(locale, "adv.scrollUp") },
            { value: 2, label: t(locale, "adv.scrollDown") },
            { value: 3, label: t(locale, "adv.bothDirections") },
          ]}
          value={status.finalmouseTournamentScrollMode ?? 0}
          onChange={(next) => control.applyFinalmouseSetting("tournamentScroll", next)}
        />
      </div>
      <div className="field-label spaced">
        <span>{t(locale, "adv.passthrough")}</span>
        <OptionMenu
          id="finalmouse-tournament-timeout"
          ariaLabel={t(locale, "adv.passthrough")}
          options={[
            { value: 100, label: "100 ms" },
            { value: 500, label: "500 ms" },
            { value: 1000, label: t(locale, "adv.oneSecond") },
            { value: 1500, label: t(locale, "adv.halfSeconds") },
          ]}
          value={status.finalmouseTournamentScrollTimeoutMs ?? 100}
          onChange={(next) => control.applyFinalmouseSetting("tournamentTimeout", next)}
        />
      </div>
    </article>
  );
}

type TmrReadings = NonNullable<ReturnType<typeof slxTmr>>;

function tmrSidesDiffer(tmr: TmrReadings): boolean {
  if (tmr.relL !== tmr.relR || tmr.hystL !== tmr.hystR) return true;
  if (tmrChoice(tmrModes(tmr), "both") === "ultraclick") return false;
  return tmr.modeL !== tmr.modeR || tmr.intL !== tmr.intR || tmr.thrL !== tmr.thrR;
}

function tmrModes(tmr: TmrReadings | null, draftFrom?: TmrReadings | null, plainAnalog = false) {
  const choice = (mode: number, intent: number | null, previous?: number) =>
    mode === SLX_CLICK_ANALOG && intent == null && previous !== SLX_CLICK_MECHANICAL && !plainAnalog
      ? null : slxClickChoice(mode, intent);
  return {
    left: tmr && choice(tmr.modeL, tmr.intL, draftFrom?.modeL),
    right: tmr && choice(tmr.modeR, tmr.intR, draftFrom?.modeR),
  };
}

function tmrShownModes(snapshot: ControlSnapshot, tmr: TmrReadings) {
  const live = slxTmr(snapshot.deviceStatus);
  const staged = snapshot.pending.keys.includes("finalmouse-click-mode");
  const plainAnalog = snapshot.deviceStatus?.finalmouseUltraclickSupported !== true && live?.intL == null && live?.intR == null;
  return { staged, modes: tmrModes(tmr, staged ? live : null, plainAnalog), reportedModes: tmrModes(live, null, plainAnalog) };
}

function tmrChoice({ left, right }: ReturnType<typeof tmrModes>, scope: "left" | "right" | "both") {
  if (scope === "left") return left;
  if (scope === "right") return right;
  if (left == null || right == null) return null;
  return left === right ? left : "mixed";
}

function TmrSideControl({ snapshot, side, both }: {
  snapshot: ControlSnapshot;
  side: "left" | "right";
  both?: boolean;
}): ReactNode {
  const status = snapshot.status;
  const tmr = slxTmr(status);
  if (!status || !tmr) return null;
  const locale = snapshot.preferences.locale;
  const src = both ? "left" : side;
  const suffix = both ? "both" : side;
  const blocked = slxUltraclickBlock(snapshot.deviceStatus);
  const { staged, modes, reportedModes } = tmrShownModes(snapshot, tmr);
  const mode = tmrChoice(modes, suffix);
  const reported = tmrChoice(reportedModes, suffix);
  const ultra = mode === "ultraclick";
  const mixed = mode === "mixed";
  const pending = staged && ((suffix !== "right" && modes.left !== reportedModes.left)
    || (suffix !== "left" && modes.right !== reportedModes.right));
  const busy = snapshot.settingInProgress || slxButtonWritesBlocked(snapshot.deviceStatus)
    || status.finalmouseProfileActive !== snapshot.deviceStatus?.finalmouseProfileActive;
  const travel = slxTravelKnown(snapshot.deviceStatus);
  const modeLabel = (value: typeof reported) => value === null ? t(locale, "diag.unknown")
    : value === "mixed" ? t(locale, "tmr.mixed")
    : value === "ultraclick" ? t(locale, "tmr.ultraclick")
    : t(locale, value === SLX_CLICK_ANALOG ? "tmr.analog" : "tmr.mechanical");
  const reportedLabel = reported === "mixed"
    ? `${t(locale, "tmr.leftClick")} · ${modeLabel(reportedModes.left)} / ${t(locale, "tmr.rightClick")} · ${modeLabel(reportedModes.right)}`
    : modeLabel(reported);
  const rel = src === "left" ? tmr.relL : tmr.relR;
  const intent = src === "left" ? tmr.intL : tmr.intR;
  const thr = ultra ? SLX_ULTRACLICK_STEPS : src === "left" ? tmr.thrL : tmr.thrR;
  const hyst = src === "left" ? tmr.hystL : tmr.hystR;
  const uncalibrated = (suffix !== "right" && tmr.thrL === 0) || (suffix !== "left" && tmr.thrR === 0);
  const analog = ultra || mode === SLX_CLICK_ANALOG;
  const sideLabel = both
    ? t(locale, "super.both")
    : side === "left" ? t(locale, "tmr.leftClick") : t(locale, "tmr.rightClick");
  const applyMode = both ? control.applyFinalmouseClickModeBoth : (value: SlxClickChoice) => control.applyFinalmouseClickMode(side, value);
  const applyRelease = both ? control.applyFinalmouseReleaseBoth : (value: number) => control.applyFinalmouseRelease(side, value);
  const applyIntent = both ? control.applyFinalmouseIntentBoth : (enabled: boolean) => control.applyFinalmouseIntent(side, enabled);
  const applyActuation = both ? control.applyFinalmouseTmrActuationBoth : (value: number) => control.applyFinalmouseTmrActuation(side, value);
  const applyRt = both ? control.applyFinalmouseRtSensitivityBoth : (value: number) => control.applyFinalmouseRtSensitivity(side, value);
  const mixedOption = { value: -1, label: t(locale, "tmr.mixed"), disabled: true };
  const chooseShared = (actuation: boolean) => {
    const label = t(locale, actuation ? "tmr.actuation" : "tmr.rtSensitivity");
    const { actuationMinSteps, actuationMaxSteps, rtMinUm, rtMaxUm, rtStepUm } = SLX_TMR;
    const [min, max, step] = actuation ? [actuationMinSteps, actuationMaxSteps, 1] : [rtMinUm, rtMaxUm, rtStepUm];
    const options = Array.from({ length: (max - min) / step + 1 }, (_, i) => {
      const value = min + i * step;
      return { value, label: actuation ? `${tmrStepsToMm(value).toFixed(2)} mm` : `${value} µm` };
    });
    return (
      <div className="field-label">
        <span>{label}</span>
        <OptionMenu
          id={`finalmouse-${actuation ? "actuation" : "rt"}-both`}
          ariaLabel={`${sideLabel} · ${label} · ${mixedOption.label}`}
          options={[mixedOption, ...options]}
          value={-1}
          disabled={busy || !travel || (!actuation && !slxResetEditable(status, suffix))}
          onChange={value => actuation ? applyActuation(tmrStepsToMm(value)) : applyRt(value)}
        />
      </div>
    );
  };
  return (
    <div className="tmr-side" data-side={both ? "both" : side} role="group" aria-label={displayText(locale, sideLabel)}>
      <div className="field-label">
        <span>{displayText(locale, sideLabel)}</span>
        <OptionMenu<SlxClickChoice | "mixed">
          id={`finalmouse-click-mode-${suffix}`}
          ariaLabel={`${sideLabel} · ${modeLabel(mode)}`}
          options={[
            { value: "mixed", label: t(locale, "tmr.mixed"), hidden: !mixed, disabled: true },
            { value: SLX_CLICK_MECHANICAL, label: t(locale, "tmr.mechanical") },
            { value: SLX_CLICK_ANALOG, label: t(locale, "tmr.analog"), disabled: uncalibrated },
            { value: "ultraclick", label: t(locale, "tmr.ultraclick"), disabled: !!blocked || uncalibrated },
          ]}
          value={mode}
          disabled={busy}
          onChange={(next) => { if (next !== "mixed") applyMode(next); }}
        />
      </div>
      {pending ? (
        <small className="setting-note" role="status">
          {snapshot.pending.busy ? t(locale, "pend.applying") : t(locale, "tmr.pending")}
          {" · "}{tp(locale, "tmr.reported", { mode: reportedLabel })}
        </small>
      ) : null}
      {ultra ? <small className="setting-note">{t(locale, "tmr.ultraNote")}</small> : null}
      {mixed ? <small className="setting-note">{t(locale, "tmr.chooseMode")}</small> : null}
      <div className="field-label spaced">
        <span>{t(locale, "tmr.release")}</span>
        <OptionMenu
          id={`finalmouse-release-${suffix}`}
          ariaLabel={displayText(locale, `${sideLabel} ${t(locale, "tmr.release")}`)}
          options={[
            { ...mixedOption, hidden: !both || tmr.relL === tmr.relR },
            { value: SLX_RELEASE_NORMAL, label: t(locale, "tmr.releaseNormal") },
            { value: SLX_RELEASE_EARLY, label: t(locale, "tmr.releaseEarly") },
            { value: SLX_RELEASE_LATE, label: t(locale, "tmr.releaseLate") },
          ]}
          value={both && tmr.relL !== tmr.relR ? -1 : rel}
          disabled={busy || tmr.relL == null || tmr.relR == null}
          onChange={(next) => applyRelease(next)}
        />
      </div>
      {both && !mixed && !ultra && tmr.thrL !== tmr.thrR ? chooseShared(true) : !mixed && thr !== null && thr > 0 && thr <= SLX_TMR.actuationMaxSteps ? (
        <StepperSlider
          id={`finalmouse-actuation-${suffix}`}
          label={t(locale, "tmr.actuation")}
          badge={ultra ? t(locale, "adv.locked") : undefined}
          value={thr}
          min={SLX_TMR.actuationMinSteps}
          max={SLX_TMR.actuationMaxSteps}
          step={1}
          scale={["0.01 mm", "0.20 mm", "0.40 mm"]}
          formatValue={(shown) => `${tmrStepsToMm(shown).toFixed(2)} mm`}
          disabled={busy || ultra || !travel}
          pendingKey="finalmouse-tmr"
          onCommit={(next) => applyActuation(tmrStepsToMm(next))}
        />
      ) : null}
      {both && tmr.hystL !== tmr.hystR ? chooseShared(false) : hyst !== null ? (
        <StepperSlider
          id={`finalmouse-rt-${suffix}`}
          label={t(locale, "tmr.rtSensitivity")}
          value={hyst}
          min={SLX_TMR.rtMinUm}
          max={SLX_TMR.rtMaxUm}
          step={SLX_TMR.rtStepUm}
          scale={[`${SLX_TMR.rtMinUm} µm`, `${SLX_TMR.rtRecommendedUm} µm`, `${SLX_TMR.rtMaxUm} µm`]}
          formatValue={(shown) => `${shown} µm`}
          disabled={busy || !travel || !slxResetEditable(status, suffix)}
          pendingKey="finalmouse-tmr"
          onCommit={(next) => applyRt(next)}
        />
      ) : null}
      <div className="stat-row">
        <span>{t(locale, "tmr.smartRt")}</span>
        <output id={`finalmouse-srt-${suffix}`}>{t(locale, both && tmr.modeL !== tmr.modeR ? "tmr.mixed"
          : (src === "left" ? tmr.modeL : tmr.modeR) === SLX_CLICK_ANALOG ? "tmr.enabled" : "tmr.disabled")}</output>
      </div>
      {both && analog && !ultra && tmr.intL != null && tmr.intR != null && tmr.intL !== tmr.intR ? (
        <div className="field-label">
          <span>{t(locale, "tmr.intentTrigger")}</span>
          <OptionMenu
            id="finalmouse-intent-both"
            ariaLabel={`${sideLabel} · ${t(locale, "tmr.intentTrigger")} · ${mixedOption.label}`}
            options={[mixedOption, { value: 1, label: t(locale, "common.on") }, { value: 0, label: t(locale, "common.off") }]}
            value={-1}
            disabled={busy || !analog}
            onChange={value => applyIntent(value === 1)}
          />
        </div>
      ) : !mixed && mode !== null && intent !== null ? (
        <SwitchRow
          id={`finalmouse-intent-${suffix}`}
          label={t(locale, "tmr.intentTrigger")}
          value={ultra || (intent & SLX_CLICK_INTENT_OFF) === SLX_CLICK_INTENT_ON}
          disabled={!analog || ultra || busy || tmr.intL == null || tmr.intR == null}
          onChange={(enabled) => applyIntent(enabled)}
        />
      ) : null}
      {uncalibrated ? (
        <small className="setting-note">{t(locale, "tmr.uncalibrated")}</small>
      ) : null}
    </div>
  );
}

const SLX_TRAVEL_TICKS = [0, 100, 200, 300, 400];

function SlxTravel({ snapshot, tmr, locale }: { snapshot: ControlSnapshot; tmr: TmrReadings; locale: InterfaceLocale }): ReactNode {
  const { modes } = tmrShownModes(snapshot, tmr);
  const point = (mode: SlxClickChoice | null, steps: number | null) => {
    if (!steps || (mode !== SLX_CLICK_ANALOG && mode !== "ultraclick")) return null;
    return (mode === "ultraclick" ? SLX_ULTRACLICK_STEPS : steps) * 10;
  };
  return (
    <TravelGraph
      locale={locale}
      subscribe={control.subscribeSlxTravel}
      maximum={400}
      ticks={SLX_TRAVEL_TICKS}
      tickLabel={(um) => (um / 1000).toFixed(1)}
      format={(um) => `${(um / 1000).toFixed(2)} mm`}
      thresholds={[point(modes.left, tmr.thrL), point(modes.right, tmr.thrR)]}
    />
  );
}

/**
 * Starlight X TMR-DS actuation (xpanel `/tmr-ds`). Gated to SLX hardware:
 * Ultralight X has no analog switches, so this card never renders there.
 */
export function TmrDsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const [mode, setMode] = useState<"auto" | "both" | "independent">("auto");
  const tmr = status ? slxTmr(status) : null;
  if (!status || !isSlxStatus(status) || tmr === null) return null;
  const locale = snapshot.preferences.locale;
  const independent = mode === "independent" || (mode === "auto" && tmrSidesDiffer(tmr));
  const blocked = slxUltraclickBlock(snapshot.deviceStatus);
  const staged = snapshot.pending.keys.some((key) => key === "finalmouse-click-mode" || key === "finalmouse-tmr");
  return (
    <article
      id="finalmouse-tmr-settings"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="finalmouse-click-mode finalmouse-tmr"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "tmr.title")}</h2></div></div>
      <Segmented
        className="two"
        ariaLabel={t(locale, "tmr.title")}
        options={[
          { value: "both", label: t(locale, "super.both") },
          { value: "independent", label: t(locale, "super.independent") },
        ]}
        value={independent ? "independent" : "both"}
        disabled={snapshot.settingInProgress}
        onChange={(next) => setMode(next)}
      />
      {blocked && blocked !== "calibration" ? <small className="setting-note">{t(locale, blocked === "driver" ? "tmr.driver"
        : blocked === "firmware" ? "tmr.firmware" : "tmr.missing")}</small> : null}
      {status.finalmouseProfileActive !== snapshot.deviceStatus?.finalmouseProfileActive
        ? <small className="setting-note">{t(locale, "tmr.profileFirst")}</small> : null}
      {independent ? (
        <>
          <TmrSideControl snapshot={snapshot} side="left" />
          <TmrSideControl snapshot={snapshot} side="right" />
        </>
      ) : (
        <TmrSideControl snapshot={snapshot} side="left" both />
      )}
      <SlxTravel snapshot={snapshot} tmr={tmr} locale={locale} />
      <small className="setting-note">{t(locale, "tmr.srtNote")}</small>
      <small className="setting-note">{t(locale, "tmr.rec")}</small>
    </article>
  );
}

/**
 * Starlight X PerfectPolling (xpanel `/perfect-polling`). Display-only in
 * xpanel too: a fixed 250 µs end-to-end pipeline with nothing to tune.
 */
export function PerfectPollingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status || !isSlxStatus(status)) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="finalmouse-perfect-polling" className="setting-card">
      <div className="setting-heading compact">
        <div><h2>{t(locale, "pp.title")}</h2></div>
        <output id="perfect-polling-output">{t(locale, "pp.enabled")}</output>
      </div>
      <div className="stat-row">
        <span>{t(locale, "pp.latency")}</span>
        <output id="perfect-polling-latency">{displayText(locale, "250 µs (.25 ms)")}</output>
      </div>
      <small className="setting-note">{t(locale, "pp.body")}</small>
    </article>
  );
}

/**
 * Starlight X onboard profiles (xpanel `/profiles`): up to five named
 * profiles with an active selector and per-profile enable flags.
 */
export function FinalmouseProfilesCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const roster = slxProfiles(status);
  if (!status || roster === null) return null;
  const locale = snapshot.preferences.locale;
  const [renaming, setRenaming] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");
  const staged = snapshot.pending.keys.some((key) => key === "finalmouse-profile");
  const options = Array.from({ length: roster.count }, (_, index) => ({
    value: index,
    label: roster.names[index] ?? tp(locale, "fprof.profileName", { n: index + 1 }),
  }));
  return (
    <article
      id="finalmouse-profiles"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key="finalmouse-profile"
    >
      <div className="setting-heading compact"><div><h2>{t(locale, "fprof.title")}</h2></div></div>
      <div className="field-label">
        <span>{t(locale, "fprof.active")}</span>
        <OptionMenu
          id="finalmouse-profile-active"
          ariaLabel={t(locale, "fprof.active")}
          options={options}
          value={roster.active}
          onChange={(next) => control.applyFinalmouseProfileActive(next)}
        />
      </div>
      {options.map((option) => {
        const index = option.value;
        const bit = roster.enabledMask === null ? true : (roster.enabledMask & (1 << index)) !== 0;
        const toggleLabel = bit ? t(locale, "fprof.disable") : t(locale, "fprof.enable");
        return (
          <div key={index}>
            <div className="stat-row">
              <span>{displayText(locale, option.label)}</span>
              <span className="profile-row-actions">
                {roster.enabledMask !== null ? (
                  <SwitchButton
                    id={`finalmouse-profile-enable-${index}`}
                    value={bit}
                    label={displayText(locale, `${toggleLabel}: ${option.label}`)}
                    onChange={(next) => control.applyFinalmouseProfileEnabled(index, next)}
                  />
                ) : null}
                <button
                  type="button"
                  aria-label={displayText(locale, `${t(locale, "fprof.rename")}: ${option.label}`)}
                  onClick={() => {
                    setDraftName(option.label);
                    setRenaming(index);
                  }}
                >
                  {t(locale, "fprof.renameApply")}
                </button>
              </span>
            </div>
            {renaming === index ? (
              <span className="profile-rename">
                <input
                  id={`finalmouse-profile-name-${index}`}
                  type="text"
                  maxLength={31}
                  aria-label={t(locale, "fprof.rename")}
                  placeholder={t(locale, "fprof.renamePlaceholder")}
                  value={draftName}
                  onChange={(event) => setDraftName(event.currentTarget.value)}
                />
                <button
                  type="button"
                  disabled={snapshot.settingInProgress || draftName.trim() === ""}
                  onClick={() => {
                    control.applyFinalmouseProfileName(index, draftName);
                    setRenaming(null);
                  }}
                >
                  {t(locale, "fprof.renameApply")}
                </button>
              </span>
            ) : null}
          </div>
        );
      })}
    </article>
  );
}

export function EggFilterCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="egg-filter-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.filters")}</h2></div></div>
      <SwitchRow
        id="slamclick-filter-toggle"
        label={t(locale, "adv.slamclickFilter")}
        value={status.slamclickFilter}
        onChange={(next) => control.applyEggFilter("slamclick", next)}
      />
      <SwitchRow
        id="motion-jitter-filter-toggle"
        label={t(locale, "adv.jitterFilter")}
        value={status.motionJitterFilter}
        onChange={(next) => control.applyEggFilter("motionJitter", next)}
        hidden={status.motionJitterFilter == null}
      />
      <SwitchRow
        id="egg-glass-mode-toggle"
        label={t(locale, "adv.glassMode")}
        value={status.eggGlassMode}
        onChange={(next) => control.applyEggGlassMode(next)}
        hidden={status.eggSupportsGlassMode !== true}
      />
    </article>
  );
}

export function EggSpdtCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="egg-spdt-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.gxMode")}</h2></div></div>
      {(["left", "right"] as const).map((side, index) => {
        const label = side === "left" ? t(locale, "adv.leftButton") : t(locale, "adv.rightButton");
        return (
          <div key={side} className={`field-label${index > 0 ? " spaced" : ""}`}>
            <span>{displayText(locale, label)}</span>
            <OptionMenu
              id={`${side}-spdt-select`}
              ariaLabel={displayText(locale, label)}
              options={["Off", "GX Safe", "GX Speed"].map((mode) => ({ value: mode, label: mode }))}
              value={(side === "left" ? status.leftSpdtMode : status.rightSpdtMode) ?? "Off"}
              onChange={(next) => control.applyEggSpdtMode(side, next as EggSpdtMode)}
            />
          </div>
        );
      })}
    </article>
  );
}

/**
 * The sensor controls only a "v2" mouse carries (OP1/XM2 8K v2 and the 4K v2
 * wireless pair). Angle tuning is a raw signed byte in this firmware, so it is
 * a typed field with Apply rather than a slider labelled in degrees the driver
 * never promised.
 */
export function EggV2SensorCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const stored = status.eggAngleTuning ?? 0;
  const [tuning, setTuning] = useState<number>(stored);
  useEffect(() => {
    setTuning(stored);
  }, [stored]);
  const valid = Number.isInteger(tuning) && tuning >= -127 && tuning <= 127;
  return (
    <article id="egg-v2-sensor-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.eggSensor")}</h2></div></div>
      <div className="egg-angle-row">
        <label htmlFor="egg-angle-tuning">
          <span>{t(locale, "adv.eggAngleTuning")}</span>
          <small className="setting-note">{t(locale, "adv.eggAngleTuningNote")}</small>
        </label>
        <div className="egg-angle-field">
          <input
            id="egg-angle-tuning"
            className="egg-tile-field"
            type="number"
            min={-127}
            max={127}
            step={1}
            value={tuning}
            disabled={snapshot.settingInProgress}
            onChange={(event) => setTuning(Number(event.currentTarget.value))}
          />
          <button
            id="apply-egg-angle-tuning"
            className="om-btn egg-action-button"
            type="button"
            disabled={!valid || snapshot.settingInProgress || tuning === stored}
            onClick={() => control.applyEggAngleTuning(tuning)}
          >
            {t(locale, "common.apply")}
          </button>
        </div>
      </div>
      <SwitchRow
        id="egg-force-max-fps-toggle"
        label={t(locale, "adv.eggForceMaxFps")}
        value={status.eggForceMaxFps}
        onChange={(next) => control.applyEggForceMaxFps(next)}
      />
      <SwitchRow
        id="egg-led-lift-off-toggle"
        label={t(locale, "adv.eggLedLiftOff")}
        value={status.eggLedLiftOffDisabled}
        onChange={(next) => control.applyEggLedLiftOff(next)}
      />
      {status.eggCpiDownshift != null ? (
        <div className="field-label spaced">
          <span>{t(locale, "adv.eggCpiDownshift")}</span>
          <OptionMenu
            id="egg-cpi-downshift-select"
            ariaLabel={t(locale, "adv.eggCpiDownshift")}
            options={EGG_CPI_DOWNSHIFT_OPTIONS.map((mode) => ({
              value: mode,
              label: t(locale, ({
                "Default": "adv.eggDownshiftDefault",
                "Medium Timer Only": "adv.eggDownshiftMediumTimer",
                "Light Timer Only": "adv.eggDownshiftLightTimer",
                "Force Off": "adv.eggDownshiftForceOff",
              } as const)[mode]),
            }))}
            value={status.eggCpiDownshift}
            onChange={(next) => control.applyEggCpiDownshift(next as EggCpiDownshift)}
          />
        </div>
      ) : null}
      {status.eggSmoothingTuning != null ? (
        <div className="field-label spaced">
          <span>{t(locale, "adv.eggSmoothingTuning")}</span>
          <OptionMenu
            id="egg-smoothing-tuning-select"
            ariaLabel={t(locale, "adv.eggSmoothingTuning")}
            options={EGG_SMOOTHING_TUNING_OPTIONS.map((mode) => ({
              value: mode,
              label: t(locale, ({
                "Force Off": "adv.eggSmoothingForceOff",
                "Ripple Control Off": "adv.eggSmoothingRippleOff",
                "Ripple Control On": "adv.eggSmoothingRippleOn",
              } as const)[mode]),
            }))}
            value={status.eggSmoothingTuning}
            onChange={(next) => control.applyEggSmoothingTuning(next as EggSmoothingTuning)}
          />
        </div>
      ) : null}
    </article>
  );
}

/**
 * Swaps the primary buttons for left-hand use. The mapping card cannot express
 * it — the firmware refuses to move whichever button is primary in the current
 * handedness — so it needs its own switch.
 */
export function EggHandedCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="egg-handed-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.eggHandedTitle")}</h2></div></div>
      <SwitchRow
        id="egg-handed-toggle"
        label={t(locale, "adv.eggHanded")}
        value={status.eggLeftHanded}
        onChange={(next) => control.applyEggLeftHanded(next)}
      />
      <small className="setting-note">{t(locale, "adv.eggHandedNote")}</small>
      <small className="setting-note">{t(locale, "adv.eggHandedReset")}</small>
    </article>
  );
}

export function EggPollingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const divider = snapshot.eggPollingDivider;

  const valid = divider !== null && Number.isInteger(divider) && divider > 0 && divider <= 255;
  return (
    <Collapsible
      id="egg-polling-settings"
      className="egg-experimental"
      overline={t(locale, "set.experimental")}
      title={t(locale, "set.experimentalTitle")}
      open={snapshot.preferences.expandSections}
    >
      <article className="setting-card egg-form-card">
        <div className="setting-heading"><div><h2>{t(locale, "adv.dividerTitle")}</h2></div></div>
        <p className="egg-warning">
          {t(locale, "adv.dividerWarning")}
        </p>
        <label>
          {t(locale, "adv.divider8k")}
          <input
            id="egg-polling-divider"
            type="number"
            min={1}
            max={255}
            step={1}
            value={divider ?? ""}
            onChange={(event) => control.setEggPollingDivider(
              event.currentTarget.value === "" ? null : Number(event.currentTarget.value),
            )}
          />
        </label>
        <small id="egg-polling-result" className="setting-note">
{displayText(locale, valid
            ? tp(locale, "adv.dividerResult", { hz: (8000 / divider).toLocaleString(undefined, { maximumFractionDigits: 2 }) })
            : t(locale, "adv.dividerHint"))}
        </small>
        <button
          id="apply-egg-polling"
          className="egg-action-button"
          type="button"
          onClick={() => divider !== null && control.applyEggPollingDivider(divider)}
        >
          {t(locale, "adv.applyDivider")}
        </button>
      </article>
    </Collapsible>
  );
}

function CpiStageRow({
  index,
  stage,
  locale,
  limits,
}: {
  index: number;
  stage: { x: number; y: number };
  locale: InterfaceLocale;
  limits: CpiLimits;
}): ReactNode {
  const [split, setSplit] = useState(stage.x !== stage.y);
  const [x, setX] = useState(stage.x);
  const [y, setY] = useState(stage.y);
  useEffect(() => {
    setSplit(stage.x !== stage.y);
    setX(stage.x);
    setY(stage.y);
  }, [stage.x, stage.y]);
  // HTML measures `step` from `min`, and the v2 grid changes base above 10,000
  // CPI — 10-CPI below it, 50 above. A 50 step on a 10 minimum would flag every
  // valid value as a mismatch and spin to ones the mouse rejects, so the fields
  // keep the fine step and the mouse's own rounding is applied on Apply.
  const applyStage = (): void => {
    const nextX = snapCpiToDevice(x, limits);
    const nextY = split ? snapCpiToDevice(y, limits) : nextX;
    setX(nextX);
    setY(nextY);
    control.applyEggCpiStage(index, nextX, nextY);
  };
  return (
    <div>
      <strong>{tp(locale, "adv.stage", { n: index + 1 })}</strong>
      <label className="egg-split-toggle">
        <input type="checkbox" checked={split} onChange={(event) => setSplit(event.currentTarget.checked)} />
        {" "}{t(locale, "adv.separateXY")}
      </label>
      <div className="egg-tile-pair">
        <label className="egg-tile-label">
          X
          <input
            className="egg-tile-field"
            type="number"
            min={limits.min}
            max={limits.max}
            step={limits.stepLow}
            value={x}
            onChange={(event) => setX(Number(event.currentTarget.value))}
          />
        </label>
        <label className="egg-tile-label">
          Y
          <input
            className="egg-tile-field"
            type="number"
            min={limits.min}
            max={limits.max}
            step={limits.stepLow}
            value={y}
            disabled={!split}
            onChange={(event) => setY(Number(event.currentTarget.value))}
          />
        </label>
      </div>
      <button type="button" onClick={applyStage}>
        {t(locale, "adv.applyStage")}
      </button>
    </div>
  );
}

export function EggCpiCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const stages = status.eggCpiStages;
  const levels = status.eggCpiLevels ?? 0;
  // The mouse's own limits, not a hardcoded 50–26,000: the v2 generation takes
  // 10–30,000 CPI in 10-CPI steps up to 10,000 and 50-CPI steps above.
  const limits = {
    min: status.eggCpiMin ?? 50,
    max: status.eggCpiMax ?? 26_000,
    stepLow: status.eggCpiStepLow ?? 50,
    stepHigh: status.eggCpiStepHigh ?? 50,
  };
  return (
    <Collapsible
      id="egg-cpi-settings"
      className="egg-collapsible"
      overline="SENSOR"
      title={t(locale, "adv.cpiStages")}
      open={snapshot.preferences.expandSections}
    >
      <article className="setting-card">
        <div className="field-label">
          <span>{t(locale, "adv.enabledStages")}</span>
          <OptionMenu
            id="egg-cpi-levels"
            ariaLabel={t(locale, "adv.enabledStages")}
            options={[1, 2, 3, 4].map((value) => ({
              value,
              label: tp(locale, "adv.stageCount", { n: value, s: value === 1 ? "" : "s" }),
            }))}
            value={levels}
            onChange={(next) => control.applyEggCpiLevels(next)}
          />
        </div>
        <div id="egg-cpi-stage-list">
          {stages?.slice(0, levels).map((stage, index) => (
            <CpiStageRow key={index} index={index} stage={stage} locale={locale} limits={limits} />
          ))}
        </div>
      </article>
    </Collapsible>
  );
}

/**
 * Two genuinely different kinds of control share one card.
 *
 * `RAZER_BUTTON_CONTROLS` are cross-assignable to each other's action or
 * Disabled. `RAZER_TOGGLE_CONTROLS` only switch between their own captured
 * factory action and Disabled — cross-assigning those has never been tested on
 * hardware, so the driver does not offer it and neither does this. The two
 * families deliberately share no control names, which is what keeps one
 * group's rows from reading the other's state out of the single
 * `razerButtonMappings` dict. (A Naga's options include "Scroll Up"/"Scroll
 * Down" as plain actions; it has no toggle controls, so nothing collides.)
 *
 * Laid out with `button-remap-list`/`button-remap-row` to match
 * `MxMasterButtonsCard`, the other remap card in this same tab.
 */

/** OptionMenu sentinel: picking this starts a key capture instead of a mapping. */
const RAZER_KEY_OPTION = "__razer_key__";

export function RazerButtonCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const standard = snapshot.status?.razerButtonMappings;
  // On the Viper Mini, written values only: its firmware answers a class `0x02`
  // read with whichever layer was written last, so a "read" of Hypershift is
  // the Standard value and must not be shown as if it were the layer's
  // contents. The Naga honours the layer, so its driver reports a real read.
  const hypershift = snapshot.status?.razerHypershiftMappings;
  const layerWritable = snapshot.status?.razerHypershiftWritable === true;
  // Only the models whose firmware was checked for the key encoding offer it —
  // the Viper Mini stores `02 02 <mods> <usage>` where the older clients have
  // no keyboard write at all.
  const keyCapable = control.supportsRazerKeyMapping();
  const [layer, setLayer] = useState(0);
  const [capturing, setCapturing] = useState<{ control: RazerButtonControl; layer: number } | null>(null);
  useEffect(() => {
    setCapturing(null);
    setLayer(0);
  }, [snapshot.activeDeviceKey]);
  // A capture belongs to the layer it was started on; switching layers drops it
  // rather than writing the key to a layer the user is no longer looking at.
  useEffect(() => {
    setCapturing(null);
  }, [layer]);
  useEffect(() => {
    if (!capturing) return undefined;
    // A modifier pressed and released with nothing else is a binding of its
    // own: the button sends Ctrl, Shift or Alt alone (usage 0xe0..0xe3, which a
    // Viper Mini confirmed sends a real Control press and release in `wev`).
    let lone: string | null = null;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isModifierCode(event.code)) {
        lone = event.code;
        return;
      }
      lone = null;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setCapturing(null);
        return;
      }
      if (event.repeat) return;
      const usage = hidKeyUsage(event.code);
      if (usage === null) return;
      const mods = (event.ctrlKey ? RAZER_KEY_MODIFIERS.ctrl ?? 0 : 0)
        | (event.shiftKey ? RAZER_KEY_MODIFIERS.shift ?? 0 : 0)
        | (event.altKey ? RAZER_KEY_MODIFIERS.alt ?? 0 : 0)
        | (event.metaKey ? RAZER_KEY_MODIFIERS.meta ?? 0 : 0);
      control.applyRazerKeyMapping(capturing.control, { mods, usage }, capturing.layer);
      setCapturing(null);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (!lone || lone !== event.code) return;
      lone = null;
      event.preventDefault();
      event.stopPropagation();
      const usage = hidKeyUsage(event.code);
      if (usage === null) return;
      control.applyRazerKeyMapping(capturing.control, { mods: 0, usage }, capturing.layer);
      setCapturing(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [capturing]);
  if (!standard) return null;
  const mappings = layer === 1 ? (hypershift ?? {}) : standard;
  const busy = snapshot.settingInProgress;
  const rows: Array<{
    key: string;
    pendingKey: string;
    name: string;
    current: string;
    options: readonly string[];
    locked: boolean;
  }> = [];
  // The wheel press and the bottom button are model-specific: only a model
  // whose firmware answers for them contributes a row. A model with its own
  // layout (the Naga's side grid) sends the order with its status.
  const order = (snapshot.status?.razerButtonControls
    ?? ["leftClick", "scrollClick", "rightClick", "mouse4", "mouse5", "dpiButton"]) as readonly RazerButtonControl[];
  const options = (snapshot.status?.razerButtonOptions ?? RAZER_BUTTON_MAPPINGS) as readonly string[];
  // A model that lists its own controls has every one of them, so a control
  // with no value is unread rather than absent and keeps its row.
  const listsControls = snapshot.status?.razerButtonControls !== undefined;
  for (const con of order) {
    const current = mappings[con];
    // On Hypershift a control nobody has written to yet is unknown, not absent:
    // keep the row so it can be set, and show it as unread.
    if (!current && layer === 0 && !listsControls) continue;
    if (layer === 1 && con === RAZER_LOCKED_BUTTON_CONTROL) continue;
    rows.push({
      key: `razer-button-${con}`,
      // Matches the controller's pending key, which marks Hypershift edits.
      pendingKey: `razer-button-${con}${layer === 1 ? "-hypershift" : ""}`,
      name: RAZER_BUTTON_CONTROL_LABEL[con] ?? con,
      current: current ?? "",
      options,
      // Left Click is fixed on the Standard layer — Synapse enforces the same
      // restriction, and the driver throws rather than send it.
      locked: con === RAZER_LOCKED_BUTTON_CONTROL,
    });
  }
  for (const con of layer === 1 ? [] : RAZER_TOGGLE_CONTROLS) {
    const current = mappings[con];
    if (!current) continue;
    const info = RAZER_TOGGLE_CONTROL_INFO[con];
    rows.push({
      key: `razer-toggle-${con}`,
      pendingKey: `razer-toggle-${con}`,
      name: info.label,
      current,
      options: [info.enabledLabel, "Disabled"],
      locked: false,
    });
  }
  if (rows.length === 0) return null;
  const anyStaged = snapshot.pending.keys.some((key) => key.startsWith("razer-button-") || key.startsWith("razer-toggle-"));
  const lockedName = rows.find((row) => row.locked)?.name;
  return (
    <article id="razer-button-settings" className={`setting-card${anyStaged ? " is-staged" : ""}`}>
      {/*
        No count badge here, unlike MxMasterButtonsCard. Its control count is
        worth showing because it varies per device once virtual and
        firmware-locked controls are filtered out; this set is fixed per model,
        so a badge would only ever repeat the same number.
      */}
      <div className="setting-heading compact">
        <div><h2>{t(locale, "adv.mapping")}</h2></div>
      </div>
      {layerWritable ? (
        <Segmented
          id="razer-button-layer"
          ariaLabel={t(locale, "adv.razerLayer")}
          options={[
            { value: 0, label: t(locale, "adv.razerLayerStandard") },
            { value: 1, label: t(locale, "adv.razerLayerHypershift") },
          ]}
          value={layer}
          onChange={setLayer}
        />
      ) : null}
      <div className="button-remap-list">
        {rows.map((row) => {
          const staged = snapshot.pending.keys.includes(row.pendingKey);
          const known = row.current !== "" && row.options.includes(row.current);
          const rowControl = row.key.startsWith("razer-button-")
            ? row.key.slice("razer-button-".length) as RazerButtonControl
            : null;
          const applyRazerRow = (value: string): void => {
            if (value === RAZER_KEY_OPTION && rowControl) {
              setCapturing({ control: rowControl, layer });
              return;
            }
            if (row.key.startsWith("razer-button-")) {
              control.applyRazerButtonMapping(
                row.key.slice("razer-button-".length) as RazerButtonControl,
                value as RazerButtonMapping,
                layer,
              );
            } else {
              control.applyRazerToggleControl(
                row.key.slice("razer-toggle-".length) as RazerToggleControl,
                value,
              );
            }
          };
          return (
            <div
              key={row.key}
              className={`button-remap-row${staged ? " is-staged" : ""}`}
              data-pending-key={row.pendingKey}
            >
              <span>{displayText(locale, row.name)}</span>
              {row.locked ? <output>{row.current ? displayText(locale, row.current) : t(locale, "adv.razerLayerUnknown")}</output> : capturing?.control === rowControl && capturing?.layer === layer ? (
                <span className="button-remap-capture">
                  <small className="setting-note">{t(locale, "adv.pressKey")}</small>
                  <button type="button" className="ghost" onClick={() => setCapturing(null)}>
                    {t(locale, "common.cancel")}
                  </button>
                </span>
              ) : (
                <OptionMenu
                  id={row.key}
                  ariaLabel={displayText(locale, row.name)}
                  options={[
                    ...(known
                      ? []
                      : [{ value: row.current, label: row.current || t(locale, "adv.razerLayerUnknown"), disabled: true }]),
                    ...row.options.map((option) => ({ value: option, label: option })),
                    ...(keyCapable && rowControl
                      ? [{ value: RAZER_KEY_OPTION, label: t(locale, "adv.keyboardShortcut") }]
                      : []),
                  ]}
                  // "" selects the unread option above, so the closed menu
                  // reads "Not read" rather than a bare dash.
                  value={row.current}
                  disabled={busy}
                  onChange={applyRazerRow}
                />
              )}
            </div>
          );
        })}
      </div>
      {lockedName ? (
        <small className="setting-note">
          {tp(locale, "adv.razerLocked", { name: lockedName })}
        </small>
      ) : null}
    </article>
  );
}

export function EggButtonCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const filters = status.eggMulticlickFilters;
  const mappings = status.eggButtonMappings;
  if (!filters || !mappings) return null;
  return (
    <Collapsible
      id="egg-button-settings"
      className="egg-collapsible"
      overline="BUTTONS"
      title={t(locale, "adv.eggButtonTitle")}
      open={snapshot.preferences.expandSections}
    >
      <article className="setting-card">
        <div id="egg-button-list">
          {EGG_BUTTON_NAMES.map((name, index) => {
            const gxActive = index === 0
              ? status.leftSpdtMode !== "Off"
              : index === 1 ? status.rightSpdtMode !== "Off" : false;
            const current = mappings[index];
            const known = EGG_BUTTON_MAPPINGS.includes(current as EggButtonMapping);
            // The mouse reports a multiclick filter per physical click button
            // only — five of the seven names, the wheel pair excluded — and
            // refuses a write for the rest, so those tiles keep the mapping
            // row and lose the debounce field.
            const hasFilter = index < filters.length;
            return (
              <div key={name}>
                <strong>{displayText(locale, name)}</strong>
                {hasFilter ? (
                  <label className="egg-tile-label stacked">
                    {t(locale, "adv.multiclick")}
                    <input
                      className="egg-tile-field"
                      type="number"
                      min={0}
                      max={25}
                      step={1}
                      defaultValue={filters[index]}
                      key={`multiclick-${index}-${filters[index]}`}
                      disabled={gxActive}
                      onChange={(event) => control.applyEggMulticlick(
                        index as EggButtonIndex,
                        Number(event.currentTarget.value),
                      )}
                    />
                  </label>
                ) : null}
                <div className="egg-tile-label stacked">
                  <span>{t(locale, "adv.mapping")}</span>
                  <OptionMenu
                    id={`egg-button-${index}`}
                    ariaLabel={displayText(locale, `${name} ${t(locale, "adv.mapping")}`)}
                    options={[
                      ...(known ? [] : [{ value: current, label: current, disabled: true }]),
                      ...EGG_BUTTON_MAPPINGS.map((mapping) => ({ value: mapping, label: mapping })),
                    ]}
                    value={current}
                    onChange={(next) => control.applyEggButtonMapping(
                      index as EggButtonIndex,
                      next as EggButtonMapping,
                    )}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </article>
    </Collapsible>
  );
}

export function PulsarProCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="pulsar-pro-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "adv.proAdvanced")}</h2></div></div>
      <SwitchRow
        id="wheel-acceleration-toggle"
        label={t(locale, "adv.wheelAccel")}
        value={status.wheelAcceleration}
        onChange={(next) => control.applyProSetting("wheelAcceleration", next)}
      />
      <div className="field-label spaced">
        <span>{t(locale, "adv.angleTuning")}</span>
        <OptionMenu
          id="angle-tuning-select"
          ariaLabel={t(locale, "adv.angleTuning")}
          options={Array.from({ length: 61 }, (_, index) => index - 30).map((angle) => ({
            value: angle,
            label: `${angle}°`,
          }))}
          value={status.angleTuning ?? 0}
          onChange={(next) => control.applyProSetting("angleTuning", next)}
        />
      </div>
      <div className="field-label spaced">
        <span>{t(locale, "adv.onboardProfile")}</span>
        <OptionMenu
          id="profile-select"
          ariaLabel={t(locale, "adv.onboardProfile")}
          options={[1, 2, 3, 4, 5, 6].map((value) => ({
            value,
            label: tp(locale, "adv.profileOpt", { n: value }),
          }))}
          value={status.activeProfile ?? 1}
          onChange={(next) => control.applyProSetting("profile", next)}
        />
      </div>
    </article>
  );
}

/**
 * Numbered onboard profiles, for devices that expose a plain set the user can
 * switch between. Driven entirely by `profileCount` / `activeProfile`, so it
 * stays brand-agnostic — unlike the Logitech onboard-profile editor, which
 * edits profile *contents* rather than just selecting one.
 */
export function OnboardProfileCard({ snapshot, children }: {
  snapshot: ControlSnapshot;
  children?: ReactNode;
}): ReactNode {
  const status = snapshot.status;
  if (!status || !status.profileCount || status.activeProfile == null) return null;
  const locale = snapshot.preferences.locale;
  return (
    <article id="onboard-profile-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "prof.onboardTitle")}</h2></div></div>
      <div className="field-label spaced">
        <span>{t(locale, "prof.activeProfile")}</span>
        <OptionMenu
          id="onboard-profile-select"
          ariaLabel={t(locale, "prof.activeProfile")}
          options={Array.from({ length: status.profileCount }, (_, index) => index + 1).map((value) => ({
            value,
            // Devices that store their own names show them; the rest number.
            label: status.profileNames?.[value - 1] ?? tp(locale, "adv.profileOpt", { n: value }),
          }))}
          value={status.activeProfile}
          onChange={(next) => control.applyProfileSelection(next)}
        />
      </div>
      {children}
      <p className="field-note">
        {t(locale, "prof.profileStores")}
      </p>
    </article>
  );
}

const KSNAKE_MACRO_TYPES: ReadonlyArray<readonly [KsnakeMacroStep["type"], string]> = [
  [1, "Modifier"],
  [2, "Keyboard"],
  [3, "Mouse"],
];

const KSNAKE_MACRO_ACTIONS: ReadonlyArray<readonly [KsnakeMacroStep["action"], string]> = [
  [1, "Press"],
  [2, "Release"],
];

const KSNAKE_KEY_LABELS: Readonly<Record<number, string>> = {
  0: "None",
  4: "A", 5: "B", 6: "C", 7: "D", 8: "E", 9: "F", 10: "G", 11: "H", 12: "I", 13: "J",
  14: "K", 15: "L", 16: "M", 17: "N", 18: "O", 19: "P", 20: "Q", 21: "R", 22: "S", 23: "T",
  24: "U", 25: "V", 26: "W", 27: "X", 28: "Y", 29: "Z",
  40: "Enter", 41: "Escape", 42: "Backspace", 43: "Tab", 44: "Space",
  79: "Right", 80: "Left", 81: "Down", 82: "Up",
  58: "F1", 59: "F2", 60: "F3", 61: "F4", 62: "F5", 63: "F6",
  64: "F7", 65: "F8", 66: "F9", 67: "F10", 68: "F11", 69: "F12",
};

const KSNAKE_MOUSE_LABELS: Readonly<Record<number, string>> = {
  0: "None",
  1: "Left button",
  2: "Right button",
  4: "Middle button",
  8: "Back button",
  16: "Forward button",
};

const KSNAKE_MODIFIER_LABELS: Readonly<Record<number, string>> = {
  1: "Left Ctrl", 2: "Left Shift", 4: "Left Alt", 8: "Left GUI",
  16: "Right Ctrl", 32: "Right Shift", 64: "Right Alt", 128: "Right GUI",
};

const KSNAKE_MODIFIER_BY_EVENT_CODE: Readonly<Record<string, number>> = {
  ControlLeft: 1,
  ShiftLeft: 2,
  AltLeft: 4,
  MetaLeft: 8,
  OSLeft: 8,
  ControlRight: 16,
  ShiftRight: 32,
  AltRight: 64,
  MetaRight: 128,
  OSRight: 128,
};

const KSNAKE_KEY_CODE_BY_EVENT_CODE: Readonly<Record<string, number>> = {
  ...Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter, index) => [`Key${letter}`, 4 + index])),
  ...Object.fromEntries(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((digit, index) => [`Digit${digit}`, 30 + index])),
  Enter: 40,
  Escape: 41,
  Backspace: 42,
  Tab: 43,
  Space: 44,
  Minus: 45,
  Equal: 46,
  BracketLeft: 47,
  BracketRight: 48,
  Backslash: 49,
  Semicolon: 51,
  Quote: 52,
  Backquote: 53,
  Comma: 54,
  Period: 55,
  Slash: 56,
  CapsLock: 57,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, 58 + index])),
  PrintScreen: 70,
  ScrollLock: 71,
  Pause: 72,
  Insert: 73,
  Home: 74,
  PageUp: 75,
  Delete: 76,
  End: 77,
  PageDown: 78,
  ArrowRight: 79,
  ArrowLeft: 80,
  ArrowDown: 81,
  ArrowUp: 82,
  NumLock: 83,
  NumpadDivide: 84,
  NumpadMultiply: 85,
  NumpadSubtract: 86,
  NumpadAdd: 87,
  NumpadEnter: 88,
  ...Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`Numpad${index + 1}`, 89 + index])),
  Numpad0: 98,
  NumpadDecimal: 99,
};

const KSNAKE_MOUSE_CODE_BY_BUTTON: Readonly<Record<number, number>> = {
  0: 1,
  1: 4,
  2: 2,
  3: 8,
  4: 16,
};

function ksnakeMacroCodeLabel(type: KsnakeMacroStep["type"], code: number): string {
  if (type === 1) return KSNAKE_MODIFIER_LABELS[code] ?? `Modifier mask ${code}`;
  if (type === 2) return KSNAKE_KEY_LABELS[code] ?? `Keyboard code ${code}`;
  return KSNAKE_MOUSE_LABELS[code] ?? `Mouse code ${code}`;
}

function ksnakeMacroStepFromKeyboard(
  event: KeyboardEvent,
  action: KsnakeMacroStep["action"],
): KsnakeMacroStep | null {
  const modifier = KSNAKE_MODIFIER_BY_EVENT_CODE[event.code];
  if (modifier !== undefined) return { type: 1, action, delayMs: 0, code: modifier };
  const code = KSNAKE_KEY_CODE_BY_EVENT_CODE[event.code];
  return code === undefined ? null : { type: 2, action, delayMs: 0, code };
}

function ksnakeMacroStepFromMouse(
  button: number,
  action: KsnakeMacroStep["action"],
): KsnakeMacroStep | null {
  const code = KSNAKE_MOUSE_CODE_BY_BUTTON[button];
  return code === undefined ? null : { type: 3, action, delayMs: 0, code };
}

function ksnakeMacroStepLabel(step: KsnakeMacroStep): string {
  return `${step.action === 1 ? "Press" : "Release"} · ${ksnakeMacroCodeLabel(step.type, step.code)}`;
}

type KsnakeMacroTimingMode = "no-delay" | "recorded" | "fixed";

function applyKsnakeMacroTiming(
  steps: readonly KsnakeMacroStep[],
  timingMode: KsnakeMacroTimingMode,
  fixedDelayMs: number,
): KsnakeMacroStep[] {
  return steps.map((step) => ({
    ...step,
    delayMs: timingMode === "no-delay"
      ? 0
      : timingMode === "fixed"
        ? fixedDelayMs
        : step.delayMs,
  }));
}

function cloneKsnakeMacroProfile(profile: KsnakeMacroProfile | undefined): KsnakeMacroProfile {
  return { steps: (profile?.steps ?? []).map((step) => ({ ...step })) };
}

/**
 * Onboard macro editor for the shared K-snake/M2-NEX protocol. The physical
 * button assignment remains in ButtonMappingCard; this card edits the macro
 * slot that an assignment points at.
 */
export function KsnakeMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const isNoirKsnake = isNoirKsnakeStatus(status);
  const macroCapable = status?.ui?.family === "ksnake" || isNoirKsnake;
  // Keep the card usable while an older hot-reloaded controller snapshot is
  // still missing the newly added field. Treat that state as "not loaded" so
  // the local editor is prepared instead of silently hiding the card.
  const profiles = snapshot.ksnakeMacros ?? null;
  const [slot, setSlot] = useState(0);
  const [draft, setDraft] = useState<KsnakeMacroProfile | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [timingMode, setTimingMode] = useState<KsnakeMacroTimingMode>("no-delay");
  const [fixedDelayMs, setFixedDelayMs] = useState(10);
  const [recordedSteps, setRecordedSteps] = useState<KsnakeMacroStep[]>([]);
  const recordedStepsRef = useRef<KsnakeMacroStep[]>([]);
  const recordingOriginalStepsRef = useRef<KsnakeMacroStep[] | null>(null);
  const recordingClockRef = useRef<number | null>(null);
  const recorderFocusRef = useRef<HTMLElement | null>(null);
  const staged = snapshot.pending.keys.includes("ksnake-macros");
  const disabled = snapshot.settingInProgress || snapshot.pending.busy;
  const controlsDisabled = disabled || isRecording;

  useEffect(() => {
    if (profiles) setDraft(cloneKsnakeMacroProfile(profiles[slot]));
  }, [profiles, slot]);

  useEffect(() => {
    if (macroCapable
      && profiles === null
      && !snapshot.ksnakeMacrosLoading
      && snapshot.ksnakeMacrosError === null) {
      control.loadKsnakeMacros();
    }
  }, [macroCapable, profiles, snapshot.ksnakeMacrosLoading, snapshot.ksnakeMacrosError]);

  const appendRecordedStep = (step: KsnakeMacroStep): void => {
    const now = performance.now();
    const previous = recordingClockRef.current;
    recordingClockRef.current = now;
    const delayMs = previous === null
      ? 0
      : Math.min(65535, Math.max(0, Math.round(now - previous)));
    const next = [...recordedStepsRef.current];
    // M2-NEX interprets the delay stored on an event as the pause after that
    // event. The interval measured before the new event therefore belongs to
    // the previously recorded step, not to the new step itself.
    if (next.length > 0 && previous !== null) {
      next[next.length - 1] = { ...next[next.length - 1], delayMs };
    }
    next.push({ ...step, delayMs: 0 });
    recordedStepsRef.current = next;
    setRecordedSteps(next);
  };

  const finishRecording = (): void => {
    const next = applyKsnakeMacroTiming(recordedStepsRef.current, timingMode, fixedDelayMs);
    setIsRecording(false);
    setDraft({ steps: next });
    setRecordedSteps([]);
    recordedStepsRef.current = [];
    recordingOriginalStepsRef.current = null;
    recordingClockRef.current = null;
  };

  const cancelRecording = (): void => {
    const original = recordingOriginalStepsRef.current ?? [];
    setIsRecording(false);
    setDraft({ steps: original.map((step) => ({ ...step })) });
    setRecordedSteps([]);
    recordedStepsRef.current = [];
    recordingOriginalStepsRef.current = null;
    recordingClockRef.current = null;
  };

  const changeTimingMode = (next: KsnakeMacroTimingMode): void => {
    setTimingMode(next);
    // Apply the selected preset to an existing draft as well, so switching to
    // Fast or Fixed does not require recording the same macro again.
    if (!isRecording && next !== "recorded" && draft) {
      setDraft({ steps: applyKsnakeMacroTiming(draft.steps, next, fixedDelayMs) });
    }
  };

  const changeFixedDelay = (value: string): void => {
    const next = Math.min(65535, Math.max(0, Number(value) || 0));
    setFixedDelayMs(next);
    if (!isRecording && timingMode === "fixed" && draft) {
      setDraft({ steps: applyKsnakeMacroTiming(draft.steps, "fixed", next) });
    }
  };

  const startRecording = (): void => {
    if (disabled || isRecording || !draft) return;
    recordingOriginalStepsRef.current = draft.steps.map((step) => ({ ...step }));
    recordedStepsRef.current = [];
    setRecordedSteps([]);
    recordingClockRef.current = performance.now();
    setIsRecording(true);
  };

  useEffect(() => {
    if (!isRecording) return undefined;

    // The Record button keeps focus after it is clicked. Keyboard events then
    // target that button, and the recorder-control guard (correctly) ignores
    // them as UI input. Move focus to a neutral capture surface so the first
    // physical key pressed after starting a recording is captured.
    recorderFocusRef.current?.focus();

    const isRecorderControl = (target: EventTarget | null): boolean => (
      target instanceof Element && Boolean(target.closest("[data-macro-recorder-control]"))
    );

    const onKeyDown = (event: KeyboardEvent): void => {
      if (isRecorderControl(event.target)) return;
      if (event.code === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finishRecording();
        return;
      }
      if (event.repeat) return;
      const step = ksnakeMacroStepFromKeyboard(event, 1);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedStep(step);
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (isRecorderControl(event.target)) return;
      const step = ksnakeMacroStepFromKeyboard(event, 2);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedStep(step);
    };

    const onMouseDown = (event: MouseEvent): void => {
      if (isRecorderControl(event.target)) return;
      const step = ksnakeMacroStepFromMouse(event.button, 1);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedStep(step);
    };

    const onMouseUp = (event: MouseEvent): void => {
      if (isRecorderControl(event.target)) return;
      const step = ksnakeMacroStepFromMouse(event.button, 2);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedStep(step);
    };

    const onContextMenu = (event: MouseEvent): void => {
      if (isRecorderControl(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [isRecording]);

  if (!status || !macroCapable) return null;

  const updateStep = (index: number, change: Partial<KsnakeMacroStep>): void => {
    setDraft((current) => current
      ? { steps: current.steps.map((step, stepIndex) => stepIndex === index ? { ...step, ...change } : step) }
      : current);
  };
  const addStep = (): void => {
    setDraft((current) => current
      ? { steps: [...current.steps, { type: 2, action: 1, delayMs: 0, code: 0 }] }
      : current);
  };
  const removeStep = (index: number): void => {
    setDraft((current) => current
      ? { steps: current.steps.filter((_, stepIndex) => stepIndex !== index) }
      : current);
  };

  if (snapshot.ksnakeMacrosLoading) {
    return (
      <article id="ksnake-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{t(locale, "macro.loading")}</p>
      </article>
    );
  }

  if (snapshot.ksnakeMacrosError !== null) {
    return (
      <article id="ksnake-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{displayText(locale, snapshot.ksnakeMacrosError)}</p>
        <div className="setting-action"><button type="button" onClick={() => control.loadKsnakeMacros()}>{t(locale, "set.retry")}</button></div>
      </article>
    );
  }

  if (!profiles || !draft) return null;
  return (
    <article id="ksnake-macro-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading ksnake-macro-heading">
        <div>
          <h2>{t(locale, "macro.build")}</h2>
          <p className="ksnake-macro-lead">{t(locale, "macro.lead")}</p>
        </div>
      </div>
      <p className="ksnake-macro-notice">
        {displayText(locale, isNoirKsnake ? t(locale, "macro.noticeWriteOnly") : t(locale, "macro.notice"))}
      </p>
      <label className="ksnake-macro-slot-picker">
        <span>{t(locale, "macro.slotLabel")}</span>
        <select value={slot} disabled={controlsDisabled} onChange={(event) => setSlot(Number(event.currentTarget.value))}>
          {profiles.map((profile, index) => {
            const stepCount = index === slot
              ? (isRecording ? recordedSteps.length : draft.steps.length)
              : profile.steps.length;
            return <option key={index} value={index}>{t(locale, "macro.option")} {index + 1}{displayText(locale, stepCount ? ` · ${tp(locale, "macro.steps", { n: stepCount })}` : ` · ${t(locale, "macro.empty")}`)}</option>;
          })}
        </select>
      </label>
      <section
        ref={recorderFocusRef}
        className={`ksnake-macro-recorder${isRecording ? " is-recording" : ""}`}
        aria-live="polite"
        aria-label={displayText(locale, "Macro input capture")}
        tabIndex={-1}
      >
        <div className="ksnake-macro-recorder-status">
          <span className="ksnake-macro-recorder-dot" aria-hidden="true" />
          <div>
            <strong>{displayText(locale, isRecording ? t(locale, "macro.recording") : t(locale, "macro.addActions"))}</strong>
            <span>{displayText(locale, isRecording
              ? tp(locale, "macro.eventsHint", { n: recordedSteps.length })
              : t(locale, "macro.recorderHint"))}</span>
          </div>
        </div>
        <div className="ksnake-macro-recorder-tools">
          <label className="ksnake-macro-timing-picker">
            <span>{t(locale, "macro.timing")}</span>
            <select
              value={timingMode}
              disabled={disabled || isRecording}
              data-macro-recorder-control
              onChange={(event) => changeTimingMode(event.currentTarget.value as KsnakeMacroTimingMode)}
            >
              <option value="no-delay">{t(locale, "macro.timingFast")}</option>
              <option value="recorded">{t(locale, "macro.timingRecorded")}</option>
              <option value="fixed">{t(locale, "macro.timingFixed")}</option>
            </select>
          </label>
          {timingMode === "fixed" ? (
            <label className="ksnake-macro-fixed-delay-picker">
              <span>{t(locale, "macro.delay")}</span>
              <span className="ksnake-macro-fixed-delay-control">
                <input
                  type="number"
                  min={0}
                  max={65535}
                  step={1}
                  aria-label={t(locale, "macro.delayAria")}
                  value={fixedDelayMs}
                  disabled={disabled || isRecording}
                  data-macro-recorder-control
                  onChange={(event) => changeFixedDelay(event.currentTarget.value)}
                />
                <small>ms</small>
              </span>
            </label>
          ) : null}
          {isRecording ? (
            <div className="ksnake-macro-recorder-actions">
              <button className="ksnake-macro-stop" type="button" data-macro-recorder-control onClick={finishRecording}>{t(locale, "macro.stopRecording")}</button>
              <button className="ksnake-macro-cancel" type="button" data-macro-recorder-control onClick={cancelRecording}>{t(locale, "set.cancel")}</button>
            </div>
          ) : (
            <div className="ksnake-macro-recorder-actions">
              <button className="ksnake-macro-record" type="button" data-macro-recorder-control onClick={startRecording} disabled={disabled}>{t(locale, "macro.recordInput")}</button>
              <button className="ksnake-macro-manual-add" type="button" data-macro-recorder-control onClick={addStep} disabled={controlsDisabled}>
                <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                {t(locale, "macro.addManually")}
              </button>
            </div>
          )}
        </div>
      </section>
      {isRecording ? (
        <div className="ksnake-macro-recording-list">
          <div className="ksnake-macro-recording-list-heading">
            <span>{t(locale, "macro.liveEvents")}</span>
            <span>{tp(locale, "macro.events", { n: recordedSteps.length })}</span>
          </div>
          {recordedSteps.length === 0 ? (
            <p className="ksnake-macro-recording-empty">{t(locale, "macro.recordingEmpty")}</p>
          ) : (
            <ol>
              {recordedSteps.map((step, index) => (
                <li key={`${slot}-recording-${index}`}>
                  <span className="ksnake-macro-recording-step-number">{displayText(locale, String(index + 1).padStart(2, "0"))}</span>
                  <strong>{displayText(locale, ksnakeMacroStepLabel(step))}</strong>
                  <small>{displayText(locale, timingMode === "no-delay"
                    ? "Fast"
                    : timingMode === "fixed"
                      ? `${fixedDelayMs} ms`
                      : step.delayMs > 0
                        ? `After +${step.delayMs} ms`
                        : index === recordedSteps.length - 1 ? "Waiting…" : "Next")}</small>
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : (
        <div className="ksnake-macro-steps">
          {draft.steps.length === 0 ? (
            <div className="ksnake-macro-empty">
              <strong>{t(locale, "macro.noActions")}</strong>
              <span>{t(locale, "macro.noActionsHint")}</span>
            </div>
          ) : null}
          {draft.steps.map((step, index) => (
            <div className="ksnake-macro-step" key={`${slot}-${index}`}>
              <span className="ksnake-macro-step-number">{displayText(locale, String(index + 1).padStart(2, "0"))}</span>
              <label className="ksnake-macro-step-field">
                <span>{t(locale, "macro.colInput")}</span>
                <select
                  aria-label={displayText(locale, `Macro ${slot + 1} step ${index + 1} type`)}
                  value={step.type}
                  disabled={controlsDisabled}
                  onChange={(event) => updateStep(index, { type: Number(event.currentTarget.value) as KsnakeMacroStep["type"] })}
                >
                  {KSNAKE_MACRO_TYPES.map(([value, label]) => <option key={value} value={value}>{displayText(locale, label)}</option>)}
                </select>
              </label>
              <label className="ksnake-macro-step-field">
                <span>{t(locale, "macro.colAction")}</span>
                <select
                  aria-label={displayText(locale, `Macro ${slot + 1} step ${index + 1} action`)}
                  value={step.action}
                  disabled={controlsDisabled}
                  onChange={(event) => updateStep(index, { action: Number(event.currentTarget.value) as KsnakeMacroStep["action"] })}
                >
                  {KSNAKE_MACRO_ACTIONS.map(([value, label]) => <option key={value} value={value}>{displayText(locale, label)}</option>)}
                </select>
              </label>
              <label className="ksnake-macro-number ksnake-macro-code-field">{t(locale, "macro.colCode")}
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={step.code}
                  disabled={controlsDisabled}
                  onChange={(event) => updateStep(index, { code: Math.min(255, Math.max(0, Number(event.currentTarget.value) || 0)) })}
                />
              </label>
              <label className="ksnake-macro-number ksnake-macro-delay-field">{t(locale, "macro.colDelay")}
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={step.delayMs}
                  disabled={controlsDisabled}
                  onChange={(event) => updateStep(index, { delayMs: Math.min(65535, Math.max(0, Number(event.currentTarget.value) || 0)) })}
                />
              </label>
              <small className="ksnake-macro-preview" title={displayText(locale, ksnakeMacroCodeLabel(step.type, step.code))}>{displayText(locale, ksnakeMacroCodeLabel(step.type, step.code))}</small>
              <button type="button" className="ksnake-macro-delete" disabled={controlsDisabled} onClick={() => removeStep(index)} aria-label={tp(locale, "macro.removeStep", { n: index + 1 })} title={t(locale, "macro.removeStepTitle")}>
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="setting-action ksnake-macro-actions">
        <button className="ksnake-macro-save" type="button" onClick={() => control.applyKsnakeMacro(slot, draft)} disabled={controlsDisabled}>
          <Save size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.save")}
        </button>
        <button className="ksnake-macro-clear" type="button" onClick={() => setDraft({ steps: [] })} disabled={controlsDisabled || draft.steps.length === 0}>{t(locale, "macro.clearSlot")}</button>
      </div>
      <details className="ksnake-macro-help">
        <summary>{t(locale, "macro.helpToggle")}</summary>
        <p>{t(locale, "macro.helpBody")}</p>
      </details>
    </article>
  );
}

/**
 * Xiaomi Mi Gaming Mouse button bindings: each of the eight bindable buttons
 * gets either a custom key combo (modifier mask + HID key) or a macro (a list
 * of press/release events, optionally with a per-event delay before it).
 */
const XIAOMI_MODIFIER_BITS: ReadonlyArray<{ bit: number; label: string }> = [
  { bit: XIAOMI_KEY_MODIFIERS.LEFT_CTRL, label: "Ctrl" },
  { bit: XIAOMI_KEY_MODIFIERS.LEFT_SHIFT, label: "Shift" },
  { bit: XIAOMI_KEY_MODIFIERS.LEFT_ALT, label: "Alt" },
  { bit: XIAOMI_KEY_MODIFIERS.LEFT_WIN, label: "Win" },
  { bit: XIAOMI_KEY_MODIFIERS.RIGHT_CTRL, label: "R-Ctrl" },
  { bit: XIAOMI_KEY_MODIFIERS.RIGHT_SHIFT, label: "R-Shift" },
  { bit: XIAOMI_KEY_MODIFIERS.RIGHT_ALT, label: "R-Alt" },
  { bit: XIAOMI_KEY_MODIFIERS.RIGHT_WIN, label: "R-Win" },
];

const XIAOMI_KEY_CODE_BY_EVENT_CODE: Readonly<Record<string, number>> = {
  ...Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter, index) => [`Key${letter}`, XIAOMI_KEY_CODES.A + index])),
  ...Object.fromEntries(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((digit, index) => [`Digit${digit}`, XIAOMI_KEY_CODES.ONE + index])),
  Enter: XIAOMI_KEY_CODES.ENTER,
  Escape: XIAOMI_KEY_CODES.ESCAPE,
  Backspace: XIAOMI_KEY_CODES.BACKSPACE,
  Tab: XIAOMI_KEY_CODES.TAB,
  Space: XIAOMI_KEY_CODES.SPACE,
  Minus: XIAOMI_KEY_CODES.SUB,
  Equal: XIAOMI_KEY_CODES.EQUAL,
  BracketLeft: XIAOMI_KEY_CODES.SQR_BRKT_OPEN,
  BracketRight: XIAOMI_KEY_CODES.SQR_BRKT_CLOSE,
  Backslash: XIAOMI_KEY_CODES.BACKSLASH,
  Semicolon: XIAOMI_KEY_CODES.SEMICOLON,
  Quote: XIAOMI_KEY_CODES.APOSTROPHE,
  Backquote: XIAOMI_KEY_CODES.BACKTICK,
  Comma: XIAOMI_KEY_CODES.COMMA,
  Period: XIAOMI_KEY_CODES.DOT,
  Slash: XIAOMI_KEY_CODES.SLASH,
  CapsLock: XIAOMI_KEY_CODES.CAPS_LOCK,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, XIAOMI_KEY_CODES.F1 + index])),
  PrintScreen: XIAOMI_KEY_CODES.PRINT_SCREEN,
  ScrollLock: XIAOMI_KEY_CODES.SCROLL_LOCK,
  Pause: XIAOMI_KEY_CODES.PAUSE,
  Insert: XIAOMI_KEY_CODES.INSERT,
  Home: XIAOMI_KEY_CODES.HOME,
  PageUp: XIAOMI_KEY_CODES.PAGE_UP,
  Delete: XIAOMI_KEY_CODES.DELETE,
  End: XIAOMI_KEY_CODES.END,
  PageDown: XIAOMI_KEY_CODES.PAGE_DOWN,
  ArrowRight: XIAOMI_KEY_CODES.RIGHT_ARROW,
  ArrowLeft: XIAOMI_KEY_CODES.LEFT_ARROW,
  ArrowDown: XIAOMI_KEY_CODES.DOWN_ARROW,
  ArrowUp: XIAOMI_KEY_CODES.UP_ARROW,
  NumLock: XIAOMI_KEY_CODES.NUM_LOCK,
  NumpadDivide: XIAOMI_KEY_CODES.NUMPAD_DIV,
  NumpadMultiply: XIAOMI_KEY_CODES.NUMPAD_MULT,
  NumpadSubtract: XIAOMI_KEY_CODES.NUMPAD_SUB,
  NumpadAdd: XIAOMI_KEY_CODES.NUMPAD_ADD,
  NumpadEnter: XIAOMI_KEY_CODES.NUMPAD_ENTER,
  ...Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`Numpad${index + 1}`, XIAOMI_KEY_CODES.NUMPAD_1 + index])),
  Numpad0: XIAOMI_KEY_CODES.NUMPAD_0,
  NumpadDecimal: XIAOMI_KEY_CODES.NUMPAD_DOT,
  ControlLeft: XIAOMI_KEY_CODES.LEFT_CTRL,
  ShiftLeft: XIAOMI_KEY_CODES.LEFT_SHIFT,
  AltLeft: XIAOMI_KEY_CODES.LEFT_ALT,
  MetaLeft: XIAOMI_KEY_CODES.LEFT_WIN,
  OSLeft: XIAOMI_KEY_CODES.LEFT_WIN,
  ControlRight: XIAOMI_KEY_CODES.RIGHT_CTRL,
  ShiftRight: XIAOMI_KEY_CODES.RIGHT_SHIFT,
  AltRight: XIAOMI_KEY_CODES.RIGHT_ALT,
  MetaRight: XIAOMI_KEY_CODES.RIGHT_WIN,
  OSRight: XIAOMI_KEY_CODES.RIGHT_WIN,
};

const XIAOMI_KEY_CODE_NAMES: Readonly<Record<number, string>> = Object.fromEntries(
  Object.entries(XIAOMI_KEY_CODES).map(([name, code]) => [code, name.replace(/_/g, " ")]),
);

function xiaomiKeyCodeLabel(code: number): string {
  return XIAOMI_KEY_CODE_NAMES[code] ?? `0x${code.toString(16)}`;
}

function xiaomiMacroEventLabel(event: XiaomiMacroEvent): string {
  return `${event.state === 0 ? "Press" : "Release"} · ${xiaomiKeyCodeLabel(event.key)}`;
}

export function XiaomiMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const macroCapable = status?.ui?.family === "xiaomi";
  const bindings = snapshot.xiaomiBindings ?? null;
  const macros = snapshot.xiaomiMacros ?? null;

  const [button, setButton] = useState(0);
  const [mode, setMode] = useState<"combo" | "macro">("combo");
  const [modifiers, setModifiers] = useState(0);
  const [key, setKey] = useState<number>(XIAOMI_KEY_CODES.A);
  const [timing, setTiming] = useState<"no-delay" | "with-delay">("no-delay");
  const [events, setEvents] = useState<XiaomiMacroEvent[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedEvents, setRecordedEvents] = useState<XiaomiMacroEvent[]>([]);
  const recordedEventsRef = useRef<XiaomiMacroEvent[]>([]);
  const recordingClockRef = useRef<number | null>(null);
  const recorderFocusRef = useRef<HTMLElement | null>(null);
  // Tracks the last (device, button, content) triple the sync effect applied,
  // so a snapshot rebuild that leaves the selected button's binding/macro
  // unchanged does not clobber an in-progress draft. The device key resets
  // the sync state when the active device changes, discarding any draft.
  const syncedSelectionRef = useRef<{ device: string | null; button: number; signature: string } | null>(null);
  const lastDeviceKeyRef = useRef<string | null>(null);

  const staged = snapshot.pending.keys.includes(`xiaomi-combo-${button}`)
    || snapshot.pending.keys.includes(`xiaomi-macro-${button}`);
  const disabled = snapshot.settingInProgress || snapshot.pending.busy;
  const controlsDisabled = disabled || isRecording;

  // Cancel any in-progress recording when the active device changes, so keys
  // pressed during the switch cannot be recorded into the new device's draft.
  useEffect(() => {
    const deviceKey = snapshot.activeDeviceKey;
    if (lastDeviceKeyRef.current === null || lastDeviceKeyRef.current === deviceKey) {
      lastDeviceKeyRef.current = deviceKey;
      return;
    }
    lastDeviceKeyRef.current = deviceKey;
    setIsRecording(false);
    setRecordedEvents([]);
    recordedEventsRef.current = [];
    recordingClockRef.current = null;
  }, [snapshot.activeDeviceKey]);

  // Prepare the editor from the device snapshot whenever the selected button
  // changes or a read/apply completes.
  useEffect(() => {
    if (!bindings || !macros) return;
    const binding = bindings[button];
    if (!binding) return;
    // The snapshot arrays get new identity on every write (even for other
    // buttons), so re-syncing on every rebuild would clobber an in-progress
    // draft; only re-sync when the selected button's own content changed.
    const signature = JSON.stringify([binding, macros[button] ?? null]);
    const deviceKey = snapshot.activeDeviceKey;
    const synced = syncedSelectionRef.current;
    if (synced && synced.device === deviceKey && synced.button === button && synced.signature === signature) return;
    syncedSelectionRef.current = { device: deviceKey, button, signature };
    if (binding.mode === XIAOMI_KEY_COMBOS.MACROS_NO_DELAY || binding.mode === XIAOMI_KEY_COMBOS.MACROS_WITH_DELAY) {
      setMode("macro");
      setTiming(binding.mode === XIAOMI_KEY_COMBOS.MACROS_WITH_DELAY ? "with-delay" : "no-delay");
      setEvents((macros[button] ?? []).map((event) => ({ ...event })));
    } else if (binding.mode === XIAOMI_KEY_COMBOS.CUSTOM_KEY_COMBO) {
      setMode("combo");
      setModifiers(binding.modifiers ?? 0);
      setKey(binding.key ?? XIAOMI_KEY_CODES.A);
      setEvents([]);
    } else {
      setMode("combo");
      setModifiers(0);
      setKey(XIAOMI_KEY_CODES.A);
      setEvents([]);
    }
  }, [bindings, macros, button, snapshot.activeDeviceKey]);

  useEffect(() => {
    if (macroCapable
      && snapshot.xiaomiMacros === null
      && !snapshot.xiaomiMacrosLoading
      && snapshot.xiaomiMacrosError === null) {
      control.loadXiaomiMacros();
    }
  }, [macroCapable, snapshot.xiaomiMacros, snapshot.xiaomiMacrosLoading, snapshot.xiaomiMacrosError]);

  const appendRecordedEvent = (event: XiaomiMacroEvent): void => {
    const now = performance.now();
    const previous = recordingClockRef.current;
    recordingClockRef.current = now;
    const delayMs = previous === null
      ? 0
      : Math.min(65535, Math.max(0, Math.round(now - previous)));
    // Xiaomi stores the delay before each event, so the interval measured
    // before the new event belongs to the new event itself.
    const next = [...recordedEventsRef.current, { ...event, delayMs }];
    recordedEventsRef.current = next;
    setRecordedEvents(next);
  };

  const finishRecording = (): void => {
    const next = timing === "no-delay"
      ? recordedEventsRef.current.map((event) => ({ ...event, delayMs: 0 }))
      : recordedEventsRef.current.map((event) => ({ ...event }));
    setIsRecording(false);
    setEvents(next);
    setRecordedEvents([]);
    recordedEventsRef.current = [];
    recordingClockRef.current = null;
  };

  const cancelRecording = (): void => {
    setIsRecording(false);
    setRecordedEvents([]);
    recordedEventsRef.current = [];
    recordingClockRef.current = null;
  };

  const startRecording = (): void => {
    if (disabled || isRecording) return;
    recordedEventsRef.current = [];
    setRecordedEvents([]);
    recordingClockRef.current = performance.now();
    setIsRecording(true);
  };

  useEffect(() => {
    if (!isRecording) return undefined;

    // The Record button keeps focus after it is clicked. Keyboard events then
    // target that button, and the recorder-control guard (correctly) ignores
    // them as UI input. Move focus to a neutral capture surface so the first
    // physical key pressed after starting a recording is captured.
    recorderFocusRef.current?.focus();

    const isRecorderControl = (target: EventTarget | null): boolean => (
      target instanceof Element && Boolean(target.closest("[data-macro-recorder-control]"))
    );

    const onKeyDown = (event: KeyboardEvent): void => {
      if (isRecorderControl(event.target)) return;
      if (event.code === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finishRecording();
        return;
      }
      if (event.repeat) return;
      const code = XIAOMI_KEY_CODE_BY_EVENT_CODE[event.code];
      if (code === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedEvent({ key: code, state: 0, delayMs: 0 });
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (isRecorderControl(event.target)) return;
      const code = XIAOMI_KEY_CODE_BY_EVENT_CODE[event.code];
      if (code === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      appendRecordedEvent({ key: code, state: 1, delayMs: 0 });
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [isRecording]);

  if (!status || !macroCapable) return null;

  const updateEvent = (index: number, change: Partial<XiaomiMacroEvent>): void => {
    setEvents((current) => current.map((event, eventIndex) => eventIndex === index ? { ...event, ...change } : event));
  };
  const addEvent = (): void => {
    setEvents((current) => [...current, { key: XIAOMI_KEY_CODES.A, state: 0, delayMs: 0 }]);
  };
  const removeEvent = (index: number): void => {
    setEvents((current) => current.filter((_, eventIndex) => eventIndex !== index));
  };
  const saveMacro = (): void => {
    const macroMode = timing === "with-delay" ? XIAOMI_KEY_COMBOS.MACROS_WITH_DELAY : XIAOMI_KEY_COMBOS.MACROS_NO_DELAY;
    const next = timing === "no-delay"
      ? events.map((event) => ({ ...event, delayMs: 0 }))
      : events.map((event) => ({ ...event }));
    control.applyXiaomiMacro(button, macroMode, next);
  };

  if (snapshot.xiaomiMacrosLoading) {
    return (
      <article id="xiaomi-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{t(locale, "macro.xmLoading")}</p>
      </article>
    );
  }

  if (snapshot.xiaomiMacrosError !== null) {
    return (
      <article id="xiaomi-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{displayText(locale, snapshot.xiaomiMacrosError)}</p>
        <div className="setting-action"><button type="button" onClick={() => control.loadXiaomiMacros()}>{t(locale, "set.retry")}</button></div>
      </article>
    );
  }

  if (!bindings || !macros) return null;

  return (
    <article id="xiaomi-macro-settings" className={`setting-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading ksnake-macro-heading">
        <div>
          <h2>{t(locale, "macro.build")}</h2>
          <p className="ksnake-macro-lead">{t(locale, "macro.xmLead")}</p>
        </div>
      </div>
      <label className="ksnake-macro-slot-picker">
        <span>{t(locale, "macro.xmButton")}</span>
        <select value={button} disabled={controlsDisabled} onChange={(event) => setButton(Number(event.currentTarget.value))}>
          {XIAOMI_BUTTON_NAMES.map((name, index) => {
            const entry = bindings[index];
            const label = entry ? (xiaomiBindingLabel(entry) ?? "Unknown") : "…";
            return <option key={index} value={index}>{displayText(locale, `${name} · ${label}`)}</option>;
          })}
        </select>
      </label>
      <Segmented
        className="two"
        ariaLabel={displayText(locale, "Binding type")}
        options={[
          { value: "combo", label: t(locale, "macro.xmCombo") },
          { value: "macro", label: t(locale, "macro.xmMacro") },
        ]}
        value={mode}
        disabled={controlsDisabled}
        onChange={(next) => setMode(next)}
      />
      {mode === "combo" ? (
        <section className="xiaomi-macro-combo">
          <p className="field-note">{t(locale, "macro.xmComboHint")}</p>
          <fieldset className="xiaomi-macro-modifiers">
            <legend>{t(locale, "macro.xmModifiers")}</legend>
            {XIAOMI_MODIFIER_BITS.map(({ bit, label }) => (
              <label key={bit} className="xiaomi-macro-modifier">
                <input
                  type="checkbox"
                  checked={(modifiers & bit) !== 0}
                  disabled={controlsDisabled}
                  onChange={(event) => setModifiers(event.currentTarget.checked ? modifiers | bit : modifiers & ~bit)}
                />
                {displayText(locale, label)}
              </label>
            ))}
          </fieldset>
          <label className="xiaomi-macro-key-picker">
            <span>{t(locale, "macro.xmKey")}</span>
            <select value={key} disabled={controlsDisabled} onChange={(event) => setKey(Number(event.currentTarget.value))}>
              {Object.entries(XIAOMI_KEY_CODES).map(([name, code]) => (
                <option key={name} value={code}>{displayText(locale, name.replace(/_/g, " "))}</option>
              ))}
            </select>
          </label>
          <div className="setting-action xiaomi-macro-actions">
            <button className="xiaomi-macro-save" type="button" onClick={() => control.applyXiaomiCustomCombo(button, modifiers, key)} disabled={controlsDisabled}>
              <Save size={16} strokeWidth={2.2} aria-hidden="true" />
              {t(locale, "macro.xmSaveCombo")}
            </button>
          </div>
        </section>
      ) : (
        <>
          <p className="field-note">{t(locale, "macro.xmMacroHint")}</p>
          <Segmented
            className="two"
            ariaLabel={t(locale, "macro.xmTiming")}
            options={[
              { value: "no-delay", label: t(locale, "macro.xmNoDelay") },
              { value: "with-delay", label: t(locale, "macro.xmWithDelay") },
            ]}
            value={timing}
            disabled={controlsDisabled}
            onChange={(next) => setTiming(next)}
          />
          <section
            ref={recorderFocusRef}
            className={`ksnake-macro-recorder${isRecording ? " is-recording" : ""}`}
            aria-live="polite"
            aria-label={displayText(locale, "Macro input capture")}
            tabIndex={-1}
          >
            <div className="ksnake-macro-recorder-status">
              <span className="ksnake-macro-recorder-dot" aria-hidden="true" />
              <div>
                <strong>{displayText(locale, isRecording ? t(locale, "macro.xmRecording") : t(locale, "macro.addActions"))}</strong>
                <span>{displayText(locale, isRecording
                  ? tp(locale, "macro.xmEventsHint", { n: recordedEvents.length })
                  : t(locale, "macro.xmRecorderHint"))}</span>
              </div>
            </div>
            <div className="ksnake-macro-recorder-tools">
              {isRecording ? (
                <div className="ksnake-macro-recorder-actions">
                  <button className="ksnake-macro-stop" type="button" data-macro-recorder-control onClick={finishRecording}>{t(locale, "macro.xmStop")}</button>
                  <button className="ksnake-macro-cancel" type="button" data-macro-recorder-control onClick={cancelRecording}>{t(locale, "set.cancel")}</button>
                </div>
              ) : (
                <div className="ksnake-macro-recorder-actions">
                  <button className="ksnake-macro-record" type="button" data-macro-recorder-control onClick={startRecording} disabled={disabled}>{t(locale, "macro.xmRecord")}</button>
                  <button className="ksnake-macro-manual-add" type="button" data-macro-recorder-control onClick={addEvent} disabled={controlsDisabled}>
                    <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                    {t(locale, "macro.xmAddEvent")}
                  </button>
                </div>
              )}
            </div>
          </section>
          {isRecording ? (
            <div className="ksnake-macro-recording-list">
              <div className="ksnake-macro-recording-list-heading">
                <span>{t(locale, "macro.xmLiveEvents")}</span>
                <span>{tp(locale, "macro.xmEvents", { n: recordedEvents.length })}</span>
              </div>
              {recordedEvents.length === 0 ? (
                <p className="ksnake-macro-recording-empty">{t(locale, "macro.xmRecordingEmpty")}</p>
              ) : (
                <ol>
                  {recordedEvents.map((event, index) => (
                    <li key={`${button}-recording-${index}`}>
                      <span className="ksnake-macro-recording-step-number">{displayText(locale, String(index + 1).padStart(2, "0"))}</span>
                      <strong>{displayText(locale, xiaomiMacroEventLabel(event))}</strong>
                      <small>{displayText(locale, event.delayMs > 0
                        ? `+${event.delayMs} ms`
                        : index === recordedEvents.length - 1 ? "Waiting…" : "Next")}</small>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : (
            <div className="ksnake-macro-steps">
              {events.length === 0 ? (
                <div className="ksnake-macro-empty">
                  <strong>{t(locale, "macro.xmNoEvents")}</strong>
                  <span>{t(locale, "macro.xmNoEventsHint")}</span>
                </div>
              ) : null}
              {events.map((event, index) => (
                <div className="ksnake-macro-step xiaomi-macro-step" key={`${button}-${index}`}>
                  <span className="ksnake-macro-step-number">{displayText(locale, String(index + 1).padStart(2, "0"))}</span>
                  <label className="ksnake-macro-step-field">
                    <span>{t(locale, "macro.colAction")}</span>
                    <select
                      aria-label={displayText(locale, `Macro event ${index + 1} action`)}
                      value={event.state}
                      disabled={controlsDisabled}
                      onChange={(event) => updateEvent(index, { state: Number(event.currentTarget.value) as 0 | 1 })}
                    >
                      <option value={0}>{t(locale, "macro.xmPress")}</option>
                      <option value={1}>{t(locale, "macro.xmRelease")}</option>
                    </select>
                  </label>
                  <label className="ksnake-macro-step-field">
                    <span>{t(locale, "macro.xmKey")}</span>
                    <select
                      aria-label={displayText(locale, `Macro event ${index + 1} key`)}
                      value={event.key}
                      disabled={controlsDisabled}
                      onChange={(event) => updateEvent(index, { key: Number(event.currentTarget.value) })}
                    >
                      {Object.entries(XIAOMI_KEY_CODES).map(([name, code]) => (
                        <option key={name} value={code}>{displayText(locale, name.replace(/_/g, " "))}</option>
                      ))}
                    </select>
                  </label>
                  <label className="ksnake-macro-number ksnake-macro-delay-field">
                    {t(locale, "macro.xmDelayBefore")}
                    <input
                      type="number"
                      min={0}
                      max={65535}
                      value={event.delayMs}
                      disabled={controlsDisabled || timing === "no-delay"}
                      onChange={(event) => updateEvent(index, { delayMs: Math.min(65535, Math.max(0, Number(event.currentTarget.value) || 0)) })}
                    />
                  </label>
                  <small className="ksnake-macro-preview" title={displayText(locale, xiaomiKeyCodeLabel(event.key))}>{displayText(locale, xiaomiKeyCodeLabel(event.key))}</small>
                  <button type="button" className="ksnake-macro-delete" disabled={controlsDisabled} onClick={() => removeEvent(index)} aria-label={tp(locale, "macro.xmRemoveEvent", { n: index + 1 })} title={t(locale, "macro.removeStepTitle")}>
                    <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="setting-action xiaomi-macro-actions">
            <button className="xiaomi-macro-save" type="button" onClick={saveMacro} disabled={controlsDisabled || events.length === 0}>
              <Save size={16} strokeWidth={2.2} aria-hidden="true" />
              {t(locale, "macro.save")}
            </button>
            <button className="xiaomi-macro-clear" type="button" onClick={() => control.clearXiaomiMacro(button)} disabled={controlsDisabled || (macros[button] ?? []).length === 0}>{t(locale, "macro.xmClear")}</button>
          </div>
        </>
      )}
      <details className="ksnake-macro-help">
        <summary>{t(locale, "macro.xmHelpToggle")}</summary>
        <p>{t(locale, "macro.xmHelpBody")}</p>
      </details>
    </article>
  );
}

/**
 * WALLHACK M-001 onboard macros: 4 slots of up to 30 steps, read from the
 * device and saved per slot. Manual step editor (no live recorder yet):
 * each step waits `delayMs` after the previous step, then emits its event.
 */
const WALLHACK_MACRO_STEP_TYPES = [
  "keyDown",
  "keyUp",
  "buttonDown",
  "buttonUp",
  "wheel",
  "wheelReset",
  "move",
] as const;
type WallhackMacroStepType = (typeof WALLHACK_MACRO_STEP_TYPES)[number];

function wallhackMacroStepLabel(step: WallhackMacroStep): string {
  const { event } = step;
  switch (event.type) {
    case "keyDown": return `Key down ${event.hidUsage}`;
    case "keyUp": return `Key up ${event.hidUsage}`;
    case "buttonDown": return `${event.button} down`;
    case "buttonUp": return `${event.button} up`;
    case "wheel": return `Wheel ${event.direction}`;
    case "wheelReset": return "Wheel reset";
    case "move": return `Move ${event.axis} ${event.delta}`;
  }
}

function wallhackDefaultEvent(type: WallhackMacroStepType): WallhackMacroStep["event"] {
  switch (type) {
    case "keyDown": return { type: "keyDown", hidUsage: 4 };
    case "keyUp": return { type: "keyUp", hidUsage: 4 };
    case "buttonDown": return { type: "buttonDown", button: "left" };
    case "buttonUp": return { type: "buttonUp", button: "left" };
    case "wheel": return { type: "wheel", direction: "up" };
    case "wheelReset": return { type: "wheelReset" };
    case "move": return { type: "move", axis: "x", delta: 10 };
  }
}

export function WallhackMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const capable = status?.ui?.family === "wallhack-mouse";
  const profiles = snapshot.wallhackMacros;
  const [slot, setSlot] = useState(0);
  const [draft, setDraft] = useState<WallhackMacroStep[] | null>(null);
  const staged = snapshot.pending.keys.includes(`wallhack-macro-${slot + 1}`);
  const disabled = snapshot.settingInProgress || snapshot.pending.busy;

  useEffect(() => {
    if (capable && profiles === null && !snapshot.wallhackMacrosLoading && snapshot.wallhackMacrosError === null) {
      control.loadWallhackMacros();
    }
  }, [capable, profiles, snapshot.wallhackMacrosLoading, snapshot.wallhackMacrosError]);

  // Reset the draft only when the device value for this slot actually changes,
  // not on every emit. The controller re-clones wallhackMacros on each
  // snapshot, so keying the effect on that array reference would throw away
  // unsaved step edits whenever any background refresh or toast fires.
  const profilesSignature = JSON.stringify(profiles?.[slot] ?? null);
  useEffect(() => {
    setDraft(profiles?.[slot]?.map((step) => ({ ...step, event: { ...step.event } })) ?? []);
  }, [profilesSignature, slot]);

  if (!status || !capable) return null;

  if (snapshot.wallhackMacrosLoading) {
    return (
      <article id="wallhack-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{t(locale, "macro.whLoading")}</p>
      </article>
    );
  }

  if (snapshot.wallhackMacrosError !== null) {
    return (
      <article id="wallhack-macro-settings" className="setting-card">
        <div className="setting-heading compact"><div><h2>{t(locale, "macro.build")}</h2></div></div>
        <p className="field-note">{displayText(locale, snapshot.wallhackMacrosError)}</p>
        <div className="setting-action"><button type="button" onClick={() => control.loadWallhackMacros()}>{t(locale, "set.retry")}</button></div>
      </article>
    );
  }

  if (!profiles || !draft) return null;

  const updateStep = (index: number, next: WallhackMacroStep): void => {
    setDraft((current) => current ? current.map((step, i) => (i === index ? next : step)) : current);
  };
  const changeStepType = (index: number, type: WallhackMacroStepType): void => {
    setDraft((current) => {
      if (!current) return current;
      const step = current[index];
      if (!step) return current;
      return current.map((entry, i) => (i === index ? { delayMs: step.delayMs, event: wallhackDefaultEvent(type) } : entry));
    });
  };
  const addStep = (): void => {
    setDraft((current) => current && current.length < 30
      ? [...current, { delayMs: 0, event: { type: "keyDown", hidUsage: 4 } }]
      : current);
  };
  const removeStep = (index: number): void => {
    setDraft((current) => current ? current.filter((_, i) => i !== index) : current);
  };

  return (
    <article id="wallhack-macro-settings" className={`setting-card${staged ? " is-staged" : ""}`} data-pending-key={`wallhack-macro-${slot + 1}`}>
      <div className="setting-heading compact">
        <div>
          <h2>{t(locale, "macro.build")}</h2>
          <p className="ksnake-macro-lead">{t(locale, "macro.whLead")}</p>
        </div>
      </div>
      <label className="ksnake-macro-slot-picker">
        <span>{t(locale, "macro.slotLabel")}</span>
        <select value={slot} disabled={disabled} onChange={(event) => setSlot(Number(event.currentTarget.value))}>
          {profiles.map((profile, index) => {
            const stepCount = index === slot ? draft.length : profile?.length ?? 0;
            return <option key={index} value={index}>{t(locale, "macro.option")} {index + 1}{displayText(locale, stepCount ? ` · ${tp(locale, "macro.steps", { n: stepCount })}` : ` · ${t(locale, "macro.empty")}`)}</option>;
          })}
        </select>
      </label>
      {draft.length === 0 ? (
        <p className="field-note">{t(locale, "macro.noActions")}</p>
      ) : (
        <div className="macro-steps">
          {draft.map((step, index) => (
            <div className="macro-step" key={`${slot}-${index}`}>
              <span className="macro-step-index">{index + 1}</span>
              <label>{t(locale, "macro.whStepType")}
                <select
                  value={step.event.type}
                  disabled={disabled}
                  onChange={(event) => changeStepType(index, event.currentTarget.value as WallhackMacroStepType)}
                >
                  {WALLHACK_MACRO_STEP_TYPES.map((type) => <option key={type} value={type}>{displayText(locale, type)}</option>)}
                </select>
              </label>
              {(step.event.type === "keyDown" || step.event.type === "keyUp") ? (
                <label>{t(locale, "macro.whKey")}
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={step.event.hidUsage}
                    disabled={disabled}
                    onChange={(event) => {
                      const current = step.event;
                      if (current.type !== "keyDown" && current.type !== "keyUp") return;
                      updateStep(index, {
                        delayMs: step.delayMs,
                        event: { type: current.type, hidUsage: Math.min(255, Math.max(0, Number(event.currentTarget.value) || 0)) },
                      });
                    }}
                  />
                </label>
              ) : null}
              {(step.event.type === "buttonDown" || step.event.type === "buttonUp") ? (
                <label>{t(locale, "macro.whButton")}
                  <select
                    value={step.event.button}
                    disabled={disabled}
                    onChange={(event) => {
                      const current = step.event;
                      if (current.type !== "buttonDown" && current.type !== "buttonUp") return;
                      updateStep(index, {
                        delayMs: step.delayMs,
                        event: { type: current.type, button: event.currentTarget.value },
                      });
                    }}
                  >
                    {["left", "right", "middle", "back", "forward"].map((button) => (
                      <option key={button} value={button}>{displayText(locale, button)}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {step.event.type === "wheel" ? (
                <label>{t(locale, "macro.whDirection")}
                  <select
                    value={step.event.direction}
                    disabled={disabled}
                    onChange={(event) => updateStep(index, {
                      delayMs: step.delayMs,
                      event: { type: "wheel", direction: event.currentTarget.value as "up" | "down" },
                    })}
                  >
                    <option value="up">{t(locale, "macro.whUp")}</option>
                    <option value="down">{t(locale, "macro.whDown")}</option>
                  </select>
                </label>
              ) : null}
              {step.event.type === "move" ? (
                <>
                  <label>{t(locale, "macro.whAxis")}
                    <select
                      value={step.event.axis}
                      disabled={disabled}
                      onChange={(event) => {
                        const current = step.event;
                        if (current.type !== "move") return;
                        updateStep(index, {
                          delayMs: step.delayMs,
                          event: { type: "move", axis: event.currentTarget.value as "x" | "y", delta: current.delta },
                        });
                      }}
                    >
                      <option value="x">x</option>
                      <option value="y">y</option>
                    </select>
                  </label>
                  <label>{t(locale, "macro.whDelta")}
                    <input
                      type="number"
                      min={-255}
                      max={255}
                      value={step.event.delta}
                      disabled={disabled}
                      onChange={(event) => {
                        const current = step.event;
                        if (current.type !== "move") return;
                        const delta = Math.min(255, Math.max(-255, Number(event.currentTarget.value) || 0));
                        updateStep(index, { delayMs: step.delayMs, event: { type: "move", axis: current.axis, delta: delta === 0 ? 1 : delta } });
                      }}
                    />
                  </label>
                </>
              ) : null}
              <label>{t(locale, "macro.colDelay")}
                <input
                  type="number"
                  min={0}
                  max={65535}
                  value={step.delayMs}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    delayMs: Math.min(65535, Math.max(0, Number(event.currentTarget.value) || 0)),
                    event: step.event,
                  })}
                />
              </label>
              <small className="ksnake-macro-preview" title={displayText(locale, wallhackMacroStepLabel(step))}>{displayText(locale, wallhackMacroStepLabel(step))}</small>
              <button type="button" className="ksnake-macro-delete" disabled={disabled} onClick={() => removeStep(index)} aria-label={tp(locale, "macro.removeStep", { n: index + 1 })} title={t(locale, "macro.removeStepTitle")}>
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="field-note">{t(locale, "macro.whMaxSteps")}</p>
      <div className="setting-action ksnake-macro-actions">
        <button type="button" onClick={addStep} disabled={disabled || draft.length >= 30}>
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.whAdd")}
        </button>
        <button className="ksnake-macro-save" type="button" onClick={() => control.applyWallhackMacroSlot(slot, draft)} disabled={disabled}>
          <Save size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.save")}
        </button>
        <button
          className="ksnake-macro-clear"
          type="button"
          onClick={() => { control.clearWallhackMacroSlot(slot); setDraft([]); }}
          disabled={disabled}
        >
          {t(locale, "macro.clearSlot")}
        </button>
      </div>
    </article>
  );
}

/**
 * Keys the GM3 macro editor offers, keyed by HID usage. The base list is the
 * same catalog the K-snake editor uses; modifiers sit at 0xE0-0xE7 because a
 * macro step stores a plain usage byte.
 */
const LEOBOG_MACRO_KEY_LABELS: Readonly<Record<number, string>> = {
  ...KSNAKE_KEY_LABELS,
  // KSNAKE_KEY_LABELS carries no digits, but the recorder below does send
  // them, so without these a recorded "3" would show up as a raw code.
  30: "1", 31: "2", 32: "3", 33: "4", 34: "5", 35: "6", 36: "7", 37: "8", 38: "9", 39: "0",
  0xe0: "Left Ctrl",
  0xe1: "Left Shift",
  0xe2: "Left Alt",
  0xe3: "Left GUI",
  0xe4: "Right Ctrl",
  0xe5: "Right Shift",
  0xe6: "Right Alt",
  0xe7: "Right GUI",
};

const LEOBOG_MACRO_KEY_CHOICES = Object.entries(LEOBOG_MACRO_KEY_LABELS)
  .map(([usage, label]) => ({ usage: Number(usage), label }))
  .filter((choice) => choice.usage !== 0)
  .sort((a, b) => a.usage - b.usage);

function leobogMacroKeyLabel(usage: number): string {
  return LEOBOG_MACRO_KEY_LABELS[usage] ?? `0x${usage.toString(16).padStart(2, "0")}`;
}

/** HID usage for a browser key event, including the modifier usages. */
function leobogMacroUsageForEvent(code: string): number | null {
  const modifier = KSNAKE_MODIFIER_BY_EVENT_CODE[code];
  if (modifier !== undefined) return 0xe0 + Math.log2(modifier);
  return KSNAKE_KEY_CODE_BY_EVENT_CODE[code] ?? null;
}

/** False for a code this build cannot name, so the row still shows its value. */
function leobogMacroIsKnownInput(step: LeobogGm3MacroStep): boolean {
  if (leobogMacroIsMouse(step)) {
    return LEOBOG_MACRO_MOUSE_CHOICES.some((choice) => choice.button === step.event.hidUsage);
  }
  return Boolean(LEOBOG_MACRO_KEY_LABELS[step.event.hidUsage]);
}

const MACRO_PLAYBACK_MODES: ReadonlyArray<readonly [MacroPlayback["mode"], "macro.incottLoopCount" | "macro.incottLoopHold" | "macro.incottLoopAny"]> = [
  ["count", "macro.incottLoopCount"],
  ["whileHeld", "macro.incottLoopHold"],
  ["untilAnyKey", "macro.incottLoopAny"],
];

/**
 * Macro editor of the LEOBOG GM3 and the original Ninjutso Sora.
 *
 * Neither device serves a read for its stored macros, so the slots below hold
 * whatever this session uploaded, never a read of the mouse. Steps are key and
 * mouse-button records with a delay, so a slot can mix both.
 * Mouse movement and wheel steps are not captured yet and are not offered.
 */
export function LeobogMacroCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const limits = leobogMacroLimits(status?.ui?.family);
  const maxSteps = limits?.maxSteps ?? 0;
  const macros = status?.leobogMacros ?? null;
  const playbacks = macroPlaybackOf(status);
  const [slot, setSlot] = useState(0);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<LeobogGm3MacroStep[]>([]);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<HTMLDivElement | null>(null);
  const recordingLastRef = useRef<number | null>(null);
  const stepsRef = useRef<LeobogGm3MacroStep[]>([]);
  const stopRecordingRef = useRef<(() => void) | null>(null);
  const slotDraftsRef = useRef<Record<number, { name: string; steps: LeobogGm3MacroStep[] }>>({});
  const activeSlotRef = useRef(slot);
  const activeDeviceRef = useRef<string | null>(null);
  stepsRef.current = steps;
  const selectedDevice = snapshot.devices.find((device) => device.selected);
  const deviceKey = selectedDevice
    ? `${selectedDevice.index}:${selectedDevice.vendorId}:${selectedDevice.productId}:${selectedDevice.transport}:${selectedDevice.kind}:${selectedDevice.name}`
    : null;
  const staged = snapshot.pending.keys.includes(`leobog-macro-${slot + 1}`);
  const disabled = snapshot.settingInProgress || snapshot.pending.busy || recording;

  // Seed the editor from the last record uploaded for this slot. Keyed on the
  // stored value rather than on the status object, so a background refresh or
  // a toast cannot throw away unsaved step edits.
  const storedSignature = JSON.stringify(macros?.[slot] ?? null);
  useLayoutEffect(() => {
    if (activeDeviceRef.current !== deviceKey) {
      stopRecordingRef.current?.();
      activeDeviceRef.current = deviceKey;
      slotDraftsRef.current = {};
      activeSlotRef.current = slot;
    }
    const record = macros?.[slot] ?? null;
    const stored = {
      name: record?.name ?? `Macro ${slot + 1}`,
      steps: record ? record.steps.map((step) => ({ ...step, event: { ...step.event } })) : [],
    };
    const previousSlot = activeSlotRef.current;
    if (previousSlot !== slot) {
      // Keep per-slot drafts so switching the picker cannot discard edits.
      slotDraftsRef.current[previousSlot] = { name, steps };
      activeSlotRef.current = slot;
      const draft = slotDraftsRef.current[slot];
      if (draft) {
        setName(draft.name);
        setSteps(draft.steps);
        return;
      }
    }
    setName(stored.name);
    setSteps(stored.steps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceKey, storedSignature, slot]);

  // Recording appends to whatever is already in the slot so a mis-click cannot
  // throw away hand-built steps, and timestamps each event against the one
  // before it — the same thing the vendor editor stores.
  useLayoutEffect(() => {
    if (!recording) return undefined;
    recorderRef.current?.focus();
    const isRecorderControl = (target: EventTarget | null): boolean => (
      target instanceof Element && Boolean(target.closest("[data-macro-recorder-control]"))
    );
    const held = new Map<string, LeobogGm3MacroStep["event"]>();
    // `at` comes from the event's own timestamp, so a stalled handler cannot
    // stretch the gap the way it could if we measured the handler time.
    const append = (event: LeobogGm3MacroStep["event"], at: number): boolean => {
      const previous = recordingLastRef.current;
      const result = leobogMacroAcceptRecordedStep(
        stepsRef.current,
        event,
        previous === null ? null : at - previous,
        maxSteps,
      );
      if (!result.accepted) return false;
      stepsRef.current = result.steps;
      recordingLastRef.current = at;
      setSteps(result.steps);
      return true;
    };
    const releaseHeld = (at: number): void => {
      for (const [key, press] of held) {
        append(
          press.type === "keyDown"
            ? { type: "keyUp", hidUsage: press.hidUsage }
            : { type: "mouseUp", hidUsage: press.hidUsage },
          at,
        );
        held.delete(key);
      }
    };
    const stop = (): void => {
      releaseHeld(performance.now());
      setRecording(false);
    };
    stopRecordingRef.current = stop;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isRecorderControl(event.target)) return;
      if (event.code === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        stop();
        return;
      }
      if (event.repeat) return;
      const usage = leobogMacroUsageForEvent(event.code);
      if (usage === null) return;
      event.preventDefault();
      event.stopPropagation();
      const press = { type: "keyDown" as const, hidUsage: usage };
      if (append(press, leobogMacroEventTime(event))) held.set(`keyboard:${usage}`, press);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      const usage = leobogMacroUsageForEvent(event.code);
      if (usage === null) return;
      const closesCapturedPress = held.delete(`keyboard:${usage}`);
      const onControl = isRecorderControl(event.target);
      if (onControl && !closesCapturedPress) return;
      if (!onControl) {
        event.preventDefault();
        event.stopPropagation();
      }
      append({ type: "keyUp", hidUsage: usage }, leobogMacroEventTime(event));
    };
    const onMouseDown = (event: MouseEvent): void => {
      if (isRecorderControl(event.target)) return;
      const button = LEOBOG_MACRO_DOM_BUTTON[event.button];
      if (button === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      const press = { type: "mouseDown" as const, hidUsage: button };
      if (append(press, leobogMacroEventTime(event))) held.set(`mouse:${button}`, press);
    };
    const onMouseUp = (event: MouseEvent): void => {
      const button = LEOBOG_MACRO_DOM_BUTTON[event.button];
      if (button === undefined) return;
      const closesCapturedPress = held.delete(`mouse:${button}`);
      const onControl = isRecorderControl(event.target);
      if (onControl && !closesCapturedPress) return;
      if (!onControl) {
        event.preventDefault();
        event.stopPropagation();
      }
      append({ type: "mouseUp", hidUsage: button }, leobogMacroEventTime(event));
    };
    // A recorded right button is a step, not a request for the browser menu.
    const onContextMenu = (event: MouseEvent): void => {
      if (isRecorderControl(event.target)) return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      releaseHeld(performance.now());
      stopRecordingRef.current = null;
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [recording, maxSteps]);

  if (!status || !limits || macros === null) return null;
  // The Sora cannot report macros, so a slot not written from this browser is unknown rather than empty.
  const playback = playbacks?.[slot];

  const startRecording = (): void => {
    recordingLastRef.current = null;
    setRecording(true);
  };
  const updateStep = (index: number, next: LeobogGm3MacroStep): void => {
    setSteps((current) => current.map((step, at) => (at === index ? next : step)));
  };
  const addStep = (): void => {
    setSteps((current) => current.length < maxSteps
      ? [...current, { delayMs: 0, event: { type: "keyDown", hidUsage: 0x04 } }]
      : current);
  };
  const removeStep = (index: number): void => {
    setSteps((current) => current.filter((_, at) => at !== index));
  };

  return (
    <article
      id="leobog-macro-settings"
      className={`setting-card${staged ? " is-staged" : ""}`}
      data-pending-key={`leobog-macro-${slot + 1}`}
    >
      <div className="setting-heading compact">
        <div>
          <h2>{t(locale, "macro.build")}</h2>
          <p className="ksnake-macro-lead">{t(locale, "macro.leobogLead")}</p>
        </div>
      </div>
      <label className="ksnake-macro-slot-picker">
        <span>{t(locale, "macro.slotLabel")}</span>
        <select
          value={slot}
          disabled={disabled || recording}
          onChange={(event) => setSlot(Number(event.currentTarget.value))}
        >
          {macros.map((record, index) => {
            const count = index === slot ? steps.length : record?.steps.length ?? 0;
            return (
              <option key={index} value={index}>
                {t(locale, "macro.option")} {index + 1}
                {displayText(locale, count
                  ? ` · ${tp(locale, "macro.steps", { n: count })}`
                  : ` · ${t(locale, playbacks && !record ? "kb.notReported" : "macro.empty")}`)}
              </option>
            );
          })}
        </select>
      </label>
      {playbacks ? (
        <div className="ksnake-macro-slot-picker" data-pending-key={`macro-playback-${slot + 1}`}>
          <label className="ksnake-macro-timing-picker">
            <span>{t(locale, "macro.incottRepeat")}</span>
            <select
              id="macro-playback-select"
              value={playback?.mode ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const mode = event.currentTarget.value as MacroPlayback["mode"];
                control.applyMacroPlayback(slot, mode === "count" ? { mode, count: 1 } : { mode });
              }}
            >
              {playback ? null : <option value="" disabled>{t(locale, "kb.notReported")}</option>}
              {MACRO_PLAYBACK_MODES.map(([value, label]) => <option key={value} value={value}>{t(locale, label)}</option>)}
            </select>
          </label>
          {playback?.mode === "count" ? (
            <label className="ksnake-macro-timing-picker">
              <span>{t(locale, "macro.incottTimes")}</span>
              <input
                type="number"
                min={1}
                max={255}
                value={playback.count}
                disabled={disabled}
                onChange={(event) => control.applyMacroPlayback(slot, {
                  mode: "count",
                  count: Math.min(255, Math.max(1, Math.round(Number(event.currentTarget.value)) || 1)),
                })}
              />
            </label>
          ) : null}
        </div>
      ) : null}
      <div
        className={`ksnake-macro-recorder${recording ? " is-recording" : ""}`}
        ref={recorderRef}
        tabIndex={-1}
      >
        <div className="ksnake-macro-recorder-status">
          <span className="ksnake-macro-recorder-dot" aria-hidden="true" />
          <span>
            <strong>{displayText(locale, recording ? t(locale, "macro.recording") : t(locale, "macro.addActions"))}</strong>
            <span>{displayText(locale, recording
              ? tp(locale, "macro.eventsHint", { n: steps.length })
              : t(locale, "macro.recorderHint"))}</span>
          </span>
        </div>
        <div className="ksnake-macro-recorder-tools">
          <label className="ksnake-macro-timing-picker">
            <span>{t(locale, "macro.nameLabel")}</span>
            <input
              type="text"
              maxLength={16}
              value={name}
              disabled={disabled || recording}
              data-macro-recorder-control
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <div className="ksnake-macro-recorder-actions">
            {recording ? (
              <button
                className="ksnake-macro-stop"
                type="button"
                data-macro-recorder-control
                onClick={() => stopRecordingRef.current?.()}
              >
                {t(locale, "macro.stopRecording")}
              </button>
            ) : (
              <button
                className="ksnake-macro-record"
                type="button"
                data-macro-recorder-control
                onClick={startRecording}
                disabled={disabled}
              >
                {t(locale, "macro.recordInput")}
              </button>
            )}
          </div>
        </div>
      </div>
      {steps.length === 0 ? (
        <p className="field-note">{t(locale, playbacks && !macros[slot] ? "kb.notReported" : "macro.noActions")}</p>
      ) : (
        <div className="macro-steps">
          {steps.map((step, index) => (
            <div className="macro-step" key={`${slot}-${index}`}>
              <span className="macro-step-index">{index + 1}</span>
              <label>{t(locale, "macro.whStepType")}
                <select
                  value={leobogMacroIsRelease(step) ? "up" : "down"}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    delayMs: step.delayMs,
                    event: leobogMacroEventFromInput(
                      leobogMacroInputValue(step),
                      event.currentTarget.value === "up",
                    ),
                  })}
                >
                  <option value="down">{t(locale, "macro.stepDown")}</option>
                  <option value="up">{t(locale, "macro.stepUp")}</option>
                </select>
              </label>
              <label>{t(locale, "macro.colInput")}
                <select
                  value={leobogMacroInputValue(step)}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    delayMs: step.delayMs,
                    event: leobogMacroEventFromInput(
                      event.currentTarget.value,
                      leobogMacroIsRelease(step),
                    ),
                  })}
                >
                  {!leobogMacroIsKnownInput(step) ? (
                    <option value={leobogMacroInputValue(step)}>
                      {leobogMacroIsMouse(step)
                        ? `${t(locale, "macro.whButton")} ${step.event.hidUsage}`
                        : leobogMacroKeyLabel(step.event.hidUsage)}
                    </option>
                  ) : null}
                  <optgroup label={t(locale, "macro.keyLabel")}>
                    {LEOBOG_MACRO_KEY_CHOICES.map((choice) => (
                      <option key={`key:${choice.usage}`} value={`key:${choice.usage}`}>{choice.label}</option>
                    ))}
                  </optgroup>
                  <optgroup label={t(locale, "home.mouse")}>
                    {LEOBOG_MACRO_MOUSE_CHOICES.map((choice) => (
                      <option key={`mouse:${choice.button}`} value={`mouse:${choice.button}`}>
                        {displayText(locale, choice.label)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <label>{t(locale, "macro.colDelay")}
                <input
                  type="number"
                  min={0}
                  max={limits.maxDelayMs}
                  value={step.delayMs}
                  disabled={disabled}
                  onChange={(event) => updateStep(index, {
                    delayMs: Math.min(limits.maxDelayMs, Math.max(0, Number(event.currentTarget.value) || 0)),
                    event: { ...step.event },
                  })}
                />
              </label>
              <button
                type="button"
                className="ksnake-macro-delete"
                disabled={disabled}
                onClick={() => removeStep(index)}
                aria-label={tp(locale, "macro.removeStep", { n: index + 1 })}
                title={t(locale, "macro.removeStepTitle")}
              >
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="setting-action ksnake-macro-actions">
        <button type="button" onClick={addStep} disabled={disabled || steps.length >= maxSteps}>
          <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.whAdd")}
        </button>
        <button
          type="button"
          onClick={() => setSteps([])}
          disabled={disabled || steps.length === 0}
        >
          <Trash2 size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.clearSlot")}
        </button>
        <button
          className="ksnake-macro-save"
          type="button"
          data-macro-recorder-control
          onClick={() => control.applyLeobogMacro(slot, name, steps)}
          disabled={disabled || recording}
        >
          <Save size={16} strokeWidth={2.2} aria-hidden="true" />
          {t(locale, "macro.save")}
        </button>
      </div>
      <small className="setting-note">{t(locale, "macro.noticeWriteOnly")}</small>
    </article>
  );
}

/**
 * Button remapping for drivers that publish a plain name -> action map. Stays
 * brand-agnostic: the driver supplies both the button list and the vocabulary,
 * so nothing here knows what a given mouse can do.
 */
function redragonCapturedKey(event: {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(event.key)) return null;
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(event.key)) return event.key;
  const names: Record<string, string> = {
    Enter: "Enter", Escape: "Esc", Backspace: "Backspace", Tab: "Tab",
    " ": "Space", Insert: "Insert", Home: "Home", PageUp: "Page Up",
    Delete: "Delete", End: "End", PageDown: "Page Down",
    ArrowRight: "Right arrow", ArrowLeft: "Left arrow",
    ArrowDown: "Down arrow", ArrowUp: "Up arrow",
    "-": "-", "=": "=",
  };
  return names[event.key] ?? null;
}

function redragonComboModifiers(action: string): string[] {
  const body = action.startsWith("Keys ") ? action.slice(5) : "";
  return body.split("+").filter((part) => ["Ctrl", "Shift", "Alt", "Win"].includes(part));
}

function redragonComboKey(action: string): string | null {
  const body = action.startsWith("Keys ") ? action.slice(5) : action.startsWith("Key ") ? action.slice(4) : "";
  // `Num+` is a key, not a separator; don't split a trailing `+`.
  const key = body.split(/\+(?!$)/).find((part) => !["Ctrl", "Shift", "Alt", "Win"].includes(part));
  return key || null;
}

function m913ToggleModifier(current: string[], modifier: string): string[] {
  return current.includes(modifier)
    ? current.filter(value => value !== modifier)
    : [...current, modifier];
}

function m913DefaultAction(index: number): string {
  if (index < 9) return `Key ${index + 1}`;
  if (index === 9) return "Key 0";
  if (index === 10) return "Key Num+";
  if (index === 11) return "Key Num-";
  return ["Left click", "Right click", "Middle click", "Three click"][index - 12] ?? "Disabled";
}

export function ButtonMappingCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [leftLocked, setLeftLocked] = useState(true);
  const [m913Categories, setM913Categories] = useState<Record<string, "default" | "disabled" | "standard" | "combo" | "macro">>({});
  const [m913ComboModifiers, setM913ComboModifiers] = useState<Record<string, string[]>>({});
  const [, setMacroStoreRev] = useState(0);
  const status = snapshot.status;
  if (!status?.buttonMappings || !status.buttonOptions?.length) return null;
  const locale = snapshot.preferences.locale;
  const options = status.buttonOptions;
  const isRival650 = status.ui?.family === "steelseries-rival650";
  const isAresonMacros = status.ui?.aresonMacros === true;
  const isM913 = status.brand === "Redragon"
    && (/m913|impact\s*elite/i.test(status.name)
      || Object.keys(status.buttonMappings ?? {})[0]?.startsWith("Button ") === true);
  const isNoirProfile = isNoirKsnakeStatus(status)
    && snapshot.m2nexProfiles !== null;
  const selectedM2NexProfile = isNoirProfile
    ? snapshot.m2nexProfiles?.[snapshot.activeM2NexProfile]
    : null;
  const canResetKsnake = isNoirProfile;
  const mappings = selectedM2NexProfile?.buttonMappings ?? status.buttonMappings;
  const x11MappingsUnread = status.ui?.x11ConfigurationAvailable === true
    && Object.values(mappings).every((assignment) => assignment === "Unknown");
  const pendingButtons = new Set(snapshot.pending.keys);
  const resettingButtons = pendingButtons.has("ksnake-button-reset");
  // Drivers that publish their factory table get the generic restore button.
  const canResetDefaults = status.defaultButtonMappings !== undefined && !selectedM2NexProfile;
  const resettingDefaults = pendingButtons.has("button-defaults");
  const showingDefaults = resettingButtons || resettingDefaults;
  // fixedButtons lands with mouse-protocol#68; read defensively so this
  // builds against the published protocol until then.
  const fixed = new Set((status as unknown as { fixedButtons?: readonly string[] }).fixedButtons ?? []);
  const m913Pending = snapshot.pending.keys.filter(k => k.startsWith("button-") || k.startsWith("redragon-macro-")).join(" ");
  // Reset transient M913 category/modifier drafts when pending changes are discarded or device changes.
  useEffect(() => {
    if (!m913Pending) { setM913Categories({}); setM913ComboModifiers({}); }
  }, [m913Pending, status?.name]);
  useEffect(() => {
    if (!isAresonMacros) return undefined;
    return onRedragonMacroStoreChange(() => setMacroStoreRev((rev) => rev + 1));
  }, [isAresonMacros]);
  useEffect(() => {
    if (isAresonMacros && snapshot.redragonMacros === null && !snapshot.redragonMacrosLoading && snapshot.redragonMacrosError === null) {
      control.loadRedragonMacros();
    }
  }, [isAresonMacros, snapshot.redragonMacros, snapshot.redragonMacrosLoading, snapshot.redragonMacrosError]);
  const aresonHwSig = isAresonMacros ? JSON.stringify(snapshot.redragonMacros) : "";
  const aresonPendingSig = isAresonMacros ? m913Pending : "";
  useEffect(() => {
    if (!isAresonMacros || !snapshot.redragonMacros || !status.buttonMappings) return;
    const synced = syncRedragonStoreWithHardware(
      loadRedragonMacroStore(),
      control.redragonMacroDeviceKey(),
      snapshot.redragonMacros,
      Object.keys(status.buttonMappings),
      0,
      snapshot.pending.keys,
    );
    if (synced.changed) saveRedragonMacroStore(synced.store);
  }, [isAresonMacros, aresonHwSig, aresonPendingSig]);
  const aresonStore = isAresonMacros ? loadRedragonMacroStore() : null;
  return (
    <article id="button-mapping-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "map.remap")}</h2></div></div>
      {isRival650 ? (
        <>
          <p className="field-note">{t(locale, "map.rival650Note")}</p>
          <img className="rival650-button-diagram" src="/devices/steelseries-rival-650-button-layout.svg"
            width={800} height={450} alt={t(locale, "adv.eggHandedTitle")} />
        </>
      ) : null}
      {status.brand === "Keychron" ? <SwitchRow id="keychron-left-lock" label={t(locale, "magnetic.leftLock")} value={leftLocked} onChange={setLeftLocked} /> : null}
      <div className={`button-map-list${isM913 ? " button-map-list-m913" : ""}`}>
        {Object.entries(status.buttonMappings).map(([button, deviceAssigned], index) => {
          const assigned = showingDefaults || pendingButtons.has(`button-${button}`)
            ? status.buttonMappings?.[button] ?? mappings[button] ?? deviceAssigned
            : mappings[button] ?? deviceAssigned;
          const selectId = `button-${button.toLowerCase()}-select`;
          const isFixed = (!isM913 && fixed.has(button)) || (isRival650 && rival650ButtonLocked(button, mappings))
            || (isNoirKsnakeStatus(status) && button === "Left") || (status.brand === "Keychron" && leftLocked && button === "Left");
          const buttonLabel = isRival650
            ? t(locale, RIVAL650_BUTTON_LABELS[button as Rival650ButtonName])
            : displayText(locale, button);
          return (
            <label
              key={button}
              className={`button-map-row${isFixed ? " is-fixed" : ""}`}
              data-m913-slot={isM913 ? index + 1 : undefined}
              htmlFor={selectId}
            >
              <span className="button-map-control">
                {!isM913 ? (
                  <span className="button-map-index" aria-hidden={!isRival650}>
                    {displayText(locale, String(index + 1).padStart(isRival650 ? 1 : 2, "0"))}
                  </span>
                ) : null}
                <span className="button-map-name">{buttonLabel}</span>
              </span>
              <span className="button-map-connector" aria-hidden="true">{displayText(locale, "to")}</span>
              <span className="button-map-select-wrap">
                {isM913 ? (() => {
                  const inferredCategory = assigned === "Disabled" ? "disabled"
                    : /^Macro( |$)/.test(assigned) ? "macro"
                      : /^(Key |Keys |Combo:)/.test(assigned) ? "combo" : "standard";
                  const category = m913Categories[button] ?? inferredCategory;
                  const standardOptions = options.filter(option =>
                    !/^Macro( |$)/.test(option) && !/^(Key |Keys |Combo:)/.test(option));
                  const applyM913 = (value: string): void => {
                    control.applyDeviceButtonMapping(button, value);
                    // Remapping to a non-macro action drops any library-macro assignment.
                    if (value !== "Macro" && !value.startsWith("redragon-macro:")) {
                      const current = loadRedragonMacroStore();
                      if (redragonAssignedMacroId(current, control.redragonMacroDeviceKey(), button) !== undefined) {
                        const assignments = { ...current.assignments };
                        delete assignments[redragonAssignmentKey(control.redragonMacroDeviceKey(), button)];
                        saveRedragonMacroStore({ ...current, assignments });
                      }
                    }
                  };
                  return (
                    <div className="m913-action-editor">
                      <select
                        id={selectId}
                        value={category}
                        disabled={isFixed || snapshot.settingInProgress}
                        aria-label={t(locale, "map.actionCategory")}
                        onChange={(event) => {
                          const next = event.currentTarget.value as typeof category;
                          setM913Categories(previous => ({ ...previous, [button]: next }));
                          if (next === "default") applyM913(m913DefaultAction(index));
                          if (next === "disabled") applyM913("Disabled");
                        }}
                      >
                        <option value="default">{t(locale, "map.actionDefault")}</option>
                        <option value="disabled">{t(locale, "map.actionDisabled")}</option>
                        <option value="standard">{t(locale, "map.actionStandard")}</option>
                        <option value="combo">{t(locale, "map.actionCombo")}</option>
                        <option value="macro">{t(locale, "map.actionMacro")}</option>
                      </select>
                      {category === "standard" ? (
                        <select
                          value={standardOptions.includes(assigned) ? assigned : ""}
                          aria-label={t(locale, "map.actionStandard")}
                          disabled={isFixed || snapshot.settingInProgress}
                          onChange={(event) => applyM913(event.currentTarget.value)}
                        >
                          {!standardOptions.includes(assigned) ? <option value="">{displayText(locale, assigned)}</option> : null}
                          {standardOptions.map(option => <option key={option} value={option}>{displayText(locale, option)}</option>)}
                        </select>
                      ) : null}
                      {category === "macro" ? (
                        (() => {
                          // Created macros (Macros tab) are assigned here; the
                          // mouse only knows "this button runs a macro".
                          const redragonStore = loadRedragonMacroStore();
                          const assignedMacroId = redragonAssignedMacroId(redragonStore, control.redragonMacroDeviceKey(), button);
                          const macroValue = assignedMacroId ?? "";
                          const assignMacro = (value: string): void => {
                            const current = loadRedragonMacroStore();
                            const macro = current.macros.find((entry) => entry.id === value);
                            if (!macro) return;
                            if (toHardwareEvents(macro.events).length > REDRAGON_MACRO_MAX_EVENTS) {
                              control.pushToast("warning", t(locale, "macro.tooLong"));
                              return;
                            }
                            pendingRedragonAssignments.set(button, macro.id);
                            // Commit the assignment only after the hardware write succeeds.
                            control.assignRedragonMacro(button, toHardwareMacro(macro), () => {
                              pendingRedragonAssignments.delete(button);
                              const latest = loadRedragonMacroStore();
                              saveRedragonMacroStore({ ...latest, assignments: { ...latest.assignments, [redragonAssignmentKey(control.redragonMacroDeviceKey(), button)]: macro.id } });
                            });
                          };
                          return (
                            <select
                              value={macroValue}
                              aria-label={t(locale, "map.actionMacro")}
                              disabled={isFixed || snapshot.settingInProgress}
                              onChange={(event) => assignMacro(event.currentTarget.value)}
                            >
                              {!macroValue ? <option value=""></option> : null}
                              {redragonStore.macros.map(macro => (
                                <option key={macro.id} value={macro.id}>{macro.name}</option>
                              ))}
                            </select>
                          );
                        })()
                      ) : null}
                      {category === "combo" ? (
                        <>
                          <div className="m913-modifier-buttons" role="group" aria-label={t(locale, "map.actionCombo")}>
                            {["Ctrl", "Shift", "Alt", "Win"].map((modifier) => {
                              const selected = (m913ComboModifiers[button] ?? redragonComboModifiers(assigned)).includes(modifier);
                              return (
                                <button
                                  key={modifier}
                                  type="button"
                                  className={selected ? "is-selected" : ""}
                                  aria-pressed={selected}
                                  onClick={() => {
                                    const current = m913ComboModifiers[button] ?? redragonComboModifiers(assigned);
                                    const next = selected
                                      ? current.filter(value => value !== modifier)
                                      : [...current, modifier];
                                    setM913ComboModifiers(previous => ({ ...previous, [button]: next }));
                                    const key = redragonComboKey(assigned);
                                    if (key) applyM913(`Keys ${[...next, key].join("+")}`);
                                  }}
                                >
                                  {modifier}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            className="m913-key-capture"
                            readOnly
                            value={/^(Key |Keys |Combo:)/.test(assigned) ? assigned.replace(/^Combo:/, "").trim() : ""}
                            placeholder={t(locale, "map.actionCapture")}
                            aria-label={t(locale, "map.actionCapture")}
                            onKeyDown={(event) => {
                              if (event.key === "Meta" || event.key === "OS" || event.code === "MetaLeft" || event.code === "MetaRight") {
                                event.preventDefault();
                                const next = m913ToggleModifier(m913ComboModifiers[button] ?? redragonComboModifiers(assigned), "Win");
                                setM913ComboModifiers(previous => ({ ...previous, [button]: next }));
                                const key = redragonComboKey(assigned);
                                if (key) applyM913(`Keys ${[...next, key].join("+")}`);
                                return;
                              }
                              if (["Control", "Shift", "Alt"].includes(event.key)) {
                                event.preventDefault();
                                const modifier = event.key === "Control" ? "Ctrl" : event.key;
                                const next = m913ToggleModifier(m913ComboModifiers[button] ?? redragonComboModifiers(assigned), modifier);
                                setM913ComboModifiers(previous => ({ ...previous, [button]: next }));
                                const key = redragonComboKey(assigned);
                                if (key) applyM913(`Keys ${[...next, key].join("+")}`);
                                return;
                              }
                              const key = redragonCapturedKey(event);
                              if (!key) return;
                              event.preventDefault();
                              const selected = m913ComboModifiers[button] ?? redragonComboModifiers(assigned);
                              applyM913(`Keys ${[
                                ...selected,
                                event.ctrlKey ? "Ctrl" : "",
                                event.shiftKey ? "Shift" : "",
                                event.altKey ? "Alt" : "",
                                event.metaKey ? "Win" : "",
                                key,
                              ].filter((value, index, values) => value !== "" && values.indexOf(value) === index).join("+")}`);
                            }}
                          />
                        </>
                      ) : null}
                    </div>
                  );
                })() : (() => {
                  const pendingMacroId = isAresonMacros && pendingButtons.has(`redragon-macro-${button}`)
                    ? pendingRedragonAssignments.get(button)
                    : undefined;
                  const savedMacroId = isAresonMacros && aresonStore && assigned === "Macro"
                    ? redragonAssignedMacroId(aresonStore, control.redragonMacroDeviceKey(), button)
                    : undefined;
                  const activeMacroId = pendingMacroId ?? savedMacroId;
                  const hasActiveMacro = !snapshot.gameProfileDraft
                    && Boolean(activeMacroId && aresonStore?.macros.some((macro) => macro.id === activeMacroId));
                  const unknown = !showingDefaults && unreported(snapshot, `button-${button}`);
                  const selectValue = unknown ? "" : hasActiveMacro
                    ? `redragon-macro:${activeMacroId}`
                    : (options.includes(assigned) ? assigned : "");
                  return (
                    <select
                      id={selectId}
                      value={selectValue}
                      disabled={isFixed || x11MappingsUnread || (isRival650 && (!assigned || snapshot.settingInProgress))}
                      onChange={(event) => {
                        const nextValue = event.currentTarget.value;
                        if (isRival650) {
                          control.stageRival650Button(button, nextValue);
                          return;
                        }
                        if (selectedM2NexProfile) {
                          control.updateM2NexProfileButton(button, nextValue);
                          return;
                        }
                        if (isAresonMacros && !snapshot.gameProfileDraft && nextValue.startsWith("redragon-macro:")) {
                          const macroId = nextValue.slice("redragon-macro:".length);
                          const current = loadRedragonMacroStore();
                          const macro = current.macros.find((entry) => entry.id === macroId);
                          if (!macro) return;
                          const hwEvents = toHardwareEvents(macro.events, 0);
                          if (hwEvents.length === 0) {
                            control.pushToast("warning", t(locale, "macro.noActions"));
                            return;
                          }
                          if (hwEvents.length > REDRAGON_MACRO_MAX_EVENTS) {
                            control.pushToast("warning", t(locale, "macro.tooLong"));
                            return;
                          }
                          pendingRedragonAssignments.set(button, macro.id);
                          control.assignRedragonMacro(button, toHardwareMacro(macro, { minDelayMs: 0 }), () => {
                            pendingRedragonAssignments.delete(button);
                            const latest = loadRedragonMacroStore();
                            saveRedragonMacroStore({
                              ...latest,
                              assignments: {
                                ...latest.assignments,
                                [redragonAssignmentKey(control.redragonMacroDeviceKey(), button)]: macro.id,
                              },
                            });
                          });
                          return;
                        }
                        if (isAresonMacros && !snapshot.gameProfileDraft) {
                          pendingRedragonAssignments.delete(button);
                          control.applyDeviceButtonMapping(button, nextValue, () => {
                            const current = loadRedragonMacroStore();
                            const device = control.redragonMacroDeviceKey();
                            if (redragonAssignedMacroId(current, device, button) !== undefined) {
                              const assignments = { ...current.assignments };
                              delete assignments[redragonAssignmentKey(device, button)];
                              saveRedragonMacroStore({ ...current, assignments });
                            }
                          });
                          return;
                        }
                        control.applyDeviceButtonMapping(button, nextValue);
                      }}
                    >
                      {unknown ? <option value="" disabled>{t(locale, "diag.notReported")}</option>
                        : !hasActiveMacro && !options.includes(assigned) && (
                        <option value="">
                          {isRival650 ? t(locale, assigned === RIVAL650_CUSTOM_ASSIGNMENT ? "common.custom" : "diag.unknown")
                            : status.ui?.x11ConfigurationAvailable && assigned === "Unknown" ? "–" : displayText(locale, assigned)}
                        </option>
                      )}
                      {isRival650
                        ? <>
                          {[...RIVAL650_ACTION_LABELS].map(([option, label]) => (
                            <option key={option} value={option}>{t(locale, label)}</option>
                          ))}
                          <optgroup label={t(locale, "map.keysSection")}>
                            {Object.entries(RIVAL650_KEY_NAMES).map(([option, label]) => (
                              <option key={option} value={option}>{t(locale, label)}</option>
                            ))}
                            {[...RIVAL650_KEY_LABELS].map(([option, label]) => (
                              <option key={option} value={option}>{label}</option>
                            ))}
                          </optgroup>
                        </>
                        : <>
                          {options.map(option => <option key={option} value={option}>{displayText(locale, option)}</option>)}
                          {isAresonMacros && !snapshot.gameProfileDraft && aresonStore && aresonStore.macros.length > 0 ? (
                            <optgroup label={t(locale, "map.actionMacro")}>
                              {aresonStore.macros.map((macro) => (
                                <option key={macro.id} value={`redragon-macro:${macro.id}`}>{macro.name}</option>
                              ))}
                            </optgroup>
                          ) : null}
                        </>}
                    </select>
                  );
                })()}
              </span>
            </label>
          );
        })}
      </div>
      {canResetKsnake || isRival650 || canResetDefaults ? (
        <div className="button-map-footer">
          {canResetDefaults ? (
            <button
              type="button"
              className="om-btn"
              disabled={snapshot.settingInProgress || snapshot.pending.busy}
              onClick={control.restoreDefaultButtonMappings}
            > {displayText(locale, "Reset to default")} </button>
          ) : null}
          {canResetKsnake || isRival650 ? (
            <button
              type="button"
              className="om-btn"
              disabled={snapshot.settingInProgress || snapshot.pending.busy}
              onClick={isRival650 ? control.resetRival650ButtonMappings : control.resetKsnakeButtonMappings}
            > {isRival650 ? t(locale, "map.rival650Defaults") : displayText(locale, "Reset to default")} </button>
          ) : null}
        </div>
      ) : null}
      {!selectedM2NexProfile && !isRival650 && options.includes("Default") ? (
        <p className="field-note">{t(locale, "map.defaultNote")}</p>
      ) : null}
    </article>
  );
}

/**
 * A device's named power/performance modes, plus sensor angle tuning where it
 * offers one. Driven entirely by what the driver reports, so it stays
 * brand-agnostic.
 */
/** A device's named power/performance modes. */
export function PowerModeCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const modes = status.powerModes;
  if (!modes?.length) return null;
  return (
    <article id="power-mode-settings" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "pow.mode")}</h2></div></div>
      <Segmented
        className={modes.length === 3 ? "three" : undefined}
        ariaLabel={t(locale, "pow.perfMode")}
        options={modes.map((mode) => ({ value: mode, label: mode }))}
        value={status.powerMode ?? modes[0]!}
        onChange={(next) => control.applyPowerMode(String(next))}
      />
    </article>
  );
}
