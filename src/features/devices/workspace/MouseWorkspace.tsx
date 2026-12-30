import { AlertTriangle, ArrowUpDown, CheckCircle2, ChevronDown, Crosshair, Keyboard, Layers, Mouse, MousePointerClick, Settings2 } from "lucide-react";
import { lazy, useEffect, useRef, useState, type KeyboardEvent } from "react";
import * as control from "../../../device/controller";
import { verifiedDeviceSettings } from "../../../device/traits";
import { connectionLink, connectionText, displayText, t, type I18nKey } from "../../../i18n/index";
import { BatteryIcon } from "../../../shared/ui";
import { ButtonMap, buttonMapAvailable } from "../../buttons/ButtonMap";
import { ConnectionIcon } from "../DeviceStats";
import { ProfileAssignments } from "../../profiles/Profiles";
import { ChangeBar } from "./ChangeBar";
import type { ClickSetting, Scope } from "./click-values";
import { ClickEditor } from "./ClickEditor";
import { editTarget, WorkspaceContext, type Page, type PanelProps } from "./controls";
import { DevicePanel } from "./DevicePanel";
import { Diagram } from "./Diagram";
import { Performance } from "./Performance";
import { ProfilesPanel } from "./ProfilesPanel";
import { runningSlot, slotName } from "./profile-state";
import { SharedModelCard } from "../OverviewPage";
import { ButtonMappingCard, DebounceCard, SleepCard } from "../cards/AdvancedCards";
import { X11ShortcutCard } from "../cards/X11ShortcutCard";
import { X3Panel } from "./X3Panel";
import { Wheel } from "./Wheel";
import "../../../styles/areas/mouse-workspace.css";

const MacroCard = lazy(() => import("../cards/X11MacroCard").then(m => ({ default: m.X11MacroCard })));

type Props = PanelProps & { onShareProfile: () => void; onOpenCapture: () => void };
const icons = { performance: Crosshair, clicks: MousePointerClick, buttons: Mouse, macro: Keyboard, profiles: Layers, bhop: ArrowUpDown, device: Settings2 };

