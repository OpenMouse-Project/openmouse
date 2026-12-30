// Bridge can push a saved profile's DPI/polling rate over native HID only
// for brands it has a driver for (currently Pulsar, plus whatever the
// bundled Node helper covers — see OpenMouse-Bridge's drivers/mod.rs). For
// every other brand it deliberately does nothing but fire an OS notification
// telling the user to "open OpenMouse to apply it to this mouse" (see
// service.rs's Ok(false) branch) — this control panel, with a live WebHID
// connection, has a driver for every supported brand. This hook is that
// fallback, and the only place a profile's full settings snapshot is ever
// applied: while a tab is open and Bridge is connected, it watches Bridge's
// own idea of the active profile and, when the profile targets the device
// currently open in this tab, writes it the same way any manual control
// would.
//
// There is no separate "default profile" concept here: Bridge has one
// (`/v1/default-profile`), but nothing writes to it, and the product intent
// is simpler — when the matched game closes and Bridge's activeProfile goes
// back to null, this restores whatever the mouse was actually using right
// before the profile was applied, captured field by field the moment it was.
import { useEffect, useRef } from "react";
import * as control from "../../device/controller";
import { savedDeviceIds, savedNameFits, sharesReceiverName, UNIDENTIFIED_SHARK } from "../../device/old-device-names";
import { bridgeProfiles, type BridgeProfile, type BridgeStatus } from "./bridge";
import { subscribeBridgeStatus } from "./bridge-status-store";
import {
  mergeSnapshots,
  pickSnapshot,
  sanitizeSnapshot,
  type GameProfileSnapshot,
} from "../../device/game-profile-snapshot";
import { t } from "../../i18n/index";
import type { ControlSnapshot } from "../../device/types";

export function profileTarget(profile: BridgeProfile): GameProfileSnapshot {
  const target: GameProfileSnapshot = { ...sanitizeSnapshot(profile.settings.snapshot) };
  if (profile.settings.dpi != null && target.dpi === undefined) target.dpi = profile.settings.dpi;
  if (profile.settings.pollingRateHz != null && target.pollingRateHz === undefined) {
    target.pollingRateHz = profile.settings.pollingRateHz;
  }
  return target;
}

function readValues({ dpi, pollingRateHz, ...rest }: GameProfileSnapshot): GameProfileSnapshot {
  return { ...rest, ...(dpi ? { dpi } : {}), ...(pollingRateHz ? { pollingRateHz } : {}) };
}

function signature(profile: BridgeProfile, name: string): string {
  return `${name}|${profile.application.name}|${profile.device.name}|${JSON.stringify(profile.settings)}`;
}

function sameApplication(left: BridgeProfile["application"], right: BridgeProfile["application"]): boolean {
  return left.localId || right.localId ? left.localId === right.localId : left.name.toLowerCase() === right.name.toLowerCase();
}

async function ownProfile(active: BridgeProfile, names: readonly string[]): Promise<BridgeProfile | null> {
  const saved = (await bridgeProfiles()).filter((entry) => sameApplication(entry.application, active.application));
  const stored = saved.map((entry) => entry.device.name);
  const [shown] = names.flatMap((name) => savedDeviceIds(stored, name));
  const own = saved.find((entry) => entry.device.name === shown);
  if (!own) return names.some((name) => savedNameFits(active.device.name, name)) ? active : null;
  const waitsForFocus = own.application.activation === "focused" && active.application.activation !== "focused";
  return own.enabled === false || waitsForFocus ? null : own;
}

function attackSharkValuesPending(status: ControlSnapshot["deviceStatus"]): boolean {
  if (status?.ui?.family !== "attackshark") return false;
  const { valuesVerified, x11ConfigurationAvailable } = status.ui;
  return valuesVerified === false || (status.connectionType === "Wireless" && x11ConfigurationAvailable === true && !status.dpi);
}

