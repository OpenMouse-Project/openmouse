import assert from "node:assert/strict";
import test from "node:test";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import {
  applySharedModelOverride,
  loadSelectedDeviceModel,
  resolveSharedFamilyModel,
  saveSelectedDeviceModel,
  SHARED_FAMILY_MODELS,
  sharedModelFamilyOf,
  sharedModelDpiOptions,
} from "./shared-models.ts";

test("Blade II shares ULX receiver settings without renaming other mice", () => {
  const base: MouseStatus = {
    brand: "Finalmouse", name: "Finalmouse UltralightX", ui: { family: "finalmouse-ulx" },
    batteryPercent: null, batteryState: "Unknown", activeProfile: null, liftOffDistance: null, dpi: 1600,
    connectionType: "Wireless", pollingRateHz: 8000,
  };
  assert.equal(applySharedModelOverride(base, null), base);
  assert.deepEqual(applySharedModelOverride(base, "Zeromouse Blade II"), {
    ...base, name: "Zeromouse Blade II",
  });
  assert.equal(resolveSharedFamilyModel("finalmouse-slx", "Zeromouse Blade II"), null);
});

function a825Status(): MouseStatus {
  return {
    brand: "Sades",
    name: "USB GAMING MOUSE",
    ui: { family: "sades-a825" },
    batteryPercent: null,
    batteryState: "Unknown",
    dpi: 1600,
    pollingRateHz: 1000,
    activeProfile: 1,
    connectionType: "Wired",
  };
}

test("SHARED_FAMILY_MODELS includes Attack Shark X3/R1/X6 for attackshark-1d57 and honors sharedModelFamily", () => {
  const models = SHARED_FAMILY_MODELS["attackshark-1d57"] ?? [];
  assert.deepEqual(models.map((m) => m.name), ["Attack Shark X3", "Attack Shark R1", "Attack Shark X6"]);
  const raw: MouseStatus = {
    brand: "Attack Shark",
    name: "Attack Shark mouse (wired)",
    ui: { family: "attackshark", sharedModelFamily: "attackshark-1d57" },
    batteryPercent: null,
    batteryState: "Unknown",
    dpi: 1600,
    pollingRateHz: 1000,
    activeProfile: null,
    connectionType: "Wired",
  };
  assert.equal(sharedModelFamilyOf(raw), "attackshark-1d57");
  assert.equal(applySharedModelOverride(raw, "Attack Shark X3")?.name, "Attack Shark X3");
});

test("SHARED_FAMILY_MODELS includes EvoFox Phantom Air for sades-a825", () => {
  const models = SHARED_FAMILY_MODELS["sades-a825"] ?? [];
  assert.equal(models.some((m) => m.name === "EvoFox Phantom Air" && m.brand === "Amkette"), true);
});

test("resolveSharedFamilyModel matches known models and ignores unknown ones", () => {
  assert.deepEqual(resolveSharedFamilyModel("sades-a825", "EvoFox Phantom Air"), {
    name: "EvoFox Phantom Air",
    brand: "Amkette",
  });
  assert.equal(resolveSharedFamilyModel("sades-a825", "Unknown Mouse"), null);
  assert.equal(resolveSharedFamilyModel("other-family", "EvoFox Phantom Air"), null);
});

test("applySharedModelOverride overrides brand and name without mutating input", () => {
  const base = a825Status();
  const overridden = applySharedModelOverride(base, "EvoFox Phantom Air");
  assert.equal(overridden?.name, "EvoFox Phantom Air");
  assert.equal(overridden?.brand, "Amkette");
  assert.equal(base.name, "USB GAMING MOUSE");
  assert.equal(applySharedModelOverride(base, null), base);
  assert.equal(applySharedModelOverride(null, "EvoFox Phantom Air"), null);
});

