import { useMemo, type ReactNode } from "react";
import { K721WRB_ROTARY_ACTIONS, type REDRAGON_K721WRB_LAYOUT } from "@openmouse/keyboard-protocol/redragon";
import { KeyDeckDragBox, parseNumericKeyId, useKeyDeckDragSelect } from "../../../shared/useKeyDeckDragSelect";

const mediaKnobIndices = K721WRB_ROTARY_ACTIONS.filter(action => action.mode === "media").map(action => action.index);

type KeyboardLayout = typeof REDRAGON_K721WRB_LAYOUT;

export interface M484KeyAnnotation {
  lines: readonly { text: string; tone?: "accent" | "muted" }[];
  description: string;
  custom?: boolean;
}

export function M484KeyDeck({ layout, label, selected, disabled, lockFn, protectedIndices, select, selectMany, selectKnob, annotations, knobAnnotation }: {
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
  selectMany?: (indices: number[]) => void;
}): ReactNode {
  const selectedList = useMemo(() => [...selected], [selected]);
  const drag = useKeyDeckDragSelect<number>({
    disabled: disabled || !selectMany,
    selected: selectedList,
    parseKeyId: parseNumericKeyId,
    onChange: (next) => selectMany?.(next),
  });
  return (
    <div className="keyboard-key-deck">
      <div
        ref={drag.containerRef}
        className={`m484-key-layout${annotations ? " has-annotations" : ""}${selectMany ? " has-drag-select" : ""}${drag.dragging ? " is-dragging" : ""}`}
        role="group"
        aria-label={label}
        style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
        {...(selectMany ? drag.handlers : undefined)}
      >
        {selectMany ? <KeyDeckDragBox box={drag.box} /> : null}
        {layout.keys.map(key => {
          const position = {
            insetInlineStart: `${100 * key.x / layout.width}%`, top: `${100 * key.y / layout.height}%`,
            width: `${100 * key.width / layout.width}%`, height: `${100 * key.height / layout.height}%`,
          };
          const annotation = key.shape === "knob" ? knobAnnotation : annotations?.get(key.index);
          const title = annotation ? `${key.label}: ${annotation.description}` : key.label;
          const detail = annotation?.lines.map((line, i) => <span key={i} className={`m484-key-detail${line.tone ? " is-" + line.tone : ""}`}>{line.text}</span>);
          if (key.shape === "knob" && selectKnob) return <button type="button" key={key.index}
            className={`keyboard-key m484-key-knob${mediaKnobIndices.some(index => selected.has(index)) ? " is-selected" : ""}${annotation?.custom ? " has-custom-binding" : ""}`}
            disabled={disabled} style={position} aria-label={title} aria-pressed={mediaKnobIndices.some(index => selected.has(index))} title={title} onClick={selectKnob}><span>{"◉"}</span>{detail}</button>;
          if (key.shape === "knob") return <span key={key.index} className="keyboard-key m484-key-knob" style={position}
            role="img" aria-label={key.label} title={key.label}>{"◉"}</span>;
          return (
            <button type="button" key={key.index} data-key-id={selectMany ? key.index : undefined} className={`keyboard-key${selected.has(key.index) ? " is-selected" : ""}${annotation?.custom ? " has-custom-binding" : ""}`}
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