export function useBridgeProfileApplier(snapshot: ControlSnapshot): void {
  const deviceStatusRef = useRef({
    owner: control.getGameProfileOwner(),
    status: snapshot.deviceStatus,
    rawName: snapshot.profileDeviceName ?? snapshot.deviceStatus?.name ?? null,
    draftOpen: snapshot.gameProfileDraft === true,
  });
  deviceStatusRef.current = {
    owner: control.getGameProfileOwner(),
    status: snapshot.deviceStatus,
    rawName: snapshot.profileDeviceName ?? snapshot.deviceStatus?.name ?? null,
    draftOpen: snapshot.gameProfileDraft === true,
  };
  const localeRef = useRef(snapshot.preferences.locale);
  localeRef.current = snapshot.preferences.locale;
  const appliedSignature = useRef<string | null>(null);
  // What the mouse had, before any profile, for every field a profile has
  // changed since. Grows as profiles switch; written back when none is active.
  const priorSettings = useRef<GameProfileSnapshot | null>(null);
  const writing = useRef<object | null>(null);
  const ownerRef = useRef(control.getGameProfileOwner());
  const currentOwner = control.getGameProfileOwner();
  if (ownerRef.current !== currentOwner) {
    ownerRef.current = currentOwner;
    priorSettings.current = null;
    appliedSignature.current = null;
    writing.current = null;
  }
  const lastBridge = useRef<BridgeStatus | null | undefined>(undefined);
  const handleRef = useRef<(bridge: BridgeStatus | null) => void>(() => {});
  const disposedRef = useRef(false);
  const restoreWasPending = useRef(false);
  const restoring = useRef(false);
  const valuesWerePending = useRef(false);
  if (control.hasGameProfileApplyToRestore()) restoreWasPending.current = true;
  if (attackSharkValuesPending(snapshot.deviceStatus)) valuesWerePending.current = true;

  useEffect(() => {
    disposedRef.current = false;
    let latest: BridgeStatus | null = null;
    const unsubscribe = subscribeBridgeStatus((bridge) => {
      latest = bridge;
      lastBridge.current = bridge;
      follow(bridge);
    });

    function follow(bridge: BridgeStatus | null): void {
      const owner = control.getGameProfileOwner();
      if (ownerRef.current !== owner) {
        ownerRef.current = owner;
        priorSettings.current = null;
        appliedSignature.current = null;
        writing.current = null;
      }
      if (!owner || writing.current) return;
      // Apply now restore still owns the mouse. Taking over now would capture
      // the temporary profile values as the settings to give back after the game.
      if (control.hasGameProfileApplyToRestore()) {
        restoreWasPending.current = true;
        // A closed Games page no longer restores on unmount. Finish that restore
        // here, and never start a second one while the first is still running.
        if (!deviceStatusRef.current.draftOpen && !restoring.current) {
          restoring.current = true;
          void control.restoreGameProfileApply().catch(() => {}).finally(() => {
            restoring.current = false;
            if (!disposedRef.current && lastBridge.current !== undefined && !control.hasGameProfileApplyToRestore()) {
              handleRef.current(lastBridge.current);
            }
          });
        }
        return;
      }
      if (deviceStatusRef.current.owner !== owner) return;
      // Sleeping Attack Shark mice publish placeholder DPI and polling values.
      if (attackSharkValuesPending(deviceStatusRef.current.status)) return;
      const active = bridge?.activeProfile ?? null;
      const names = shownNames();
      if (!active || names.includes(active.device.name) || !names.some((name) => sharesReceiverName(active.device.name, name))) {
        apply(active && names.includes(active.device.name) ? active : null, owner);
        return;
      }
      const lookup = {};
      writing.current = lookup;
      const asked = JSON.stringify([active, names]);
      void ownProfile(active, names).catch(() => undefined).then((profile) => {
        if (writing.current !== lookup) return;
        writing.current = null;
        if (disposedRef.current || !control.isGameProfileOwner(owner) || deviceStatusRef.current.owner !== owner) return;
        if (control.hasGameProfileApplyToRestore() || attackSharkValuesPending(deviceStatusRef.current.status)) return;
        if (JSON.stringify([latest?.activeProfile ?? null, shownNames()]) !== asked) follow(latest);
        else if (profile !== undefined) apply(profile, owner);
      });
    }

    function shownNames(): string[] {
      const { status, rawName } = deviceStatusRef.current;
      return status ? [status.name, rawName ?? status.name] : [];
    }

    function apply(profile: BridgeProfile | null, owner: NonNullable<ReturnType<typeof control.getGameProfileOwner>>): void {
      const operation = {};
      const current = () => !disposedRef.current && ownerRef.current === owner && control.isGameProfileOwner(owner);
      const status = deviceStatusRef.current.status;
      if (!profile || !status) {
        // Nothing (recognized) is active for this mouse right now. If we were
        // the one who applied a profile, put back what was there before it.
        const prior = priorSettings.current;
        if (!prior) return;
        writing.current = operation;
        void control.flashGameProfileSnapshot(readValues(prior), owner, null).then((result) => {
          if (!current() || (result !== "written" && result !== "unchanged")) return;
          appliedSignature.current = null;
          priorSettings.current = null;
          if (result === "written") control.pushToast("info", t(localeRef.current, "bridge.profileRestored"));
        }).catch(() => {}).finally(() => {
          if (writing.current === operation) writing.current = null;
        });
        return;
      }

      if (status.name === UNIDENTIFIED_SHARK && status.ui?.x11ConfigurationAvailable) return;

      const sig = signature(profile, status.name);
      if (sig === appliedSignature.current) return;

      const target = profileTarget(profile);
      // Capture only fields not already held: when one game's profile gives way
      // to another's, the originals from before the first one still win.
      const prior = mergeSnapshots(pickSnapshot(status, target), priorSettings.current ?? {});
      // Fields the previous profile changed but this one doesn't go back to
      // their originals, so the new game starts from the user's own settings.
      const toWrite = mergeSnapshots(readValues(priorSettings.current ?? {}), target);

      writing.current = operation;
      void control.flashGameProfileSnapshot(toWrite, owner, target).then((result) => {
        if (!current() || result === "busy" || result === "stale" || result === "rejected") return;
        priorSettings.current = result === "written" || result === "partial" ? prior : readValues(prior);
        if (result !== "written" && result !== "unchanged") {
          appliedSignature.current = null;
          return;
        }
        appliedSignature.current = sig;
        if (result === "written") {
          control.pushToast("info", t(localeRef.current, "bridge.profileAppliedHere"), profile.application.name);
        }
      }).catch(() => {}).finally(() => {
        if (writing.current === operation) writing.current = null;
      });
    }

    handleRef.current = follow;
    return () => { disposedRef.current = true; unsubscribe(); };
  }, []);

  useEffect(() => {
    const pending = control.hasGameProfileApplyToRestore();
    const restoreFinished = restoreWasPending.current && !pending;
    restoreWasPending.current = pending;
    const valuesPendingNow = attackSharkValuesPending(snapshot.deviceStatus);
    const valuesReady = valuesWerePending.current && !valuesPendingNow;
    valuesWerePending.current = valuesPendingNow;
    // Retry after Apply now restore finishes, or after a sleeping Attack Shark
    // reports verified values. Snapshot updates from a failed flash wait for
    // the next Bridge poll.
    if ((!restoreFinished && !valuesReady) || lastBridge.current === undefined) return;
    handleRef.current(lastBridge.current);
  }, [snapshot]);
}
