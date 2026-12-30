import { useState } from "react";
import { readUnavailable } from "../../../device/workspace-feedback";
import { t } from "../../../i18n/index";
import { deviceImageCandidates } from "../../../shared/device-images";
import type { Page, PanelProps } from "./controls";

type Props = PanelProps & { page: Page };

function Stats({ snapshot: s, page }: Props) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const available = (key: string) => !readUnavailable(live, s.workspaceFeedback, key);
  const stagesKnown = (available("dpi-active-stage") && available("dpi-stage-count")
    && available(`dpi-stage-${live.activeDpiStage}`));
  const dpi = stagesKnown && available("dpi") && live.dpi > 0 ? live.supportsSeparateDpiAxes && !live.dpiY
    ? `X ${live.dpi} · Y –` : live.dpiY && live.dpiY !== live.dpi
    ? `X ${live.dpi} · Y ${live.dpiY}` : `${live.dpi} DPI` : null;
  const rate = available("polling-rate") && live.pollingRateHz > 0 ? `${live.pollingRateHz} Hz` : null;
  const lod = !available("lift-off-distance") ? null
    : live.liftOffDistance === "High" ? t(l, "perf.lodHigh") : live.liftOffDistance === "Low" ? t(l, "perf.lodLow") : null;
  const rows = [[t(l, "dpi.sensitivity"), dpi], [t(l, "ov.pollingRate"), rate],
    ...(page === "performance" ? [[t(l, "perf.liftOffLabel"), lod]] : [])];
  return <dl className="mw-stats">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "–"}</dd></div>)}</dl>;
}

export function Diagram(props: Props) {
  const { snapshot: s } = props;
  const l = s.preferences.locale;
  const name = s.deviceStatus.name;
  const candidates = deviceImageCandidates(null, name);
  const [index, setIndex] = useState(0);
  const stale = s.settingInProgress || s.workspaceFeedback?.stale;
  return <section className="mw-diagram">
    <div className="mw-caption">
      <strong>{t(l, s.previewMode ? "ws.preview" : stale ? "ws.last" : "ws.onMouse")}</strong>
    </div>
    <div className="mw-product" dir="ltr">
      <div className="mw-shape">
        <img className="mw-art" src={candidates[index]} alt={name} draggable={false}
          onError={() => setIndex(i => Math.min(i + 1, candidates.length - 1))} />
      </div>
    </div>
    <Stats {...props} />
    {index > 0 && index === candidates.length - 1 && <a className="om-btn is-ghost" target="_blank" rel="noopener noreferrer"
      href={`https://github.com/OpenMouse-Project/openmouse/discussions/new?category=artwork-request&title=${encodeURIComponent(name)}`}>
      {t(l, "artreq.request")}
    </a>}
  </section>;
}
