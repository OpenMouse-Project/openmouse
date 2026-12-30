import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as snapshots from "../../device/game-profile-snapshot.ts";
import * as oldNames from "../../device/old-device-names.ts";

function harness(saved = "Same model", profiles: unknown[] = []) {
  let mouse = "Same model";
  let ui: object | undefined;
  let rate = 1000;
  let owner: object | null = {};
  let listener: (value: unknown) => void = () => {};
  const refs: { current: unknown }[] = [];
  const effects: { deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0;
  let effectCursor = 0;
  const calls: { snapshot: unknown; owner: unknown; resolve: (result: string) => void }[] = [];
  const toasts: unknown[][] = [];
  let restorePending = false;
  let restoreCalls = 0;
  let draftOpen = false;
  let maxDpi = Infinity;
  let deviceStatus: { name: string; dpi: number; connectionType?: string; ui?: { family?: string; valuesVerified?: boolean; x11ConfigurationAvailable?: boolean } } = { name: "Same model", dpi: 800 };
  const control = { getGameProfileOwner: () => owner, isGameProfileOwner: (value: unknown) => value === owner, hasGameProfileApplyToRestore: () => restorePending, restoreGameProfileApply: async () => { restoreCalls += 1; restorePending = false; }, fitGameProfileToModel: (profile: { dpi?: number }) => (profile.dpi != null && profile.dpi > maxDpi ? { ...profile, dpi: maxDpi } : profile), flashGameProfileSnapshot: (snapshot: unknown, target: unknown) => new Promise<string>((resolve) => calls.push({ snapshot, owner: target, resolve })), pushToast: (...args: unknown[]) => toasts.push(args) };
  const exports = {};
  const source = readFileSync(new URL("./useBridgeProfileApplier.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: (name: string) => {
    if (name === "react") return {
      useRef: (initial: unknown) => refs[cursor++] ??= { current: initial },
      useEffect: (effect: () => unknown, deps?: unknown[]) => {
        const slot = effectCursor++;
        const previous = effects[slot];
        const changed = !previous || !deps || !previous.deps || deps.some((value, index) => value !== previous.deps?.[index]);
        if (!changed) return;
        previous?.cleanup?.();
        const cleanup = effect();
        effects[slot] = { deps, cleanup: typeof cleanup === "function" ? cleanup as () => void : undefined };
      },
    };
    if (name.endsWith("controller")) return control;
    if (name.endsWith("/bridge")) return { bridgeProfiles: async () => profiles };
    if (name.endsWith("bridge-status-store")) return { subscribeBridgeStatus: (callback: typeof listener) => { listener = callback; return () => {}; } };
    if (name.endsWith("game-profile-snapshot")) return snapshots;
    if (name.endsWith("old-device-names")) return oldNames;
    if (name.endsWith("i18n/index")) return { t: (_locale: string, key: string) => key };
    throw new Error(`Unexpected import ${name}`);
  } });
  const render = (dpi = 800) => {
    cursor = 0;
    effectCursor = 0;
    (exports as any).useBridgeProfileApplier({
      deviceStatus: { name: mouse, dpi, pollingRateHz: rate, connectionType: deviceStatus.connectionType, ui: ui ?? deviceStatus.ui },
      gameProfileDraft: draftOpen,
      preferences: { locale: "en" },
    });
  };
  render();
  return {
    calls, toasts, render, restoreCalls: () => restoreCalls,
    rename(name: string, status: { dpi?: number; pollingRateHz?: number; ui?: object } = {}) {
      mouse = name;
      ui = status.ui;
      rate = status.pollingRateHz ?? 1000;
      deviceStatus = { name, dpi: status.dpi ?? deviceStatus.dpi, ui: status.ui };
      render(status.dpi);
    },
    switchDevice(renderNow = true) { owner = {}; if (renderNow) render(1200); },
    owner: () => owner,
    setRestorePending(value: boolean) { restorePending = value; },
    setDraftOpen(value: boolean) { draftOpen = value; },
    limitDpi(value: number) { maxDpi = value; },
    setStatus(next: typeof deviceStatus) {
      deviceStatus = next;
      mouse = next.name;
      ui = next.ui;
    },
    notify(active = true, game = "Game", dpi = 1600) {
      listener({ activeProfile: active ? { application: { name: game }, device: { name: saved }, settings: { dpi } } : null });
    },
  };
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("bridge events before the new render cannot capture the previous device status", async () => {
  const h = harness();
  h.notify(); h.calls[0].resolve("written"); await settle();
  h.switchDevice(false); h.notify();
  assert.equal(h.calls.length, 1);
  h.render(1200); h.notify();
  assert.equal(h.calls.length, 2);
  h.calls[1].resolve("written"); await settle(); h.notify(false);
  assert.equal((h.calls[2].snapshot as any).dpi, 1200);
});

test("profile originals cannot be restored onto another same-name mouse", async () => {
  const h = harness();
  h.notify();
  assert.equal(h.calls[0].owner, h.owner());
  h.calls[0].resolve("written"); await settle();
  h.switchDevice(); h.notify(false);
  assert.equal(h.calls.length, 1);
  h.notify();
  assert.equal(h.calls.length, 2);
  h.calls[1].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[2].snapshot as any).dpi, 1200);
});

