import { displayText, t, tp, type I18nKey } from "../../i18n/index";
import { matchesCommandQuery } from "./command-search";
import { UNKNOWN_DEVICE_FILENAME } from "../../shared/device-images";
import { useUiLocale } from "../../shared/ui-locale";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { workspaceDevice } from "../../device/workspace-feedback";
import { bridgeDefaultProfile, bridgeProfiles, saveBridgeDefaultProfile, saveBridgeProfiles, updateBridgeDefaultSnapshot, type BridgeProfile } from "../bridge/bridge";
import { isBridgeHidActive, subscribeBridgeHidActive } from "../bridge/bridge-hid";
import * as control from "../../device/controller";
import type { LogitechButtonAction } from "@openmouse/protocol/drivers/logitech/onboard-profiles";
import type { ControlSnapshot } from "../../device/types";
import {
  buttonMapLayoutFor,
  engravedButtonNumberForProfileSlot,
  listSpots,
  pictureFor,
  pictureSpots,
  type ButtonSpot,
} from "./logitech-button-map";
import { isModifierCode } from "../../shared/hid-keys";
import { watchKeyLegends } from "../../shared/key-legends";
import { COMMAND_SECTIONS, bindingFromKeyEvent, commandForLayout, hostKeyText, isHostKey, conflictHints, describeAssignment, isAssigned, shortcutText, type CommandEntry } from "./logitech-commands";
import { SetupCodeDialog } from "./SetupCodeDialog";
import { MacroEditor, MODE_KEYS } from "./MacroEditor";
import { holdsMacro, hostMacro, loadMacros, onboardMacro, playsMacro, replaceMacro, saveMacros, syncMacros, withMacro, withoutMacro, type HostButtonAction, type Macro, type MacroChange } from "./logitech-macros";

type Layer = "primary" | "g-shift";


/** What each unlocked button does out of the box; G-Shift starts with nothing on them. */
const DEFAULT_ACTION: Record<number, CommandEntry["label"]> = { 3: "Middle click", 4: "Back", 5: "Forward" };

const HOST_BUTTONS = [3, 4];
const hostBit = (button: number): number => 1 << button;
type HostAction = HostButtonAction;
const HOST_KEYS_BY_LETTER = navigator.userAgent.includes("Windows");

function hostCapable(snapshot: ControlSnapshot): boolean {
  const status = snapshot.status;
  return snapshot.traits.logitech
    && status !== null
    && control.hostBunnyHopSupported(status)
    && buttonMapLayoutFor(status.name) !== null;
}

/** Editing a game profile on a mouse that can hand its side buttons to Bridge. */
function inHostMode(snapshot: ControlSnapshot): boolean {
  return snapshot.gameProfileDraft && hostCapable(snapshot);
}

function onHostPageWithBridge(snapshot: ControlSnapshot, bridgeActive: boolean): boolean {
  return bridgeActive && !snapshot.gameProfileDraft && snapshot.editedProfile === "host" && hostCapable(snapshot);
}

function useBridgeRunning(): boolean {
  const [active, setActive] = useState(isBridgeHidActive());
  useEffect(() => subscribeBridgeHidActive(setActive), []);
  return active;
}

/** Keyboard shortcuts and the media keys Bridge can press; macros and mouse commands are not offered. */
function hostSupported(command: CommandEntry): boolean {
  return command.target.kind === "keyboard" || command.target.kind === "consumer";
}

function hostActionFor(command: CommandEntry): HostAction | null {
  const target = command.target;
  if (target.kind === "keyboard") return { key: target.key, modifiers: target.modifiers };
  if (target.kind === "consumer") return { consumer: target.usage };
  return null;
}

function hostText(action: HostAction | undefined, button: number): string {
  if (!action) return DEFAULT_ACTION[button + 1] ?? "-";
  if ("key" in action) return hostKeyText(action, HOST_KEYS_BY_LETTER);
  if ("macro" in action) return action.macro.name || "Macro";
  const media = COMMAND_SECTIONS.flatMap((section) => section.entries)
    .find((entry) => entry.target.kind === "consumer" && entry.target.usage === action.consumer);
  return media?.label ?? `Media 0x${action.consumer.toString(16)}`;
}

