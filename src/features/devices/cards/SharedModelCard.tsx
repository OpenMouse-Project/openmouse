import type { ReactNode } from "react";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { BLADE_MODEL, BLADE_SHELLS, bladeShell, SHARED_FAMILY_MODELS, sharedModelFamilyOf } from "../../../device/shared-models";
import { t } from "../../../i18n/index";
import { OptionMenu, Segmented } from "../../../shared/ui";

export function SharedModelCard({ snapshot }: {
  snapshot: ControlSnapshot;
}): ReactNode {
  const family = sharedModelFamilyOf(snapshot.status);
  const models = family ? SHARED_FAMILY_MODELS[family] : undefined;
  const locale = snapshot.preferences.locale;
  const selected = snapshot.selectedDeviceModel ?? "";
  const shell = snapshot.status?.name === BLADE_MODEL ? bladeShell() : null;
  if (!shell && !models?.length) return null;
  const disabled = snapshot.settingInProgress
    || snapshot.pending.busy
    || snapshot.pending.count > 0
    || snapshot.gameProfileDraft
    || snapshot.activationInProgress === true;
  return (
    <section id="shared-device-model-settings" className="om-panel">
      <div className="om-panel-head">
        <h2>{t(locale, "dev.modelCard")}</h2>
      </div>
      {family && models && (
        <div className="setting-row">
          <div className="setting-label">
            <span className="setting-title">{t(locale, "dev.modelLabel")}</span>
            <span className="setting-description">{t(locale, family === "attackshark-1d57" ? "dev.modelNoteAttackShark" : "dev.modelNote")}</span>
          </div>
          <div className="setting-control">
            <OptionMenu
              id="shared-device-model-select"
              ariaLabel={t(locale, "dev.modelLabel")}
              disabled={disabled}
              options={[
                { value: "", label: t(locale, "dev.modelAuto") },
                ...models.map((entry) => ({ value: entry.name, label: entry.name })),
              ]}
              value={selected}
              onChange={(next) => control.setDeviceModel(family, next || null)}
            />
          </div>
        </div>
      )}
      {shell && (["color", "mode"] as const).map((field) => {
        const label = t(locale, field === "color" ? "dpi.color" : "pow.mode");
        const other = field === "color" ? "mode" : "color";
        return (
          <div className="setting-row" key={field}>
            <span className="setting-title">{label}</span>
            <div className="setting-control">
              <Segmented
                id={`blade-${field}`}
                ariaLabel={label}
                options={BLADE_SHELLS.filter((s) => s[other] === shell[other])
                  .map((s) => ({ value: s.image, label: s[field] }))}
                value={shell.image}
                onChange={control.setBladeShell}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
