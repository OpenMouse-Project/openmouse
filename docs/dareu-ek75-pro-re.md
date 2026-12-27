# Dareu EK75 PRO (`VID 0x260D`) — Reverse-Engineering Notes & Session Log

Captured from live Windows Chrome WebHID session on `https://dr.dareu.com/` (`V 1.3.26`) on **2026-12-27**.
Raw console capture (171 messages):
`C:\Users\tranp\.gemini\antigravity\brain\8c3acc12-6b7d-4611-9c62-207e6b6dc1b5\.system_generated\steps\136\output.txt`

> **Safety note:** Never run Firmware Update on `PID 0x0046` while borrowing the `0101` (`EK75` / `TK51G`) profile.

---

## 1. USB / WebHID Enumeration

| Device | VID | PID | Windows Bus Desc | `dr.dareu.com` `AVAILABLE_PID_LIST` | Server Profile |
| --- | --- | --- | --- | --- | --- |
| EK75 PRO (wired) | `0x260D` | `0x0046` | `EK75 PRO` | **Missing** (must patch `0x46` / `70`) | `/products/0046/0046.json` -> **404** |
| 2.4G Receiver | `0x260D` | `0x0042` | `USB 2.4G Receiver` | **Included** (`66`) | `/products/0042/0042.json` -> **200** (`Model: "Dongle"`, `Type: 2`) |
| EK75 / TK51G (borrowed) | `0x260D` | `0x0101` | — | **Included** (`257`) | `/products/0101/0101.json` -> **200** (full `Device`, `Keys`, `Lighting`) |

### `dr.dareu.com` `DEVICE_FILTERS` (`vendorId: 9741` / `0x260D`)
- `usagePage: 0xFF02 (65282), usage: 2`
- `usagePage: 0xFF01 (65281), usage: 0`
- `usagePage: 0x000C (12), usage: 1`
- `usagePage: 0xFFA0 (65440), usage: 1`
- `usagePage: 0xFF04 (65284), usage: 2`

### Paired 2.4G Receiver (`0x260D:0x0042`) HID Interfaces
- **Interface A** (config / feature reports):
  - `usagePage: 0x000C / usage: 0x01` — `featureReports: [{ reportId: 0, itemCount: 1 }]` (no input/output reports)
- **Interface B** (input reports):
  - `usagePage: 0x000C / usage: 0x01` — `inputReports: [{ reportId: 2, itemCount: 2 }]`
  - `usagePage: 0xFF00 / usage: 0x01` — `inputReports: [{ reportId: 4, itemCount: 1 }]`
  - `usagePage: 0xFF00 / usage: 0x01` — `inputReports: [{ reportId: 5, itemCount: 1 }]`

*(Matches the existing `hasDareuConfigCollection()` check in `src/device/dareu-keyboard.ts`.)*

---

## 2. Why Official `dr.dareu.com` Failed (Both Wired & 2.4G)

1. `USB 2.4G Receiver` (`PID 0042`) opens cleanly (`>>> Open Device Result = 0`, `GetWirelessConnectState,ret: true 0`).
2. Over 2.4G wireless, the dongle routes commands with **`targetId = 16` (`0x10`)** and reports the connected keyboard's real PID as **`0046`**.
3. `dr.dareu.com` requests `GET /products/0046/0046.json` -> **404 HTML page**.
4. `res.json()` throws `SyntaxError: Unexpected token '<'`, leaving the UI stuck on `loadingpage.html?PID=0042`.
5. Applying the runtime patch (adding `0x46` to `AVAILABLE_PID_LIST` and redirecting `0046.json` -> `0101.json` while keeping `profile.Device.PID = '0046'`) unlocks the full web UI over 2.4G wireless.
6. Image fix: `Home`, `Keys`, and `Lighting` request `/products/0046/TK51G.png?v=1.3.26` (**404**). Redirecting to `/products/0101/TK51G.png?v=1.3.26` (**200 OK**, `780x433`) renders the keyboard cleanly.

---

## 3. Observed Console Protocol Sequence (`tgdevice.js?v=1.3.26`)

1. `[OpenDevice]` / `[ParseDevices]` -> `1 ParseDevices 2`, `3 ParseDevices 0`, `>>> Open Device Result = 0`
2. `JsonGetProductParameters,pid: 0042`
3. `GetWirelessConnectState: data: [Uint8Array] ... true` -> `GetWirelessConnectState,ret: true 0`
4. `targetId ... 16` (`0x10`) -> fetches `/products/0046/0046.json` (patched -> `0101.json`)
5. `[****] [object TgKeyboard]`
6. `TgKeyboard InitParameters SocdSwitch: false SocdFullKey: false`
7. `[ver] DAREU_EK75_FirmwareUpdater_PID0101_v0.0.8_20261008.rar 8 65542 false` -> `[GetFirmwareVersionr] true`
8. `GetLedRegionAttribute PAYLOAD_BASE: 6 13` (region 1, backlight)
9. `GetLedRegionAttribute PAYLOAD_BASE: 6 4` (region 4, sidelight)
10. `index.html GetDeviceAtrribute ret: true`
11. `GetKeysFunction` (~9.17s over 2.4G wireless) -> `GetKeysFunction ret1: true reTryTimes: 1`
12. `GetLightingParameters Region:` -> region `0` (ID `1`, backlight) and region `1` (ID `4`, sidelight) -> `GetLightingParameters ret: true`
13. Live state observed:
    - `device.WinMacMode: 0`
    - `device SocdSwitch: false`
    - Backlight region 1: `[InitPage] 1 47 120`
    - Sidelight region 4: `[InitPage] 4 27 70`
    - `SetLightingBrightness` / `SetLightingEffect` (speed, brightness) -> `ret: true`