test("delayed apply completion does not commit ownership or toast after selection changes", async () => {
  const h = harness();
  h.notify(); h.switchDevice();
  h.calls[0].resolve("written"); await settle();
  assert.equal(h.toasts.length, 0);
  h.notify(false);
  assert.equal(h.calls.length, 1);
  h.notify(); assert.equal(h.calls.length, 2);
});

test("delayed restore completion cannot clear the next device's profile state", async () => {
  const h = harness();
  h.notify(); h.calls[0].resolve("written"); await settle();
  h.notify(false); assert.equal(h.calls.length, 2);
  h.switchDevice(); h.notify();
  h.calls[1].resolve("written"); await settle();
  h.notify();
  assert.equal(h.calls.length, 3);
  h.calls[2].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[3].snapshot as any).dpi, 1200);
  assert.equal(h.toasts.filter((args) => args[1] === "bridge.profileRestored").length, 0);
});

for (const result of ["failed", "partial"]) {
  test(`${result} profile writes stay retryable without a success toast`, async () => {
    const h = harness();
    h.notify(); h.calls[0].resolve(result); await settle();
    assert.equal(h.toasts.length, 0);
    h.notify();
    assert.equal(h.calls.length, 2);
  });
}

test("partial apply retains the pre-profile baseline across a successful retry", async () => {
  const h = harness();
  h.notify(); h.calls[0].resolve("partial"); await settle();
  h.render(1600); h.notify();
  assert.equal(h.calls.length, 2);
  h.calls[1].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[2].snapshot as any).dpi, 800);
});

test("partial apply restores the original baseline even if the game stops before retry", async () => {
  const h = harness();
  h.notify(); h.calls[0].resolve("partial"); await settle();
  h.render(1600); h.notify(false);
  assert.equal(h.calls.length, 2);
  assert.equal((h.calls[1].snapshot as any).dpi, 800);
});

for (const result of ["failed", "partial"]) {
  test(`${result} restoration retains the original baseline and retries without a restore toast`, async () => {
    const h = harness();
    h.notify(); h.calls[0].resolve("written"); await settle();
    h.notify(false); h.calls[1].resolve(result); await settle();
    assert.equal(h.toasts.filter((args) => args[1] === "bridge.profileRestored").length, 0);
    h.notify(false);
    assert.equal(h.calls.length, 3);
    assert.equal((h.calls[2].snapshot as any).dpi, 800);
  });
}

test("automatic apply waits until Apply now restore has put the originals back", async () => {
  const h = harness();
  h.setRestorePending(true);
  h.notify();
  assert.equal(h.calls.length, 0);
  await settle();
  assert.equal(h.restoreCalls(), 1);
  h.render(800);
  assert.equal(h.calls.length, 1);
  assert.equal((h.calls[0].snapshot as any).dpi, 1600);
  h.calls[0].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[1].snapshot as any).dpi, 800);
});

test("automatic apply does not restore while a game-profile draft is open", async () => {
  const h = harness();
  h.setDraftOpen(true);
  h.setRestorePending(true);
  h.render(800);
  h.notify();
  await settle();
  assert.equal(h.restoreCalls(), 0);
  assert.equal(h.calls.length, 0);
});

