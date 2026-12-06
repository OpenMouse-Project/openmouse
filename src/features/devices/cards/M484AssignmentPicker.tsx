import { useState, type ReactNode } from "react";
import { t, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { groupM484Assignments, m484AssignmentCategories, m484AssignmentCategory, type M484AssignmentCategory, type M484AssignmentOption } from "./m484-assignment-picker";

const labels: Record<M484AssignmentCategory, I18nKey> = {
  letters: "kb.arbCatLetters", numbers: "kb.arbCatNumbers", function: "kb.arbCatFunction",
  symbols: "kb.arbCatPunctuation", navigation: "kb.arbCatNavigation", modifiers: "kb.arbCatModifiers",
  media: "kb.arbCatMedia", mouse: "kb.mchCatMouse", other: "kb.arbCatSpecial",
};

/** Reuse the Keychron picker's interaction pattern and shared styles. */
export function M484AssignmentPicker({ locale, value, disabled, options, onChange }: {
  locale: InterfaceLocale; value: string | null; disabled: boolean;
  options: readonly M484AssignmentOption[]; onChange: (value: string) => void;
}): ReactNode {
  const current = options.find(option => option.value === value);
  const [category, setCategory] = useState<M484AssignmentCategory>(() => current ? m484AssignmentCategory(current.action) ?? "letters" : "letters");
  const [query, setQuery] = useState("");
  const groups = groupM484Assignments(options, category, query);
  return <div className="keyboard-fields">
    <dl className="keyboard-identity"><div><dt>{t(locale, "kb.mchAction")}</dt><dd>{current?.label ?? "–"}</dd></div></dl>
    <div className="keychron-picker-head">
      <input id="m484-assignment-search" type="search" value={query} disabled={disabled} placeholder={t(locale, "kb.keychronPickerSearch")}
        aria-label={t(locale, "kb.keychronPickerSearch")} onChange={event => setQuery(event.currentTarget.value)} />
    </div>
    {!query.trim() ? <div className="keychron-chips" role="group" aria-label={t(locale, "kb.keychronPickerCategories")}>
      {m484AssignmentCategories.filter(id => options.some(option => m484AssignmentCategory(option.action) === id)).map(id =>
        <button key={id} type="button" className="om-btn is-sm" disabled={disabled} aria-pressed={category === id}
          onClick={() => setCategory(id)}>{t(locale, labels[id])}</button>)}
    </div> : null}
    {!groups.length ? <p className="setting-note">{t(locale, "kb.keychronPickerNone")}</p> : groups.map(group =>
      <section key={group.id} aria-label={t(locale, labels[group.id])}>
        {query.trim() ? <small className="setting-note">{t(locale, labels[group.id])}</small> : null}
        <div className="keychron-picker">
          {group.entries.map(option => <button key={option.value} type="button" className="keychron-pick" disabled={disabled}
            aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
        </div>
      </section>)}
  </div>;
}
