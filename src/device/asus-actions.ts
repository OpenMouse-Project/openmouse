import type { AsusButtonAction, AsusButtonName, MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import type { AsusCommand } from "./asus-workspace.ts";
import type { AsusProfileOpsClient } from "./asus-profile-ops.ts";
import type { SupportedClient } from "./device-clients.ts";
import type { I18nKey } from "../i18n/index";
import type { ToastKind } from "./types.ts";

/**
 * The five Gear Link actions, moved out of `controller.ts` unchanged. Nothing
 * here owns state: every piece of controller state an action touches arrives
 * through `AsusDeps`, which the controller builds per call. The dependency
 * table in `asus-workspace.ts` lists what and why.
 *
 * The bodies are the ones that lived at `controller.ts` 7631-7860. Frames,
 * guards, await order, toast wording and status keys must stay identical: the
 * HID parity fixtures depend on it.
 */

/** Everything the actions need from the controller; none of it is cached here. */
export interface AsusDeps {
  /** The connected client, or null when nothing is active. */
  active: SupportedClient | null;
  /** Busy flag; read on entry, written around the write. */
  settingInProgress: boolean;
  setSettingInProgress(value: boolean): void;
  setLastRenderedStatusKey(value: string | null): void;
  /** Controller `readStatus = text`, without the emit that follows it. */
  writeReadStatus(text: string): void;
  /** Controller `setReadStatus`: assign the text and emit once. */
  setReadStatus(text: string): void;
  emit(): void;
  pushToast(kind: ToastKind, title: string, detail?: string): void;
  st(key: I18nKey, vars?: Record<string, string | number>): string;
  hasPendingChanges(): boolean;
  /** Presence of a game-profile draft; the actions only test it. */
  gameProfileDraft: boolean;
  refreshStatus(): Promise<MouseStatus | null>;
  bumpDeviceRecordsRevision(): void;
  activeDeviceKey(): string | null;
  activeDeviceRecordKey(): string | null;
  copyAsusProfile: typeof import("./asus-profile-ops.ts").copyAsusProfile;
  resetActiveAsusProfile: typeof import("./asus-profile-ops.ts").resetActiveAsusProfile;
  factoryResetAsusProfiles: typeof import("./asus-profile-ops.ts").factoryResetAsusProfiles;
}

export type AsusButtonClient = {
  setButtonBinding(button: AsusButtonName, action: AsusButtonAction): Promise<AsusButtonAction>;
  resetButtonBindings(): Promise<void>;
};

export function asusButtonClient(active: SupportedClient | null): AsusButtonClient | null {
  const client = active as unknown as Partial<AsusButtonClient> | null;
  return typeof client?.setButtonBinding === "function" && typeof client.resetButtonBindings === "function"
    ? client as AsusButtonClient
    : null;
}

export function asusProfileOpsClient(active: SupportedClient | null): AsusProfileOpsClient | null {
  const client = active as unknown as Partial<AsusProfileOpsClient> | null;
  return typeof client?.factoryReset === "function"
    && typeof client.setProfile === "function"
    && typeof client.setDpiStageValue === "function"
    && typeof client.setLighting === "function"
    && typeof client.resetButtonBindings === "function"
    ? client as AsusProfileOpsClient
    : null;
}

/**
 * Gear Link writes a button assignment the moment it is chosen and follows it
 * with `50 03`, so this bypasses the pending bar. The mapping is write-only:
 * success means the mouse acknowledged the frame, not that a value was read
 * back, so the card keeps the last write locally.
 */
export async function applyAsusButtonBinding(deps: AsusDeps, button: AsusButtonName, action: AsusButtonAction): Promise<boolean> {
  const client = asusButtonClient(deps.active);
  if (!client) {
    deps.setReadStatus(deps.st("asus.notSupported"));
    deps.emit();
    return false;
  }
  if (deps.settingInProgress) {
    deps.setReadStatus(deps.st("ctl.waitFlash"));
    deps.emit();
    return false;
  }

  deps.setSettingInProgress(true);
  deps.setLastRenderedStatusKey(null);
  deps.emit();
  try {
    await client.setButtonBinding(button, action);
    deps.setReadStatus(deps.st("asus.saved"));
    return true;
  } catch (error) {
    deps.pushToast("error", deps.st("asus.saveFailed"), error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    deps.setSettingInProgress(false);
    deps.setLastRenderedStatusKey(null);
    deps.emit();
  }
}

/** Restores all seven buttons, including the locked left click, then saves once. */
export async function resetAsusButtonBindings(deps: AsusDeps): Promise<boolean> {
  const client = asusButtonClient(deps.active);
  if (!client) {
    deps.setReadStatus(deps.st("asus.notSupported"));
    deps.emit();
    return false;
  }
  if (deps.settingInProgress) {
    deps.setReadStatus(deps.st("ctl.waitFlash"));
    deps.emit();
    return false;
  }

  deps.setSettingInProgress(true);
  deps.setLastRenderedStatusKey(null);
  deps.emit();
  try {
    await client.resetButtonBindings();
    deps.setReadStatus(deps.st("asus.saved"));
    return true;
  } catch (error) {
    deps.pushToast("error", deps.st("asus.saveFailed"), error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    deps.setSettingInProgress(false);
    deps.setLastRenderedStatusKey(null);
    deps.emit();
  }
}

function profileOperationGuard(deps: AsusDeps, client: AsusProfileOpsClient | null): client is AsusProfileOpsClient {
  if (!client) {
    deps.setReadStatus(deps.st("asus.notSupported"));
    deps.emit();
    return false;
  }
  if (deps.settingInProgress) {
    deps.setReadStatus(deps.st("ctl.waitFlash"));
    deps.emit();
    return false;
  }
  if (deps.hasPendingChanges()) {
    deps.setReadStatus(deps.st("prof.ops.pendingBlock"));
    deps.emit();
    return false;
  }
  if (deps.gameProfileDraft) {
    deps.setReadStatus(deps.st("prof.ops.pendingBlock"));
    deps.emit();
    return false;
  }
  return true;
}

function beginProfileOperation(deps: AsusDeps): void {
  deps.setSettingInProgress(true);
  deps.setLastRenderedStatusKey(null);
  deps.writeReadStatus(deps.st("prof.ops.working"));
  deps.emit();
}

function finishProfileOperation(deps: AsusDeps): void {
  deps.setSettingInProgress(false);
  deps.setLastRenderedStatusKey(null);
  deps.emit();
  void deps.refreshStatus();
}

export async function copyAsusProfileTo(deps: AsusDeps, target: number): Promise<boolean> {
  const client = asusProfileOpsClient(deps.active);
  if (!profileOperationGuard(deps, client)) return false;

  beginProfileOperation(deps);
  try {
    const result = await deps.copyAsusProfile({
      client,
      deviceKey: deps.activeDeviceRecordKey() ?? deps.activeDeviceKey() ?? "",
      legacyDeviceKey: deps.activeDeviceKey() ?? "",
    }, target);
    if (!result.ok) {
      deps.setReadStatus(deps.st("prof.ops.invalidTarget"));
      return false;
    }
    deps.bumpDeviceRecordsRevision();

    const detail = result.syncEnabled ? deps.st("prof.ops.syncSkipped") : undefined;
    deps.setReadStatus(deps.st("prof.ops.copied", { from: result.from, to: result.to }));
    deps.pushToast("success", deps.st("prof.ops.copied", { from: result.from, to: result.to }), detail);
    return true;
  } catch (error) {
    deps.pushToast("error", deps.st("prof.ops.failed"), error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    finishProfileOperation(deps);
  }
}

export async function resetAsusProfileDefaults(deps: AsusDeps): Promise<boolean> {
  const client = asusProfileOpsClient(deps.active);
  if (!profileOperationGuard(deps, client)) return false;

  beginProfileOperation(deps);
  try {
    const result = await deps.resetActiveAsusProfile({
      client,
      deviceKey: deps.activeDeviceRecordKey() ?? deps.activeDeviceKey() ?? "",
      legacyDeviceKey: deps.activeDeviceKey() ?? "",
    });
    if (!result.ok) {
      deps.setReadStatus(deps.st("prof.ops.invalidTarget"));
      return false;
    }
    deps.bumpDeviceRecordsRevision();

    const detail = result.syncEnabled ? deps.st("prof.ops.syncSkipped") : undefined;
    deps.setReadStatus(deps.st("prof.ops.restored", { n: result.profile }));
    deps.pushToast("success", deps.st("prof.ops.restored", { n: result.profile }), detail);
    return true;
  } catch (error) {
    deps.pushToast("error", deps.st("prof.ops.failed"), error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    finishProfileOperation(deps);
  }
}

export async function factoryResetAsusProfiles(deps: AsusDeps): Promise<boolean> {
  const client = asusProfileOpsClient(deps.active);
  if (!profileOperationGuard(deps, client)) return false;

  beginProfileOperation(deps);
  try {
    await deps.factoryResetAsusProfiles({
      client,
      deviceKeys: [deps.activeDeviceRecordKey() ?? "", deps.activeDeviceKey() ?? ""],
    });
    deps.bumpDeviceRecordsRevision();

    deps.setReadStatus(deps.st("prof.ops.restoredAll"));
    deps.pushToast("success", deps.st("prof.ops.restoredAll"));
    return true;
  } catch (error) {
    deps.pushToast("error", deps.st("prof.ops.failed"), error instanceof Error ? error.message : undefined);
    return false;
  } finally {
    finishProfileOperation(deps);
  }
}

/** One entry point for the controller's dispatch; each kind is one action. */
export function runAsusCommand(deps: AsusDeps, command: AsusCommand): Promise<boolean> {
  switch (command.kind) {
    case "asusButtonBind": return applyAsusButtonBinding(deps, command.button, command.action);
    case "asusButtonReset": return resetAsusButtonBindings(deps);
    case "asusProfileCopy": return copyAsusProfileTo(deps, command.target);
    case "asusProfileResetDefaults": return resetAsusProfileDefaults(deps);
    case "asusFactoryReset": return factoryResetAsusProfiles(deps);
  }
}
