import assert from "node:assert/strict";
import test from "node:test";

import { BLADE_MODEL, BLADE_SHELLS, bladeShell, saveSelectedDeviceModel } from "../device/shared-models.ts";
import { deviceImage, deviceImageCandidates, isUnknownDevice, placeholderImage } from "./device-images.ts";

const CDN = "https://img.openmouse.app/";

const dev = (vendorId: number, productId: number): HIDDevice => ({ vendorId, productId } as HIDDevice);

test("G502 family resolves entirely by name", () => {
  assert.equal(deviceImage(null, "G502"), CDN + "logitech-g502.png");
  assert.equal(deviceImage(null, "G502 X PLUS"), CDN + "logitech-g502-x-plus.png");
  assert.equal(deviceImage(null, "G502 X"), CDN + "logitech-g502-x.png");
});

test("G703 name resolves the G703 render regardless of transport", () => {
  assert.equal(deviceImage(null, "G703 HERO"), CDN + "logitech-g703.png");
  assert.equal(deviceImage(null, "G703 Wired/Wireless Gaming Mouse"), CDN + "logitech-g703.png");
});

test("G502 X receiver artwork follows the paired mouse name", () => {
  assert.equal(deviceImage(dev(0x046d, 0xc547), "G502 X PLUS"), CDN + "logitech-g502-x-plus.png");
  assert.equal(deviceImage(dev(0x046d, 0xc547), "G502 X"), CDN + "logitech-g502-x.png");
});

test("PRO X 2 Superstrike resolves by name over any shared receiver", () => {
  assert.equal(deviceImage(dev(0x046d, 0xc547), "PRO X 2 Superstrike"), CDN + "logitech-pro-x2-superstrike.png");
  assert.equal(deviceImage(null, "Logitech PRO X2 SUPERSTRIKE"), CDN + "logitech-pro-x2-superstrike.png");
  // The X2's own Lightspeed receiver (mouse-protocol #117).
  assert.equal(deviceImage(dev(0x046d, 0x40bd), "PRO X 2 Superstrike"), CDN + "logitech-pro-x2-superstrike.png");
});

test("PRO X3 SUPERSTRIKE gets its own render, not the X2's", () => {
  // The X3's Lightspeed receiver (mouse-protocol #117); the driver reports
  // the paired mouse as "PRO X3 SUPERSTRIKE".
  assert.equal(deviceImage(dev(0x046d, 0xc54f), "PRO X3 SUPERSTRIKE"), CDN + "logitech-pro-x3-superstrike.png");
  assert.equal(deviceImage(null, "Logitech PRO X3 SUPERSTRIKE"), CDN + "logitech-pro-x3-superstrike.png");
  assert.equal(deviceImage(null, "PRO X 3 Superstrike"), CDN + "logitech-pro-x3-superstrike.png");
  assert.equal(deviceImage(null, "PRO X 2 Superstrike"), CDN + "logitech-pro-x2-superstrike.png");
  assert.equal(deviceImage(null, "Attack Shark X3"), CDN + "attackshark-x3.png");
  assert.equal(deviceImage(null, "Attack Shark RS3 Ultra"), CDN + "attackshark-rs3-ultra.png");
  assert.equal(deviceImage(dev(0x3554, 0xf515), "Attack Shark V2 Air"), CDN + "attackshark-v2-air.png");
  assert.equal(deviceImage(dev(0x3554, 0xf517), "Attack Shark V2 Air"), CDN + "attackshark-v2-air.png");
  assert.equal(deviceImage(dev(0x3554, 0xf515), "V2 Air"), CDN + "attackshark-v2-air.png");
  assert.equal(deviceImage(null, "Other Brand V2 Air"), CDN + "unknown-device.png");
});

test("Razer Orochi V2 resolves by name", () => {
  assert.equal(deviceImage(dev(0x1532, 0x0094), "Razer Orochi V2"), CDN + "razer-orochi-v2.png");
});

test("Razer Naga V2 HyperSpeed resolves by name, and the V2 Pro does not take its art", () => {
  assert.equal(deviceImage(dev(0x1532, 0x00b4), "Razer Naga V2 HyperSpeed"), CDN + "razer-naga-v2-hyperspeed.png");
  // Other Nagas are different shells, so they keep the placeholder.
  assert.equal(deviceImage(dev(0x1532, 0x00a8), "Razer Naga V2 Pro"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x1532, 0x0096), "Razer Naga X"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x1532, 0x0090), "Razer Naga Pro"), CDN + "unknown-device.png");
});

test("Scyrox V6, V8 and V8S resolve by the name read from the mouse", () => {
  // The V6 and V8 share the 8K dongle's ids; only the reported name differs.
  assert.equal(deviceImage(dev(0x3554, 0xf5f7), "Scyrox V6"), CDN + "scyrox-v6.png");
  assert.equal(deviceImage(dev(0x3554, 0xf5f7), "Scyrox V8"), CDN + "scyrox-v8.png");
  assert.equal(deviceImage(dev(0x3554, 0xf515), "Scyrox V8S"), CDN + "scyrox-v8s.png");
  // Before the handshake names the mouse, the receiver keeps the placeholder.
  assert.equal(deviceImage(dev(0x3554, 0xf5f7), "SCYROX 8K Dongle"), CDN + "unknown-device.png");
});

