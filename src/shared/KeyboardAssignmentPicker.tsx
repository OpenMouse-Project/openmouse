import { useState, type ReactNode } from "react";
import { t } from "../i18n/index";
import type { InterfaceLocale } from "../features/settings/interface-preferences";
import { assignmentGroups } from "./assignment-search.ts";

interface Entry<T> { value: T; label: string; title?: string }

/** Render supported actions supplied by a device; never infer protocol capabilities. */
export function KeyboardAssignmentPicker<T extends string | number>({ locale, catalog, value, onChange, disabled,
  browseDisabled = false, initialCategory = "letters", fallback = true, searchId, translate = text => text }: {
  locale: InterfaceLocale;
  catalog: readonly { id: string; label: string; entries: readonly Entry<T>[] }[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled: boolean;
  browseDisabled?: boolean;
  initialCategory?: string;
  fallback?: boolean;
  searchId?: string;
  translate?: (text: string) => string;
}): ReactNode {
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState("");
  const groups = assignmentGroups(catalog, category, query, fallback);
  const searching = !!query.trim();
  return <>
    <div className="keychron-picker-head">
      <input id={searchId} type="search" value={query} disabled={browseDisabled}
        placeholder={t(locale, "kb.keychronPickerSearch")} aria-label={t(locale, "kb.keychronPickerSearch")}
        onChange={event => setQuery(event.currentTarget.value)} />
    </div>
    {!searching ? <div className="keychron-chips" role="group" aria-label={t(locale, "kb.keychronPickerCategories")}>
      {catalog.map(group => <button key={group.id} type="button" className="om-btn is-sm" disabled={browseDisabled}
        aria-pressed={category === group.id} onClick={() => setCategory(group.id)}>{translate(group.label)}</button>)}
    </div> : null}
    {!groups.length ? <p className="setting-note">{t(locale, "kb.keychronPickerNone")}</p> : groups.map(group =>
      <section key={group.id} aria-label={translate(group.label)}>
        {searching ? <small className="setting-note">{translate(group.label)}</small> : null}
        <div className="keychron-picker">
          {group.entries.map(entry => <button key={entry.value} type="button" className="keychron-pick" disabled={disabled}
            title={entry.title === undefined ? undefined : translate(entry.title)} aria-pressed={entry.value === value}
            onClick={() => onChange(entry.value)}>
            {entry.title === undefined ? translate(entry.label) : <><span>{translate(entry.label)}</span><small>{translate(entry.title)}</small></>}
          </button>)}
        </div>
      </section>)}
  </>;
}
