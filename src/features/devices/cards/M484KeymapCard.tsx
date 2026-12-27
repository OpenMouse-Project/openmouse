import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from "react";
import {
  createM484ManagedKeymap, parseM484ManagedKeymap, editM484ManagedAssignment, editM484ManagedFn, validateM484ManagedFn, readM484ManagedSpecial,
  readM484ManagedRapidSwitch, removeM484ManagedRapidSwitch, hasM484ManagedRapidSwitch, validateM484ManagedInstallation, removeM484UnverifiedAssignments, inspectM484ManagedBinding, isM484ManagedOrdinaryAction,
  M484_KEYMAP_PLANE_SIZE, m484FactoryKeymap,
  type M484Identity, type M484Model, type M484OrdinaryAction, type M484ManagedKeymap, type M484ManagedAssignment,
} from "@openmouse/keyboard-protocol/redragon";
import * as control from "../../../device/controller";
import { m484DraftSession } from "../../../device/m484-draft-session";
import { beginM484KeymapUpload, finishM484KeymapUpload, readM484KeymapJournal, m484PreviewJournalStorage, canReuseM484ApplyAuthorization, type M484ApplyAuthorization, type M484KeymapJournal } from "../../../device/m484-keymap-journal";
import { t, tp, type I18nKey } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

import { m484KeyboardUsagesFor, mediaKnobActions } from "./m484-assignment-picker";
import { m484FileStem, m484ResetHint } from "./m484-key-display";
import { M484KeyDeck, type M484KeyAnnotation } from "./M484KeyDeck";
import { M484SpecialEditor, M484_SPECIAL_LABELS } from "./M484SpecialEditor";
import { M484AssignmentPicker } from "./M484AssignmentPicker";

const mediaActions: readonly [number, I18nKey][] = [
  [0x10, "prof.volUp"], [0x11, "prof.volDown"], [0x12, "prof.mute"], [0x13, "map.playPause"],
  [0x14, "prof.nextTrack"], [0x15, "prof.prevTrack"], [0x16, "map.stop"],
];
const mouseActions = [
  [1, "kb.m484.mouse1"], [2, "kb.m484.mouse2"], [4, "kb.m484.mouse3"],
  [8, "kb.m484.mouse4"], [16, "kb.m484.mouse5"],
] as const satisfies readonly [1 | 2 | 4 | 8 | 16, I18nKey][];
const knobLabels = {
  press: "kb.m484.knobPress", clockwise: "kb.m484.directionClockwise", counterclockwise: "kb.m484.directionCounterclockwise",
} as const;
function actionId(action: M484OrdinaryAction): string {
  switch (action.kind) {
    case "disabled": return "disabled";
    case "keyboard": return `key:${action.usage}`;
    case "combination": return `combo:${action.modifier}:${action.usage}`;
    case "media": return `media:${action.code}`;
    case "mouse": return `mouse:${action.button}`;
    case "wheel": return `wheel:${action.direction}`;
  }
}
const format = "openmouse-m484-base-draft-v1";

