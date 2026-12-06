import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  createM484ManagedKeymap, parseM484ManagedKeymap, editM484ManagedAssignment, readM484ManagedSpecial, encodeM484OrdinaryBinding, K721WRB_ROTARY_ACTIONS,
  M484_KEYMAP_PLANE_SIZE, m484FactoryKeymap, m484KeymapBinding,
  REDRAGON_K721WRB_LAYOUT, type M484Identity, type M484OrdinaryAction, type M484ManagedKeymap, type M484ManagedAssignment,
} from "@openmouse/keyboard-protocol/m484";
import * as control from "../../../device/controller";
import { beginM484KeymapUpload, finishM484KeymapUpload, readM484KeymapJournal, type M484KeymapJournal } from "../../../device/m484-keymap-journal";
import { t, type I18nKey } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

import { M484SpecialEditor, M484_SPECIAL_LABELS } from "./M484SpecialEditor";

type KeyboardLayout = typeof REDRAGON_K721WRB_LAYOUT;

export function M484KeyDeck({ layout, label, selected, disabled, lockFn, select, selectKnob }: {
  layout: KeyboardLayout;
  label: string;
  selected: ReadonlySet<number>;
  disabled: boolean;
  lockFn?: boolean;
  selectKnob?: () => void;
  select: (index: number, additive: boolean) => void;
}): ReactNode {
  return (
    <div className="keyboard-key-deck">
      <div className="m484-key-layout" role="group" aria-label={label} style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
        {layout.keys.map(key => {
          const position = {
            insetInlineStart: `${100 * key.x / layout.width}%`, top: `${100 * key.y / layout.height}%`,
            width: `${100 * key.width / layout.width}%`, height: `${100 * key.height / layout.height}%`,
          };
          if (key.shape === "knob" && selectKnob) return <button type="button" key={key.index}
            className={`keyboard-key m484-key-knob${[16,17,18].some(index => selected.has(index)) ? " is-selected" : ""}`}
            disabled={disabled} style={position} aria-label={key.label} aria-pressed={[16,17,18].some(index => selected.has(index))} title={key.label} onClick={selectKnob}>{"◉"}</button>;
          if (key.shape === "knob") return <span key={key.index} className="keyboard-key m484-key-knob" style={position}
            role="img" aria-label={key.label} title={key.label}>{"◉"}</span>;
          return (
            <button type="button" key={key.index} className={`keyboard-key${selected.has(key.index) ? " is-selected" : ""}`}
              aria-pressed={selected.has(key.index)} disabled={disabled || (lockFn && key.factoryUsage === null)} style={position}
              onClick={event => select(key.index, event.shiftKey || event.ctrlKey || event.metaKey)} title={key.label}>
              {key.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const keyboardActions = [
  ...REDRAGON_K721WRB_LAYOUT.keys.flatMap(({ factoryUsage, label }) => factoryUsage === null ? []
    : [{ action: { kind: "keyboard", usage: factoryUsage } as const, label }]),
  ...Array.from({ length: 12 }, (_, index) => ({ action: { kind: "keyboard", usage: 0x68 + index } as const, label: `F${13 + index}` })),
];
const mediaActions: readonly [number, I18nKey][] = [
  [0x10, "prof.volUp"], [0x11, "prof.volDown"], [0x12, "prof.mute"], [0x13, "map.playPause"],
  [0x14, "prof.nextTrack"], [0x15, "prof.prevTrack"], [0x16, "map.stop"],
];
const mouseActions = [
  [1, "map.buttonLeft"], [2, "map.buttonRight"], [4, "map.middleClick"], [8, "map.buttonForward"], [16, "map.buttonBackward"],
] as const satisfies readonly [1 | 2 | 4 | 8 | 16, I18nKey][];
const knobLabels = {
  press: "kb.m484.knobPress", clockwise: "kb.m484.directionClockwise", counterclockwise: "kb.m484.directionCounterclockwise",
} as const;
const mediaKnob = K721WRB_ROTARY_ACTIONS.filter(action => action.mode === "media");
const actionId = (bytes: Uint8Array) => [...bytes].join(",");
const format = "openmouse-m484-base-draft-v1";

export function M484KeymapCard({ identity, locale, disabled, session }: {
  identity: M484Identity; locale: InterfaceLocale; disabled: boolean; session: unknown;
}): ReactNode {
  const [draft, setDraft] = useState<M484ManagedKeymap | null>(null);
  const [specialMode, setSpecialMode] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const [index, select] = useState(16);
  const [importFailed, setImportFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState<M484KeymapJournal | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    setDraft(null);
    setSpecialMode(false);
    setImportFailed(false);
    const refresh = () => {
      try {
        setJournal(readM484KeymapJournal(localStorage, identity));
        setStorageFailed(false);
      } catch {
        setJournal(null);
        setStorageFailed(true);
      }
    };
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [session]);
  const locked = disabled || uploading;
  const factory = m484FactoryKeymap(identity);
  if (!factory) return null;
  const actions: { action: M484OrdinaryAction; label: string }[] = [
    ...keyboardActions,
    ...mediaActions.map(([code, label]) => ({ action: { kind: "media" as const, code }, label: t(locale, label) })),
    ...mouseActions.map(([button, label]) => ({ action: { kind: "mouse" as const, button }, label: t(locale, label) })),
  ];
  const options = actions.map(({ action, label }) => {
    const bytes = encodeM484OrdinaryBinding(action);
    return { value: actionId(bytes), label, bytes, action };
  });
  const clean = createM484ManagedKeymap(identity, factory.base);
  const binding = m484KeymapBinding(draft ? Uint8Array.from(draft.base) : factory.base, index);
  const special = draft ? readM484ManagedSpecial(draft, index) : undefined;
  const physical = REDRAGON_K721WRB_LAYOUT.keys.some(key => key.index === index && key.factoryUsage !== null);
  const pick = (next: number) => { select(next); setSpecialMode(false); setEditFailed(false); };
  const edit = (assignment: M484ManagedAssignment | "factory"): boolean => {
    if (!draft || locked) return false;
    try {
      setDraft(editM484ManagedAssignment(draft, index, assignment));
      setEditFailed(false);
      return true;
    } catch { setEditFailed(true); return false; }
  };
  const current = actionId(binding);
  const modifier = binding[0] === 0x13 ? binding[1]! : 0;
  const usage = modifier ? binding[2]! : binding[1]!;
  const canCombine = (binding[0] === 0 || binding[0] === 0x13) && usage >= 4 && usage <= 0xa4;
  const actionValue = modifier ? actionId(encodeM484OrdinaryBinding({ kind: "keyboard", usage })) : current;
  const modifierOptions = [
    { value: "0", label: t(locale, "kb.m484.keymapNoModifier") },
    ...keyboardActions.filter(item => item.action.usage >= 0xe0 && item.action.usage <= 0xe7)
      .map(item => ({ value: String(item.action.usage), label: item.label })),
  ];
  const original = m484KeymapBinding(factory.base, index);
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(clean);
  const submit = async (recover = false): Promise<void> => {
    if (locked || inFlight.current || storageFailed || (!draft && !recover)) return;
    if (!window.confirm(t(locale, recover ? "kb.m484.keymapRecoveryConfirm" : "kb.m484.keymapConfirm"))) return;
    inFlight.current = true;
    setUploading(true);
    try {
      if (!navigator.locks) throw new Error("Exclusive upload locking is unavailable.");
      await navigator.locks.request("openmouse-m484-keymap-upload", { ifAvailable: true }, async lock => {
        if (!lock || control.keyboardSession() !== session) throw new Error("The selected keyboard is no longer available.");
        const saved = readM484KeymapJournal(localStorage, identity);
        if (JSON.stringify(saved) !== JSON.stringify(journal)) {
          setJournal(saved);
          throw new Error("The recovery journal changed.");
        }
        const target = recover ? saved?.previous ?? clean
          : draft!;
        const pending = beginM484KeymapUpload(localStorage, identity, target, recover);
        setJournal(pending);
        const accepted = await control.runKeyboardCommand({ kind: "m484ManagedKeymap", image: target,
          authorization: "replace-both-maps-and-banks" }, session);
        if (accepted) {
          const submitted = finishM484KeymapUpload(localStorage, identity, pending);
          setJournal(submitted);
          setDraft(target);
          setSpecialMode(false);
        }
      });
    } catch {
      setStorageFailed(true);
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  };
  const openDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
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
      setDraft(image);
      setSpecialMode(false);
      setImportFailed(false);
    } catch {
      setImportFailed(true);
    }
  };
  return (
    <article id="keyboard-bindings-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><h2>{t(locale, "kb.mchRemapTitle")}</h2></div>
      <p className="setting-note">{t(locale, draft ? "kb.m484.keymapDraftNote" : "kb.m484.keymapFactoryNote")}</p>
      <M484KeyDeck layout={REDRAGON_K721WRB_LAYOUT} label={t(locale, "kb.mchRemapTitle")}
        selected={new Set([index])} select={pick} selectKnob={() => pick(16)} disabled={locked} lockFn />
      <div className="keyboard-selection-actions" role="group" aria-label={t(locale, "kb.m484.knobMedia")}>
        {mediaKnob.map(knob => (
          <button key={knob.index} type="button" className="om-btn is-sm" aria-pressed={index === knob.index}
            disabled={locked} onClick={() => pick(knob.index)}>{t(locale, knobLabels[knob.action])}</button>
        ))}
      </div>
      {special ? <p className="setting-note">{t(locale, M484_SPECIAL_LABELS[special.kind])}</p> : null}
      {physical && draft ? <div className="keyboard-selection-actions">
        <button type="button" className="om-btn is-sm" aria-pressed={!specialMode} disabled={locked}
          onClick={() => setSpecialMode(false)}>{t(locale, "kb.m484.ordinaryAssignment")}</button>
        <button type="button" className="om-btn is-sm" aria-pressed={specialMode} disabled={locked}
          onClick={() => setSpecialMode(true)}>{t(locale, "kb.m484.specialKind")}</button>
      </div> : null}
      {physical && draft && specialMode ? <M484SpecialEditor key={index + ":" + JSON.stringify(special)} existing={special}
        locale={locale} disabled={locked} stage={assignment => {
          if (!edit(assignment)) return false;
          setSpecialMode(false);
          return true;
        }} /> : <>
        <OptionMenu id="m484-assignment" ariaLabel={t(locale, "kb.mchAction")} value={special ? null : actionValue} disabled={!draft || locked} options={options}
          onChange={value => {
            const option = options.find(option => option.value === value);
            if (draft && option) {
              const output = option.bytes;
              edit(modifier && output[0] === 0 && output[1]! >= 4 && output[1]! <= 0xa4
                ? { kind: "combination", modifier, usage: output[1]! } : option.action);
            }
          }} />
        {canCombine ? <OptionMenu id="m484-modifier" ariaLabel={t(locale, "kb.m484.keymapModifier")} value={String(modifier)}
          options={modifierOptions} disabled={!draft || locked} onChange={value => {
            const next = Number(value);
            edit(next ? { kind: "combination", modifier: next, usage } : { kind: "keyboard", usage });
          }} /> : null}
      </>}
      {editFailed ? <p className="setting-note" role="alert">{t(locale, "kb.m484.invalidAssignment")}</p> : null}
      <div className="keyboard-selection-actions">
        {draft ? <>
          <button type="button" className="om-btn is-sm" disabled={locked || current === actionId(original)}
            onClick={() => { edit("factory"); setSpecialMode(false); }}>{t(locale, "kb.mchRestoreKey")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || !changed}
            onClick={() => { setDraft(clean); setSpecialMode(false); }}>{t(locale, "kb.m484.resetDraft")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => downloadJson(draft, "redragon-k721wrb-managed-keymap.json")}>
            {t(locale, "kb.m484.saveDraft")}
          </button>
        </> : <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => { setDraft(clean); setSpecialMode(false); }}>{t(locale, "kb.m484.startDraft")}</button>}
        <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => inputRef.current?.click()}>{t(locale, "kb.m484.openDraft")}</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden disabled={locked} onChange={event => void openDraft(event)} />
      </div>
      <p className="setting-note">{t(locale, "kb.m484.keymapExperimental")}</p>
      {journal ? <>
        <p className="setting-note" role="status">{t(locale, journal.status === "pending" ? "kb.m484.keymapPending" : "kb.m484.keymapSaved")}</p>
        <div className="keyboard-selection-actions">
          {journal.status === "submitted" ? <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => { setDraft(journal.target); setSpecialMode(false); }}>{t(locale, "kb.m484.keymapOpenSaved")}</button> : null}
          <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => downloadJson(journal, "redragon-k721wrb-recovery-journal.json")}>{t(locale, "kb.m484.keymapSaveJournal")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || storageFailed}
            onClick={() => void submit(true)}>{t(locale, journal.previous ? "kb.m484.keymapRecover" : "kb.m484.keymapRecoverClean")}</button>
        </div>
      </> : null}
      <button type="button" className="om-btn is-primary" disabled={locked || !draft || specialMode || storageFailed || journal?.status === "pending"}
        onClick={() => void submit()}>{t(locale, "common.apply")}</button>
      {specialMode ? <p className="setting-note">{t(locale, "kb.m484.stageBeforeApply")}</p> : null}
      {storageFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.keymapStorageError")}</p> : null}
      {importFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.badDraft")}</p> : null}
    </article>
  );
}
