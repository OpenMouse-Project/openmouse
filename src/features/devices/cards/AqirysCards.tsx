import type { ReactNode } from "react";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { t } from "../../../i18n/index";

export function AqirysResetCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const locale = snapshot.preferences.locale;
  const busy = snapshot.settingInProgress || snapshot.settingsPending || snapshot.pending.busy;
  return (
    <article id="aqirys-reset" className="setting-card">
      <div className="setting-heading compact"><div><h2>{t(locale, "magnetic.factoryReset")}</h2></div></div>
      <div className="field-label spaced">
        <button type="button" className="om-btn is-danger" disabled={busy} onClick={control.stageAqirysFactoryReset}>
          {t(locale, "magnetic.factoryReset")}
        </button>
      </div>
    </article>
  );
}
