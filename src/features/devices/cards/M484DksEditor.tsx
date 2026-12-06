import type { ReactNode } from "react";
import { t, type I18nKey } from "../../../i18n/index";
import { OptionMenu, StepperSlider } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { addM484DksTap, canAddM484DksTap, m484DksTaps, m484DksUsedSlots, removeM484DksTap, m484DksThresholdBounds, setM484DksThreshold, type M484Dks, type M484DksEvent } from "./m484-dks-editor";

const labels = ["kb.m484.dksPressFirst", "kb.m484.dksPressSecond", "kb.m484.dksReleaseFirst", "kb.m484.dksReleaseSecond"] as const;
const groups: readonly { label: I18nKey; events: readonly M484DksEvent[] }[] = [
  { label: "kb.m484.dksDownstroke", events: [0, 1] },
  { label: "kb.m484.dksUpstroke", events: [2, 3] },
];

/** The editor is a local draft view, not a sensor or firmware simulation. */
export function M484DksEditor({ value, keys, locale, disabled, update }: {
  value: M484Dks; keys: readonly { value: number; label: string }[];
  locale: InterfaceLocale; disabled: boolean; update: (next: M484Dks) => void;
}): ReactNode {
  const mm = (number: number) => new Intl.NumberFormat(locale, {
    style: "unit", unit: "millimeter", minimumFractionDigits: 1, maximumFractionDigits: 1,
  }).format(number);
  const labelFor = (usage: number) => keys.find(key => key.value === usage)?.label ?? String(usage);
  const used = m484DksUsedSlots(value);
  return <div className="keyboard-fields m484-dks-editor">
    <p className="setting-note">{t(locale, "kb.m484.dksHint")}</p>
    {groups.map(group => <section key={group.label} className="keyboard-fields">
      <h3>{t(locale, group.label)}</h3>
      {group.events.map(event => {
        const [min,max] = m484DksThresholdBounds(value,event);
        const taps = m484DksTaps(value,event);
        const choices = keys.map(key => ({ ...key, disabled: !canAddM484DksTap(value,event,key.value) }));
        const label = t(locale, labels[event]);
        return <div key={event} className="m484-dks-event">
          <StepperSlider id={`m484-dks-depth-${event}`} label={label}
            value={value.thresholdsMm[event]} min={min} max={max} step={0.1}
            scale={[mm(min), mm((min+max)/2), mm(max)]} formatValue={mm}
            disabled={disabled || min === max}
            onCommit={next => update(setM484DksThreshold(value,event,next))} />
          <div className="keyboard-fields m484-dks-actions">
            {taps.length ? taps.map(tap => <div key={tap.slot} className="m484-dks-tap">
              <span>{t(locale,"kb.m484.tapKey")}: <strong>{labelFor(tap.usage)}</strong></span>
              <button type="button" className="om-btn is-sm" disabled={disabled}
                onClick={() => update(removeM484DksTap(value,event,tap.slot))}>{t(locale,"kb.glDelete")}</button>
            </div>) : <p className="setting-note">{t(locale,"kb.m484.noAction")}</p>}
            <OptionMenu id={`m484-dks-add-${event}`} ariaLabel={`${label}: ${t(locale,"kb.m484.dksAddTap")}`}
              value={0} options={[{ value:0,label:t(locale,"kb.m484.dksAddTap"),disabled:true },...choices]}
              disabled={disabled || !choices.some(choice => !choice.disabled)}
              onChange={usage => { if (usage && canAddM484DksTap(value,event,usage)) update(addM484DksTap(value,event,usage)); }} />
          </div>
        </div>;
      })}
    </section>)}
    <p className="setting-note">{t(locale,"kb.m484.dksSlots")}: {used} / {4}</p>
    {used === 4 ? <p className="setting-note">{t(locale,"kb.m484.dksSlotsFull")}</p> : null}
    <div className="keyboard-fields m484-dks-preview">
      <h3>{t(locale,"kb.m484.dksPreview")}</h3>
      {groups.map(group => <div key={group.label}>
        <span>{t(locale,group.label)}: </span>
        <strong>{group.events.flatMap(event => m484DksTaps(value,event).map(tap => labelFor(tap.usage))).join(" → ") || t(locale,"kb.m484.noAction")}</strong>
      </div>)}
      <p className="setting-note">{t(locale,"kb.m484.dksPreviewHint")}</p>
    </div>
  </div>;
}