export default function MouseWorkspace({ snapshot: s, kind, onShareProfile, onOpenCapture }: Props) {
  const l = s.preferences.locale;
  const live = s.deviceStatus;
  const shark = kind === "attack-shark-x3";
  const hits = kind === "superstrike";
  const hasSlots = kind === "slx" ? !!live.finalmouseProfileCount
    : hits && (s.profileFormat != null || live.deviceMode === "Onboard" || live.deviceMode === "Host");
  const [page, setPage] = useState<Page>(shark || kind === "ulx" ? "performance" : "clicks");
  const [scope, setScope] = useState<Scope>("left");
  const [setting, setSetting] = useState<ClickSetting>("press");
  const [slot, setSlot] = useState<number | null>(null);
  const running = runningSlot(s);
  const selected = hits ? s.editedProfile : slot != null && slot < (live.finalmouseProfileCount ?? 0) ? slot : running;
  const [lo, hi] = [live.finalmouseProfileActive, live.activeProfile];
  useEffect(() => { setSlot(null); }, [lo, hi]);
  const select = (side: Scope, next: ClickSetting) => {
    setScope(side);
    setSetting(next);
  };
  const ref = useRef<HTMLDivElement>(null);
  const go = (next: Page) => {
    if (!hits && next !== "profiles") setSlot(null);
    setPage(next);
    ref.current?.closest(".om-content")?.scrollTo({ top: 0, behavior: s.preferences.reducedMotion ? "instant" : "smooth" });
  };
  const names: Record<Page, I18nKey> = {
    performance: "tab.performance", clicks: hits ? "ws.hitsTab" : "ws.clicks",
    buttons: "tab.buttons", macro: "tab.macro", profiles: "tab.profiles", bhop: hits ? "perf.bunnyHop" : "ws.bhop", device: "ws.device",
  };
  const pages = (Object.keys(icons) as Page[]).filter(p => {
    if (shark) return p === "performance" || p === "device"
      || (p === "buttons" && !!live.buttonMappings) || (p === "macro" && !!live.ui?.x11MacroBindings);
    if (p === "macro") return false;
    if (p === "clicks") return kind !== "ulx";
    if (p === "buttons") return hits;
    if (p === "profiles") return kind !== "ulx";
    if (p === "bhop") return !hits || s.profile.bunnyHopSupported || control.hostBunnyHopSupported(live);
    return true;
  });
  const active = pages.includes(page) ? page : pages[0];
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = l === "ar" ? "ArrowLeft" : "ArrowRight";
    const back = l === "ar" ? "ArrowRight" : "ArrowLeft";
    const next = event.key === "Home" ? 0 : event.key === "End" ? pages.length - 1
      : event.key === "ArrowDown" || event.key === forward ? (index + 1) % pages.length
      : event.key === "ArrowUp" || event.key === back ? (index + pages.length - 1) % pages.length : -1;
    if (next < 0) return;
    event.preventDefault();
    go(pages[next]);
    ref.current?.querySelector<HTMLButtonElement>(`#mw-tab-${pages[next]}`)?.focus();
  };
  const verified = !!verifiedDeviceSettings(live);
  const props = { kind, snapshot: s };
  const blocked = !verified || !!s.workspaceFeedback?.stale || !!s.workspaceFeedback?.conflict;
  const showDiagram = active !== "buttons" && active !== "macro";
  const editing = selected != null && selected !== running;
  const old = s.workspaceFeedback?.stale || s.workspaceFeedback?.switching != null || (s.pending.busy && s.pending.keys.includes("finalmouse-profile"));
  return <WorkspaceContext.Provider value={{ preview: !!s.previewMode, target: editTarget(s) }}><div className="mw" ref={ref}>
    <header className="mw-header">
      <div className="mw-name">
        <button type="button" className="mw-back" onClick={control.showDeviceList}>{t(l, "nav.devices")}</button>
        <h1 className="om-device-name"><bdi>{live.name}</bdi></h1>
        <div className="om-device-status" aria-label={t(l, "dev.status")}>
          <span className="om-device-fact">
            {s.workspaceFeedback?.stale ? <AlertTriangle aria-hidden="true" className="mw-warn" />
              : <CheckCircle2 aria-hidden="true" className="mw-connected" />}
            {t(l, s.previewMode ? "conn.preview" : s.workspaceFeedback?.stale ? "ws.stale" : "side.connected")}</span>
          {live.connectionType && <span className="om-device-fact" title={live.connectionDetail ?? undefined}>
            <ConnectionIcon type={connectionLink(live)} />{connectionText(l, connectionLink(live))}
          </span>}
          {!s.workspaceFeedback?.stale && live.batteryPercent != null && <span className="om-device-fact" title={control.batteryDetail(live, l)}>
            <BatteryIcon percent={live.batteryPercent} state={live.batteryState} />{live.batteryPercent}%
          </span>}
        </div>
      </div>
      {(hasSlots || editing) && <button type="button" className="om-btn mw-profile-pick" onClick={() => go("profiles")}>
        <Layers size={16} aria-hidden="true" />
        <span>
          <span>{t(l, old ? "ws.last" : s.previewMode || running === "host" ? "ws.running" : "ws.onMouse")} <bdi>{slotName(s, running)}</bdi></span>
          {editing && <span>{t(l, hits ? "ws.editing" : "ws.selected")} <bdi>{slotName(s, selected)}</bdi></span>}
        </span>
        <ChevronDown aria-hidden="true" />
      </button>}
    </header>
    {live.ui?.statusNote && <small>{displayText(l, live.ui.statusNote)}</small>}
    <div className="mw-desk">
      <nav className="mw-rail" aria-label={t(l, "panel.deviceSections")}>
        {pages.map((p, i) => {
          const Icon = icons[p];
          return <button type="button" key={p} id={`mw-tab-${p}`} aria-current={active === p ? "page" : undefined}
            onClick={() => go(p)} onKeyDown={e => move(e, i)}>
            <Icon size={20} strokeWidth={1.8} aria-hidden="true" />{t(l, names[p])}
          </button>;
        })}
      </nav>
      <div className={`mw-body${showDiagram ? "" : " is-wide"}`} role="region" aria-labelledby={`mw-tab-${active}`}
        onContextMenu={e => { if (active === "clicks" && !(e.target instanceof HTMLInputElement)) e.preventDefault(); }}>
        <div className="mw-control" key={active}>
          {active !== "device" && (!verified || (shark && blocked)) ? <>
            {shark && <SharedModelCard snapshot={s} />}
            <div className="om-panel mw-editor">
              <p>{t(l, "diag.notReported")}</p>
              <button type="button" className="om-btn" disabled={s.settingInProgress}
                onClick={() => void (live.ui?.x11ConfigurationAvailable ? control.loadX11Settings() : control.refreshDeviceStatus())}>
                {t(l, "localApps.refresh")}
              </button>
            </div>
          </> : <>
            {active === "clicks" && <ClickEditor {...props} {...{ scope, setting, select }} />}
            {active === "performance" && (shark ? <X3Panel snapshot={s} /> : <Performance {...props} go={go} />)}
            {active === "profiles" && <ProfilesPanel {...props} selected={selected} select={setSlot} go={go} onShareProfile={onShareProfile} />}
            {active === "bhop" && <Wheel {...props} go={go} />}
            {shark && active === "buttons" && !blocked && <div className="mw-x3-buttons">
              <ButtonMappingCard snapshot={s} />
              <div className="mw-control"><DebounceCard snapshot={s} /><X11ShortcutCard snapshot={s} /></div>
            </div>}
            {active === "macro" && !blocked && <MacroCard snapshot={s} />}
            {active === "buttons" && !shark && (!blocked && buttonMapAvailable(s) ? <ButtonMap snapshot={s} /> :
              <div className="om-panel mw-editor"><p>{t(l, "ws.unavailable")}</p>
                <button className="om-btn" type="button" onClick={() => go("profiles")}>{t(l, "tab.profiles")}</button>
              </div>)}
            {active === "device" && shark && <>
              <SharedModelCard snapshot={s} />
              {!blocked && <SleepCard snapshot={s} />}
            </>}
            {active === "device" && <DevicePanel {...props} openWheel={() => go("bhop")} onShareProfile={onShareProfile} />}
          </>}
        </div>
        {showDiagram && <Diagram {...props} page={active} {...{ scope, setting, select }} />}
      </div>
    </div>
    {active === "buttons" && !blocked && s.profile.entry && s.profileFormat?.writable && <details className="mw-disclosure">
      <summary>{t(l, "prof.assign")}</summary>
      <ProfileAssignments key={s.editedProfile} snapshot={s} embedded />
    </details>}
    {active === "device" && <DevicePanel {...props} tools onOpenCapture={onOpenCapture} onShareProfile={onShareProfile} />}
    <ChangeBar snapshot={s} />
  </div></WorkspaceContext.Provider>;
}
