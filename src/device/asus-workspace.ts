import type { AsusButtonAction, AsusButtonName, MouseStatus } from "@openmouse/protocol/drivers/mouse-types";

/**
 * Gear Link's ASUS surfaces, kept apart from the controller the same way
 * `keyboard-workspace.ts` keeps the keyboard ones: the state view and the
 * command union live in `device/`, the controller owns the state and the
 * actions live in `asus-actions.ts`. Nothing here touches a device.
 *
 * Phase 2a dependency table. Every controller symbol the five ASUS actions
 * (`applyAsusButtonBinding`, `resetAsusButtonBindings`, `copyAsusProfileTo`,
 * `resetAsusProfileDefaults`, `factoryResetAsusProfiles`) reach for, read off
 * `controller.ts` 7631-7860 including the private clients and guards they call.
 * "写回" marks the symbols an action must be able to change in the controller.
 *
 * | 符号 | 类型 | 用途 | 写回 |
 * | --- | --- | --- | --- |
 * | `active` | `SupportedClient \| null` | 供两个客户端守卫探测：按钮写入（`setButtonBinding` + `resetButtonBindings`）与 profile 操作（`factoryReset` / `setProfile` / `setDpiStageValue` / `setLighting` / `resetButtonBindings`） | 否 |
 * | `settingInProgress` | `boolean` | 动作互斥；进行中再点一次只报 `ctl.waitFlash` | 是：入口置 `true`，`finally` 置 `false` |
 * | `lastRenderedStatusKey` | `string \| null` | 清掉缓存键，强制状态行重绘 | 是：置 `null`（每个动作 2 处） |
 * | `readStatus` | `string` | `beginProfileOperation` 直接写 `prof.ops.working`，走的不是 `setReadStatus` | 是：原始赋值，紧接 `emit` |
 * | `setReadStatus` | `(text: string) => void` | 赋值 `readStatus` 并 `emit` 一次 | 是（赋值 + emit） |
 * | `emit` | `() => void` | 订阅者重算快照 | 否 |
 * | `pushToast` | `(kind: ToastKind, title: string, detail?: string) => void` | 成功/失败提示；`prof.ops` 成功提示带 `syncSkipped` 细节 | 否 |
 * | `st` | `(key: I18nKey, vars?: Record<string, string \| number>) => string` | 全部文案键（`asus.*`、`prof.ops.*`、`ctl.waitFlash`） | 否 |
 * | `hasPendingChanges` | `() => boolean` | 有暂存改动时拒绝 profile 操作（`prof.ops.pendingBlock`） | 否 |
 * | `gameProfileDraft` | 草稿对象 \| `null`（动作只判真假） | 同上，游戏草稿未应用时也拒绝 | 否 |
 * | `refreshStatus` | `() => Promise<MouseStatus \| null>` | `finishProfileOperation` 重读设备 | 否 |
 * | `deviceRecordsRevision` | `number` | 写只记录被 profile 操作重写后自增，驱动卡片重取 | 是：`+= 1`（3 处） |
 * | `activeDeviceKey` | `() => string \| null` | 旧版记录键，`legacyDeviceKey` 与 `deviceKeys` 用 | 否 |
 * | `activeDeviceRecordKey` | `() => string \| null` | 写只记录的设备键，缺省回落到 `activeDeviceKey` | 否 |
 * | `copyAsusProfile` | `asus-profile-ops.ts` 导出 | 复制当前 profile 到目标 | 否 |
 * | `resetActiveAsusProfile` | `asus-profile-ops.ts` 导出 | 恢复当前 profile 的出厂值 | 否 |
 * | `resetAllAsusProfiles` | `asus-profile-ops.ts` 的 `factoryResetAsusProfiles`（控制器改名导入） | 整机恢复出厂 | 否 |
 *
 * `AsusButtonName` / `AsusButtonAction` 是类型，随按钮动作一起走；无运行时依赖。
 */

/** The remap page exactly as the firmware reported it, minus the null. */
export type AsusButtonMap = NonNullable<MouseStatus["asusButtons"]>;

/**
 * Everything an ASUS card needs to decide what to render. Read-only: the
 * buttons are write-only on this firmware, so nothing here claims a read-back.
 */
export interface AsusWorkspace {
  /** Gear Link's remap page, or null when the firmware has none. */
  buttons: AsusButtonMap | null;
  /** The connected client implements the `51 21` binding write. */
  buttonWrites: boolean;
  /** The connected client exposes copy, reset and profile switching. */
  profileOperations: boolean;
}

/** What the ASUS cards ask the controller to do; each maps to one action. */
export type AsusCommand =
  | { kind: "asusButtonBind"; button: AsusButtonName; action: AsusButtonAction }
  | { kind: "asusButtonReset" }
  | { kind: "asusProfileCopy"; target: number }
  | { kind: "asusProfileResetDefaults" }
  | { kind: "asusFactoryReset" };

/**
 * Project the workspace from the real device status, never from the staged
 * one: a preview copy must not claim a capability the hardware never reported.
 */
export function asusWorkspaceView(
  status: MouseStatus | null,
  capabilities: { buttonWrites: boolean; profileOperations: boolean },
): AsusWorkspace {
  return {
    buttons: status?.asusButtons ?? null,
    buttonWrites: capabilities.buttonWrites,
    profileOperations: capabilities.profileOperations,
  };
}