test("VAXEE models resolve their own renders by the name read from the mouse", () => {
  // VAXEE's receiver ids are shared across the lineup; the driver names the
  // paired mouse (and NP-01S revision) from its handshake, so art follows the name.
  const models: ReadonlyArray<readonly [number, string, string]> = [
    [0x1003, "VAXEE XE Wireless", "vaxee-xe-wireless.png"],
    [0x1004, "VAXEE NP-01S Wireless", "vaxee-np-01s-wireless.png"],
    [0x1005, "VAXEE AX Wireless", "vaxee-ax-wireless.png"],
    [0x1006, "VAXEE NP-01 Wireless", "vaxee-np-01-wireless.png"],
    [0x1007, "VAXEE XE-S Wireless", "vaxee-xe-s-wireless.png"],
    [0x1008, "VAXEE XE-S-L Wireless", "vaxee-xe-s-l-wireless.png"],
    [0x1009, "VAXEE VAXEE x Ninjutso Sora", "vaxee-sora-wireless.png"],
    [0x1010, "VAXEE E1 Wireless", "vaxee-e1-wireless.png"],
    [0x1011, "VAXEE NP-01S V2 Wireless", "vaxee-np-01s-v2-wireless.png"],
    [0x1012, "VAXEE XE V2 Wireless", "vaxee-xe-v2-wireless.png"],
    [0x1013, "VAXEE NP-01S Ergo Wireless", "vaxee-np-01s-ergo-wireless.png"],
    [0x1014, "VAXEE NP-01S V3 Wireless", "vaxee-np-01s-v3-wireless.png"],
    [0x1015, "VAXEE NP-01 Ergo Wireless", "vaxee-np-01-ergo-wireless.png"],
  ];
  for (const [productId, name, file] of models) {
    assert.equal(deviceImage(dev(0x3057, productId), name), CDN + file, name);
  }
  // The retail product strings identify the same shells before the handshake.
  assert.equal(deviceImage(null, "ZYGEN NP-01S Wireless"), CDN + "vaxee-np-01s-wireless.png");
  assert.equal(deviceImage(null, "OUTSET AX Wireless"), CDN + "vaxee-ax-wireless.png");
  // A receiver on its own keeps the placeholder until the mouse is named.
  assert.equal(deviceImage(dev(0x3057, 0x2001), "VAXEE 4K Receiver"), CDN + "unknown-device.png");
});

test("Corsair NIGHTSWORD RGB falls back to the placeholder until art exists", () => {
  assert.equal(deviceImage(dev(0x1b1c, 0x1b5c), "Corsair NIGHTSWORD RGB"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "CORSAIR NIGHTSWORD RGB Gaming Mouse"), CDN + "unknown-device.png");
});

test("fixture previews resolve product art without a HID device", () => {
  assert.equal(deviceImage(null, "CRDRAKO KO-ONE"), CDN + "crdrako-ko-one.png");
  assert.equal(deviceImage(null, "Zaunkoenig M3K"), CDN + "zaunkoenig-m3k.png");
  assert.equal(deviceImage(null, "Zaunkoenig M2K"), CDN + "zaunkoenig-m3k.png");
  assert.equal(deviceImage(null, "Viper Mini"), CDN + "razer-viper-mini.webp");
  assert.equal(deviceImage(null, "Cobra"), CDN + "razer-cobra.webp");
  assert.equal(deviceImage(null, "Terra Pro"), CDN + "teevolution-terra-pro.png");
  assert.equal(deviceImage(null, "MX Master 3S"), CDN + "logitech-mx-master-3s.png");
  assert.equal(deviceImage(null, "G703"), CDN + "logitech-g703.png");
  assert.equal(deviceImage(null, "OP1we"), CDN + "endgame-gear-op1we.png");
  assert.equal(deviceImage(null, "Endgame Gear OP1we"), CDN + "endgame-gear-op1we.png");
  assert.equal(deviceImage(null, "OP1 8K"), CDN + "endgame-gear-op1-8k.png");
});

test("Pulsar 4K receiver artwork follows the reported mouse name", () => {
  assert.equal(deviceImage(null, "Pulsar 4K Wireless Receiver"), CDN + "pulsar-x2-v2.png");
  assert.equal(deviceImage(null, "Pulsar X2 V2"), CDN + "pulsar-x2-v2.png");
  assert.equal(deviceImage(null, "Pulsar X2 V2 Pro"), CDN + "pulsar-x2-v2.png");
});

test("Pulsar X2A resolves to its own render", () => {
  assert.equal(deviceImage(null, "Pulsar X2A Wireless"), CDN + "pulsar-x2a.png");
  assert.equal(deviceImage(null, "Pulsar X2A Mini Wireless"), CDN + "pulsar-x2a.png");
});

test("MCHOSE Mix 87 III resolves to its own keyboard render", () => {
  assert.equal(deviceImage(null, "Mix 87 III", "keyboard"), CDN + "mchose-mix87-iii.png");
});

test("VXE R1 family resolves by name across every generation", () => {
  // The series render was never uploaded to the bucket, so every R1
  // generation falls back to the locally committed R1 SE art until it is.
  assert.equal(deviceImage(null, "VXE R1"), CDN + "vxe-r1-se.png");
  assert.equal(deviceImage(null, "VXE R1 SE"), CDN + "vxe-r1-se.png");
  assert.equal(deviceImage(null, "VXE R1 SE+"), CDN + "vxe-r1-se.png");
  assert.equal(deviceImage(null, "VXE R1 Pro"), CDN + "vxe-r1-se.png");
  assert.equal(deviceImage(null, "VXE R1 Pro Max"), CDN + "vxe-r1-se.png");
});

test("Attack Shark R5 Ultra resolves by name", () => {
  assert.equal(deviceImage(null, "Attack Shark R5 Ultra"), CDN + "attackshark-r5-ultra.png");
});

test("IPI Float 88 resolves by name", () => {
  assert.equal(deviceImage(null, "IPI Float 88 (Wired)"), CDN + "ipi-float-88.png");
  assert.equal(deviceImage(null, "IPI Float 88 (Wireless)"), CDN + "ipi-float-88.png");
});

test("ATK ZERO resolves by name", () => {
  assert.equal(deviceImage(null, "ATK ZERO"), CDN + "atk-zero.png");
});

test("ATK A9 Plus 2.0+ resolves by name on wired and receiver", () => {
  assert.equal(deviceImage(null, "ATK A9 Plus 2.0+"), CDN + "atk-a9-plus-2-0.png");
  assert.equal(deviceImage(dev(0x373b, 0x1263), "ATK A9 Plus 2.0+"), CDN + "atk-a9-plus-2-0.png");
  assert.equal(deviceImage(dev(0x373b, 0x1216), "ATK A9 Plus 2.0+"), CDN + "atk-a9-plus-2-0.png");
  assert.equal(deviceImage(null, "ATK A9 PLUS 2.0 NK"), CDN + "atk-a9-plus-2-0.png");
  // Other A9 variants are different revisions and keep the placeholder.
  assert.equal(deviceImage(null, "ATK A9 Plus"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "ATK A9 Ultra"), CDN + "unknown-device.png");
});

