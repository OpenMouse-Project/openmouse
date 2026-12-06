import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  createM484ManagedKeymap, parseM484ManagedKeymap, editM484ManagedAssignment, editM484ManagedFn, validateM484ManagedFn, readM484ManagedSpecial,
  addM484ManagedRapidSwitch, readM484ManagedRapidSwitch, removeM484ManagedRapidSwitch, hasM484ManagedRapidSwitch, encodeM484OrdinaryBinding, K721WRB_ROTARY_ACTIONS,
  M484_KEYMAP_PLANE_SIZE, m484FactoryKeymap, m484KeymapBinding,
  REDRAGON_K721WRB_LAYOUT, type M484Identity, type M484OrdinaryAction, type M484ManagedKeymap, type M484ManagedAssignment,
} from "@openmouse/keyboard-protocol/m484";
import * as control from "../../../device/controller";
import { beginM484KeymapUpload, finishM484KeymapUpload, readM484KeymapJournal, type M484KeymapJournal } from "../../../device/m484-keymap-journal";
import { t, type I18nKey } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

import { m484BindingMark } from "./m484-key-display";
import { M484SpecialEditor, M484_SPECIAL_LABELS } from "./M484SpecialEditor";
import { M484AssignmentPicker } from "./M484AssignmentPicker";

type KeyboardLayout = typeof REDRAGON_K721WRB_LAYOUT;

export interface M484KeyAnnotation {
  lines: readonly { text: string; tone?: "accent" | "muted" }[];
  description: string;
  custom?: boolean;
}