function isHostAssigned(command: CommandEntry, action: HostAction | undefined): boolean {
  if (!action) return false;
  if ("key" in action) return isHostKey(command, action, HOST_KEYS_BY_LETTER);
  const wanted = hostActionFor(command);
  return wanted !== null && "consumer" in wanted && "consumer" in action && wanted.consumer === action.consumer;
}

function hasButtonMap(snapshot: ControlSnapshot): boolean {
  const status = snapshot.status;
  return snapshot.traits.logitech
    && status !== null
    && (!snapshot.gameProfileDraft || buttonMapLayoutFor(status.name) !== null)
    && snapshot.profile.entry !== null
    && snapshot.profileFormat?.writable === true;
}

// While a flash runs, the profile is briefly unreadable. The card keeps showing the
// last good state for that mouse instead of vanishing and coming back.
let lastGood: ControlSnapshot | null = null;
let storing: Promise<void> = Promise.resolve();

function stableSnapshot(snapshot: ControlSnapshot): ControlSnapshot | null {
  if (hasButtonMap(snapshot)) {
    lastGood = snapshot;
    return snapshot;
  }
  return snapshot.settingInProgress && lastGood?.status?.name === snapshot.status?.name
    && lastGood?.activeDeviceKey === snapshot.activeDeviceKey && lastGood?.activeDeviceRecordKey === snapshot.activeDeviceRecordKey
    && lastGood?.editedProfile === snapshot.editedProfile ? lastGood : null;
}

/**
 * On the Host profile the mouse runs from software and has no stored profile
 * open, so there is nothing to assign yet. The card then stays, with a way back.
 */
function onHostProfile(snapshot: ControlSnapshot): boolean {
  const status = snapshot.status;
  return snapshot.traits.logitech
    && status !== null
    && (buttonMapLayoutFor(status.name) !== null || (!snapshot.gameProfileDraft && snapshot.profileFormat?.writable === true))
    && snapshot.editedProfile === "host"
    && (snapshot.onboardProfiles?.length ?? 0) > 0;
}

export function buttonMapAvailable(snapshot: ControlSnapshot): boolean {
  return stableSnapshot(snapshot) !== null || onHostProfile(snapshot) || inHostMode(snapshot);
}

function HostProfileNotice({ snapshot }: { snapshot: ControlSnapshot }): ReactNode {
  const __uiLocale = useUiLocale();
  const profiles = snapshot.onboardProfiles ?? [];
  const target = profiles.find((profile) => profile.isCurrent) ?? profiles[0];
  return (
    <div id="logitech-button-map">
      <article className="setting-card superstrike-tuning-card button-map-card button-map-host">
        <div className="setting-heading superstrike-tuning-heading"><div><h2>{displayText(__uiLocale, "Button assignments")}</h2></div></div>
        <p className="setting-description"> {workspaceDevice(snapshot.deviceStatus) ? t(__uiLocale, "ws.hostNotice")
          : displayText(__uiLocale, "You are on the Host profile, which runs from software. Button assignments are stored in the mouse's onboard profiles, so open one to edit them. Bunny hop is set on this profile.")} </p>
        {target ? (
          <button type="button" className="connect-button" onClick={() => control.openOnboardProfile(target.sector)}> {displayText(__uiLocale, "Open")} {control.describeProfileEntry(target).name}
          </button>
        ) : null}
      </article>
    </div>
  );
}