test("Xiaomi Mi Gaming Mouse resolves by name (wired and wireless PIDs)", () => {
  assert.equal(deviceImage(null, "Mi Gaming Mouse"), CDN + "xiaomi-mi-gaming-mouse.png");
  assert.equal(deviceImage(dev(0x2717, 0x5009), "Mi Gaming Mouse"), CDN + "xiaomi-mi-gaming-mouse.png");
  assert.equal(deviceImage(dev(0x2717, 0x500b), "Mi Gaming Mouse"), CDN + "xiaomi-mi-gaming-mouse.png");
});

test("HUAWEI Wireless Mouse GT resolves by name on the cable and over Bluetooth", () => {
  assert.equal(deviceImage(dev(0x12d1, 0x10a8), "Wireless Mouse GT"), CDN + "huawei-wireless-mouse-gt.png");
  assert.equal(deviceImage(dev(0, 0), "HUAWEI Wireless Mouse GT"), CDN + "huawei-wireless-mouse-gt.png");
});

test("Dareu A950 PRO Mg resolves by name", () => {
  assert.equal(deviceImage(null, "Dareu A950 PRO Mg"), CDN + "dareu-a950-pro-mg.png");
});

test("Dareu A950 Wing resolves by name", () => {
  assert.equal(deviceImage(null, "Dareu A950 Wing"), CDN + "dareu-a950-wing.png");
});

test("Cooler Master MM711 resolves by name", () => {
  assert.equal(deviceImage(null, "Cooler Master MM711"), CDN + "coolermaster-mm711.png");
  assert.equal(deviceImage(null, "MM711"), CDN + "coolermaster-mm711.png");
});

test("Redragon M991 resolves by name to its checked-in render", () => {
  assert.equal(deviceImage(null, "Redragon M991"), CDN + "redragon-m991.png");
  assert.notEqual(deviceImage(null, "Redragon M719RGB-PRO"), CDN + "redragon-m991.png");
});

test("Delux M800 Mini and M800 family resolve by name", () => {
  assert.equal(deviceImage(null, "Delux M800 Mini"), CDN + "delux-m800-mini.png");
  assert.equal(deviceImage(null, "Delux M800 Mini (Wireless)"), CDN + "delux-m800-mini.png");
  assert.equal(deviceImage(null, "Delux M800 Pro"), CDN + "delux-m800-mini.png");
});

test("INPHIC IN9 and AULA HERO 68 XS resolve by verified model name", () => {
  // 248a:5b2f is shared with Delux M800 Pro; 372e:106c is a shared 8K receiver.
  assert.equal(deviceImage(dev(0x248a, 0x5b2f), "INPHIC IN9"), CDN + "inphic-in9.png");
  assert.equal(deviceImage(dev(0x248a, 0x5b2f), "INPHIC IN9 Pro"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x248a, 0x5b2f), "INPHIC IN9-Pro"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x248a, 0x5b2f), "Delux M800 Pro"), CDN + "delux-m800-mini.png");
  assert.equal(deviceImage(dev(0x372e, 0x106c), "AULA HERO 68 XS"), CDN + "aula-hero-68-xs.png");
  assert.equal(deviceImage(dev(0x372e, 0x106c), "8K Wireless Receiver"), CDN + "unknown-device.png");
});

test("ROG Harpe Ace Aim Lab Edition resolves by name on every connection", () => {
  assert.equal(deviceImage(null, "ROG Harpe Ace Aim Lab Edition"), CDN + "asus-rog-harpe-ace-aim-lab.png");
  assert.equal(deviceImage(null, "ROG Omni receiver"), CDN + "unknown-device.png");
});

test("ROG Gladius III Wireless AimPoint resolves by name, other Gladius III models do not", () => {
  assert.equal(deviceImage(null, "ROG Gladius III Wireless AimPoint"), CDN + "asus-rog-gladius-iii-wireless-aimpoint.png");
  assert.equal(deviceImage(null, "ROG Gladius III Wireless"), CDN + "unknown-device.png");
});

test("Attack Shark R2 resolves by name (PID 0x402D is shared with the M5 Pro)", () => {
  assert.equal(deviceImage(null, "Attack Shark R2"), CDN + "attackshark-r2.png");
  // The shared receiver PID must NOT resolve to the R2 render.
  assert.equal(
    deviceImage(dev(0x3151, 0x402d), "Lingbao M5 Pro"),
    CDN + "unknown-device.png",
  );
});

test("Attack Shark K85 resolves to its keyboard render", () => {
  assert.equal(deviceImage(null, "Attack Shark K85", "keyboard"), CDN + "attackshark-k85.png");
});

test("LEOBOG GM3 resolves by name on the wired and receiver connections", () => {
  // The mapping is ready, but the vendor render remains unpublished until its
  // redistribution terms are cleared.
  assert.equal(deviceImage(null, "LEOBOG GM3"), "https://img.openmouse.app/leobog-gm3.png");
  assert.equal(deviceImage(dev(0x258a, 0x0138), "LEOBOG GM3"), "https://img.openmouse.app/leobog-gm3.png");
  assert.equal(deviceImage(dev(0x258a, 0x0136), "LEOBOG GM3"), "https://img.openmouse.app/leobog-gm3.png");
});

test("OP1we and OP1 8K resolve to distinct renders by name", () => {
  assert.equal(deviceImage(null, "OP1we"), CDN + "endgame-gear-op1we.png");
  assert.equal(deviceImage(null, "OP1 8K"), CDN + "endgame-gear-op1-8k.png");
});

test("Pulsar receiver falls back to the generic Pulsar render (no dongle art)", () => {
  const device = { vendorId: 0x3710, productId: 0x5405 } as HIDDevice;
  assert.equal(deviceImage(device, "Pulsar PRO Dongle"), CDN + "pulsar-x2-v2.png");
});

