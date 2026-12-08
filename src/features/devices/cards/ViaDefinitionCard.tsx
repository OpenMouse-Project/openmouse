import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import { viaActiveKeys, type ViaDefinition } from "@openmouse/keyboard-protocol/via";
import * as control from "../../../device/controller";
import type { ControlSnapshot } from "../../../device/types";
import { parseViaDefinitionFile } from "../../../device/via-keyboard";
import { displayText, t, tp } from "../../../i18n/index";

const MAX_DEFINITION_BYTES = 2_000_000;
const ERROR_STYLE: CSSProperties = { color: "var(--bad)" };

type Pending = { definition: ViaDefinition; text: string } | { error: "invalid" | "size" } | null;

const hexId = (vendorId: number, productId: number): string =>
  `${vendorId.toString(16).padStart(4, "0")}:${productId.toString(16).padStart(4, "0")}`.toUpperCase();

/** Lets a board use a definition file from disk, including boards VIA does not list yet. */
export function ViaDefinitionCard({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const keyboard = snapshot.keyboard;
  const via = keyboard?.workspace.via ?? null;
  const [pending, setPending] = useState<Pending>(null);
  const generation = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const vendorId = keyboard?.vendorId;
  const productId = keyboard?.productId;
  // A pending confirmation belongs to one board; do not carry it to another keyboard.
  useEffect(() => {
    generation.current += 1;
    setPending(null);
    return () => { generation.current += 1; };
  }, [vendorId, productId]);
  if (!keyboard) return null;

  const locale = snapshot.preferences.locale;
  const busy = keyboard.trigger.busy;
  const custom = via?.definitionSource === "custom";
  const definition = via?.definition ?? null;

  const choose = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const selection = ++generation.current;
    if (file.size > MAX_DEFINITION_BYTES) return setPending({ error: "size" });
    try {
      const text = await file.text();
      const definition = await parseViaDefinitionFile(text);
      if (generation.current !== selection) return;
      setPending({ definition, text });
    } catch {
      if (generation.current === selection) setPending({ error: "invalid" });
    }
  };

  const apply = (text: string): void => {
    generation.current += 1;
    setPending(null);
    void control.applyKeyboardCommand({ kind: "viaUseDefinition", text });
  };

  const cancel = (): void => {
    generation.current += 1;
    setPending(null);
  };

  const reset = (): void => {
    generation.current += 1;
    setPending(null);
    void control.applyKeyboardCommand({ kind: "viaUseDefinition", text: null });
  };

  const pendingDefinition = pending && "definition" in pending ? pending.definition : null;
  const mismatch = pendingDefinition !== null && (pendingDefinition.vendorId !== keyboard.vendorId || pendingDefinition.productId !== keyboard.productId);

  return (
    <article className="setting-card keyboard-workspace-card is-wide" hidden={snapshot.workspaceTab !== "advanced"}>
      <div className="setting-heading"><div><h2>{t(locale, "kb.viaDefinitionCustomTitle")}</h2>
        <small className="setting-note">{t(locale, "kb.viaDefinitionCustomNote")}</small></div></div>
      <div className="keyboard-selection-actions">
        <button type="button" className="om-btn is-sm" disabled={busy} onClick={() => fileInput.current?.click()}>{t(locale, "kb.viaDefinitionLoad")}</button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden disabled={busy} onChange={(event) => void choose(event)} />
        {custom ? <button type="button" className="om-btn is-sm" disabled={busy} onClick={reset}>{t(locale, "kb.viaDefinitionReset")}</button> : null}
      </div>
      {definition ? <dl className="keyboard-identity">
        <div><dt>{t(locale, "kb.viaDefinition")}</dt><dd>{displayText(locale, definition.name)}</dd></div>
        <div><dt>{t(locale, "kb.viaDefinitionSource")}</dt><dd>{t(locale, custom ? "kb.viaDefinitionCustom" : "kb.viaDefinitionVia")}</dd></div>
      </dl> : null}
      {via?.definitionError === "notFound" ? <p className="setting-note">{tp(locale, "kb.viaDefinitionMissing", { id: hexId(keyboard.vendorId, keyboard.productId) })}</p> : null}
      {via?.definitionError === "offline" ? <p className="setting-note">{t(locale, "kb.viaDefinitionOffline")}</p> : null}
      {pending && "error" in pending ? <p className="setting-note" style={ERROR_STYLE} role="alert">{t(locale, pending.error === "size" ? "kb.viaDefinitionTooLarge" : "kb.viaDefinitionInvalid")}</p> : null}
      {pending && "definition" in pending ? <div className="keyboard-save-confirm">
        <p>{tp(locale, "kb.viaDefinitionSummary", {
          name: displayText(locale, pending.definition.name),
          rows: pending.definition.matrix.rows,
          cols: pending.definition.matrix.cols,
          keys: viaActiveKeys(pending.definition, []).filter((key) => key.row >= 0).length,
        })}</p>
        {mismatch
          ? <p role="alert" style={ERROR_STYLE}>{tp(locale, "kb.viaDefinitionMismatch", {
            id: hexId(pending.definition.vendorId, pending.definition.productId),
            board: hexId(keyboard.vendorId, keyboard.productId),
          })}</p>
          : <p>{t(locale, "kb.viaDefinitionConfirm")}</p>}
        <button type="button" className="om-btn is-primary is-sm" disabled={busy} onClick={() => apply(pending.text)}>{t(locale, "kb.viaDefinitionApply")}</button>
        <button type="button" className="om-btn is-ghost is-sm" disabled={busy} onClick={cancel}>{t(locale, "common.cancel")}</button>
      </div> : null}
    </article>
  );
}