export function M484KeyDeck({ layout, label, selected, disabled, lockFn, protectedIndices, select, selectKnob, annotations, knobAnnotation }: {
  layout: KeyboardLayout;
  label: string;
  selected: ReadonlySet<number>;
  disabled: boolean;
  lockFn?: boolean;
  protectedIndices?: ReadonlySet<number>;
  selectKnob?: () => void;
  annotations?: ReadonlyMap<number, M484KeyAnnotation>;
  knobAnnotation?: M484KeyAnnotation;
  select: (index: number, additive: boolean) => void;
}): ReactNode {
  return (
    <div className="keyboard-key-deck">
      <div className={`m484-key-layout${annotations ? " has-annotations" : ""}`} role="group" aria-label={label} style={{ aspectRatio: `${layout.width} / ${layout.height}` }}>
        {layout.keys.map(key => {
          const position = {
            insetInlineStart: `${100 * key.x / layout.width}%`, top: `${100 * key.y / layout.height}%`,
            width: `${100 * key.width / layout.width}%`, height: `${100 * key.height / layout.height}%`,
          };
          const annotation = key.shape === "knob" ? knobAnnotation : annotations?.get(key.index);
          const title = annotation ? `${key.label}: ${annotation.description}` : key.label;
          const detail = annotation?.lines.map((line, i) => <span key={i} className={`m484-key-detail${line.tone ? " is-" + line.tone : ""}`}>{line.text}</span>);
          if (key.shape === "knob" && selectKnob) return <button type="button" key={key.index}
            className={`keyboard-key m484-key-knob${[16,17,18].some(index => selected.has(index)) ? " is-selected" : ""}${annotation?.custom ? " has-custom-binding" : ""}`}
            disabled={disabled} style={position} aria-label={title} aria-pressed={[16,17,18].some(index => selected.has(index))} title={title} onClick={selectKnob}><span>{"◉"}</span>{detail}</button>;
          if (key.shape === "knob") return <span key={key.index} className="keyboard-key m484-key-knob" style={position}
            role="img" aria-label={key.label} title={key.label}>{"◉"}</span>;
          return (
            <button type="button" key={key.index} className={`keyboard-key${selected.has(key.index) ? " is-selected" : ""}${annotation?.custom ? " has-custom-binding" : ""}`}
              aria-pressed={selected.has(key.index)} disabled={disabled || (lockFn && key.factoryUsage === null) || protectedIndices?.has(key.index)} style={position}
              onClick={event => select(key.index, event.shiftKey || event.ctrlKey || event.metaKey)} title={title} aria-label={title}>
              <span className="m484-key-label">{key.label}</span>{detail}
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

export function M484KeymapCard({ identity, locale, disabled, session, fnMask, advertisedRs }: {
  identity: M484Identity; locale: InterfaceLocale; disabled: boolean; session: unknown; fnMask: readonly number[]; advertisedRs: boolean;
}): ReactNode {
  const [layer, setLayer] = useState<"base" | "fn">("base");
  const [draft, setDraft] = useState<M484ManagedKeymap | null>(null);
  const [specialMode, setSpecialMode] = useState(false);
  const [pairMode, setPairMode] = useState(false);
  const [partner, setPartner] = useState<number | null>(null);
  const [editFailed, setEditFailed] = useState(false);
  const [index, select] = useState(0);
  const [importFailed, setImportFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [journal, setJournal] = useState<M484KeymapJournal | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    setDraft(null);
    setLayer("base");
    select(0);
    setSpecialMode(false);
    setPairMode(false);
    setPartner(null);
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
    { action: { kind: "wheel", direction: 1 }, label: t(locale, "adv.scrollUp") },
    { action: { kind: "wheel", direction: -1 }, label: t(locale, "adv.scrollDown") },
  ];
  const options = actions.map(({ action, label }) => {
    const bytes = encodeM484OrdinaryBinding(action);
    return { value: actionId(bytes), label, bytes, action };
  });
  const clean = createM484ManagedKeymap(identity, factory.base);
  const displayed = draft ?? (journal?.status === "submitted" ? journal.target : null);
  const displayedBase = displayed ? Uint8Array.from(displayed.base) : factory.base;
  const fnLayer = layer === "fn";
  const protectedIndices = new Set(fnMask);
  const activePlane = fnLayer ? Uint8Array.from(displayed?.fn ?? clean.fn) : displayedBase;
  const binding = m484KeymapBinding(activePlane, index);
  const special = displayed ? readM484ManagedSpecial(displayed, index, layer) : undefined;
  const pair = displayed && !fnLayer ? readM484ManagedRapidSwitch(displayed, index) : undefined;
  const knobSelected = !fnLayer && mediaKnob.some(knob => knob.index === index);
  const annotations = displayed || fnLayer ? new Map<number, M484KeyAnnotation>() : undefined;
  const describe = (position: number): M484KeyAnnotation => {
    if (fnLayer && protectedIndices.has(position)) return { lines: [{ text: t(locale, "kb.m484.fnLocked"), tone: "muted" }], description: t(locale, "kb.m484.fnProtected") };
    const mark = m484BindingMark(displayed ?? clean, factory.base, position, layer);
    if (mark === "default") return { lines: [], description: t(locale, fnLayer ? "kb.m484.fnDefault" : "kb.m484.bindingDefault") };
    if (mark === "rs") return { lines: [{ text: "RS", tone: "accent" }], description: t(locale, "kb.m484.rapidSwitch"), custom: true };
    if (mark === "macro" || mark === "mt" || mark === "dks" || mark === "tgl") {
      const text = mark === "macro" ? t(locale, "kb.m484.macroMark") : mark.toUpperCase();
      return { lines: [{ text, tone: "accent" }], description: t(locale, M484_SPECIAL_LABELS[mark]), custom: true };
    }
    const bytes = m484KeymapBinding(activePlane, position);
    const labelFor = (action: Uint8Array) => options.find(option => option.value === actionId(action))?.label;
    const label = bytes[0] === 0x13
      ? [labelFor(Uint8Array.of(0, bytes[1]!, 0, 0)), labelFor(Uint8Array.of(0, bytes[2]!, 0, 0))].filter(Boolean).join("+")
      : labelFor(bytes);
    return { lines: [{ text: label || t(locale, "kb.m484.remapMark"), tone: "accent" }],
      description: label ? `${t(locale, "kb.m484.bindingRemapped")}: ${label}` : t(locale, "kb.m484.bindingRemapped"), custom: true };
  };
  if (annotations) for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
    if (key.factoryUsage !== null) annotations.set(key.index, describe(key.index));
  }
  const knobChanges = displayed && !fnLayer ? mediaKnob.filter(knob => describe(knob.index).custom) : [];
  const knobAnnotation: M484KeyAnnotation | undefined = displayed && !fnLayer ? {
    lines: knobChanges.length ? [{ text: t(locale, "kb.m484.remapMark"), tone: "accent" }] : [],
    description: knobChanges.length ? knobChanges.map(knob => `${t(locale, knobLabels[knob.action])}: ${describe(knob.index).description}`).join("; ") : t(locale, "kb.m484.bindingDefault"),
    custom: knobChanges.length > 0,
  } : undefined;
  const physical = REDRAGON_K721WRB_LAYOUT.keys.some(key => key.index === index && key.factoryUsage !== null);
  const pick = (next: number) => { select(next); setSpecialMode(false); setPairMode(false); setPartner(null); setEditFailed(false); };
  const edit = (assignment: M484ManagedAssignment | "factory"): boolean => {
    if (!draft || locked) return false;
    try {
      if (fnLayer) setDraft(editM484ManagedFn(draft, index, assignment, fnMask));
      else setDraft(editM484ManagedAssignment(draft, index, assignment));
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
  const original = fnLayer ? new Uint8Array(4) : m484KeymapBinding(factory.base, index);
  const fnBlocked = fnLayer && (!physical || protectedIndices.has(index));
  const pairOptions = advertisedRs && !fnLayer && draft && physical && current === actionId(original)
    ? REDRAGON_K721WRB_LAYOUT.keys.filter(key => key.factoryUsage !== null && key.index !== index
        && m484BindingMark(draft, factory.base, key.index) === "default")
      .map(key => ({ value: key.index, label: key.label })) : [];
  const editPair = (remove: boolean) => {
    if (!draft || locked || (!remove && (!advertisedRs || partner === null))) return;
    try {
      setDraft(remove ? removeM484ManagedRapidSwitch(draft, index) : addM484ManagedRapidSwitch(draft, index, partner!));
      setPairMode(false);
      setPartner(null);
      setEditFailed(false);
    } catch { setEditFailed(true); }
  };
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(clean);
  const unsupportedRs = !advertisedRs && !!draft && hasM484ManagedRapidSwitch(draft);
  // Preserve previous non-RS assignments on recovery, while never reinstalling
  // a pair that the current keyboard does not advertise.
  const recoveryNeedsRsRemoval = !advertisedRs && !!journal?.previous && hasM484ManagedRapidSwitch(journal.previous);
  const recoveryImage = (previous: M484ManagedKeymap | null | undefined): M484ManagedKeymap => {
    let image = previous ?? clean;
    if (!advertisedRs && hasM484ManagedRapidSwitch(image)) for (const key of REDRAGON_K721WRB_LAYOUT.keys) {
      if (readM484ManagedRapidSwitch(image, key.index)) image = removeM484ManagedRapidSwitch(image, key.index);
    }
    return image;
  };
  const submit = async (recover = false): Promise<void> => {
    if (locked || inFlight.current || storageFailed || (!draft && !recover) || (!recover && unsupportedRs)) return;
    if (!window.confirm(t(locale, recover && recoveryNeedsRsRemoval ? "kb.m484.rsSafeRecoveryConfirm" : recover ? "kb.m484.keymapRecoveryConfirm" : "kb.m484.keymapConfirm"))) return;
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
        const target = recover ? recoveryImage(saved?.previous)
          : draft!;
        validateM484ManagedFn(target, fnMask);
        if (target.fn.some(Boolean) && !window.confirm(t(locale, "kb.m484.fnConfirm"))) return;
        const experimental = hasM484ManagedRapidSwitch(target);
        if (experimental && (!advertisedRs || !window.confirm(t(locale, "kb.m484.rapidSwitchConfirm")))) return;
        const pending = beginM484KeymapUpload(localStorage, identity, target, recover);
        setJournal(pending);
        const accepted = await control.runKeyboardCommand({ kind: "m484ManagedKeymap", image: target,
          authorization: experimental ? "replace-with-experimental-rapid-switch" : "replace-both-maps-and-banks" }, session);
        if (accepted) {
          const submitted = finishM484KeymapUpload(localStorage, identity, pending);
          setJournal(submitted);
          setDraft(target);
          setSpecialMode(false);
          setPairMode(false);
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
      validateM484ManagedFn(image, fnMask);
      setDraft(image);
      setSpecialMode(false);
      setPairMode(false);
      setImportFailed(false);
    } catch {
      setImportFailed(true);
    }
  };
  return (
    <article id="keyboard-bindings-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><h2>{t(locale, "kb.mchRemapTitle")}</h2></div>
      <p className="setting-note">{t(locale, draft ? "kb.m484.keymapDraftNote" : displayed ? "kb.m484.keymapSaved" : "kb.m484.keymapFactoryNote")}</p>
      <div className="keyboard-selection-actions">
        {(["base", "fn"] as const).map(next => <button key={next} type="button" className="om-btn is-sm" aria-pressed={layer === next} disabled={locked}
          onClick={() => {
            setLayer(next);
            const first = REDRAGON_K721WRB_LAYOUT.keys.find(key => key.factoryUsage !== null && (next === "base" || !protectedIndices.has(key.index)));
            pick(first?.index ?? 0);
          }}>{t(locale, next === "base" ? "kb.m484.baseLayer" : "kb.m484.fnLayer")}</button>)}
      </div>
      {fnLayer ? <p className="setting-note">{t(locale, "kb.m484.fnHint")}</p> : null}
      <M484KeyDeck layout={REDRAGON_K721WRB_LAYOUT} label={t(locale, "kb.mchRemapTitle")}
        selected={new Set([index])} select={pick} selectKnob={fnLayer ? undefined : () => pick(16)} disabled={locked} lockFn protectedIndices={fnLayer ? protectedIndices : undefined}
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
        <button type="button" className="om-btn is-sm" aria-pressed={!specialMode && !pairMode} disabled={locked}
          onClick={() => { setSpecialMode(false); setPairMode(false); }}>{t(locale, "kb.m484.ordinaryAssignment")}</button>
        <button type="button" className="om-btn is-sm" aria-pressed={specialMode} disabled={locked}
          onClick={() => { setSpecialMode(true); setPairMode(false); }}>{t(locale, "kb.m484.specialKind")}</button>
        {pairOptions.length ? <button type="button" className="om-btn is-sm" aria-pressed={pairMode} disabled={locked}
          onClick={() => { setPairMode(true); setSpecialMode(false); }}>{t(locale, "kb.m484.rapidSwitch")}</button> : null}
      </div> : null}
      {pair ? <div className="keyboard-fields">
        <p className="setting-note">{t(locale, "kb.m484.rapidSwitch")}: {pair.keys.map(key => REDRAGON_K721WRB_LAYOUT.keys.find(item => item.index === key.index)?.label).join(" + ")}</p>
        <p className="setting-note">{t(locale, "kb.m484.rapidSwitchHint")}</p>
        <button type="button" className="om-btn is-sm" disabled={locked || !draft} onClick={() => editPair(true)}>{t(locale, "kb.m484.rapidSwitchRemove")}</button>
      </div> : pairMode && draft ? <div className="keyboard-fields">
        <p className="setting-note">{t(locale, "kb.m484.rapidSwitchHint")}</p>
        <label htmlFor="m484-rs-partner">{t(locale, "kb.m484.rapidSwitchPartner")}</label>
        <OptionMenu id="m484-rs-partner" ariaLabel={t(locale, "kb.m484.rapidSwitchPartner")} value={partner}
          options={pairOptions} disabled={locked} onChange={setPartner} />
        <button type="button" className="om-btn is-sm" disabled={locked || !pairOptions.some(option => option.value === partner)}
          onClick={() => editPair(false)}>{t(locale, "kb.m484.stageAssignment")}</button>
      </div> : physical && !fnBlocked && draft && specialMode ? <M484SpecialEditor key={layer + ":" + index + ":" + JSON.stringify(special)} existing={special}
        locale={locale} disabled={locked} stage={assignment => {
          if (!edit(assignment)) return false;
          setSpecialMode(false);
          return true;
        }} /> : <>
        <M484AssignmentPicker locale={locale} value={special || (fnLayer && !binding.some(Boolean)) ? null : actionValue} disabled={!draft || locked || fnBlocked} options={fnLayer ? options.filter(option => option.action.kind !== "mouse" && option.action.kind !== "wheel") : options}
          onChange={value => {
            const option = options.find(option => option.value === value);
            if (draft && option && (!fnLayer || (option.action.kind !== "mouse" && option.action.kind !== "wheel"))) {
              const output = option.bytes;
              edit(modifier && output[0] === 0 && output[1]! >= 4 && output[1]! <= 0xa4
                ? { kind: "combination", modifier, usage: output[1]! } : option.action);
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
          <button type="button" className="om-btn is-sm" disabled={locked || fnBlocked || !!pair || current === actionId(original)}
            onClick={() => { edit("factory"); setSpecialMode(false); }}>{t(locale, "kb.mchRestoreKey")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || !changed}
            onClick={() => { setDraft(clean); setSpecialMode(false); setPairMode(false); }}>{t(locale, "kb.m484.resetDraft")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => downloadJson(draft, "redragon-k721wrb-managed-keymap.json")}>
            {t(locale, "kb.m484.saveDraft")}
          </button>
        </> : <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => { setDraft(clean); setSpecialMode(false); setPairMode(false); }}>{t(locale, "kb.m484.startDraft")}</button>}
        <button type="button" className="om-btn is-sm" disabled={locked} onClick={() => inputRef.current?.click()}>{t(locale, "kb.m484.openDraft")}</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden disabled={locked} onChange={event => void openDraft(event)} />
      </div>
      <p className="setting-note">{t(locale, "kb.m484.keymapExperimental")}</p>
      {journal ? <>
        {journal.status === "pending" || draft ? <p className="setting-note" role="status">{t(locale, journal.status === "pending" ? "kb.m484.keymapPending" : "kb.m484.keymapSaved")}</p> : null}
        <div className="keyboard-selection-actions">
          {journal.status === "submitted" ? <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => { setDraft(journal.target); setSpecialMode(false); setPairMode(false); }}>{t(locale, "kb.m484.keymapOpenSaved")}</button> : null}
          <button type="button" className="om-btn is-sm" disabled={locked}
            onClick={() => downloadJson(journal, "redragon-k721wrb-recovery-journal.json")}>{t(locale, "kb.m484.keymapSaveJournal")}</button>
          <button type="button" className="om-btn is-sm" disabled={locked || storageFailed}
            onClick={() => void submit(true)}>{t(locale, recoveryNeedsRsRemoval ? "kb.m484.rsSafeRecovery" : journal.previous ? "kb.m484.keymapRecover" : "kb.m484.keymapRecoverClean")}</button>
        </div>
      </> : null}
      <button type="button" className="om-btn is-primary" disabled={locked || !draft || unsupportedRs || specialMode || pairMode || storageFailed || journal?.status === "pending"}
        onClick={() => void submit()}>{t(locale, "common.apply")}</button>
      {unsupportedRs ? <p className="setting-note" role="alert">{t(locale, "kb.m484.rsUnsupported")}</p> : null}
      {specialMode || pairMode ? <p className="setting-note">{t(locale, "kb.m484.stageBeforeApply")}</p> : null}
      {storageFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.keymapStorageError")}</p> : null}
      {importFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.badDraft")}</p> : null}
    </article>
  );
}
