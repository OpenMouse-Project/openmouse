import { useState } from "react";
import * as control from "../../../device/controller";
import { displayText, t, type I18nKey } from "../../../i18n/index";
import { BUILT_IN_HITS_PRESETS, PRO_HITS_PRESETS, deleteHitsPreset, loadHitsPresets, presetFits, saveHitsPreset,
  type HitsPreset } from "../../superstrike/hits-presets";
import { HitsTestDialog } from "../../superstrike/HitsTestDialog";
import { SaveHitsPresetDialog } from "../../superstrike/SaveHitsPresetDialog";
import { DeleteHitsPresetDialog } from "../../superstrike/DeleteHitsPresetDialog";
import { locked, type MouseSnapshot } from "./controls";

export function HitsTools({ snapshot: s }: { snapshot: MouseSnapshot }) {
  const l = s.preferences.locale;
  const [presets, setPresets] = useState(() => loadHitsPresets(localStorage));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [note, setNote] = useState<I18nKey | null>(null);
  const tuning = s.status.analogButtonTuning!;
  const [left, right] = tuning.buttons;
  const active = s.deviceStatus.analogButtonTuning?.buttons;
  const values = left.rapidTriggerEnabled != null && right.rapidTriggerEnabled != null
    ? { left: { ...left, rapidTriggerEnabled: left.rapidTriggerEnabled }, right: { ...right, rapidTriggerEnabled: right.rapidTriggerEnabled } }
    : null;
  const load = (preset: Pick<HitsPreset, "left" | "right">) => {
    if (!presetFits(preset, tuning)) return;
    setNote(null);
    control.editHits("left", preset.left);
    control.editHits("right", preset.right);
  };
  const busy = locked(s) || !!s.workspaceFeedback?.stale;
  const names = ["map.actionDefault", "ws.competitive", "ws.balanced", "ws.casual"] as const;
  return <details className="mw-disclosure">
    <summary>{t(l, "ws.tools")}</summary>
    <div className="mw-field">
      <div className="mw-actions">
        {BUILT_IN_HITS_PRESETS.map((p, i) => <button className="om-btn is-sm" key={p.name} type="button"
          disabled={busy || !presetFits(p, tuning)} onClick={() => load(p)}>
          {t(l, names[i])}
        </button>)}
      </div>
      <strong>{displayText(l, "Pro players (G HUB)")}</strong>
      <div className="mw-actions">
        {PRO_HITS_PRESETS.map(p => <button className="om-btn is-sm" key={p.name} type="button"
          disabled={busy || !presetFits(p, tuning)} onClick={() => load(p)}>{p.name}</button>)}
      </div>
      <div className="mw-actions">
        <button type="button" className="om-btn is-sm" disabled={busy || !values}
          onClick={() => values && load({ left: values.left, right: values.left })}>{t(l, "ws.copyRight")}</button>
        <button type="button" className="om-btn is-sm" disabled={busy || !values}
          onClick={() => values && load({ left: values.right, right: values.right })}>{t(l, "ws.copyLeft")}</button>
        <button type="button" className="om-btn is-sm" disabled={busy || !values}
          onClick={() => values && load({ left: values.right, right: values.left })}>{t(l, "ws.swap")}</button>
      </div>
      <div className="mw-row">
        <strong>{t(l, "ws.browser")}</strong>
        <button type="button" className="om-btn is-sm" disabled={!values} onClick={() => setSaving(true)}>{t(l, "ws.savePreset")}</button>
      </div>
      {presets.map(p => <div key={p.name} className="mw-row">
        <button type="button" className="om-btn" disabled={busy || !presetFits(p, tuning)} onClick={() => load(p)}>{p.name}</button>
        <button type="button" className="om-btn is-ghost" onClick={() => setDeleting(p.name)}>{t(l, "lgm.delete")}</button>
      </div>)}
      {note && <small role="status" className={note === "ws.browserFailed" ? "mw-error" : ""}>{t(l, note)}</small>}
      <button type="button" className="om-btn" disabled={busy || !active || !!s.previewMode}
        onClick={() => setTesting(true)}>{t(l, "ws.testClicks")}</button>
    </div>
    {values && <SaveHitsPresetDialog open={saving} locale={l} values={values} existingNames={presets.map(p => p.name)}
      onClose={() => setSaving(false)} onSave={name => {
        const next = saveHitsPreset(localStorage, { ...values, name });
        if (next) setPresets(next);
        setNote(next ? "ws.browserSaved" : "ws.browserFailed");
        setSaving(false);
      }} />}
    <DeleteHitsPresetDialog name={deleting} locale={l} onClose={() => setDeleting(null)} onConfirm={() => {
      if (!deleting) return;
      const next = deleteHitsPreset(localStorage, deleting);
      setNote(next ? "ws.browserSaved" : "ws.browserFailed");
      if (next) setPresets(next);
      setDeleting(null);
    }} />
    {active?.length === 2 && <HitsTestDialog open={testing} locale={l}
      actuation={[active[0].actuation, active[1].actuation]} maxActuation={tuning.maxActuation}
      canAdjust={s.preferences.instantFlash && !busy && !s.pending.count}
      onAdjust={(i, actuation) => control.editHits(i === 0 ? "left" : "right", { actuation })}
      onClose={() => setTesting(false)} />}
  </details>;
}