test("G203/G102 family shares the G203 render by name", () => {
  assert.equal(deviceImage(null, "G203 LIGHTSYNC"), CDN + "logitech-g203.png");
  assert.equal(deviceImage(null, "Logitech G102 LIGHTSYNC"), CDN + "logitech-g203.png");
});

test("G402 / G303 / G403 / G903 resolve by name", () => {
  assert.equal(deviceImage(null, "G402 Hyperion Fury"), CDN + "logitech-g402.png");
  assert.equal(deviceImage(null, "G303 Shroud Edition"), CDN + "logitech-g303.png");
  assert.equal(deviceImage(null, "G403 HERO"), CDN + "logitech-g403.png");
  assert.equal(deviceImage(null, "G903 HERO"), CDN + "logitech-g903.png");
});

test("G Pro family uses the classic shell; G Pro Wireless and G Pro 2 get their own renders", () => {
  assert.equal(deviceImage(null, "G Pro"), CDN + "logitech-g-pro.png"); // G Pro (2017) / Hero
  // G Pro Wireless shares its Lightspeed receiver PID (0xc539) with other
  // models (e.g. G703), so it can only be resolved by its reported name.
  assert.equal(deviceImage(null, "G Pro Wireless Gaming Mouse"), CDN + "logitech-gpro-wireless.png");
  assert.equal(deviceImage(null, "G Pro 2 Lightspeed"), CDN + "logitech-g-pro-2.png");
  assert.equal(deviceImage(null, "G Pro X Superlight"), CDN + "logitech-pro-x-superlight-2c.png");
  // The original Superlight (PID 0xc094) reports its own HID++ device name as
  // "PRO X Wireless", not "Superlight" — confirmed against real hardware.
  assert.equal(deviceImage(dev(0x046d, 0xc094), "PRO X Wireless"), CDN + "logitech-pro-x-superlight-2c.png");
});

test("G305/G304 and G309 use their own renders by name", () => {
  assert.equal(deviceImage(null, "G305 LIGHTSPEED"), CDN + "logitech-g305.png");
  assert.equal(deviceImage(null, "G304"), CDN + "logitech-g305.png");
  assert.equal(deviceImage(null, "G309 Lightspeed"), CDN + "logitech-g309.png");
});

test("MX Anywhere 3 and MX Ergo S resolve by name over their shared Bolt receiver", () => {
  assert.equal(deviceImage(null, "MX Anywhere 3"), CDN + "logitech-mx-anywhere-3.png");
  assert.equal(deviceImage(null, "MX Ergo S Wireless Trackball"), CDN + "logitech-mx-ergo-s.png");
});

test("DeathAdder V2 family shares the V2 render; V4 Pro gets its own", () => {
  assert.equal(deviceImage(null, "DeathAdder V2"), CDN + "razer-deathadder-v2.png");
  assert.equal(deviceImage(null, "DeathAdder V2 Pro"), CDN + "razer-deathadder-v2.png");
  assert.equal(deviceImage(null, "DeathAdder Essential"), CDN + "razer-deathadder-v2.png");
  assert.equal(deviceImage(null, "DeathAdder V4 Pro"), CDN + "razer-deathadder-v4-pro.png");
  assert.equal(deviceImage(null, "DeathAdder V4 Pro Carbon Fiber Edition"), CDN + "razer-deathadder-v4-pro.png");
  assert.equal(deviceImage(null, "DeathAdder V2 X HyperSpeed"), CDN + "unknown-device.png");
});

test("DeathAdder V3 and V3 Pro share the V3 render; HyperSpeed has its own", () => {
  assert.equal(deviceImage(null, "DeathAdder V3"), CDN + "razer-deathadder-v3.png");
  // The names the Razer driver reports for the verified 0x00b7 / 0x00b6 transports.
  assert.equal(deviceImage(null, "Razer DeathAdder V3 Pro"), CDN + "razer-deathadder-v3.png");
  assert.equal(deviceImage(null, "DeathAdder V3 Pro (Wired)"), CDN + "razer-deathadder-v3.png");
  assert.equal(isUnknownDevice(null, "DeathAdder V3 Pro"), false);
  assert.equal(
    deviceImage(null, "Razer DeathAdder V3 HyperSpeed"),
    CDN + "razer-deathadder-v3-hyperspeed.png",
  );
});