export function M484KeymapCard({ identity, model, locale, disabled, session, fnMask }: {
  identity: M484Identity; model: M484Model; locale: InterfaceLocale; disabled: boolean; session: object; fnMask: readonly number[];
}): ReactNode {
  const layout = model.layout;
  const usages = m484KeyboardUsagesFor(layout);
  const keyboardActions = usages.map(({ value, label }) => ({ action: { kind: "keyboard", usage: value } as const, label }));
  const mediaKnob = mediaKnobActions(model.rotaryActions);
  const [layer, setLayer] = useState<"base" | "fn">("base");
  const store = m484DraftSession(session);
  const { draft, baseline, operation } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [specialMode, setSpecialMode] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const [index, select] = useState(0);
  const [importFailed, setImportFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState<M484KeymapJournal | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const applyAuthorization = useRef<M484ApplyAuthorization | null>(null);
  const preview = control.isM484PreviewSession(session);
  const journalStorage = () => preview && typeof session === "object" && session !== null
    ? m484PreviewJournalStorage(session) : localStorage;
  useEffect(() => {
    applyAuthorization.current = null;
    setLayer("base");
    select(0);
    setSpecialMode(false);
    setImportFailed(false);
    setUploadFailed(false);
  }, [session]);
  useEffect(() => {
    const refresh = () => {
      try {
        setJournal(readM484KeymapJournal(journalStorage(), identity));
        setStorageFailed(false);
      } catch {
        setJournal(null);
        setStorageFailed(true);
      }
    };
    refresh();
    if (!preview) window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [session, operation]);
  const locked = disabled || operation !== null;
  const resetHint = m484ResetHint(model.keymapReset,
    { keymap: t(locale, "kb.m484.keymapResetHint"), keyboard: t(locale, "kb.m484.keyboardResetHint") });
  const factory = m484FactoryKeymap(identity);
  if (!factory) return null;
  const actions: { action: M484OrdinaryAction; label: string }[] = [
    { action: { kind: "disabled" }, label: t(locale, "kb.m484.disabledAssignment") },
    ...keyboardActions,
    ...mediaActions.map(([code, label]) => ({ action: { kind: "media" as const, code }, label: t(locale, label) })),
    ...mouseActions.map(([button, label]) => ({ action: { kind: "mouse" as const, button }, label: t(locale, label) })),
    { action: { kind: "wheel", direction: 1 }, label: t(locale, "adv.scrollUp") },
    { action: { kind: "wheel", direction: -1 }, label: t(locale, "adv.scrollDown") },
  ];
  const options = actions.map(({ action, label }) => ({ value: actionId(action), label, action }));
  const clean = createM484ManagedKeymap(identity, factory.base);
  const submittedBaseline = (journal?.status === "submitted" ? journal.target : journal?.previous) ?? clean;
  const setDraft = (image: M484ManagedKeymap, original = baseline ?? submittedBaseline) => {
    if (!store.getSnapshot().operation) store.setDraft(image, original);
  };
  const displayed = draft ?? (journal?.status === "submitted" ? journal.target : null);
  const fnLayer = layer === "fn";
  const protectedIndices = new Set(fnMask);
  const activeImage = displayed ?? clean;
  const binding = inspectM484ManagedBinding(activeImage, factory.base, index, layer);
  const special = displayed ? readM484ManagedSpecial(displayed, index, layer) : undefined;
  const pair = displayed && !fnLayer ? readM484ManagedRapidSwitch(displayed, index) : undefined;
  const knobSelected = !fnLayer && mediaKnob.some(knob => knob.index === index);
  const annotations = displayed || fnLayer ? new Map<number, M484KeyAnnotation>() : undefined;
  const describe = (position: number): M484KeyAnnotation => {
    if (fnLayer && protectedIndices.has(position)) return { lines: [{ text: t(locale, "adv.locked"), tone: "muted" }], description: t(locale, "kb.m484.fnProtected") };
    const { mark, action } = inspectM484ManagedBinding(activeImage, factory.base, position, layer);
    if (mark === "default") return { lines: [], description: t(locale, fnLayer ? "kb.m484.fnDefault" : "kb.default") };
    if (action?.kind === "disabled") return { lines: [{ text: t(locale, "kb.m484.disabledAssignment"), tone: "muted" }], description: t(locale, "kb.m484.disabledAssignment"), custom: true };
    if (mark === "rs") return { lines: [{ text: "RS", tone: "accent" }], description: t(locale, "kb.m484.rapidSwitch"), custom: true };
    if (mark === "macro" || mark === "mt" || mark === "dks" || mark === "tgl") {
      const text = mark === "macro" ? t(locale, "tab.macro") : mark.toUpperCase();
      return { lines: [{ text, tone: "accent" }], description: t(locale, M484_SPECIAL_LABELS[mark]), custom: true };
    }
    const labelFor = (output: M484OrdinaryAction) => options.find(option => option.value === actionId(output))?.label;
    const label = action?.kind === "combination"
      ? [labelFor({ kind: "keyboard", usage: action.modifier }), labelFor({ kind: "keyboard", usage: action.usage })].filter(Boolean).join("+")
      : action ? labelFor(action) : undefined;
    return { lines: [{ text: label || t(locale, "kb.m484.remapMark"), tone: "accent" }],
      description: label ? `${t(locale, "kb.m484.bindingRemapped")}: ${label}` : t(locale, "kb.m484.bindingRemapped"), custom: true };
  };
  if (annotations) for (const key of layout.keys) {
    if (key.factoryUsage !== null) annotations.set(key.index, describe(key.index));
  }
  const knobChanges = displayed && !fnLayer ? mediaKnob.filter(knob => describe(knob.index).custom) : [];
  const knobAnnotation: M484KeyAnnotation | undefined = displayed && !fnLayer ? {
    lines: knobChanges.length ? [{ text: t(locale, "kb.m484.remapMark"), tone: "accent" }] : [],
    description: knobChanges.length ? knobChanges.map(knob => `${t(locale, knobLabels[knob.action])}: ${describe(knob.index).description}`).join("; ") : t(locale, "kb.default"),
    custom: knobChanges.length > 0,
  } : undefined;
  const physical = layout.keys.some(key => key.index === index && key.factoryUsage !== null);
  const pick = (next: number) => { select(next); setSpecialMode(false); setEditFailed(false); };
  const edit = (assignment: M484ManagedAssignment | "factory"): boolean => {
    if (!draft || locked || store.getSnapshot().operation) return false;
    try {
      if (fnLayer) setDraft(editM484ManagedFn(draft, index, assignment, fnMask));
      else setDraft(editM484ManagedAssignment(draft, index, assignment));
      setEditFailed(false);
      return true;
    } catch { setEditFailed(true); return false; }
  };
  const fnBlocked = fnLayer && (!physical || protectedIndices.has(index));
  const current = fnBlocked ? undefined : binding.action;
  const modifier = current?.kind === "combination" ? current.modifier : 0;
  const usage = current?.kind === "keyboard" || current?.kind === "combination" ? current.usage : 0;
  const canCombine = usage >= 4 && usage <= 0xa4;
  const actionValue = current?.kind === "combination" ? actionId({ kind: "keyboard", usage }) : current ? actionId(current) : null;
  const modifierOptions = [
    { value: "0", label: t(locale, "kb.m484.keymapNoModifier") },
    ...keyboardActions.filter(item => item.action.usage >= 0xe0 && item.action.usage <= 0xe7)
      .map(item => ({ value: String(item.action.usage), label: item.label })),
  ];
  const removePair = () => {
    if (!draft || locked || store.getSnapshot().operation) return;
    try {
      setDraft(removeM484ManagedRapidSwitch(draft, index));
      setEditFailed(false);
    } catch { setEditFailed(true); }
  };
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(clean);
  const unsupportedRs = !!draft && hasM484ManagedRapidSwitch(draft);
  const recoveryNeedsRemoval = !!journal?.previous && hasM484ManagedRapidSwitch(journal.previous);
  const submit = async (recover = false): Promise<void> => {
    if (locked || storageFailed || (!draft && !recover) || (!recover && unsupportedRs) || control.keyboardSession() !== session || !store.begin("upload")) return;
    setUploadFailed(false);
    try {
      if (!navigator.locks) throw new Error("Exclusive upload locking is unavailable.");
      await navigator.locks.request(preview ? "openmouse-m484-preview-upload" : "openmouse-m484-keymap-upload", { ifAvailable: true }, async lock => {
        if (!lock || control.keyboardSession() !== session) throw new Error("The selected keyboard is no longer available.");
        const saved = readM484KeymapJournal(journalStorage(), identity);
        if (JSON.stringify(saved) !== JSON.stringify(journal)) {
          setJournal(saved);
          throw new Error("The recovery journal changed.");
        }
        const target = recover ? removeM484UnverifiedAssignments(saved?.previous ?? clean)
          : draft!;
        validateM484ManagedFn(target, fnMask);
        validateM484ManagedInstallation(target);
        if ((recover || !canReuseM484ApplyAuthorization(applyAuthorization.current, session, saved))
          && !window.confirm(recover ? t(locale, recoveryNeedsRemoval ? "kb.m484.rsSafeRecoveryConfirm" : "kb.m484.keymapRecoveryConfirm")
            : tp(locale, "kb.m484.keymapConfirm", { reset: resetHint }))) return;
        applyAuthorization.current = null;
        const pending = beginM484KeymapUpload(journalStorage(), identity, target, recover);
        setJournal(pending);
        const accepted = await control.runKeyboardCommand({ kind: "m484ManagedKeymap", image: target,
          authorization: "replace-both-maps-and-banks" }, session);
        if (accepted) {
          const submitted = finishM484KeymapUpload(journalStorage(), identity, pending);
          setJournal(submitted);
          applyAuthorization.current = { session, journal: submitted };
          store.setDraft(target, target);
          setSpecialMode(false);
        }
      });
    } catch {
      // Lock contention and stale drafts must not permanently disable a
      // healthy journal. Re-read its actual state; a pending upload still
      // blocks ordinary Apply and requires explicit recovery.
      setUploadFailed(true);
      try {
        setJournal(readM484KeymapJournal(journalStorage(), identity));
        setStorageFailed(false);
      } catch {
        setStorageFailed(true);
      }
    } finally {
      store.end();
    }
  };
  const openDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || locked || control.keyboardSession() !== session || store.getSnapshot().operation) return;
    if (store.dirty && !window.confirm(t(locale, "kb.m484.discardDraftConfirm"))) return;
    if (!store.begin("import")) return;
    setImportFailed(false);
    try {
      if (file.size > 64_000) throw new RangeError();
      const saved = JSON.parse(await file.text()) as { format?: string; source?: string; identity?: Partial<M484Identity>; base?: unknown };
      let image: M484ManagedKeymap;
      if (saved?.format === format) {
        if (saved.source !== "host-managed" || !saved.identity
          || !Object.entries(identity).every(([field, value]) => saved.identity?.[field as keyof M484Identity] === value)
          || !Array.isArray(saved.base) || saved.base.length !== M484_KEYMAP_PLANE_SIZE
          || !Array.from(saved.base).every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw new TypeError();
        image = createM484ManagedKeymap(identity, Uint8Array.from(saved.base));
      } else image = parseM484ManagedKeymap(saved, identity);
      if (control.keyboardSession() !== session) return;
      validateM484ManagedFn(image, fnMask);
      applyAuthorization.current = null;
      store.setDraft(image, baseline ?? submittedBaseline);
      setSpecialMode(false);
      setImportFailed(false);
    } catch {
      if (control.keyboardSession() === session) setImportFailed(true);
    } finally {
      store.end();
    }
  };
  return (
    <article id="keyboard-bindings-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading">
        <h2>{t(locale, "kb.mchRemapTitle")}</h2>
        <button type="button" className="om-btn is-primary" disabled={locked || !draft || unsupportedRs || specialMode || storageFailed || journal?.status === "pending"}
          onClick={() => void submit()}>{t(locale, "common.apply")}</button>
      </div>
      {store.dirty ? <p className="setting-note" role="status">{t(locale, "pend.region")}</p> : null}
      <p className="setting-note">{t(locale, draft && journal?.status === "submitted" && JSON.stringify(draft) === JSON.stringify(journal.target)
        ? canReuseM484ApplyAuthorization(applyAuthorization.current, session, journal) ? "kb.m484.keymapSubmitted" : "kb.m484.keymapSaved"
        : draft ? "kb.m484.keymapDraftNote" : displayed ? "kb.m484.keymapSaved" : "kb.m484.keymapFactoryNote")}</p>
      {specialMode ? <p className="setting-note">{t(locale, "kb.m484.stageBeforeApply")}</p> : null}
      <div className="keyboard-selection-actions">
        {(["base", "fn"] as const).map(next => <button key={next} type="button" className="om-btn is-sm" aria-pressed={layer === next} disabled={locked}
          onClick={() => {
            setLayer(next);
            const first = layout.keys.find(key => key.factoryUsage !== null && (next === "base" || !protectedIndices.has(key.index)));
            pick(first?.index ?? 0);
          }}>{t(locale, next === "base" ? "kb.m484.baseLayer" : "kb.arbLayerFn")}</button>)}
      </div>
      {fnLayer ? <p className="setting-note">{t(locale, mediaKnob.length ? "kb.m484.fnHint" : "kb.m484.fnHintNoKnob")}</p> : null}
      <M484KeyDeck layout={layout} label={t(locale, "kb.mchRemapTitle")} knobIndices={mediaKnob.map(knob => knob.index)}
        selected={new Set([index])} select={pick} selectKnob={fnLayer || !mediaKnob.length ? undefined : () => pick(mediaKnob[0]!.index)} disabled={locked} lockFn protectedIndices={fnLayer ? protectedIndices : undefined}
        annotations={annotations} knobAnnotation={knobAnnotation} />
      {displayed ? <p className="setting-note">{t(locale, "kb.m484.bindingLegend")}</p> : null}
      {knobSelected ? <div className="keyboard-selection-actions" role="group" aria-label={t(locale, "kb.m484.knobMedia")}>
        {mediaKnob.map(knob => (
          <button key={knob.index} type="button" className="om-btn is-sm" aria-pressed={index === knob.index}
            disabled={locked} onClick={() => pick(knob.index)}>{t(locale, knobLabels[knob.action])}</button>
        ))}
      </div> : null}
      {special ? <p className="setting-note">{t(locale, M484_SPECIAL_LABELS[special.kind])}</p> : null}
      {physical && !fnBlocked && draft && !pair ? <div className="keyboard-selection-actions">
        <button type="button" className="om-btn is-sm" aria-pressed={!specialMode} disabled={locked}
          onClick={() => { setSpecialMode(false); }}>{t(locale, "kb.m484.ordinaryAssignment")}</button>
        <button type="button" className="om-btn is-sm" aria-pressed={specialMode} disabled={locked}
          onClick={() => { setSpecialMode(true); }}>{t(locale, "kb.m484.specialKind")}</button>
      </div> : null}
      {pair ? <div className="keyboard-fields">
        <p className="setting-note">{t(locale, "kb.m484.rapidSwitch")}: {pair.keys.map(key => layout.keys.find(item => item.index === key.index)?.label).join(" + ")}</p>
        <p className="setting-note">{t(locale, "kb.m484.rapidSwitchHint")}</p>
        <button type="button" className="om-btn is-sm" disabled={locked || !draft} onClick={removePair}>{t(locale, "kb.m484.rapidSwitchRemove")}</button>
      </div> : physical && !fnBlocked && draft && specialMode ? <M484SpecialEditor key={layer + ":" + index + ":" + JSON.stringify(special)} existing={special} usages={usages} measuredFullPressMm={model.measuredFullPressMm}
        locale={locale} disabled={locked} stage={assignment => {
          if (!edit(assignment)) return false;
          setSpecialMode(false);
          return true;
        }} /> : <>
        <M484AssignmentPicker locale={locale} value={actionValue} disabled={!draft || locked || fnBlocked} options={options.filter(option => isM484ManagedOrdinaryAction(option.action, layer) && (physical || option.action.kind !== "disabled"))}
          onChange={value => {
            const option = options.find(option => option.value === value);
            if (draft && option && (physical || option.action.kind !== "disabled") && isM484ManagedOrdinaryAction(option.action, layer)) {
              const output = option.action;
              edit(modifier && output.kind === "keyboard" && output.usage >= 4 && output.usage <= 0xa4
                ? { kind: "combination", modifier, usage: output.usage } : output);
            }
          }} />
        {canCombine ? <OptionMenu id="m484-modifier" ariaLabel={t(locale, "kb.m484.keymapModifier")} value={String(modifier)}
          options={modifierOptions} disabled={!draft || locked || fnBlocked} onChange={value => {
            const next = Number(value);
            edit(next ? { kind: "combination", modifier: next, usage } : { kind: "keyboard", usage });
          }} /> : null}
      </>}
      {editFailed ? <p className="setting-note" role="alert">{t(locale, "kb.m484.invalidAssignment")}</p> : null}
      <div className="keyboard-selection-actions">
        {draft ? <>
          <button type="button" className="om-btn is-sm" disabled={locked || fnBlocked || !!pair || binding.mark === "default"}
            onClick={() => { edit("factory"); setSpecialMode(false); }}>{t(locale, fnLayer ? "kb.m484.clearFnAssignment" : "kb.mchRestoreKey")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || !changed}
            onClick={() => {
              if (store.dirty && !window.confirm(t(locale, "kb.m484.discardDraftConfirm"))) return;
              applyAuthorization.current = null; setDraft(clean); setSpecialMode(false);
            }}>{t(locale, "kb.m484.resetDraft")}</button>
          <button type="button" className="om-btn is-sm" disabled={operation !== null}
            onClick={() => downloadJson(draft, `${m484FileStem(model.name)}-managed-keymap.json`)}>
            {t(locale, "kb.m484.saveDraft")}
          </button>
        </> : <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => { applyAuthorization.current = null; setDraft(displayed ?? clean, submittedBaseline); setSpecialMode(false); }}>{t(locale, "kb.m484.startDraft")}</button>}
        <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => inputRef.current?.click()}>{t(locale, "kb.m484.openDraft")}</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden disabled={locked} onChange={event => void openDraft(event)} />
      </div>
      {journal ? <>
        {journal.status === "pending" ? <p className="setting-note" role="status">{tp(locale, "kb.m484.keymapPending", { reset: resetHint })}</p> : null}
        <div className="keyboard-selection-actions">
          {journal.status === "submitted" ? <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => {
              if (store.dirty && !window.confirm(t(locale, "kb.m484.discardDraftConfirm"))) return;
              setDraft(journal.target, journal.target); setSpecialMode(false);
            }}>{t(locale, "kb.m484.keymapOpenSaved")}</button> : null}
          <button type="button" className="om-btn is-sm" disabled={operation !== null}
            onClick={() => downloadJson(journal, `${m484FileStem(model.name)}-recovery-journal.json`)}>{t(locale, "kb.m484.keymapSaveJournal")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || storageFailed}
            onClick={() => void submit(true)}>{t(locale, recoveryNeedsRemoval ? "kb.m484.rsSafeRecovery" : journal.previous ? "kb.m484.keymapRecover" : "kb.m484.keymapRecoverClean")}</button>
        </div>
      </> : null}
      {unsupportedRs ? <p className="setting-note" role="alert">{t(locale, "kb.m484.rsUnsupported")}</p> : null}
      {storageFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.keymapStorageError")}</p> : null}
      {uploadFailed && !storageFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.keymapUploadError")}</p> : null}
      {importFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.badDraft")}</p> : null}
    </article>
  );
}
