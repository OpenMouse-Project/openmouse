import type { ReactNode } from "react";
import { KeyboardAssignmentPicker } from "../../../shared/KeyboardAssignmentPicker";
import { t, type I18nKey } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";
import { m484AssignmentCatalog, m484AssignmentCategory, type M484AssignmentCategory, type M484AssignmentOption } from "./m484-assignment-picker";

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
  const catalog = m484AssignmentCatalog(options).map(group => ({ ...group, label: t(locale, labels[group.id]) }));
  return <div className="keyboard-fields">
    <dl className="keyboard-identity"><div><dt>{t(locale, "kb.mchAction")}</dt><dd>{current?.label ?? "–"}</dd></div></dl>
    <KeyboardAssignmentPicker locale={locale} catalog={catalog} value={value} onChange={onChange}
      disabled={disabled} browseDisabled={disabled} fallback={false} searchId="m484-assignment-search"
      initialCategory={current ? m484AssignmentCategory(current.action) ?? "letters" : "letters"} />
  </div>;
}