test("Viper family resolves each generation to its own render", () => {
  assert.equal(deviceImage(null, "Viper V2 Pro"), CDN + "razer-viper-v2-pro.png");
  assert.equal(deviceImage(null, "Viper V3 Pro"), CDN + "razer-viper-v3-pro.png");
  assert.equal(deviceImage(null, "Viper V3 Pro SE"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Viper V3 HyperSpeed"), CDN + "razer-viper-v3-hyperspeed.png");
  assert.equal(deviceImage(null, "Viper V4 Pro"), CDN + "razer-viper-v4-pro.png");
  assert.equal(deviceImage(null, "Viper"), CDN + "razer-viper.webp");
  assert.equal(deviceImage(null, "Viper Ultimate"), CDN + "unknown-device.png");
});

test("Endgame Gear XM2 8K and XM2w resolve to their own renders", () => {
  assert.equal(deviceImage(null, "XM2 8K"), CDN + "endgame-gear-xm2-8k.png");
  assert.equal(deviceImage(null, "XM2w 4K"), CDN + "endgame-gear-xm2w.png");
  assert.equal(deviceImage(null, "Endgame Gear XM2w 4K"), CDN + "endgame-gear-xm2w.png");
});

test("deviceImageCandidates derives kebab-case slug fallbacks from display name automatically", () => {
  assert.deepEqual(deviceImageCandidates(null, "Endgame Gear EL1"), [
    CDN + "endgame-gear-el1.png",
    CDN + "unknown-device.png",
  ]);
  assert.deepEqual(deviceImageCandidates(null, "Endgame Gear EL1 8K Gaming Mouse"), [
    CDN + "endgame-gear-el1-8k-gaming-mouse.png",
    CDN + "endgame-gear-el1-8k.png",
    CDN + "endgame-gear-el1.png",
    CDN + "unknown-device.png",
  ]);
  assert.deepEqual(deviceImageCandidates(null, "OP1 8K"), [
    CDN + "endgame-gear-op1-8k.png",
    CDN + "op1-8k.png",
    CDN + "op1.png",
    CDN + "unknown-device.png",
  ]);
  assert.deepEqual(deviceImageCandidates(null, "Custom Board 65", "keyboard"), [
    CDN + "custom-board-65.png",
    "/devices/unknown-keyboard.png",
  ]);
});

test("WLMouse Beast X / Beast Mini / Beast X Pro have no render and fall back to unknown", () => {
  assert.equal(deviceImage(null, "WLMouse Beast X"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "WLMouse Beast Mini"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "WLMouse Beast X Pro"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "WLMouse Sword X"), CDN + "wlmouse-sword-x.png");
});

test("VGN Dragonfly F2 Master+, Lamzu Maya X, ATK F1 V2, Orbital and moddo resolve", () => {
  assert.equal(deviceImage(null, "Dragonfly F2 Master+"), CDN + "vgn-dragonfly-f2.png");
  assert.equal(deviceImage(null, "Lamzu Maya X"), CDN + "lamzu-maya-x.png");
  assert.equal(deviceImage(null, "Lamzu Maya"), CDN + "lamzu-maya.png");
  assert.equal(deviceImage(null, "Zaopin Z1 PRO"), CDN + "zaopin-z1-pro.png");
  assert.equal(deviceImage(null, "Zaopin Z1 PRO MAX"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Lamzu Atlantis"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "ATK F1 V2 Ultra Max"), CDN + "atk-f1-v2-ultra-max.png");
  assert.equal(deviceImage(null, "Orbital Ghost"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "moddoMOUSE"), CDN + "unknown-device.png");
});

test("Finalmouse Starlight-12 / ULX resolves by name", () => {
  assert.equal(deviceImage(null, "Finalmouse Starlight-12"), CDN + "finalmouse-ulx.png");
  assert.equal(deviceImage(null, "Finalmouse ULX"), CDN + "finalmouse-ulx.png");
});

test("Finalmouse Starlight X resolves to its own render, not the ULX's", () => {
  assert.equal(deviceImage(null, "Finalmouse Starlight X"), CDN + "finalmouse-slx.png");
  assert.equal(deviceImage(null, "SLX"), CDN + "finalmouse-slx.png");
  assert.equal(isUnknownDevice(null, "Finalmouse Starlight X"), false);
  assert.equal(deviceImage(null, "Finalmouse UltralightX"), CDN + "finalmouse-ulx.png");
});

test("test-needed and unsupported models are not given new artwork", () => {
  assert.equal(deviceImage(null, "Razer Basilisk V3"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Endgame Gear OP1w 4K v2"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "VGN Dragonfly R1 Pro"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Razer Viper 8KHz"), CDN + "unknown-device.png");
});

test("a mouse behind a shared WLMouse receiver resolves by name", () => {
  // 0xa882 is the 1K receiver's own id; the model comes from the driver's name.
  const receiver = { vendorId: 0x36a7, productId: 0xa882 } as HIDDevice;
  assert.equal(deviceImage(receiver, "WLmouse Beast Max"), CDN + "wlmouse-beast-max.png");
  assert.equal(deviceImage(receiver, "WLmouse Beast G"), CDN + "wlmouse-beast-g.png");
  assert.equal(deviceImage(receiver, "WLmouse Beast Mini"), CDN + "unknown-device.png");
});

test("K-snake X11 resolves by name regardless of transport", () => {
  assert.equal(deviceImage(null, "K-snake X11"), CDN + "ksnake-x11.png");
});

test("Noir Gear M2-NEX resolves to its maintainer-hosted artwork", () => {
  assert.equal(deviceImage(null, "M2-NEX"), CDN + "noir-m2-nex.png");
  assert.equal(deviceImage(null, "Noir Gear M2-NEX"), CDN + "noir-m2-nex.png");
  assert.equal(deviceImage(null, "NOIR E1"), CDN + "noir-e1.png");
});

test("Noir Gear M1-NEX resolves to its reserved maintainer-hosted artwork", () => {
  assert.equal(deviceImage(null, "M1-NEX"), CDN + "noir-m1-nex.png");
  assert.equal(deviceImage(null, "Noir Gear M1-NEX"), CDN + "noir-m1-nex.png");
  assert.equal(deviceImage(null, "Noir M1"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Noir M1 Lite"), CDN + "unknown-device.png");
});

test("Noir S1 resolves to the reserved maintainer-hosted artwork filename", () => {
  assert.equal(deviceImage(null, "NOIR S1"), CDN + "noir-s1.png");
  assert.equal(deviceImage(null, "Noir Gear / NOIR S1"), CDN + "noir-s1.png");
});

test("Attack Shark X11 does not inherit K-snake artwork", () => {
  assert.equal(deviceImage(null, "Attack Shark X11"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Attack Shark X11 SE"), CDN + "unknown-device.png");
});

test("only the base X3 falls back to its local schematic before the placeholder", () => {
  const schematic = "/devices/attackshark-x3.svg";
  const candidates = deviceImageCandidates(null, "Attack Shark X3");
  assert.equal(candidates[0], CDN + "attackshark-x3.png");
  assert.deepEqual(candidates.slice(-2), [schematic, placeholderImage()]);
  for (const name of ["Attack Shark X3 Pro", "Attack Shark mouse (2.4 GHz receiver)", "PRO X3 SUPERSTRIKE"]) {
    assert.ok(!deviceImageCandidates(null, name).includes(schematic));
  }
});

test("Attack Shark X3 / X3 Pro resolve by name", () => {
  assert.equal(deviceImage(null, "Attack Shark X3"), CDN + "attackshark-x3.png");
  assert.equal(deviceImage(null, "Attack Shark X3 Pro"), CDN + "attackshark-x3.png");
  assert.equal(deviceImage(null, "Attack Shark X11"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Pulsar X3 Medium"), CDN + "pulsar-x2-v2.png");
});

test("the MCHOSE A7 V3 family gets its own render, not the V2's", () => {
  assert.equal(deviceImage(null, "MCHOSE A7 V3"), CDN + "mchose-a7-v3.png");
  assert.equal(deviceImage(null, "MCHOSE A7 V2"), CDN + "mchose-a7-v2.png");

  // The V3 receivers are shared with the K5, R7 and A5 V3, so a device
  // behind one with no matching name falls to the placeholder rather than
  // guessing it's an A7.
  const mchose = (productId: number): HIDDevice => ({ vendorId: 0x3837, productId } as HIDDevice);
  assert.equal(deviceImage(mchose(0x1014)), CDN + "unknown-device.png");
  assert.equal(deviceImage(mchose(0x1018)), CDN + "unknown-device.png");
});

test("an A7 V3 name is not swallowed by the A7 V2 fallback", () => {
  assert.equal(deviceImage(null, "MCHOSE A7 V3 Ultra+"), CDN + "mchose-a7-v3.png");
  assert.equal(deviceImage(null, "MCHOSE A7 V2 Ultra+"), CDN + "mchose-a7-v2.png");
});

test("the original MCHOSE A7 Ultra gets its own render", () => {
  // The wired 5253:0011 link and the 5253:1020 receiver both report "MCHOSE A7 Ultra".
  assert.equal(deviceImage(dev(0x5253, 0x0011), "MCHOSE A7 Ultra"), CDN + "mchose-a7-ultra.png");
  assert.equal(deviceImage(dev(0x5253, 0x1020), "MCHOSE A7 Ultra"), CDN + "mchose-a7-ultra.png");
  // The V2/V3 Ultra models are different shells and keep their own renders; A7X Ultra has none yet.
  assert.equal(deviceImage(null, "MCHOSE A7 V2 Ultra+"), CDN + "mchose-a7-v2.png");
  assert.equal(deviceImage(null, "MCHOSE A7 V3 Ultra+"), CDN + "mchose-a7-v3.png");
  assert.equal(deviceImage(null, "MCHOSE A7X Ultra"), CDN + "unknown-device.png");
});

test("Ninjutso Sora, Sora V2/V3 and TEN family resolve by name", () => {
  assert.equal(deviceImage(null, "Ninjutso Sora"), CDN + "ninjutso-sora.png");
  assert.equal(deviceImage(null, "Ninjutso Sora V2"), CDN + "ninjutso-sora-v2.png");
  assert.equal(deviceImage(null, "Ninjutso Sora V3"), CDN + "ninjutso-sora-v3.png");
  assert.equal(deviceImage(null, "Ninjutso TEN / TEN AIR"), CDN + "ninjutso-ten.png");
});

test("Incott G23V2Pro and Keychron M6 resolve by name", () => {
  assert.equal(deviceImage(null, "Esports G23V2Pro"), CDN + "incott-g23-v2-pro.png");
  assert.equal(deviceImage(null, "Keychron M6"), CDN + "keychron-m6.png");
});

test("every Incott family resolves its own render, base and Pro separately", () => {
  // The driver reads the model from the device and appends "Pro" when the
  // PAW3950 is fitted, so these are the names it actually reports.
  assert.equal(deviceImage(null, "Ghero"), CDN + "incott-ghero.png");
  assert.equal(deviceImage(null, "Ghero Pro"), CDN + "incott-ghero-pro.png");
  assert.equal(deviceImage(null, "G23"), CDN + "incott-g23.png");
  assert.equal(deviceImage(null, "G23 Pro"), CDN + "incott-g23-pro.png");
  assert.equal(deviceImage(null, "G24"), CDN + "incott-g24.png");
  assert.equal(deviceImage(null, "G24 Pro"), CDN + "incott-g24-pro.png");
  assert.equal(deviceImage(null, "G23V2"), CDN + "incott-g23-v2.png");
  assert.equal(deviceImage(null, "G23V2 Pro"), CDN + "incott-g23-v2-pro.png");
  assert.equal(deviceImage(null, "Zero 29"), CDN + "incott-zero-29.png");
  assert.equal(deviceImage(null, "Zero 29 Pro"), CDN + "incott-zero-29-pro.png");
  assert.equal(deviceImage(null, "Zero 39"), CDN + "incott-zero-39.png");
  assert.equal(deviceImage(null, "Zero 39 Pro"), CDN + "incott-zero-39-pro.png");
});

test("a looser Incott rule never swallows a tighter one", () => {
  // G23V2 must not fall into the plain G23 render, and neither base model may
  // be matched by its own Pro pattern or vice versa. Ordering is the only
  // thing keeping these apart.
  assert.notEqual(deviceImage(null, "G23V2"), CDN + "incott-g23.png");
  assert.notEqual(deviceImage(null, "G23V2 Pro"), CDN + "incott-g23-pro.png");
  assert.notEqual(deviceImage(null, "G23 Pro"), CDN + "incott-g23.png");
  assert.notEqual(deviceImage(null, "Ghero Pro"), CDN + "incott-ghero.png");
});

test("the wired product string resolves the same render as the read model", () => {
  // Wired with no identity read, the driver falls back to the tidied product
  // string — "Esports G23V2Pro", no separators at all.
  assert.equal(deviceImage(null, "Esports G23V2Pro"), CDN + "incott-g23-v2-pro.png");
  assert.equal(deviceImage(null, "incott Esports G23V2Pro mouse"), CDN + "incott-g23-v2-pro.png");
});

test("Incott names do not collide with other brands' renders", () => {
  assert.equal(deviceImage(null, "G PRO WIRELESS"), CDN + "logitech-gpro-wireless.png");
  assert.equal(deviceImage(null, "G203 LIGHTSYNC"), CDN + "logitech-g203.png");
  assert.equal(deviceImage(null, "G303 SHROUD"), CDN + "logitech-g303.png");
});

test("Keychron Hall-effect keyboards get the keyboard placeholder, not the mouse one", () => {
  assert.equal(deviceImage(null, "Keychron G6 HE 8K"), CDN + "keychron-g6-he.png");
  assert.equal(deviceImage(null, "Keychron TurboLink 8K"), CDN + "keychron-turbolink-8k.png");
  for (const name of ["Keychron J3 HE ANSI", "Keychron Carbon 60 HE 8K", "Keychron J2 TMR", "Keychron J3 HE ANSI (preview)"]) {
    assert.equal(deviceImage(null, name), "/devices/unknown-keyboard.png", name);
  }
  assert.equal(deviceImage(null, "Keychron M6"), CDN + "keychron-m6.png");
});

test("anything labelled a keyboard falls back to the keyboard placeholder", () => {
  assert.equal(deviceImage(null, "Arbiter Polar 65", "keyboard"), "/devices/unknown-keyboard.png");
  assert.equal(deviceImage(null, "Some Unknown Board", "keyboard"), "/devices/unknown-keyboard.png");
  assert.equal(deviceImage(null, "Generic Gaming Keyboard"), "/devices/unknown-keyboard.png");
  // A mouse with no art keeps the mouse placeholder.
  assert.equal(deviceImage(null, "Razer Basilisk V3"), CDN + "unknown-device.png");
  assert.equal(deviceImage(null, "Razer Basilisk V3", "mouse"), CDN + "unknown-device.png");
});

test("a keyboard with its own art keeps it", () => {
  assert.equal(deviceImage(null, "Keychron M6", "keyboard"), CDN + "keychron-m6.png");
});

test("the load-error placeholder follows the device kind", () => {
  assert.equal(placeholderImage(), CDN + "unknown-device.png");
  assert.equal(placeholderImage("mouse"), CDN + "unknown-device.png");
  assert.equal(placeholderImage("keyboard"), "/devices/unknown-keyboard.png");
});

test("Rival 650 diagram does not replace the generic product artwork", () => {
  for (const productId of [0x172b, 0x1726]) {
    const device = dev(0x1038, productId);
    assert.equal(deviceImage(device, "SteelSeries Rival 650 Wireless"), placeholderImage());
    assert.equal(isUnknownDevice(device, "SteelSeries Rival 650 Wireless"), true);
  }
});

test("the G915 X TKL has its own contained render, including behind a shared receiver", () => {
  assert.equal(deviceImage(undefined, "G915 X LIGHTSPEED TKL", "keyboard"), CDN + "logitech-g915-x-tkl.png");
  assert.notEqual(deviceImage(undefined, "G915 X LIGHTSPEED", "keyboard"), CDN + "logitech-g915-x-tkl.png");
});

test("AULA SC380 Pro resolves its own artwork by name", () => {
  assert.equal(deviceImage(null, "AULA SC380 Pro"), CDN + "aula-sc380-pro.png");
  assert.equal(deviceImage(null, "Aula SC380Pro"), CDN + "aula-sc380-pro.png");
  assert.equal(isUnknownDevice(null, "AULA SC380"), true);
});

test("AULA SC590 Pro resolves its hosted artwork by name", () => {
  assert.equal(deviceImage(null, "AULA SC590 Pro"), "https://img.openmouse.app/aula-sc590-pro.png");
  assert.equal(deviceImage(null, "AULA-SC590Pro"), "https://img.openmouse.app/aula-sc590-pro.png");
});

test("ROCCAT Kone XP resolves its hosted artwork by name, the Kone XP Air does not", () => {
  assert.equal(deviceImage(null, "ROCCAT Kone XP"), "https://img.openmouse.app/roccat-kone-xp.png");
  assert.notEqual(deviceImage(null, "ROCCAT Kone XP Air"), "https://img.openmouse.app/roccat-kone-xp.png");
});

test("SteelSeries Aerox 3 Wireless resolves to its artwork", () => {
  assert.equal(deviceImage(null, "SteelSeries Aerox 3 Wireless"), CDN + "steelseries-aerox-3-wireless.png");
  assert.equal(deviceImage(null, "Aerox 3 Wireless (wired mode)"), CDN + "steelseries-aerox-3-wireless.png");
  assert.equal(deviceImage(null, "Aerox 3 Wireless Gen 2"), CDN + "steelseries-aerox-3-wireless.png");
  assert.equal(deviceImage(null, "Aerox 3 Wireless CS2 Dragon Lore Edition (wired mode)"), CDN + "steelseries-aerox-3-wireless.png");
});

test("Xinmeng M3 resolves by name across USB, 2.4 GHz, and Bluetooth without claiming unrecognized RY6601 siblings", () => {
  assert.equal(deviceImage(null, "XINMENG M3"), CDN + "xinmeng-m3.png");
  assert.equal(deviceImage(dev(0x3151, 0x5043), "XINMENG-M3"), CDN + "xinmeng-m3.png");
  assert.equal(deviceImage(dev(0x3151, 0x5045), "XINMENG M3"), CDN + "xinmeng-m3.png");
  assert.equal(deviceImage(dev(0x3151, 0x503c), "XINMENG M3"), CDN + "xinmeng-m3.png");
  assert.equal(isUnknownDevice(null, "XINMENG M3"), false);
  // Shared ODM PIDs must not borrow Xinmeng M3 art before/without verified identity.
  assert.equal(deviceImage(dev(0x3151, 0x5045), "GearHub RY6601 mouse"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x3151, 0x5045), "2.4G Wireless Mouse"), CDN + "unknown-device.png");
});

test("Hitscan Hyperlight resolves to its CDN artwork", () => {
  assert.equal(deviceImage(null, "Hitscan Hyperlight"), CDN + "hitscan-hyperlight.png");
  assert.equal(deviceImage(null, "Hitscan mouse"), CDN + "hitscan-hyperlight.png");
});

test("EvoFox Phantom Air resolves by name without claiming generic 0x30fa:0x1440 siblings", () => {
  assert.equal(deviceImage(null, "EvoFox Phantom Air"), CDN + "evofox-phantom-air.png");
  assert.equal(deviceImage(null, "EvoFox Phantom Air (Wired)"), CDN + "evofox-phantom-air.png");
  assert.equal(isUnknownDevice(null, "EvoFox Phantom Air"), false);
  assert.equal(isUnknownDevice(dev(0x30fa, 0x1440), "USB GAMING MOUSE"), true);
});

test("K721WRB artwork is keyed to the confirmed retail name instead of the shared USB ID", () => {
  const schematic = CDN + "redragon-k721wrb.png";
  assert.equal(deviceImage(dev(0x0416, 0x7372), "Redragon K721WRB", "keyboard"), schematic);
  assert.equal(deviceImage(null, "Redragon K721WRB (preview data)", "keyboard"), schematic);
  assert.notEqual(deviceImage(dev(0x0416, 0x7372), "Gaming keyboard", "keyboard"), schematic);
  assert.notEqual(deviceImage(dev(0x2e3c, 0xc365), "Redragon K721WRB-RGB-M", "keyboard"), schematic);
});

test("Redragon M913 Impact Elite resolves to its CDN artwork", () => {
  assert.equal(deviceImage(null, "Redragon Impact Elite"), CDN + "redragon-m913.png");
  assert.equal(deviceImage(null, "Redragon M913"), CDN + "redragon-m913.png");
});

test("Redragon M910-KS and IROK MG68 resolve by name without claiming shared 3151:502d siblings", () => {
  assert.equal(deviceImage(dev(0x258a, 0x002f), "Redragon M910-KS"), CDN + "redragon-m910-ks.png");
  assert.equal(deviceImage(dev(0x258a, 0x002e), "Redragon Ranger Lite"), CDN + "redragon-m910-ks.png");
  assert.equal(deviceImage(dev(0x3151, 0x502d), "IROK MG68", "keyboard"), CDN + "irok-mg68.png");
  assert.notEqual(deviceImage(dev(0x3151, 0x502d), "Attack Shark R82 HE", "keyboard"), CDN + "irok-mg68.png");
  assert.notEqual(deviceImage(dev(0x3151, 0x502d), "Attack Shark X68 HE", "keyboard"), CDN + "irok-mg68.png");
});

test("VortexSeries IGNIX F3 Pro resolves by verified name across wired and wireless without claiming shared 0xfa60 siblings", () => {
  const art = CDN + "vortexseries-ignix-f3-pro.png";
  assert.equal(deviceImage(dev(0x1d57, 0x211b), "VortexSeries IGNIX F3 Pro (Wired)"), art);
  assert.equal(deviceImage(dev(0x1d57, 0xfa60), "VortexSeries IGNIX F3 Pro (Wireless)"), art);
  assert.equal(isUnknownDevice(dev(0x1d57, 0xfa60), "VortexSeries IGNIX F3 Pro (Wireless)"), false);
  assert.equal(deviceImage(dev(0x1d57, 0xfa60), "2.4G Wireless Device"), CDN + "unknown-device.png");
  assert.equal(deviceImage(dev(0x1d57, 0xfa60), "Attack Shark mouse (2.4 GHz receiver)"), CDN + "unknown-device.png");
  assert.equal(isUnknownDevice(null, "VortexSeries IGNIX F3"), true);
});

test("AQIRYS Polaris resolves by name, without claiming the NYX", () => {
  assert.equal(deviceImage(null, "AQIRYS Polaris"), CDN + "aqirys-polaris.png");
  assert.notEqual(deviceImage(null, "AQIRYS NYX"), CDN + "aqirys-polaris.png");
});

test("HyperX Pulsefire Haste 2 S resolves to its own render, distinct from gen-1 Haste", () => {
  assert.equal(deviceImage(dev(0x03f0, 0x0bb8), "HyperX Pulsefire Haste 2 S"), CDN + "hyperx-pulsefire-haste-2-s.png");
  assert.equal(deviceImage(dev(0x03f0, 0x0ab8), "HyperX Pulsefire Haste 2 S"), CDN + "hyperx-pulsefire-haste-2-s.png");
  assert.equal(deviceImage(null, "HyperX Pulsefire Haste"), CDN + "hyperx-pulsefire-haste.png");
});

test("AJAZZ AK820 Pro resolves by reported name on wired and 2.4G without claiming non-Pro AK820", () => {
  assert.equal(deviceImage(dev(0x0c45, 0x8009), "AJAZZ AK820 Pro", "keyboard"), CDN + "ajazz-ak820-pro.png");
  assert.equal(deviceImage(dev(0x0c45, 0xfefe), "AJAZZ AK820 Pro (2.4G)", "keyboard"), CDN + "ajazz-ak820-pro.png");
  assert.notEqual(deviceImage(dev(0x1a2c, 0x9605), "Ajazz AK820 (Wired)", "keyboard"), CDN + "ajazz-ak820-pro.png");
});

test("ARDOR GAMING Ulta resolves by reported name without claiming shared Areson siblings", () => {
  assert.equal(deviceImage(dev(0x25a7, 0xfa7c), "ARDOR GAMING Ulta"), CDN + "ardor-gaming-ulta.png");
  assert.equal(deviceImage(dev(0x25a7, 0xfa7b), "ARDOR GAMING Ulta"), CDN + "ardor-gaming-ulta.png");
  assert.notEqual(deviceImage(dev(0x25a7, 0xfa7c), "Pulsar 2.4G Receiver"), CDN + "ardor-gaming-ulta.png");
});

test("Blade II artwork follows the selected model on the shared ULX receiver", () => {
  const dongle = dev(0x361d, 0x0100);
  assert.deepEqual(BLADE_SHELLS.map((s) => [s.color, s.mode]), [
    ["Carbon", "Extreme"], ["Carbon", "Joined"], ["Mercury", "Extreme"], ["Mercury", "Joined"],
  ]);
  for (const shell of BLADE_SHELLS) {
    saveSelectedDeviceModel(BLADE_MODEL, shell.image);
    assert.equal(bladeShell(), shell);
    const url = CDN + `zeromouse-blade-ii-${shell.color.toLowerCase()}-${shell.mode.toLowerCase()}.png`;
    assert.equal(deviceImageCandidates(dongle, BLADE_MODEL)[0], url);
    assert.equal(deviceImage(dev(0x361d, 0x0104), BLADE_MODEL), url);
  }
  saveSelectedDeviceModel(BLADE_MODEL, null);
  assert.equal(deviceImage(dongle, "Finalmouse UltralightX"), CDN + "finalmouse-ulx.png");
});
