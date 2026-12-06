import { useState, type ReactNode } from "react";
import * as control from "../../../device/controller";
import { t } from "../../../i18n/index";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

export function M484AntiShakeCard({ locale, session, value, disabled }: {
  locale: InterfaceLocale; session: unknown; value: number | null; disabled: boolean;
}): ReactNode {
  const [candidate, setCandidate] = useState<number | null>(null);
  const target = candidate ?? value;
  const writable = value !== null && value >= 0 && value <= 7;
  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.m484.antiShake")}</h2><output>{value ?? "–"}</output></div>
    <p className="setting-note">{t(locale, "kb.m484.antiShakeHint")}</p>
    <div className="keyboard-selection-actions">
      <button type="button" className="om-btn is-sm" disabled={disabled}
        onClick={() => { setCandidate(null); void control.runKeyboardCommand({ kind: "m484AntiShakeRead" }, session); }}>
        {t(locale, "kb.refresh")}
      </button>
      {writable ? <OptionMenu id="m484-anti-shake" ariaLabel={t(locale, "kb.m484.antiShake")} value={target}
        options={Array.from({ length: 8 }, (_, value) => ({ value, label: String(value) }))}
        disabled={disabled} onChange={setCandidate} /> : null}
      {writable ? <button type="button" className="om-btn is-sm" disabled={disabled || target === null || target === value}
        onClick={() => {
          if (target === null || !window.confirm(t(locale, "kb.m484.antiShakeConfirm"))) return;
          void control.runKeyboardCommand({ kind: "m484AntiShakeWrite", value: target,
            authorization: "experimental-anti-shake" }, session).then(ok => { if (ok) setCandidate(null); });
        }}>{t(locale, "common.apply")}</button> : null}
    </div>
  </article>;
}
