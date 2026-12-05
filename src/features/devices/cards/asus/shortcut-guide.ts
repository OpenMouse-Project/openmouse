/**
 * Gear Link's "shortcut guide" for the Harpe Ace Mini: the hardware hotkeys
 * printed in the official reference. Only Chinese and English are authored
 * here; other interface locales fall back to English.
 */
export interface GuideText {
  zh: string;
  en: string;
}

export interface ShortcutGuideRow {
  action: GuideText;
  keys: GuideText;
}

export interface ShortcutGuideGroup {
  id: string;
  title: GuideText;
  /** Shown under the group title, e.g. the BLE-mode limitation. */
  note?: GuideText;
  rows: readonly ShortcutGuideRow[];
}

export const HARPE_ACE_MINI_SHORTCUTS: readonly ShortcutGuideGroup[] = [
  {
    id: "performance",
    title: { zh: "性能", en: "Performance" },
    rows: [
      { action: { zh: "DPI 切换", en: "Switch DPI" }, keys: { zh: "按下 DPI 键", en: "Press the DPI button" } },
      {
        action: { zh: "切换回报率", en: "Switch polling rate" },
        keys: { zh: "同时按下 配对 + 后退按钮", en: "Press Pair and Back together" },
      },
      {
        action: { zh: "DPI On-The-Scroll", en: "DPI On-The-Scroll" },
        keys: {
          zh: "进入切换：长按 DPI 键 3 秒\n退出切换：短按 DPI 键",
          en: "Enter: hold the DPI button for 3 s\nExit: press the DPI button briefly",
        },
      },
    ],
  },
  {
    id: "settings",
    title: { zh: "设置", en: "Settings" },
    rows: [
      {
        action: { zh: "配置文件切换热键", en: "Profile switch hotkey" },
        keys: { zh: "同时按下 DPI 键 + 滚轮键", en: "Press the DPI button and wheel button together" },
      },
      {
        action: { zh: "重置设备", en: "Reset device" },
        keys: {
          zh: "请连接至电脑，并同时按住以下 4 个按键 3 秒钟：左键 + 右键 + 滚轮键 + DPI 键",
          en: "Connect to a computer and hold these 4 buttons for 3 seconds: Left + Right + Wheel + DPI",
        },
      },
    ],
  },
  {
    id: "ble",
    title: { zh: "BLE 连接", en: "BLE connection" },
    note: {
      zh: "请注意：BLE 模式下无法通过 Gear Link 进行设置。",
      en: "Note: settings can't be changed through Gear Link in BLE mode.",
    },
    rows: [
      {
        action: { zh: "BLE 配对（需先切换至 BLE 模式）", en: "BLE pairing (switch to BLE mode first)" },
        keys: { zh: "按住配对按钮 3 秒", en: "Hold the Pair button for 3 seconds" },
      },
      { action: { zh: "蓝牙连接设备切换", en: "Switch Bluetooth device" }, keys: { zh: "按下配对按钮", en: "Press the Pair button" } },
    ],
  },
  {
    id: "lift-off",
    title: { zh: "拉抬高度", en: "Lift-off height" },
    rows: [
      {
        action: { zh: "切换拉抬高度", en: "Switch lift-off height" },
        keys: { zh: "同时按下 配对 + 前进按钮", en: "Press Pair and Forward together" },
      },
    ],
  },
];

/** The guide is authored in Chinese and English only; anything else reads English. */
export function guideText(locale: string, text: GuideText): string {
  return locale.toLowerCase().startsWith("zh") ? text.zh : text.en;
}

/** Guard so an unknown device never shows a guide that belongs to another mouse. */
export const HARPE_ACE_MINI_GUIDE_TITLE: GuideText = { zh: "快捷键说明", en: "Shortcut guide" };