---

## 4. `0101.json` Profile Schema Summary

- Top-level keys: `Device`, `Keys` (83 entries), `Lighting`
- `Device`: `PID: "0101"`, `Model: "TK51G"`, `ProductName: "EK75"`, `Type: 1`, `FwType: 0`, `HasLcd: false`, `HasBattery: true`, `IgnoreBrightnessNotification: true`, `LatestFwVer: "000008"`, `CanUpdateOnline: false`
- `Keys[i]` example:
  ```json
  {
    "KeyID": 1,
    "KeyString": "Esc",
    "Width": 38,
    "Height": 38,
    "margin-top": 84,
    "margin-left": -313,
    "border-radius": 0,
    "default-function-Id": 6,
    "default-function-data": [0, 41, 0, 0, 0],
    "default-fn-function-Id": 44,
    "default-fn-function-data": [2, 0, 0, 0, 0]
  }
  ```
- `Lighting`:
  ```json
  {
    "Region": [
      { "CustomEffectList": [1,2,4,5,6,9,11,19,20,21,22,24,25,27,28] },
      { "CustomEffectList": [] }
    ]
  }
  ```

---

## 5. `TgKeyboard` Method Inventory (`js/device/tgdevice.js?v=1.3.26`)

Loaded scripts on `dr.dareu.com`:
- `js/device/tgdevice.js?v=1.3.26` (**EK75 PRO / `TgKeyboard`**)
- `jmdevice.js`, `qfdevice.js`, `ohiddevice.js`, `hydevice.js`
- `tools.js`, `mouse.js`, `keyboard.js`, `macro.js`, `lighting.js`, `device.js`, `enumeration.js`, `global.js`, `queue.js`

Methods on `TgKeyboard`:
- **Device & info:** `CreateHidDevice`, `GetDeviceAtrribute`, `GetFirmwareVersion`, `GetFwVersion`, `GetSerialNumber`, `SetSerialNumber`, `GetBatteryStatus`, `GetTimeToSleep`, `GetTimeToSleepEnable`, `SetTimeToSleep`, `SetTimeToSleepEnable`, `GetWinMacMode`, `SetLanguage`, `SetFactoryReset`, `SetPartReset`
- **Polling & SOCD:** `GetPollingRate`, `SetPollingRate`, `SetWirelessPollingRateMap`, `GetSOCDStatus`, `SetSOCDStatus`
- **Profiles:** `GetProfileIdList`, `GetProfileInfo`, `GetProfileConfig`, `GetActiveProfileId`, `SetActiveProfileId`, `SetActiveProfileIdOnly`, `CreateProfile`, `DeleteProfile`, `ResetProfile`
- **Keys & Macros:** `GetKeysFunction`, `BatchGetKeysFunction`, `_BatchGetKeysFunction`, `GetKeyAssign`, `GetKeyParamByKeyId`, `SetKeyAssign`, `SetKeyAssignDefault`, `GetMacroIdList`, `GetMacroInfo`, `GetMacroName`, `GetMacroData`, `CreateMacro`, `DeleteMacro`, `SetMacroData`
- **Lighting:** `GetLedParams`, `GetLightingEffect`, `GetLightingParameters`, `SetLightingBrightness`, `SetLightingEffect`

---

## 6. Gap Analysis vs `src/device/dareu-keyboard.ts` in OpenMouse

Already implemented in `D:\Projects\openmouse\src\device\dareu-keyboard.ts`:
- `VID 0x260D`, `USB PID 0x0046`, `Dongle PID 0x0042` (`targetId = 0x10` for dongle, `0x00` for wired)
- `hasDareuConfigCollection()` matching `usagePage 0x000C / usage 0x01` with `featureReports`
- `FW_VER` (`0/0`), `SN` (`0/2`), `POLLING_PERIOD` (`0/4`)
- `PROFILE.ACTIVE` (`5/3`)
- `POWER.BAT_STATUS` (`7/0`), `POWER.TIME_2_SLEEP` (`7/2`)
- `LIGHTING.EFFECT` (`3/2`), `LIGHTING.BRIGHTNESS` (`3/3`) for region `1` (backlight) and region `4` (sidelight)

**Next candidates to reverse-engineer from `tgdevice.js?v=1.3.26` & implement in OpenMouse:**
1. **`CustomEffectList` mismatch check**: `0101.json` lists effect IDs `24, 25, 27, 28` for region 1 (backlight), which are not yet in `DAREU_LIGHT_EFFECTS` in `dareu-keyboard.ts` (currently stops at `22`).
2. **`GetWinMacMode`** (read Win/Mac switch state — observed `device.WinMacMode: 0`).
3. **`GetSOCDStatus` / `SetSOCDStatus`** (if supported by firmware).
4. **Key remapping & defaults**: `GetKeysFunction` / `SetKeyAssign` / `SetKeyAssignDefault` + the 83-key layout from `0101.json`.
5. **Macros**: `GetMacroIdList` / `GetMacroData` / `SetMacroData`.
6. **Wireless connect state**: `GetWirelessConnectState` when connected via `0x0042` dongle.
7. **Sidelight & Backlight region attributes**: `GetLedRegionAttribute` (observed `6/13` for region 1 and `6/4` for region 4).
