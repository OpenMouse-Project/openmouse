import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { displayText, t, tp } from "../../../i18n/index";
import { attackSharkCount, attackSharkMm } from "../../../device/attackshark-r82-keyboard";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";

function keyLabel(kind: number, usage: number, text: (key: string) => string, keyText: (key: string) => string): string {
  if (kind === 0) {
    if (usage === 0) return text("r82KeyUnassigned");
    if (usage >= 0x04 && usage <= 0x1d) return String.fromCharCode(usage + 0x3d);
    if (usage >= 0x1e && usage <= 0x26) return String(usage - 0x1d);
    if (usage === 0x27) return "0";
    const known: Record<number, string> = {
      0x28: "Enter", 0x29: "Esc", 0x2a: "Backspace", 0x2b: "Tab", 0x2c: "Space",
      0x2d: "-", 0x2e: "=", 0x2f: "[", 0x30: "]", 0x31: "\\", 0x32: "#",
      0x33: ";", 0x34: "'", 0x35: "`", 0x36: ",", 0x37: ".", 0x38: "/",
    };
    const translated: Partial<Record<number, string>> = {
      0x28: "enter", 0x29: "escape", 0x2a: "backspace", 0x2b: "tab", 0x2c: "space",
      0x49: "insert", 0x4a: "home", 0x4b: "pageUp", 0x4c: "delete", 0x4d: "end", 0x4e: "pageDown",
      0x39: "capslock", 0x4f: "arrowright", 0x50: "arrowleft", 0x51: "arrowdown", 0x52: "arrowup",
    };
    if (usage >= 0x3a && usage <= 0x45) return `F${usage - 0x39}`;
    if (translated[usage]) return keyText(translated[usage]!);
    return known[usage] ?? `${text("r82KeyHidUsage")} 0x${usage.toString(16).padStart(2, "0").toUpperCase()}`;
  }
  if (kind === 1) return text("r82KeyMouseButton");
  if (kind === 3) return text("r82KeyConsumer");
  if (kind === 9) return text("r82KeyMacro");
  if (kind === 10) return text("r82KeySpecial");
  return text("r82KeyOther");
}