export function ButtonMap({ snapshot: live }: { snapshot: ControlSnapshot }): ReactNode {
  const __uiLocale = useUiLocale();
  const [, redraw] = useState({});
  useEffect(() => watchKeyLegends(() => redraw({})), []);
  const bridgeActive = useBridgeRunning() && !live.previewMode;
  const toggleReady = bridgeActive || live.gameProfileDraft;
  const onHostPage = onHostPageWithBridge(live, bridgeActive);
  const host = inHostMode(live) || onHostPage;
  const snapshot = host ? live : stableSnapshot(live) ?? live;
  const [saved, setSaved] = useState<Record<number, HostAction>>({});
  const savedProfile = useRef<BridgeProfile | null>(null);
  // Until Bridge has answered, an edit would save a profile without the settings it already holds.
  const [loaded, setLoaded] = useState(false);
  const [write, setWrite] = useState<"saving" | "saved" | "failed" | null>(null);
  const session = useRef<AbortSignal | null>(null);
  const writing = useRef(false);
  useEffect(() => {
    if (!onHostPage) return;
    setLoaded(false);
    setSaved({});
    setWrite(null);
    writing.current = false;
    const controller = new AbortController();
    session.current = controller.signal;
    let retry: ReturnType<typeof setTimeout> | undefined;
    // Editing stays off until Bridge answers, so a failed read is tried again rather than left for good.
    const load = (): void => {
      void bridgeDefaultProfile(controller.signal).then((profile) => {
        if (controller.signal.aborted) return;
        savedProfile.current = profile;
        setSaved(profile?.settings.snapshot?.hostButtons ?? {});
        setLoaded(true);
      }).catch(() => {
        if (!controller.signal.aborted) retry = setTimeout(load, 5000);
      });
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [onHostPage, live.status?.name, live.activeDeviceKey, live.activeDeviceRecordKey]);
  const hostReady = !onHostPage || (loaded && write !== "saving");
  const hostButtons: Record<number, HostAction> = live.gameProfileDraft ? live.status?.hostButtons ?? {} : saved;
  // Several buttons change in one update: each would otherwise start from the same saved copy.
  const updateHostButtons = (changes: Array<[number, HostAction | null]>): void => {
    if (live.gameProfileDraft) {
      for (const [bit, action] of changes) control.applyHostButton(bit, action);
      return;
    }
    const name = live.status?.name;
    const signal = session.current;
    if (!name || !loaded || !signal || signal.aborted || writing.current) return;
    const next = { ...saved };
    for (const [bit, action] of changes) {
      if (action) next[bit] = action;
      else delete next[bit];
    }
    writing.current = true;
    setWrite("saving");
    const base = savedProfile.current;
    const profile: BridgeProfile = {
      application: base?.application ?? { name: "Default", executable: "", path: "" },
      device: { id: `Logitech:${name}`, name },
      enabled: base?.enabled ?? true,
      settings: {
        dpi: base?.settings.dpi ?? null,
        pollingRateHz: base?.settings.pollingRateHz ?? null,
        snapshot: { ...(base?.settings.snapshot ?? {}), hostButtons: next },
      },
    };
    void saveBridgeDefaultProfile(profile).then(() => {
      if (signal.aborted) return;
      savedProfile.current = profile;
      setSaved(next);
      setWrite("saved");
    }).catch(() => {
      if (signal.aborted) return;
      setWrite("failed");
      control.pushToast("error", t(__uiLocale, "ws.bridgeFailed"));
    }).finally(() => { if (!signal.aborted) writing.current = false; });
  };
  const setHostButton = (bit: number, action: HostAction | null): void => updateHostButtons([[bit, action]]);
  const [pickedLayer, setLayer] = useState<Layer>("primary");
  const hasShift = (snapshot.profile.entry?.gShiftAssignments.length ?? 0) > 0;
  const layer: Layer = hasShift ? pickedLayer : "primary";
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Record<string, string>>({});
  const [recording, setRecording] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [stored, setStored] = useState<Macro[]>(() => loadMacros());
  const macros = stored.filter((macro) => macro.sync !== "deleted");
  const [editing, setEditing] = useState<Macro | null>(null);

  const setHostButtonRef = useRef(setHostButton);
  setHostButtonRef.current = setHostButton;
  const recordable = selected !== null && !live.settingInProgress && hostReady
    && (host ? HOST_BUTTONS.includes(selected) : !(selected <= 1 && layer === "primary"));
  useEffect(() => {
    if (!recording || !recordable || selected === null) return;
    let alone = 0;
    const apply = (key: number, modifiers: number): void => {
      if (host) {
        setHostButtonRef.current(hostBit(selected), { key, modifiers, position: true });
      } else {
        void control.applyLogitechButtonAssignment(layer, selected, { kind: "keyboard", key, modifiers });
        setPending((previous) => ({ ...previous, [`${layer}-${selected}`]: shortcutText(key, modifiers) }));
      }
      setRecording(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault();
      if (event.code === "Escape" && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        setRecording(false);
        return;
      }
      const binding = bindingFromKeyEvent(event);
      if (!binding || binding.kind !== "keyboard") {
        alone = 0;
        return;
      }
      if (binding.key === 0) {
        alone |= binding.modifiers;
        return;
      }
      alone = 0;
      apply(binding.key, binding.modifiers);
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (!alone || !isModifierCode(event.code)) return;
      event.preventDefault();
      const modifiers = alone;
      alone = 0;
      if (!host) apply(0, modifiers);
    };
    const onBlur = (): void => {
      alone = 0;
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [recording, recordable, selected, layer, host]);

  const status = snapshot.status;
  const entry = snapshot.profile.entry;
  const layout = status ? buttonMapLayoutFor(status.name) : null;
  const activeMouse = snapshot.devices.find((device) => device.selected && device.kind === "mouse");
  const engravedButtonNumber = (slot: number): number => engravedButtonNumberForProfileSlot(
    slot,
    activeMouse?.vendorId,
    activeMouse?.productId,
    snapshot.profileDeviceName ?? status?.name,
  );

  const updateMacrosRef = useRef<(changes: MacroChange[]) => void>(() => undefined);
  const syncWithBridge = (): Promise<void> => {
    const refresh = (): void => setStored(loadMacros());
    return syncMacros((changes) => {
      refresh();
      if (changes.length) updateMacrosRef.current(changes);
    }).finally(refresh);
  };
  const syncing = bridgeActive && status !== null && (host || (entry !== null && live.onboardMacros));
  useEffect(() => {
    if (!syncing) return;
    const sync = (): void => void syncWithBridge().catch(() => undefined);
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, [syncing]);

  if (!status || !(entry || (host && layout))) return onHostProfile(live) ? <HostProfileNotice snapshot={live} /> : null;

  const assignments = entry ? (layer === "primary" ? entry.buttonAssignments : entry.gShiftAssignments) : [];
  const picture = layout ? null : pictureFor(snapshot.deviceArtwork);
  const spots = layout?.spots ?? listSpots(
    assignments.map((assignment) => assignment.button),
    (button) => (button === 0 ? "Primary click" : button === 1 ? "Secondary click"
      : picture?.points[button] && DEFAULT_ACTION[engravedButtonNumber(button)] ? DEFAULT_ACTION[engravedButtonNumber(button)]
        : tp(__uiLocale, "lgm.button", { n: engravedButtonNumber(button) })),
  );
  const displaySpots = layout ? spots : [...spots].sort((a, b) => engravedButtonNumber(a.button) - engravedButtonNumber(b.button));
  const marked = layout?.spots ?? pictureSpots(displaySpots, picture);
  const listed = displaySpots.filter((spot) => !marked.some((item) => item.button === spot.button));
  const artwork = snapshot.deviceArtwork && !snapshot.deviceArtwork.endsWith(UNKNOWN_DEVICE_FILENAME) ? snapshot.deviceArtwork : null;
  const assignmentFor = (button: number) => assignments.find((assignment) => assignment.button === button);
  const isLocked = (spot: ButtonSpot): boolean => (host ? !HOST_BUTTONS.includes(spot.button) : spot.locked && layer === "primary");
  const textFor = (spot: ButtonSpot): string => {
    if (onHostPage && !loaded && HOST_BUTTONS.includes(spot.button)) return t(__uiLocale, "diag.unknown");
    if (host) return hostText(hostButtons[hostBit(spot.button)], spot.button);
    const staged = snapshot.stagedProfileButtonAssignments.find((item) => item.layer === layer && item.button === spot.button);
    if (staged) return staged.macro?.name ?? pending[`${layer}-${spot.button}`] ?? "Pending";
    const assignment = assignmentFor(spot.button);
    return assignment ? describeAssignment(assignment.action, assignment.raw) : "-";
  };

  const selectedSpot = spots.find((spot) => spot.button === selected) ?? null;
  const canAssign = selectedSpot !== null && !isLocked(selectedSpot) && !live.settingInProgress && hostReady;
  const current = selected !== null ? assignmentFor(selected) : undefined;
  const hostCurrent = host && selected !== null ? hostButtons[hostBit(selected)] : undefined;

  const assign = (command: CommandEntry): void => {
    if (!canAssign || selected === null) return;
    if (host) {
      const action = hostActionFor(command);
      if (action) setHostButton(hostBit(selected), action);
      return;
    }
    const binding = command.target.kind === "action" ? command.target.action : command.target;
    void control.applyLogitechButtonAssignment(layer, selected, binding);
    setPending((previous) => ({ ...previous, [`${layer}-${selected}`]: command.label }));
  };

  const macroError = (error: unknown): string => {
    const message = error instanceof Error ? error.message : String(error);
    return message.startsWith("lgm.") ? t(__uiLocale, message as I18nKey) : displayText(__uiLocale, message);
  };

  const stageMacro = async (macro: Macro, spot: { layer: Layer; button: number }): Promise<void> => {
    try {
      if (macro.mode === "toggle") {
        if (!bridgeActive) throw new Error("lgm.toggleNeedsBridge");
        if (!macro.steps.length) throw new Error("lgm.errEmpty");
        await control.applyLogitechToggle(spot.layer, spot.button, macro);
      } else {
        const { kind, steps, release } = onboardMacro(macro);
        await control.applyLogitechKeyboardSequence(spot.layer, spot.button, steps, { kind, release }, macro);
      }
    } catch (error) {
      control.pushToast("error", macroError(error));
    }
  };

  const assignMacro = (macro: Macro): void => {
    if (!canAssign || selected === null) return;
    if (host) setHostButton(hostBit(selected), hostMacro(macro));
    else void stageMacro(macro, { layer, button: selected });
  };

  const updateMacros = (changes: MacroChange[]): void => {
    for (const [old, macro] of changes) {
      for (const staged of live.stagedProfileButtonAssignments) {
        if (staged.macro?.id === old.id) void stageMacro(macro, staged);
      }
      if (!live.gameProfileDraft) continue;
      for (const [bit, action] of Object.entries(hostButtons)) {
        if ("macro" in action && holdsMacro(action.macro, old)) setHostButton(Number(bit), hostMacro(macro));
      }
    }
    const edited = changes.filter(([old, macro]) => !playsMacro({ ...hostMacro(old).macro, id: macro.id }, macro));
    if (!host && edited.some(([old, macro]) => !(bridgeActive && old.mode === "toggle" && macro.mode === "toggle"))) {
      control.pushToast("info", t(__uiLocale, "lgm.putOnAgain"));
    }
    if (!bridgeActive) return;
    const replaceIn = (store: Parameters<typeof replaceMacro>[0]): void => {
      for (const [old, macro] of changes) replaceMacro(store, old, macro);
    };
    storing = storing.then(async () => {
      try {
        const profile = await updateBridgeDefaultSnapshot(status.name, replaceIn);
        savedProfile.current = profile;
        setSaved(profile?.settings.snapshot?.hostButtons ?? {});
        const games = await bridgeProfiles();
        const before = JSON.stringify(games);
        for (const { settings } of games) if (settings.snapshot) replaceIn(settings.snapshot);
        if (JSON.stringify(games) !== before) await saveBridgeProfiles(games);
      } catch {
        control.pushToast("error", t(__uiLocale, "lgm.saveFailed"));
      }
    });
  };
  updateMacrosRef.current = updateMacros;
  const keepMacros = (next: Macro[], id: string): void => {
    setStored(next);
    saveMacros(next);
    if (!bridgeActive) return;
    syncWithBridge().catch(() => {
      if (loadMacros().some((macro) => macro.id === id && macro.sync !== "shared")) control.pushToast("error", t(__uiLocale, "lgm.saveFailed"));
    });
  };
  const saveMacro = (macro: Macro): void => {
    const list = loadMacros();
    const old = list.find((item) => item.id === macro.id);
    keepMacros(withMacro(list, macro), macro.id);
    setEditing(null);
    if (old) updateMacros([[old, macro]]);
  };
  const newMacro = (): void => setEditing({
    id: crypto.randomUUID(),
    name: tp(__uiLocale, "lgm.defaultName", { n: macros.length + 1 }),
    mode: "once",
    steps: [],
    hold: [],
    release: [],
  });
  const shownMacros = macros.filter((macro) => matchesCommandQuery(__uiLocale, query, macro.name));

  const defaultFor = (button: number): LogitechButtonAction | undefined => (layer === "primary" ? DEFAULT_ACTION[engravedButtonNumber(button)] : "Disabled") as LogitechButtonAction | undefined;
  const reset = async (buttons: number[]): Promise<void> => {
    if (host) {
      updateHostButtons(buttons.map((button): [number, null] => [hostBit(button), null]));
      return;
    }
    for (const button of buttons) {
      const action = defaultFor(button);
      if (!action) continue;
      await control.applyLogitechButtonAssignment(layer, button, action);
      setPending((previous) => ({ ...previous, [`${layer}-${button}`]: action }));
    }
  };
  const unlocked = spots.filter((spot) => !isLocked(spot)).map((spot) => spot.button);

  const hints = layer === "primary" ? conflictHints(spots.map((spot) => ({ label: spot.label, text: textFor(spot) }))) : [];

  const sections = COMMAND_SECTIONS
    .map((section) => ({
      ...section,
      entries: section.entries.map((entry) => (host && HOST_KEYS_BY_LETTER ? entry : commandForLayout(entry))).filter((command) => (!host || hostSupported(command))
        && matchesCommandQuery(__uiLocale, query, command.label, command.hint)),
    }))
    .filter((section) => section.entries.length > 0);

  const help = selectedSpot === null
    ? "Pick a button on the mouse, then a command."
    : isLocked(selectedSpot)
      ? host
        ? `Only the two side buttons can be changed ${onHostPage ? "on the Host profile" : "in a game profile"}.`
        : "Primary and secondary click are locked so you cannot lose control of the mouse."
      : `Pick a command for ${selectedSpot.label}.`;

  return (
    <div id="logitech-button-map">
      <article className="setting-card superstrike-tuning-card button-map-card">
        <div className="setting-heading superstrike-tuning-heading button-map-heading">
          <div><h2>{displayText(__uiLocale, "Button assignments")}</h2></div>
          {host || !layout ? null : <button type="button" className="om-btn button-map-share" onClick={() => setSharing(true)}>{displayText(__uiLocale, "Share setup")}</button>}
        </div>
        {host || !layout ? null : <SetupCodeDialog open={sharing} snapshot={snapshot} onClose={() => setSharing(false)} />}
        <MacroEditor macro={editing} toggleReady={toggleReady} onSave={saveMacro} onClose={() => setEditing(null)} />
        <div className="button-map-body">
          <aside className="button-map-commands" aria-label={displayText(__uiLocale, "Commands")}>
            <input
              type="search"
              className="button-map-search"
              placeholder={displayText(__uiLocale, "Search commands")}
              aria-label={displayText(__uiLocale, "Search commands")}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
            <button
              type="button"
              className="button-map-record"
              aria-pressed={recording}
              disabled={!canAssign}
              onClick={() => setRecording((on) => !on)}
            >
              {displayText(__uiLocale, recording ? "Press a key or shortcut... (Esc cancels)" : "Record a key or shortcut")}
            </button>
            {layout ? <div className="button-map-reset">
              <button type="button" disabled={!canAssign} onClick={() => void reset([selected as number])}>{displayText(__uiLocale, "Reset button")}</button>
              <button type="button" disabled={live.settingInProgress || !hostReady} onClick={() => void reset(unlocked)}>{displayText(__uiLocale, "Reset all")}</button>
            </div> : null}
            <small className="button-map-help" role="status">{displayText(__uiLocale, help)}</small>
            {onHostPage ? (
              <small className="button-map-help" role="status">
                {t(__uiLocale, !loaded ? "ws.bridgeLoading" : write === "saving" ? "pend.applying" : write === "failed"
                  ? "ws.bridgeFailed" : write === "saved" ? "ws.bridgeSaved" : "ws.bridgeHint")}
              </small>
            ) : null}
            <div className="button-map-list">
            {host || live.onboardMacros ? <section className="button-map-section button-map-macros">
              <h3>{t(__uiLocale, "lgm.title")}</h3>
              {shownMacros.map((macro) => (
                <div key={macro.id} className="button-map-macro">
                  <button
                    type="button"
                    className="button-map-command"
                    aria-pressed={hostCurrent !== undefined && "macro" in hostCurrent && playsMacro(hostCurrent.macro, macro)}
                    disabled={!canAssign || (macro.mode === "toggle" && !toggleReady)}
                    title={macro.mode === "toggle" && !toggleReady ? t(__uiLocale, "lgm.toggleNeedsBridge") : undefined}
                    onClick={() => assignMacro(macro)}
                  >
                    <span>{macro.name}</span>
                    <small>{t(__uiLocale, MODE_KEYS[macro.mode][0])}</small>
                  </button>
                  <button type="button" className="om-icon-btn" aria-label={t(__uiLocale, "lgm.edit")} onClick={() => setEditing(macro)}>✎</button>
                  <button type="button" className="om-icon-btn" aria-label={t(__uiLocale, "lgm.delete")} onClick={() => keepMacros(withoutMacro(loadMacros(), macro.id), macro.id)}>×</button>
                </div>
              ))}
              {macros.length ? null : <small className="button-map-help">{t(__uiLocale, "lgm.none")}</small>}
              <button type="button" className="button-map-record" onClick={newMacro}>{t(__uiLocale, "lgm.new")}</button>
            </section> : null}
            {sections.map((section) => (
              <section key={section.id} className="button-map-section">
                <h3>{displayText(__uiLocale, section.title)}</h3>
                {section.entries.map((command) => (
                  <button
                    key={command.id}
                    type="button"
                    className="button-map-command"
                    aria-pressed={host ? isHostAssigned(command, hostCurrent) : current ? isAssigned(command, current.action, current.raw) : false}
                    disabled={!canAssign}
                    onClick={() => assign(command)}
                  >
                    <span>{displayText(__uiLocale, command.label)}</span>
                    {command.hint ? <small>{displayText(__uiLocale, command.hint)}</small> : null}
                  </button>
                ))}
              </section>
            ))}
            {sections.length === 0 ? <small className="button-map-help">{displayText(__uiLocale, "No command matches.")}</small> : null}
            </div>
          </aside>
          <div className="button-map-stage">
            {layout || artwork || marked.length ? <div className={`button-map-canvas${layout ? "" : " is-inset"}`} style={{ "--aspect": layout?.aspect ?? picture?.aspect ?? 1 } as CSSProperties}>
              {artwork ? <img className="button-map-art" src={artwork} alt={status.name} onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
              {marked.map((spot) => (
                <div
                  key={spot.button}
                  className={`button-map-spot is-${spot.side}${selected === spot.button ? " is-selected" : ""}${isLocked(spot) ? " is-locked" : ""}`}
                  style={{ "--sx": spot.x, "--sy": spot.y } as CSSProperties}
                >
                  <span className="button-map-line" aria-hidden="true" />
                  <button
                    type="button"
                    className="button-map-dot"
                    aria-label={displayText(__uiLocale, `Select ${spot.label}`)}
                    aria-pressed={selected === spot.button}
                    onClick={() => setSelected(spot.button)}
                  >{engravedButtonNumber(spot.button)}</button>
                  <button type="button" className="button-map-label" aria-pressed={selected === spot.button}
                    data-button-number={engravedButtonNumber(spot.button)} onClick={() => setSelected(spot.button)}>
                    <strong>{displayText(__uiLocale, spot.label)}</strong>
                    <span>{displayText(__uiLocale, textFor(spot))}</span>
                  </button>
                </div>
              ))}
            </div> : null}
            {listed.length === 0 ? null : (
              <div className="button-map-grid">
                {listed.map((spot) => (
                  <button key={spot.button} type="button" className="button-map-label" aria-pressed={selected === spot.button} data-button-number={engravedButtonNumber(spot.button)} onClick={() => setSelected(spot.button)}>
                    <strong>{displayText(__uiLocale, spot.label)}</strong>
                    <span>{displayText(__uiLocale, textFor(spot))}</span>
                  </button>
                ))}
              </div>
            )}
            {hints.length ? <ul className="button-map-hints" role="status">{hints.map((hint) => <li key={hint}>{displayText(__uiLocale, hint)}</li>)}</ul> : null}
            {host || !hasShift ? null : (
              <div className="button-map-layers" role="tablist" aria-label={displayText(__uiLocale, "Button layer")}>
                <button type="button" role="tab" aria-selected={layer === "primary"} onClick={() => setLayer("primary")}>{displayText(__uiLocale, "Standard")}</button>
                <button type="button" role="tab" aria-selected={layer === "g-shift"} onClick={() => setLayer("g-shift")}>{"G-Shift"}</button>
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}
