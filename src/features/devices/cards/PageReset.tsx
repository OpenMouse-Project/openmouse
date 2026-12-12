import { useEffect, useRef, type ReactNode } from "react";
import { t } from "../../../i18n/index";
import type { InterfaceLocale } from "../../settings/interface-preferences";

/**
 * Shared page-reset controls. Every page reset uses the same button in the
 * card heading and the same inline confirm row below it, so no page falls back
 * to a browser dialog.
 */
export function ResetButton({ locale, disabled, onClick, label, expanded, controls }: {
  locale: InterfaceLocale;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
  expanded?: boolean;
  controls?: string;
}): ReactNode {
  return (
    <button
      type="button"
      className="om-btn"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onClick}
    >
      {label ?? t(locale, "set.resetShort")}
    </button>
  );
}

export function ResetConfirm({ locale, text, label, disabled, id, onConfirm, onCancel }: {
  locale: InterfaceLocale;
  text?: string;
  label?: string;
  disabled?: boolean;
  id?: string;
  onConfirm: () => void;
  onCancel: () => void;
}): ReactNode {
  const actionLabel = label ?? t(locale, "set.resetShort");
  const confirmRef = useRef<HTMLButtonElement>(null);

  // Confirming a destructive reset is the next step, so take focus with it.
  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  return (
    <div id={id} role="group" aria-label={actionLabel} className="card-reset-confirm">
      <p className="setting-note">{text ?? t(locale, "reset.pageConfirm")}</p>
      <div className="card-reset-actions">
        <button ref={confirmRef} type="button" className="om-btn is-danger" disabled={disabled} onClick={onConfirm}
          aria-label={`${actionLabel}: ${text ?? t(locale, "reset.pageConfirm")}`}>
          {actionLabel}
        </button>
        <button type="button" className="om-btn" onClick={onCancel}>
          {t(locale, "common.cancel")}
        </button>
      </div>
    </div>
  );
}
