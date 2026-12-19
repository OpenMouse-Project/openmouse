import { Gauge, ScrollText } from "lucide-react";
import type { ReactNode } from "react";
import * as control from "../../../device/controller";
import type { RazerScrollMode } from "@openmouse/protocol/razer";
import type { ControlSnapshot } from "../../../device/types";
import { displayText, t } from "../../../i18n/index";
import { OptionMenu, Segmented, SwitchRow } from "../../../shared/ui";
import {
  RAZER_LAYOUT_ACTION_OPTIONS,
  encodeRazerLayoutAction,
  optionsWithCustom,
} from "../../buttons/logitech-razer-presets";

export function RazerLayoutButtonsCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const entries = snapshot.razerLayoutButtons;
  if (!entries || entries.length === 0) return null;
  const busy = snapshot.settingInProgress;
  const anyStaged = snapshot.pending.keys.some((key) => key.startsWith("razer-layout-"));
  return (
    <article className={`setting-card${anyStaged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "mx.remapping")}</h2></div>
        <output>{entries.length}</output>
      </div>
      <div className="button-remap-list">
        {entries.map((entry) => {
          const locked = entry.control.id === 0x01;
          const stored = encodeRazerLayoutAction(entry.action, entry.label);
          const current = snapshot.stagedRazerLayoutButtons[entry.control.id] ?? stored;
          const options = optionsWithCustom(RAZER_LAYOUT_ACTION_OPTIONS, stored, entry.label);
          const staged = snapshot.pending.keys.includes(`razer-layout-${entry.control.id}`);
          return (
            <div
              key={entry.control.id}
              className={`button-remap-row${staged ? " is-staged" : ""}`}
              data-pending-key={`razer-layout-${entry.control.id}`}
            >
              <span>{displayText(locale, entry.control.label)}</span>
              {locked ? (
                <output>{displayText(locale, entry.label)}</output>
              ) : (
                <OptionMenu
                  id={`razer-layout-${entry.control.id}-select`}
                  ariaLabel={displayText(locale, `${entry.control.label} ${t(locale, "mx.remapping")}`)}
                  options={options.map((option) => ({ value: option.value, label: displayText(locale, option.label) }))}
                  value={current}
                  disabled={busy}
                  onChange={(next) => {
                    const chosen = options.find((option) => option.value === next)?.label ?? next;
                    control.applyRazerLayoutButton(entry.control.id, entry.control.label, next, chosen);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
      <small className="setting-note">{t(locale, "razer.primaryLocked")}</small>
    </article>
  );
}

const SCROLL_LEVELS = [1, 2, 3, 4, 5] as const;

export function RazerHyperScrollCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const hasMode = typeof status.razerScrollMode === "string";
  const hasAccel = typeof status.razerScrollAcceleration === "boolean";
  const hasSmartReel = typeof status.razerScrollSmartReel === "boolean";
  const hasAccelLevel = typeof status.razerScrollAccelerationLevel === "number";
  const hasSmartReelLevel = typeof status.razerScrollSmartReelLevel === "number";
  if (!hasMode && !hasAccel && !hasSmartReel) return null;
  const staged = snapshot.pending.keys.some((key) =>
    key === "razer-scroll-mode"
    || key === "razer-scroll-accel"
    || key === "razer-scroll-smart-reel"
    || key === "razer-scroll-accel-level"
    || key === "razer-scroll-smart-reel-level",
  );
  const modeLabel = (mode: RazerScrollMode): string => (
    mode === "Free-spin"
      ? t(locale, "mx.freespin")
      : mode === "Precision tactile"
        ? t(locale, "razer.precisionTactile")
        : t(locale, "razer.tactile")
  );
  return (
    <article className={`setting-card mx-control-card${staged ? " is-staged" : ""}`}>
      <div className="setting-heading compact">
        <div><h2>{t(locale, "razer.hyperScroll")}</h2></div>
        {hasMode ? <output>{modeLabel(status.razerScrollMode!)}</output> : null}
      </div>
      {hasMode ? (
        <Segmented<RazerScrollMode>
          ariaLabel={t(locale, "razer.hyperScrollMode")}
          value={status.razerScrollMode ?? undefined}
          disabled={snapshot.settingInProgress}
          options={[
            { value: "Tactile", label: t(locale, "razer.tactile") },
            { value: "Free-spin", label: t(locale, "mx.freespin") },
            { value: "Precision tactile", label: t(locale, "razer.precisionTactile") },
          ]}
          onChange={control.applyRazerScrollMode}
        />
      ) : null}
      {hasAccel ? (
        <SwitchRow
          icon={Gauge}
          label={t(locale, "razer.scrollAccel")}
          value={status.razerScrollAcceleration}
          disabled={snapshot.settingInProgress}
          onChange={control.applyRazerScrollAcceleration}
        />
      ) : null}
      {hasAccelLevel ? (
        <div className="lighting-speed-row">
          <div className="setting-heading tight">
            <div><h2>{displayText(locale, `${t(locale, "razer.scrollAccel")} (1–5)`)}</h2></div>
            <output>{status.razerScrollAccelerationLevel}</output>
          </div>
          <Segmented<number>
            ariaLabel={displayText(locale, `${t(locale, "razer.scrollAccel")} level`)}
            value={status.razerScrollAccelerationLevel ?? undefined}
            disabled={snapshot.settingInProgress || status.razerScrollAcceleration === false}
            options={SCROLL_LEVELS.map((level) => ({ value: level, label: String(level) }))}
            onChange={control.applyRazerScrollAccelerationLevel}
          />
        </div>
      ) : null}
      {hasSmartReel ? (
        <SwitchRow
          icon={ScrollText}
          label={t(locale, "razer.smartReel")}
          value={status.razerScrollSmartReel}
          disabled={snapshot.settingInProgress}
          onChange={control.applyRazerScrollSmartReel}
        />
      ) : null}
      {hasSmartReelLevel ? (
        <div className="lighting-speed-row">
          <div className="setting-heading tight">
            <div><h2>{displayText(locale, `${t(locale, "razer.smartReel")} sensitivity (1–5)`)}</h2></div>
            <output>{status.razerScrollSmartReelLevel}</output>
          </div>
          <Segmented<number>
            ariaLabel={displayText(locale, `${t(locale, "razer.smartReel")} sensitivity`)}
            value={status.razerScrollSmartReelLevel ?? undefined}
            disabled={snapshot.settingInProgress || status.razerScrollSmartReel === false}
            options={SCROLL_LEVELS.map((level) => ({ value: level, label: String(level) }))}
            onChange={control.applyRazerScrollSmartReelLevel}
          />
          <small className="setting-note">
            {displayText(locale, "1 = requires a harder flick · 5 = switches to free-spin easiest")}
          </small>
        </div>
      ) : null}
    </article>
  );
}
