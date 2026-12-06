import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  encodeM484KeymapPage, encodeM484OrdinaryBinding, K721WRB_ROTARY_ACTIONS,
  M484_KEYMAP_PAGE_COUNT, M484_KEYMAP_PLANE_SIZE, m484FactoryKeymap, m484KeymapBinding,
  REDRAGON_K721WRB_LAYOUT, withM484KeymapBinding, type M484Identity, type M484OrdinaryAction,
} from "@openmouse/keyboard-protocol/m484";
import { t, type I18nKey } from "../../../i18n/index";
import { downloadJson } from "../../../shared/download-json";
import { OptionMenu } from "../../../shared/ui";
import type { InterfaceLocale } from "../../settings/interface-preferences";

type KeyboardLayout = typeof REDRAGON_K721WRB_LAYOUT;

export function M484KeyDeck({ layout, label, selected, disabled, lockFn, select }: {
  layout: KeyboardLayout;
  label: string;
  selected: ReadonlySet<number>;
  disabled: boolean;
  lockFn?: boolean;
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

export function M484KeymapCard({ identity, locale }: { identity: M484Identity; locale: InterfaceLocale }): ReactNode {
  const [base, setBase] = useState<Uint8Array | null>(null);
  const [index, select] = useState(16);
  const [importFailed, setImportFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const factory = m484FactoryKeymap(identity);
  if (!factory) return null;
  const actions: { action: M484OrdinaryAction; label: string }[] = [
    ...keyboardActions,
    ...mediaActions.map(([code, label]) => ({ action: { kind: "media" as const, code }, label: t(locale, label) })),
    ...mouseActions.map(([button, label]) => ({ action: { kind: "mouse" as const, button }, label: t(locale, label) })),
  ];
  const options = actions.map(({ action, label }) => {
    const bytes = encodeM484OrdinaryBinding(action);
    return { value: actionId(bytes), label, bytes };
  });
  const current = actionId(m484KeymapBinding(base ?? factory.base, index));
  const original = m484KeymapBinding(factory.base, index);
  const changed = base?.some((byte, offset) => byte !== factory.base[offset]) === true;
  const openDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      if (file.size > 16_000) throw new RangeError();
      const saved = JSON.parse(await file.text()) as { format?: string; source?: string; identity?: Partial<M484Identity>; base?: unknown };
      if (saved?.format !== format || saved.source !== "host-managed" || !saved.identity
        || !Object.entries(identity).every(([field, value]) => saved.identity?.[field as keyof M484Identity] === value)
        || !Array.isArray(saved.base) || saved.base.length !== M484_KEYMAP_PLANE_SIZE
        || !saved.base.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) throw new TypeError();
      const plane = Uint8Array.from(saved.base);
      for (let page = 0; page < M484_KEYMAP_PAGE_COUNT; page++) encodeM484KeymapPage("base", page, plane);
      setBase(plane);
      setImportFailed(false);
    } catch {
      setImportFailed(true);
    }
  };

  return (
    <article id="keyboard-bindings-card" className="setting-card keyboard-workspace-card">
      <div className="setting-heading"><h2>{t(locale, "kb.mchRemapTitle")}</h2></div>
      <p className="setting-note">{t(locale, base ? "kb.m484.keymapDraftNote" : "kb.m484.keymapFactoryNote")}</p>
      <M484KeyDeck layout={REDRAGON_K721WRB_LAYOUT} label={t(locale, "kb.mchRemapTitle")}
        selected={new Set([index])} select={select} disabled={false} lockFn />
      <div className="keyboard-selection-actions" role="group" aria-label={t(locale, "kb.m484.knobMedia")}>
        {mediaKnob.map(knob => (
          <button key={knob.index} type="button" className="om-btn is-sm" aria-pressed={index === knob.index}
            onClick={() => select(knob.index)}>{t(locale, knobLabels[knob.action])}</button>
        ))}
      </div>
      <OptionMenu id="m484-assignment" ariaLabel={t(locale, "kb.mchAction")} value={current} disabled={!base} options={options}
        onChange={value => {
          const option = options.find(option => option.value === value);
          if (base && option) setBase(withM484KeymapBinding(base, index, option.bytes));
        }} />
      <div className="keyboard-selection-actions">
        {base ? <>
          <button type="button" className="om-btn is-sm" disabled={current === actionId(original)}
            onClick={() => setBase(withM484KeymapBinding(base, index, original))}>{t(locale, "kb.mchRestoreKey")}</button>
          <button type="button" className="om-btn is-sm" disabled={!changed}
            onClick={() => setBase(factory.base)}>{t(locale, "kb.m484.resetDraft")}</button>
          <button type="button" className="om-btn is-sm"
            onClick={() => downloadJson({ format, source: "host-managed", identity, base: [...base] }, "redragon-k721wrb-keymap-draft.json")}>
            {t(locale, "kb.m484.saveDraft")}
          </button>
        </> : <button type="button" className="om-btn is-sm" onClick={() => setBase(factory.base)}>{t(locale, "kb.m484.startDraft")}</button>}
        <button type="button" className="om-btn is-sm" onClick={() => inputRef.current?.click()}>{t(locale, "kb.m484.openDraft")}</button>
        <input ref={inputRef} type="file" accept=".json,application/json" hidden onChange={event => void openDraft(event)} />
      </div>
      {importFailed ? <p role="alert" className="setting-note">{t(locale, "kb.m484.badDraft")}</p> : null}
    </article>
  );
}