test("loadSelectedDeviceModel and saveSelectedDeviceModel persist per device key and handle missing storage", () => {
  const store = new Map<string, string>();
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      get length() { return store.size; },
      clear() { store.clear(); },
      getItem(k: string) { return store.get(k) ?? null; },
      key(i: number) { return [...store.keys()][i] ?? null; },
      removeItem(k: string) { store.delete(k); },
      setItem(k: string, v: string) { store.set(k, v); },
    },
  });
  try {
    assert.equal(saveSelectedDeviceModel("sades-a825", "EvoFox Phantom Air", "path-a"), true);
    assert.equal(saveSelectedDeviceModel("sades-a825", "Sades Kaze", "path-b"), true);
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-a"), "EvoFox Phantom Air");
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-b"), "Sades Kaze");
    assert.equal(loadSelectedDeviceModel("sades-a825"), null);
    assert.equal(saveSelectedDeviceModel("sades-a825", null, "path-a"), true);
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-a"), null);
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-b"), "Sades Kaze");
  } finally {
    if (prevDesc) {
      Object.defineProperty(globalThis, "localStorage", prevDesc);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});

test("saveSelectedDeviceModel retains session selection when localStorage.setItem throws", () => {
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      get length() { return 0; },
      clear() {},
      getItem() { return null; },
      key() { return null; },
      removeItem() {},
      setItem() { throw new Error("QuotaExceededError"); },
    },
  });
  try {
    assert.equal(saveSelectedDeviceModel("sades-a825", "EvoFox Phantom Air", "path-throw"), false);
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-throw"), "EvoFox Phantom Air");
    assert.equal(saveSelectedDeviceModel("sades-a825", null, "path-throw"), false);
    assert.equal(loadSelectedDeviceModel("sades-a825", "path-throw"), null);
  } finally {
    if (prevDesc) {
      Object.defineProperty(globalThis, "localStorage", prevDesc);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});

test("Shadow X Pro limits the editor without changing the receiver configuration", () => {
  const raw: MouseStatus = {
    ...a825Status(),
    name: "USB Receiver",
    brand: "K-snake",
    ui: {
      family: "ksnake",
      dpiStageEditor: { minDpi: 200, maxDpi: 12000, stepDpi: 100, maxStages: 6, countEditable: false },
    },
    dpiStages: [800, 1200, 1600, 3200, 5000, 12000],
    activeDpiStage: 4,
    dpi: 5000,
  };
  const options = [100, 200, 800, 1200, 1600, 3200, 6400, 6500, 12000];
  const chosen = applySharedModelOverride(raw, "EvoFox Shadow X Pro");
  assert.equal(chosen?.brand, "Amkette");
  assert.equal(chosen?.ui?.defaultDisplayName, "EvoFox Shadow X Pro");
  assert.deepEqual(chosen?.ui?.dpiStageEditor, {
    minDpi: 200, maxDpi: 6400, stepDpi: 100, maxStages: 5, countEditable: false,
  });
  assert.deepEqual(chosen?.dpiStages, [800, 1200, 1600, 3200, 5000, 12000]);
  assert.equal(chosen?.dpi, 5000);
  assert.deepEqual(sharedModelDpiOptions(options, chosen), [200, 800, 1200, 1600, 3200, 6400]);
  assert.equal(applySharedModelOverride(raw, null), raw);
  assert.equal(raw.dpiStages?.[5], 12000);
  assert.equal(raw.ui?.dpiStageEditor?.maxDpi, 12000);
  assert.equal(sharedModelDpiOptions(options, raw), options);
  for (const name of ["NOIR S1", "NOIR E1"]) {
    const identified = { ...raw, name };
    assert.equal(applySharedModelOverride(identified, "EvoFox Shadow X Pro"), identified);
  }
  const sixth = applySharedModelOverride({ ...raw, activeDpiStage: 5, dpi: 12000 }, "EvoFox Shadow X Pro");
  assert.equal(sixth?.dpiStages?.[sixth.activeDpiStage!], 12000);
  const noir = { ...raw, brand: "Noir Gear" as const, name: "M2-NEX" };
  assert.equal(applySharedModelOverride(noir, "EvoFox Shadow X Pro"), noir);
});

test("identical WebHID receivers have independent model selections", () => {
  const a = { vendorId: 0xa8a5, productId: 0x2255, productName: "USB Receiver" };
  const b = { ...a };
  assert.equal(saveSelectedDeviceModel("ksnake", "EvoFox Shadow X Pro", a), false);
  assert.equal(loadSelectedDeviceModel("ksnake", b), null);
  saveSelectedDeviceModel("ksnake", "K-snake X11", b);
  saveSelectedDeviceModel("ksnake", null, b);
  assert.equal(loadSelectedDeviceModel("ksnake", a), "EvoFox Shadow X Pro");
});