test("automatic apply waits until a sleeping Attack Shark reports verified values", async () => {
  const h = harness();
  h.setStatus({ name: "Same model", dpi: 800, ui: { family: "attackshark", valuesVerified: false } });
  h.render(800);
  h.notify();
  assert.equal(h.calls.length, 0);
  h.setStatus({ name: "Same model", dpi: 800, ui: { family: "attackshark", valuesVerified: true } });
  h.render(800);
  assert.equal(h.calls.length, 1);
  assert.equal((h.calls[0].snapshot as any).dpi, 1600);
});

test("automatic apply waits for a wireless Attack Shark that has not answered its DPI yet", () => {
  const asleep = harness();
  const unread = { name: "Same model", dpi: 0, connectionType: "Wireless", ui: { family: "attackshark", x11ConfigurationAvailable: true } };
  asleep.setStatus(unread);
  asleep.render(0);
  asleep.notify();
  assert.equal(asleep.calls.length, 0);
  asleep.setStatus({ ...unread, dpi: 800 });
  asleep.render(800);
  assert.equal(asleep.calls.length, 1);

  for (const status of [{ ...unread, ui: { family: "attackshark", x11ConfigurationAvailable: false } }, { ...unread, connectionType: "Wired" }]) {
    const never = harness();
    never.setStatus(status);
    never.render(0);
    never.notify();
    assert.equal(never.calls.length, 1);
  }
});

test("a failed profile write waits for the next Bridge poll instead of retrying on every snapshot", async () => {
  const h = harness();
  h.notify();
  h.calls[0].resolve("failed"); await settle();
  h.render(1600);
  assert.equal(h.calls.length, 1);
  h.notify();
  assert.equal(h.calls.length, 2);
});

test("a rejected setter keeps originals when the hardware may have changed before rejecting", async () => {
  const h = harness();
  h.notify(); h.calls[0].resolve("failed"); await settle();
  h.render(1600); h.notify();
  h.calls[1].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[2].snapshot as any).dpi, 800);
});

test("a profile saved under a mouse's old name applies once the mouse is identified", async () => {
  const h = harness("Attack Shark R1");
  h.rename("Attack Shark X11"); h.notify(); await settle();
  h.rename("Attack Shark mouse (2.4 GHz receiver)", { dpi: 0 }); h.notify(); await settle();
  assert.equal(h.calls.length, 0);
  h.rename("Attack Shark X3"); h.notify(); await settle();
  assert.equal(h.calls.length, 1);
  h.calls[0].resolve("written"); await settle();
  h.notify(); await settle(); h.notify(false);
  assert.equal(h.calls.length, 2);
  assert.equal((h.calls[1].snapshot as any).dpi, 800);
});

test("a profile saved before the mouse was identified restores the values read afterwards", async () => {
  const h = harness("Attack Shark mouse (2.4 GHz receiver)");
  h.rename("Attack Shark mouse (2.4 GHz receiver)", { ui: { x11ConfigurationAvailable: true } }); h.notify();
  assert.equal(h.calls.length, 0);
  h.rename("Attack Shark mouse (2.4 GHz receiver)", { dpi: 0 }); h.notify();
  assert.equal(h.calls.length, 1);
  h.calls[0].resolve("unchanged"); await settle();
  h.rename("Attack Shark R1", { dpi: 900 }); h.notify(); await settle();
  assert.equal(h.calls.length, 2);
  h.calls[1].resolve("written"); await settle();
  h.notify(false);
  assert.equal((h.calls[2].snapshot as any).dpi, 900);
});

test("a mouse's own profile wins over one saved under its old name", async () => {
  const own = (enabled: boolean) => [{ application: { name: "Other" }, device: { name: "Attack Shark X3" }, settings: { dpi: 400 } }, { application: { name: "game" }, device: { name: "Attack Shark X3" }, enabled, settings: { dpi: 3200 } }];
  const on = harness("Attack Shark R1", own(true));
  on.rename("Attack Shark X3"); on.notify(); await settle();
  assert.equal(on.calls.length, 1);
  assert.equal((on.calls[0].snapshot as any).dpi, 3200);
  on.calls[0].resolve("written"); await settle();
  on.notify(); await settle();
  assert.equal(on.calls.length, 1);
  const off = harness("Attack Shark R1", own(false));
  off.rename("Attack Shark X3"); off.notify(); await settle();
  assert.equal(off.calls.length, 0);
});