export function AttackSharkKeyboardPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  if (!keyboard) return null;
  const locale = snapshot.preferences.locale;
  const text = (key: string) => displayText(locale, t(locale, `kb.${key}` as Parameters<typeof t>[1]));
  const keyText = (key: string) => displayText(locale, t(locale, `key.${key}` as Parameters<typeof t>[1]));
  const status = keyboard.workspace.vendorStatus;
  const scale = status?.attackshark ?? null;
  const toMm = (count: number | undefined): string => scale && count !== undefined ? attackSharkMm(count, scale) : "";
  const formatMm = (count: number): string => `${toMm(count)} mm`;
  const rangeMm = (count: number): string => locale === "es" ? toMm(count).replace(".", ",") : toMm(count);
  const travelInput = scale ? { min: scale.minCount / scale.countsPerMm, max: scale.maxCount / scale.countsPerMm, step: 1 / scale.countsPerMm } : {};
  const values = keyboard.workspace.attackSharkActuation ?? null;
  const releaseValues = keyboard.workspace.attackSharkRelease ?? null;
  const keymap = keyboard.workspace.attackSharkKeymap ?? null;
  const complete = values?.length === 128;
  const first = complete ? values[0] : undefined;
  const uniform = complete && values.every((value) => value === first);
  const current = uniform ? formatMm(first!) : null;
  const [draft, setDraft] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  const [keyDraft, setKeyDraft] = useState("");
  const [releaseDraft, setReleaseDraft] = useState("");
  const isSelectableSlot = (slot: number): boolean => !keymap || (keymap[slot]?.kind === 0 && keymap[slot]?.usage > 0 && !(scale?.model === "x68he" && slot % 6 === 0));

  useEffect(() => {
    setDraft(uniform ? toMm(first) : "");
  }, [values, first, uniform]);

  useEffect(() => {
    if (selectedSlot !== "" && keymap && !isSelectableSlot(Number(selectedSlot))) setSelectedSlot("");
  }, [keymap, selectedSlot]);

  const selectedSlotIsSelectable = selectedSlot !== "" && isSelectableSlot(Number(selectedSlot));
  const selectedValue = selectedSlot !== "" ? values?.[Number(selectedSlot)] : undefined;
  useEffect(() => {
    setKeyDraft(toMm(selectedValue));
  }, [selectedSlot, selectedValue]);

  const selectedRelease = selectedSlot !== "" ? releaseValues?.[Number(selectedSlot)] : undefined;
  useEffect(() => {
    setReleaseDraft(toMm(selectedRelease));
  }, [selectedSlot, selectedRelease]);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const count = scale && attackSharkCount(Number(draft), scale);
    if (count === null) return;
    void control.applyKeyboardCommand({ kind: "attackSharkSetActuation", count });
  };

  const submitKey = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const slot = Number(selectedSlot);
    const count = scale && attackSharkCount(Number(keyDraft), scale);
    if (selectedSlot === "" || !Number.isInteger(slot) || slot < 0 || slot >= 128 || !isSelectableSlot(slot) || count === null) return;
    void control.applyKeyboardCommand({ kind: "attackSharkSetKeyActuation", slot, count });
  };

  const submitRelease = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const slot = Number(selectedSlot);
    const count = scale && attackSharkCount(Number(releaseDraft), scale);
    if (selectedSlot === "" || !Number.isInteger(slot) || slot < 0 || slot >= 128 || !isSelectableSlot(slot) || count === null) return;
    void control.applyKeyboardCommand({ kind: "attackSharkSetKeyRelease", slot, count });
  };

  const busy = keyboard.trigger.busy;
  const statusOutput = keyboard.trigger.statusText ? <output className="keyboard-status" role="status">{displayText(locale, keyboard.trigger.statusText)}</output> : null;
  if (status && !scale) return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${snapshot.workspaceTab}`}>
      {statusOutput}
      <article className="setting-card keyboard-identity-card">
        <div className="setting-heading"><div><h2>{keyboard.name}</h2><small className="setting-note">{displayText(locale, status.ui?.statusNote)}</small></div></div>
      </article>
    </section>
  );
  return (
    <section className="keyboard-panel" data-workspace-host role="tabpanel" aria-labelledby={`workspace-tab-${snapshot.workspaceTab}`}>
      {statusOutput}
      <article className="setting-card keyboard-identity-card" hidden={snapshot.workspaceTab !== "overview"}>
        <div className="setting-heading"><div><h2>{keyboard.name}</h2><small className="setting-note">{tp(locale, "kb.r82IdentityNote", { name: keyboard.name })}</small></div></div>
      </article>
      <article className="setting-card" hidden={snapshot.workspaceTab !== "performance"}>
        <div className="setting-heading"><div><h2>{text("r82ActuationTitle")}</h2><small className="setting-note">{scale ? tp(locale, "kb.r82ActuationRange", { min: rangeMm(scale.minCount), max: rangeMm(scale.maxCount), step: rangeMm(1) }) : null}</small></div></div>
        <p className="keyboard-status" role="status">
          {current ? `${text("r82ActuationCurrent")}: ${current}` : complete ? text("r82ActuationMixed") : text("r82ActuationUnavailable")}
        </p>
        <details className="keyboard-actuation-slots">
          <summary>{text("r82ActuationShowSlots")}</summary>
          {!keymap ? (
            <div className="keyboard-keymap-read">
              <p className="setting-note">{text("r82KeyMapNotRead")}</p>
              <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "attackSharkReadKeymap" })}>{text("r82KeyMapRead")}</button>
            </div>
          ) : null}
          {complete || releaseValues?.length === 128 ? (
            <ol>
              {Array.from({ length: 128 }, (_, index) => {
                const entry = keymap?.[index];
                const label = entry ? keyLabel(entry.kind, entry.usage, text, keyText) : text("r82KeyMapUnavailable");
                const actuationValue = complete ? values?.[index] : undefined;
                const releaseValue = releaseValues?.length === 128 ? releaseValues[index] : undefined;
                const displayValue = actuationValue !== undefined && releaseValue !== undefined
                  ? `${formatMm(actuationValue)} / ${formatMm(releaseValue)}`
                  : actuationValue !== undefined ? formatMm(actuationValue)
                    : releaseValue !== undefined ? formatMm(releaseValue) : "";
                return <li key={index}><span>{label} · {index + 1}</span><strong>{displayValue}</strong></li>;
              })}
            </ol>
          ) : <p className="setting-note">{text("r82ActuationUnavailable")}</p>}
          {keymap ? <small className="setting-note">{text("r82KeyMapNotice")}</small> : null}
          {keyboard.workspace.attackSharkReleaseReadFailed ? <p className="keyboard-status" role="status">{text("r82ReleaseReadFailed")}</p> : null}
          {releaseValues?.length !== 128
            ? <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "attackSharkReadRelease" })}>{text("r82ReleaseRead")}</button>
            : <small className="setting-note">{text(complete ? "r82ActuationReleaseLegend" : "r82ReleaseOnlyLegend")}</small>}
          <form className="keyboard-fields" onSubmit={submitKey}>
            <div className="keyboard-field-grid">
              <label className="keyboard-field">
                <span>{text("r82KeySelect")}</span>
                <select required value={selectedSlot} onChange={(event) => setSelectedSlot(event.currentTarget.value)} disabled={busy}>
                  <option value="">{text("r82KeyChoose")}</option>
                  {keymap
                    ? keymap.map((entry, index) => isSelectableSlot(index)
                      ? <option key={index} value={index}>{keyLabel(entry.kind, entry.usage, text, keyText)} · {index + 1}</option>
                      : null)
                    : Array.from({ length: 128 }, (_, index) => <option key={index} value={index}>{index + 1}</option>)}
                </select>
              </label>
              <label className="keyboard-field">
                <span>{text("r82KeyActuationInput")}</span>
                <input type="number" {...travelInput} required value={keyDraft} onChange={(event) => setKeyDraft(event.currentTarget.value)} disabled={busy || !complete || !selectedSlotIsSelectable} />
              </label>
            </div>
            <button type="submit" className="om-btn is-primary" disabled={busy || !complete || !selectedSlotIsSelectable || keyDraft === ""}>{text("r82ApplyThisKey")}</button>
            <small className="setting-note setting-note-warning">{text("r82KeyWriteNotice")}</small>
          </form>
          {releaseValues?.length === 128 ? (
            <form className="keyboard-fields" onSubmit={submitRelease}>
              <label className="keyboard-field">
                <span>{text("r82KeyReleaseInput")}</span>
                <input type="number" {...travelInput} required value={releaseDraft} onChange={(event) => setReleaseDraft(event.currentTarget.value)} disabled={busy || !selectedSlotIsSelectable} />
              </label>
              <button type="submit" className="om-btn is-primary" disabled={busy || !selectedSlotIsSelectable || releaseDraft === ""}>{text("r82ApplyThisKey")}</button>
              <small className="setting-note setting-note-warning">{text("r82KeyWriteNotice")}</small>
            </form>
          ) : null}
        </details>
        <form className="keyboard-inline-form" onSubmit={submit}>
          <label className="keyboard-field">
            <span>{text("r82ActuationInput")}</span>
            <input type="number" {...travelInput} required value={draft} onChange={(event) => setDraft(event.currentTarget.value)} disabled={busy || !complete} />
          </label>
          <button type="submit" className="om-btn is-primary" disabled={busy || !complete || draft === ""}>{text("r82ActuationApply")}</button>
          <button type="button" className="om-btn" disabled={busy} onClick={() => void control.applyKeyboardCommand({ kind: "refresh" })}>{text("r82ActuationRefresh")}</button>
        </form>
        <p className="setting-note setting-note-warning">{text("r82ActuationNotice")}</p>
      </article>
    </section>
  );
}
