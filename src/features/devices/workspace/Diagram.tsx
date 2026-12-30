import { Check } from "lucide-react";
import { useState } from "react";
import { readUnavailable } from "../../../device/workspace-feedback";
import { t } from "../../../i18n/index";
import { deviceImageCandidates } from "../../../shared/device-images";
import { describeHits, describeSlx, indexOfSide, nameOfSide, sides, yes, type ClickSetting, type Scope, type Side } from "./click-values";
import type { Page, PanelProps } from "./controls";
import { runningSlot, slotName } from "./profile-state";

// Content bounds of the existing product renders, excluding transparent
// padding. Hit targets use a shared 260 × 520 coordinate space, even in RTL.
const logitech = "M128 7 C99 8 38 29 22 55 Q12 73 28 224 Q29 236 40 236 L128 235 V153 Q110 153 110 143 V75 Q110 63 128 62 Z";
const art = {
  x2: ["1923 334 1040 2080", 4886, 2748, logitech],
  x3: ["839 258 822 1644", 2500, 2160, logitech],
  slx: ["185 20 330 660", 700, 700, "M112 16 Q111 13 107 15 C75 28 32 50 21 63 Q12 73 14 102 L18 217 C19 239 71 252 129 254 L129 152 C105 150 108 141 108 110 L112 60 Z"],
  ulx: ["185 20 330 660", 700, 700, ""],
} as const;

interface Props extends PanelProps {
  page: Page;
  scope: Scope;
  setting: ClickSetting;
  select: (side: Side, setting: ClickSetting) => void;
}

function Callout({ side, snapshot: s, kind, scope, setting, select }: Props & { side: Side }) {
  const l = s.preferences.locale;
  const reported = s.deviceStatus;
  const current = scope === side || scope === "both";
  const hits = kind === "superstrike";
  const values = hits ? describeHits(l, reported.analogButtonTuning?.buttons[indexOfSide(side)]) : describeSlx(l, reported, side);
  const modeUnknown = readUnavailable(reported, s.workspaceFeedback, "finalmouse-click-mode");
  const travelUnknown = !hits && readUnavailable(reported, s.workspaceFeedback, "finalmouse-tmr");
  const label = nameOfSide(l, side);
  return <div className={`mw-callout is-${side}${current ? " is-chosen" : ""}`} dir={l === "ar" ? "rtl" : "ltr"}>
    <button className="mw-callout-head" type="button" aria-pressed={current} onClick={() => select(side, setting)}>
      {label}{current && <Check size={13} aria-hidden="true" />}
    </button>
    {(["press", "reset", "release"] as const).map(field => {
      const name = t(l, field === "press" ? "ws.press" : field === "reset"
        ? hits ? "ws.trigger" : "ws.reset" : hits ? "mx.haptics" : "ws.release");
      const value = modeUnknown || (field !== "release" && travelUnknown) ? null : values[field];
      return <button type="button" key={field} aria-pressed={current && setting === field}
        aria-label={`${label} · ${name} · ${value ?? t(l, "diag.unknown")}`} onClick={() => select(side, field)}>
        <span>{name}</span><bdi>{value ?? "–"}</bdi>
      </button>;
    })}
  </div>;
}

