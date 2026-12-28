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
import type { BridgeProfile, BridgeStatus } from "./bridge";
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

function signature(profile: BridgeProfile): string {
  return `${profile.application.name}|${profile.device.name}|${JSON.stringify(profile.settings)}`;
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
  const valuesPending = snapshot.deviceStatus?.ui?.family === "attackshark"
    && snapshot.deviceStatus.ui.valuesVerified === false;
  if (valuesPending) valuesWerePending.current = true;

  useEffect(() => {
    disposedRef.current = false;
    const handle = (bridge: BridgeStatus | null) => {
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
      const operation = {};
      const current = () => !disposedRef.current && ownerRef.current === owner && control.isGameProfileOwner(owner);
      if (deviceStatusRef.current.owner !== owner) return;
      const status = deviceStatusRef.current.status;
      const rawName = deviceStatusRef.current.rawName;
      // Sleeping Attack Shark mice publish placeholder DPI and polling values.
      if (status?.ui?.family === "attackshark" && status.ui.valuesVerified === false) return;
      const profile = bridge?.activeProfile ?? null;

      if (!profile || !status || (profile.device.name !== status.name && profile.device.name !== rawName)) {
        // Nothing (recognized) is active for this mouse right now. If we were
        // the one who applied a profile, put back what was there before it.
        const prior = priorSettings.current;
        if (!prior) return;
        writing.current = operation;
        void control.flashGameProfileSnapshot(prior, owner).then((result) => {
          if (!current() || (result !== "written" && result !== "unchanged")) return;
          appliedSignature.current = null;
          priorSettings.current = null;
          if (result === "written") control.pushToast("info", t(localeRef.current, "bridge.profileRestored"));
        }).catch(() => {}).finally(() => {
          if (writing.current === operation) writing.current = null;
        });
        return;
      }

      const sig = signature(profile);
      if (sig === appliedSignature.current) return;

      const target = profileTarget(profile);
      // Capture only fields not already held: when one game's profile gives way
      // to another's, the originals from before the first one still win.
      const prior = mergeSnapshots(pickSnapshot(status, target), priorSettings.current ?? {});
      // Fields the previous profile changed but this one doesn't go back to
      // their originals, so the new game starts from the user's own settings.
      const toWrite = mergeSnapshots(priorSettings.current ?? {}, target);

      writing.current = operation;
      void control.flashGameProfileSnapshot(toWrite, owner).then((result) => {
        if (!current() || result === "busy" || result === "stale") return;
        priorSettings.current = prior;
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
    };
    handleRef.current = handle;
    const unsubscribe = subscribeBridgeStatus((bridge) => {
      lastBridge.current = bridge;
      handle(bridge);
    });
    return () => { disposedRef.current = true; unsubscribe(); };
  }, []);

  useEffect(() => {
    const pending = control.hasGameProfileApplyToRestore();
    const restoreFinished = restoreWasPending.current && !pending;
    restoreWasPending.current = pending;
    const valuesPendingNow = snapshot.deviceStatus?.ui?.family === "attackshark"
      && snapshot.deviceStatus.ui.valuesVerified === false;
    const valuesReady = valuesWerePending.current && !valuesPendingNow;
    valuesWerePending.current = valuesPendingNow;
    // Retry after Apply now restore finishes, or after a sleeping Attack Shark
    // reports verified values. Snapshot updates from a failed flash wait for
    // the next Bridge poll.
    if ((!restoreFinished && !valuesReady) || lastBridge.current === undefined) return;
    handleRef.current(lastBridge.current);
  }, [snapshot]);
}
