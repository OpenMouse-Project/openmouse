import { batteryStateText, connectionLink, connectionText, displayText, t, tp, type I18nKey } from "../../i18n/index";
import { ChevronRight, ImageUp, Info, Lock, Unplug } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import * as control from "../../device/controller";
import { cachedBatterySamples, type BatterySample } from "./battery-history";
import { sharedModelDpiLimits } from "../../device/shared-models";
import type { ControlSnapshot, WorkspaceTab } from "../../device/types";
import { deviceImageCandidates } from "../../shared/device-images";
import { ConnectionIcon } from "./DeviceStats";
import { BatteryIcon } from "../../shared/ui";

const ARTWORK_DISCUSSION_URL =
  "https://github.com/OpenMouse-Project/openmouse/discussions/new?category=artwork-request";

export function DeviceHero({
  snapshot,
  tabs,
  activeTab,
  tabIcon,
  children,
}: {
  snapshot: ControlSnapshot;
  tabs: readonly WorkspaceTab[];
  activeTab: WorkspaceTab;
  tabIcon: (tab: WorkspaceTab) => ReactNode;
  children: ReactNode;
}): ReactNode {
  const locale = snapshot.preferences.locale;
  const status = snapshot.status;
  const keyboard = snapshot.keyboard;
  const active = control.getActiveDevice();
  const activeEntry = snapshot.devices.find((device) => device.selected) ?? null;
  const name = status?.name ?? keyboard?.name ?? activeEntry?.name ?? "";
  const imageKind = keyboard && !snapshot.deviceArtwork ? "keyboard" : "mouse";
  const wideArt = imageKind === "keyboard" && keyboard?.family === "dareu";
  const imageDevice = snapshot.deviceArtwork
    ? active
    : keyboard
      ? ({ vendorId: keyboard.vendorId, productId: keyboard.productId } as HIDDevice)
      : null;
  const candidates = (snapshot.deviceArtwork || keyboard)
    ? deviceImageCandidates(imageDevice, name, imageKind)
    : [];
  const [candidateIndex, setCandidateIndex] = useState(0);
  useLayoutEffect(() => {
    setCandidateIndex(0);
  }, [name, imageKind, candidates[0]]);
  const image = candidates.length > 0 ? candidates[Math.min(candidateIndex, candidates.length - 1)]! : null;
  const atPlaceholder = candidates.length > 0 && candidateIndex >= candidates.length - 1;
  const needsArtwork = Boolean(status && active && atPlaceholder);
  const artworkHref = `${ARTWORK_DISCUSSION_URL}${name ? `&title=${encodeURIComponent(`Artwork request: ${name}`)}` : ""}`;
  const receiverOnly = status?.ui?.receiverOnly === true;
  const readOnly = !receiverOnly && snapshot.settingsPending && status?.ui?.valuesVerified === true;
  // The driver's own sentence on why the device is limited (asleep mouse,
  // silent receiver, read-only values). Driver copy, so through displayText.
  const statusNote = status?.ui?.statusNote ?? null;

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, current: WorkspaceTab): void => {
    const index = tabs.indexOf(current);
    const rtl = document.documentElement.dir === "rtl";
    let next: number;
    if (event.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = (index + 1) % tabs.length;
    else if (event.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    control.setWorkspaceTab(tabs[next]!);
    document.querySelector<HTMLButtonElement>(`#workspace-tab-${tabs[next]}`)?.focus();
  };

  return (
    <div className={`om-device-layout${wideArt ? " is-keyboard" : ""}`}>
      <header className="om-device-rail">
        <nav className="om-crumbs" aria-label={t(locale, "dev.breadcrumb")}>
          <button type="button" onClick={() => control.showDeviceList()}>{t(locale, "nav.devices")}</button>
          <ChevronRight strokeWidth={2} aria-hidden="true" />
          <span aria-current="page">{name}</span>
        </nav>
        <h1 className="om-device-name">{name}</h1>
        <p className="om-device-status" aria-label={t(locale, "dev.status")}>
          <span className="om-device-fact">
            <span className="om-dot is-ok" aria-hidden="true" />
            {t(locale, "side.connected")}
          </span>
          {status?.connectionType ? (
            <span className="om-device-fact" title={status.connectionDetail ? displayText(locale, status.connectionDetail) : undefined}>
              <ConnectionIcon type={connectionLink(status)} />
              {connectionText(locale, connectionLink(status))}
            </span>
          ) : null}
          {receiverOnly || readOnly ? (
            <span className="om-device-fact is-note">
              {receiverOnly ? <Unplug strokeWidth={1.9} aria-hidden="true" /> : <Lock strokeWidth={1.9} aria-hidden="true" />}
              {t(locale, receiverOnly ? "dev.receiverOnly" : "dev.readOnly")}
            </span>
          ) : null}
          {statusNote ? (
            <span className="om-device-fact is-note">
              <Info strokeWidth={1.9} aria-hidden="true" />
              {displayText(locale, statusNote)}
            </span>
          ) : null}
        </p>
        {status?.ui?.x11ConfigurationAvailable ? (
          <button type="button" className="om-btn is-sm"
            disabled={snapshot.settingInProgress || snapshot.pending.busy || snapshot.pending.count > 0
              || snapshot.gameProfileDraft}
            onClick={() => void control.loadX11Settings()}>{t(locale, status.name === "Attack Shark X11" ? "x11.loadSettings" : "localApps.refresh")}</button>
        ) : null}
        {image ? (
          <div className={`om-device-art${wideArt ? " is-keyboard" : ""}`}>
            <img
              src={image}
              alt={name}
              draggable={false}
              onError={() => {
                setCandidateIndex((i) => (i + 1 < candidates.length ? i + 1 : i));
              }}
            />
          </div>
        ) : null}
        {needsArtwork ? (
          <a className="om-btn is-ghost is-sm om-device-artreq" href={artworkHref} target="_blank" rel="noopener noreferrer">
            <ImageUp strokeWidth={1.9} aria-hidden="true" />
            {t(locale, "artreq.request" as I18nKey)}
          </a>
        ) : null}
      </header>
      <div className="om-device-workspace">
        {tabs.length > 1 ? (
          <nav className="om-tabs" role="tablist" aria-label={t(locale, "panel.deviceSections")}>
            {tabs.map((tab) => (
              <button
                key={tab}
                id={`workspace-tab-${tab}`}
                type="button"
                role="tab"
                className={`om-tab${activeTab === tab ? " is-active" : ""}`}
                aria-selected={activeTab === tab}
                tabIndex={activeTab === tab ? 0 : -1}
                onClick={() => control.setWorkspaceTab(tab)}
                onKeyDown={(event) => onTabKey(event, tab)}
              >
                {tabIcon(tab)}
                <span>{t(locale, `tab.${tab}` as I18nKey)}</span>
              </button>
            ))}
          </nav>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export function CurrentSetupPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const status = snapshot.status;
  if (!status) return null;
  const locale = snapshot.preferences.locale;
  const stages = Array.isArray(status.dpiStages) ? status.dpiStages.slice(0, sharedModelDpiLimits(status)?.maxStages).filter((value) => value > 0) : [];
  const activeStage = typeof status.activeDpiStage === "number" ? status.activeDpiStage : -1;
  const maxRate = status.supportedPollingRates?.length ? Math.max(...status.supportedPollingRates) : null;
  const spare = status.spareBattery ?? null;
  const figures: Array<{ key: string; label: string; value: string; unit?: string; sub?: string; icon?: ReactNode; extra?: ReactNode }> = [];
  if (status.dpi > 0) {
    figures.push({
      key: "dpi",
      label: t(locale, "ov.sensitivity"),
      value: status.dpi.toLocaleString(),
      unit: "DPI",
      sub: stages.length > 1 && activeStage >= 0 && activeStage < stages.length ? tp(locale, "ov.stageOf", { n: activeStage + 1, total: stages.length }) : undefined,
    });
  }
  if (status.pollingRateHz > 0) {
    figures.push({
      key: "poll",
      label: t(locale, "ov.pollingRate"),
      value: status.pollingRateHz.toLocaleString(),
      unit: "Hz",
      sub: maxRate && maxRate > status.pollingRateHz ? tp(locale, "ov.upTo", { v: `${maxRate.toLocaleString()} Hz` }) : undefined,
    });
  }
  if (status.batteryPercent !== null) {
    // A spare battery joins the mouse's figure as a secondary line, so the mouse stays first.
    figures.push({
      key: "battery",
      label: t(locale, "ov.batteryLabel"),
      value: String(status.batteryPercent),
      unit: "%",
      sub: displayText(locale, status.batteryState),
      icon: spare ? <BatteryIcon percent={status.batteryPercent} state={status.batteryState} /> : undefined,
      extra: spare ? (
        <span className="om-setup-spare">
          <BatteryIcon percent={spare.percent} state={spare.state} />
          <span>{t(locale, "side.spare")}</span>
          <b>{spare.percent}%</b>
          <span>{batteryStateText(locale, spare.state)}</span>
        </span>
      ) : undefined,
    });
  } else if (status.ui?.forceShowBattery === true) {
    figures.push({ key: "battery", label: t(locale, "ov.batteryLabel"), value: "–" });
  }
  if (spare && status.batteryPercent === null) {
    figures.push({
      key: "spare-battery",
      label: t(locale, "ov.spareBattery"),
      value: String(spare.percent),
      unit: "%",
      sub: batteryStateText(locale, spare.state),
      icon: <BatteryIcon percent={spare.percent} state={spare.state} />,
    });
  }
  if (status.activeProfile != null) {
    figures.push({ key: "profile", label: t(locale, "ov.onboardProfile"), value: String(status.activeProfile) });
  }
  if (figures.length === 0) return null;
  return (
    <section className="om-panel is-lit om-setup" aria-labelledby="om-setup-title">
      <header className="om-panel-head">
        <h2 id="om-setup-title">{t(locale, "ov.setupTitle")}</h2>
        <span className="om-meta">{t(locale, "ov.setupMeta")}</span>
      </header>
      <div className="om-setup-figures" style={{ "--cols": String(figures.length) }}>
        {figures.map((figure) => (
          <div key={figure.key} className="om-setup-figure">
            <span className="om-label">{figure.label}</span>
            <span className="om-fig">{figure.icon}{figure.value}{figure.unit ? <span className="om-unit">{figure.unit}</span> : null}</span>
            {figure.sub ? <span className="om-meta">{figure.sub}</span> : null}
            {figure.extra}
          </div>
        ))}
      </div>
      {stages.length > 1 ? (
        <div className="om-setup-stages">
          <span className="om-label">{t(locale, "ov.stages")}</span>
          <div className="om-setup-stage-list">
            {stages.map((value, index) => (
              <span key={index} className={`om-chip${index === activeStage ? " is-on" : ""}`} aria-current={index === activeStage ? "true" : undefined}>
                {value.toLocaleString()}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

function sparkPath(samples: readonly BatterySample[], width: number, height: number): { line: string; area: string; start: number; end: number } | null {
  if (samples.length < 2) return null;
  const start = samples[0]!.timestamp;
  const end = samples[samples.length - 1]!.timestamp;
  const span = Math.max(1, end - start);
  const x = (time: number): number => ((time - start) / span) * width;
  const y = (percent: number): number => height - (Math.max(0, Math.min(100, percent)) / 100) * height;
  const points = samples.map((sample) => `${x(sample.timestamp).toFixed(1)},${y(sample.percent).toFixed(1)}`);
  const line = `M${points.join(" L")}`;
  const area = `${line} L${width},${height} L0,${height} Z`;
  return { line, area, start, end };
}

export function BatteryHistoryPanel({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const [selection, setSelection] = useState<{ device: string; id: string } | null>(null);
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;
  const samples = useMemo(() => {
    if (!status || status.batteryPercent === null) return [];
    try {
      const now = Date.now();
      return cachedBatterySamples(window.localStorage, status.name, now).filter((sample) => sample.timestamp >= now - 7 * DAY_MS);
    } catch {
      return [];
    }
  }, [status?.name, status?.batteryPercent]);
  useEffect(() => {
    setSelection(previous => previous && (previous.device !== status?.name
      || !samples.some(sample => sample.id === previous.id)) ? null : previous);
  }, [samples, status?.name]);
  if (!status || status.batteryPercent === null) return null;
  const width = 600;
  const height = 120;
  const path = sparkPath(samples, width, height);
  const estimate = control.batteryEstimateParts(status, locale);
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const tooltipFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const hovered = selection?.device === status.name ? samples.find(sample => sample.id === selection.id) ?? null : null;
  const hoverX = hovered && path ? (hovered.timestamp - path.start) / Math.max(1, path.end - path.start) * width : 0;
  return (
    <section className="om-panel om-battery" aria-labelledby="om-battery-title">
      <header className="om-panel-head">
        <h2 id="om-battery-title">{t(locale, "ov.historyTitle")}</h2>
        <span className="om-meta">{t(locale, "ov.historyMeta")}</span>
        {estimate ? (
          <span className="om-end">
            <span className="om-fig is-sm">{displayText(locale, estimate.time)}</span>
            <span className="om-meta">{displayText(locale, estimate.label)}</span>
          </span>
        ) : null}
      </header>
      {path ? (
        <figure className="om-battery-chart">
            <div className="om-battery-plot">
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" tabIndex={0} aria-label={t(locale, "ov.historyTitle")}
              onPointerMove={event => {
                const box = event.currentTarget.getBoundingClientRect();
                const time = path.start + Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * (path.end - path.start);
                let closest = 0;
                samples.forEach((sample, index) => {
                  if (Math.abs(sample.timestamp - time) < Math.abs(samples[closest]!.timestamp - time)) closest = index;
                });
                setSelection({ device: status.name, id: samples[closest]!.id! });
              }}
              onPointerLeave={() => setSelection(null)}
              onFocus={() => setSelection({ device: status.name, id: samples.at(-1)!.id! })}
              onBlur={() => setSelection(null)}
              onKeyDown={event => {
                if (event.key === "Escape") { setSelection(null); return; }
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                setSelection(previous => {
                  const index = previous?.device === status.name ? samples.findIndex(sample => sample.id === previous.id) : -1;
                  const next = event.key === "Home" ? 0 : event.key === "End" ? samples.length - 1
                    : Math.max(0, Math.min(samples.length - 1, (index < 0 ? samples.length - 1 : index) + (event.key === "ArrowLeft" ? -1 : 1)));
                  return { device: status.name, id: samples[next]!.id! };
                });
              }}>
            <line className="om-chart-guide" x1="0" x2={width} y1={height / 2} y2={height / 2} />
            <line className="om-chart-guide" x1="0" x2={width} y1={height * 0.8} y2={height * 0.8} />
            <path className="om-chart-area" d={path.area} />
            <path className="om-chart-line" d={path.line} vectorEffect="non-scaling-stroke" />
              {hovered ? <g aria-hidden="true">
                <line className="om-battery-cursor" x1={hoverX} x2={hoverX} y1={0} y2={height} />
                <circle className="om-battery-point" cx={hoverX} cy={height - hovered.percent / 100 * height} r={4} />
              </g> : null}
          </svg>
            {hovered ? <div className="om-battery-tooltip" role="status"
              style={{ left: `clamp(84px, ${hoverX / width * 100}%, calc(100% - 84px))` }}>
              <strong>{hovered.percent}%</strong>
              <time dateTime={new Date(hovered.timestamp).toISOString()}>{tooltipFormat.format(hovered.timestamp)}</time>
            </div> : null}
            </div>
          <figcaption className="om-battery-axis">
            <span>{format.format(path.start)}</span>
            <span>{format.format(path.end)}</span>
          </figcaption>
        </figure>
      ) : (
        <div className="om-empty">
          <strong>{t(locale, "ov.historyEmpty")}</strong>
          <p>{t(locale, "ov.historyEmptyBody")}</p>
        </div>
      )}
    </section>
  );
}