test("a profile looked up for one mouse is not written to the next one", async () => {
  const h = harness("Attack Shark R1");
  h.rename("Attack Shark X3"); h.notify(); h.switchDevice(); await settle();
  assert.equal(h.calls.length, 0);
});

test("the profile the game page shows for a mouse is the one applied", async () => {
  const entry = (name: string, dpi: number, enabled: boolean) => ({ application: { name: "Game" }, device: { name }, enabled, settings: { dpi } });
  const neutral = "Attack Shark mouse (2.4 GHz receiver)";
  const off = harness("Attack Shark R1", [entry("Attack Shark R1", 1600, true), entry(neutral, 900, false)]);
  off.rename("Attack Shark X3"); off.notify(); await settle();
  assert.equal(off.calls.length, 0);
  const on = harness("Attack Shark R1", [entry("Attack Shark R1", 1600, true), entry(neutral, 900, true)]);
  on.rename("Attack Shark X3"); on.notify(); await settle();
  assert.equal((on.calls[0].snapshot as any).dpi, 900);
});

test("a mouse's own focus-only profile is not applied while only the old one is active", async () => {
  const h = harness("Attack Shark R1", [{ application: { name: "Game", activation: "focused" }, device: { name: "Attack Shark X3" }, settings: { dpi: 3200 } }]);
  h.rename("Attack Shark X3"); h.notify(); await settle();
  assert.equal(h.calls.length, 0);
});

test("a first game's DPI is not given back as the mouse's own when that was never read", async () => {
  const h = harness();
  h.render(0); h.notify();
  h.calls[0].resolve("written"); await settle();
  h.render(1600); h.notify(true, "Other", 400);
  h.calls[1].resolve("written"); await settle();
  h.render(400); h.notify(false);
  assert.deepEqual({ ...(h.calls[2].snapshot as object) }, {});
});

test("a mouse gets its own profile when another one on the same receiver is listed first", async () => {
  const entry = (name: string, dpi: number) => ({ application: { name: "Game" }, device: { name }, settings: { dpi } });
  const h = harness("Attack Shark X3", [entry("Attack Shark X3", 1600), entry("Attack Shark R1", 800)]);
  h.rename("Attack Shark R1"); h.notify(); await settle();
  assert.equal((h.calls[0].snapshot as any).dpi, 800);
  const none = harness("Attack Shark X3", [entry("Attack Shark X3", 1600)]);
  none.rename("Attack Shark R1"); none.notify(); await settle();
  assert.equal(none.calls.length, 0);
});

test("a game that closes while its profile is looked up does not get it applied", async () => {
  const h = harness("Attack Shark R1");
  h.rename("Attack Shark X3"); h.notify(); h.notify(false); await settle();
  assert.equal(h.calls.length, 0);
});

test("a mouse identified while its profile is looked up gets the one under its new name", async () => {
  const entry = (name: string, dpi: number) => ({ application: { name: "Game" }, device: { name }, settings: { dpi } });
  const neutral = "Attack Shark mouse (2.4 GHz receiver)";
  const h = harness("Attack Shark R1", [entry(neutral, 900), entry("Attack Shark X3", 3200)]);
  h.rename(neutral); h.notify(); h.rename("Attack Shark X3"); await settle();
  assert.deepEqual(h.calls.map((call) => (call.snapshot as any).dpi), [3200]);
});

test("a profile above the chosen model's DPI limit is lowered and the originals come back", async () => {
  const h = harness();
  h.limitDpi(6400);
  h.notify(true, "Game", 8000);
  assert.equal((h.calls[0].snapshot as any).dpi, 6400);
  h.calls[0].resolve("written"); await settle();
  h.render(6400); h.notify(false);
  assert.equal((h.calls[1].snapshot as any).dpi, 800);
});