function Stats({ snapshot: s, kind, page }: Props) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const running = runningSlot(s);
  const profile = s.onboardProfiles?.find(p => p.sector === running);
  const hop = profile?.bunnyHoppingMs;
  const available = (key: string) => !readUnavailable(live, s.workspaceFeedback, key);
  const stagesKnown = kind !== "attack-shark-x3" || (available("dpi-active-stage") && available("dpi-stage-count")
    && available(`dpi-stage-${live.activeDpiStage}`));
  const dpi = stagesKnown && available("dpi") && live.dpi > 0 ? live.supportsSeparateDpiAxes && !live.dpiY
    ? `X ${live.dpi} · Y –` : live.dpiY && live.dpiY !== live.dpi
    ? `X ${live.dpi} · Y ${live.dpiY}` : `${live.dpi} DPI` : null;
  const rate = available("polling-rate") && live.pollingRateHz > 0 ? `${live.pollingRateHz} Hz` : null;
  const mm = live.finalmousePawLodMm ?? live.liftOffScale?.millimetres;
  const lod = !available("lift-off-scale") || !available("lift-off-distance") ? null
    : mm ? `${mm} mm` : kind === "slx" || kind === "ulx"
      ? live.liftOffDistance === "Medium" ? "1 mm" : live.liftOffDistance === "High" ? "2 mm" : null
      : live.liftOffDistance === "High" ? t(l, "perf.lodHigh") : live.liftOffDistance === "Medium"
        ? t(l, "perf.lodMedium") : live.liftOffDistance === "Low" ? t(l, "perf.lodLow") : null;
  const direction = live.finalmouseTournamentScrollMode;
  const window = live.finalmouseTournamentScrollTimeoutMs;
  const rows = page === "bhop" ? kind === "superstrike" ? [
    [t(l, "ws.running"), slotName(s, running)], [t(l, "perf.bunnyHop"), running === "host" ? t(l, "ws.noReadback")
      : hop == null ? null : hop === 0 ? yes(l, false) : `${hop} ms`],
  ] : [
    [t(l, "adv.tournamentScroll"), !available("finalmouse-tournament-scroll") || direction == null ? null
      : [yes(l, false), t(l, "adv.scrollUp"), t(l, "adv.scrollDown"), t(l, "adv.bothDirections")][direction]],
    [t(l, "adv.passthrough"), direction && window && available("finalmouse-tournament-timeout")
      && available("finalmouse-tournament-scroll") ? `${window} ms` : null],
  ] : [[t(l, "dpi.sensitivity"), dpi], [t(l, "ov.pollingRate"), rate], ...(page === "performance" ? [[t(l, "perf.liftOffLabel"), lod]] : [])];
  return <dl className="mw-stats">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "–"}</dd></div>)}</dl>;
}

export function Diagram(props: Props) {
  const { snapshot: s, kind, page, setting, scope, select } = props;
  const l = s.preferences.locale;
  const name = s.deviceStatus.name;
  const candidates = deviceImageCandidates(null, name);
  const [index, setIndex] = useState(0);
  const hit = page === "clicks";
  const image = kind === "attack-shark-x3" ? null : art[kind === "superstrike" ? /x\s*3/i.test(name) ? "x3" : "x2" : kind];
  const stale = s.settingInProgress || s.workspaceFeedback?.stale || s.workspaceFeedback?.switching != null;
  return <section className="mw-diagram">
    <div className="mw-caption">
      <strong>{t(l, s.previewMode ? "ws.preview" : stale ? "ws.last" : "ws.onMouse")}</strong>
      {hit && <small>{t(l, "ws.selectButton")}</small>}
    </div>
    <div className={`mw-product${hit ? " is-mapping" : ""}`} dir="ltr">
      {hit && <Callout {...props} side="left" />}
      <div className="mw-shape">
        {index === 0 && image ? <svg className="mw-art" role="img" aria-label={name} viewBox="0 0 260 520">
          <svg viewBox={image[0]} width="260" height="520">
            <image href={candidates[0]} width={image[1]} height={image[2]} preserveAspectRatio="xMidYMid meet"
              style={{ objectFit: "contain" }} onError={() => setIndex(1)} />
          </svg>
          {hit && sides.map(side => <g key={side} className={`mw-plate is-${side}${scope === side || scope === "both" ? " is-chosen" : ""}`}
            transform={side === "right" ? "translate(260 0) scale(-1 1)" : undefined}>
            <path d={image[3]} strokeLinejoin="round" /><circle cx="65" cy="120" r="10.4" />
            <circle className="mw-point" cx="65" cy="120" r="4.2" />
          </g>)}
        </svg> : <img className="mw-art" src={candidates[index]} alt={name} draggable={false}
          onError={() => setIndex(i => Math.min(i + 1, candidates.length - 1))} />}
        {hit && sides.map(side => <button type="button" key={side} className={`mw-hit is-${side}`}
          aria-label={t(l, side === "left" ? "adv.leftButton" : "adv.rightButton")}
          aria-pressed={scope === side || scope === "both"} onClick={() => select(side, setting)} />)}
      </div>
      {hit && <Callout {...props} side="right" />}
    </div>
    {!hit && <Stats {...props} />}
    {index > 0 && index === candidates.length - 1 && <a className="om-btn is-ghost" target="_blank" rel="noopener noreferrer"
      href={`https://github.com/OpenMouse-Project/openmouse/discussions/new?category=artwork-request&title=${encodeURIComponent(name)}`}>
      {t(l, "artreq.request")}
    </a>}
  </section>;
}
