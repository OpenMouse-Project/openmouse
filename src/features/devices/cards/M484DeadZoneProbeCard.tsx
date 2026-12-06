import { useState, type ReactNode } from "react";
import type { M484DeadZoneProbe, M484Identity } from "@openmouse/keyboard-protocol/m484";
import * as control from "../../../device/controller";
import { t } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import type { InterfaceLocale } from "../../settings/interface-preferences";

export function M484DeadZoneProbeCard({ identity, locale, session, disabled }: {
  identity: M484Identity; locale: InterfaceLocale; session: unknown; disabled: boolean;
}): ReactNode {
  const [capture, setCapture] = useState<{ session: unknown; result: M484DeadZoneProbe; recordedAt: string } | null>(null);
  const current = capture?.session === session ? capture : null;
  const result = current?.result;
  return <article className="setting-card keyboard-workspace-card">
    <div className="setting-heading"><h2>{t(locale, "kb.m484.deadZoneProbe")}</h2></div>
    <p className="setting-note">{t(locale, "kb.m484.deadZoneProbeHint")}</p>
    <div className="keyboard-selection-actions">
      <button type="button" className="om-btn is-sm" disabled={disabled}
        onClick={() => {
          if (!window.confirm(t(locale, "kb.m484.deadZoneProbeConfirm"))) return;
          setCapture(null);
          void control.runKeyboardCommand({ kind: "m484ProbeDeadZones", authorization: "experimental-dead-zone-query",
            onResult: next => setCapture({ session, result: next, recordedAt: new Date().toISOString() }) }, session);
        }}>{t(locale, "kb.m484.deadZoneProbeRun")}</button>
      {current ? <button type="button" className="om-btn is-sm" onClick={() => downloadJson({
        format: "openmouse-m484-dead-zone-probe-v1", identity, recordedAt: current.recordedAt, ...current.result,
      }, "redragon-k721wrb-dead-zone-probe.json")}>{t(locale, "kb.m484.auditExport")}</button> : null}
    </div>
    {result ? <>
      <p className="setting-note" role="status">{t(locale, result.entries ? "kb.m484.deadZoneProbeComplete" : "kb.m484.deadZoneProbeIncomplete")}</p>
      <output>{t(locale, "kb.m484.deadZoneProbePages")}: {result.pages.length} / 5 · {t(locale, "kb.m484.auditReports")}: {result.frames.length}</output>
      <p className="setting-note">{t(locale, result.readableSettingsUnchanged ? "kb.m484.deadZoneProbeUnchanged" : "kb.m484.deadZoneProbeDrift")}</p>
    </> : null}
  </article>;
}
