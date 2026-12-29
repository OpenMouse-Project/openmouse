import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// JS raised from 2_800_000: posthog-js (anonymous analytics, src/platform/analytics.ts,
// the no-external build so nothing is injected past Trusted Types) added about 385 kB;
// measured 3_171_143 bytes with it.
//
// 2026-10-25 code split (issue #140): posthog, the driver registry and the
// secondary pages (settings, hardware test, games, dialogs) moved behind
// dynamic import() boundaries, so the .js total now spans the initial chunk
// plus lazy chunks. MAIN_CHUNK_BUDGET_BYTES bounds main-*.js — the bytes the
// first paint waits on — so new drivers landing in the registry grow the lazy
// chunk, not the initial load. The total budget is unchanged: shipped bytes
// still count, only later.
// 2026-10-27: The locally linked keyboard-protocol Wooting driver and its
// panel (default and per-key actuation save, keyboard map) take total JS past the old 3.2 MB cap. Measured: 3,408,090 bytes.
// 2026-10-27: Descriptor-driven effect editors, chunked AKC editor, typed
// RGB/profile surfaces and their strings. Measured: 3,474,377 bytes.
// 2026-10-29: Razer, Logitech and SteelSeries keyboard HID clients and panels
// add three real device protocols. Measured: 3,558,003 bytes across all
// chunks, with the main chunk at 1,149,146 bytes (below its existing cap).
// 2026-10-30: Keychron Hall-effect panel (key map, response curve graph) adds
// styles/areas/keychron.css, about 3 kB. Measured: 164,771 bytes of CSS before the
// bump; the lazy layout tables add a 251 kB chunk of JS (main grew 6.7 kB).
// 2026-10-30: Arbiter Studio controls and Keychron Hall-effect controls together
// add two keyboard workspaces, layouts, localized strings and device artwork.
// Measured after merging both: 168,860 bytes CSS, 3,652,136 bytes JS;
// main is 1,288,217 bytes, below its existing cap.
//
// 2026-10-31: VIA keyboard support adds the keycode tables, the definition
// parser, macro/encoder/lighting editors and their strings, about 82 kB of JS
// (3,734,304 bytes measured); it is lazy-loaded, main stays under its cap.
//
// 2026-11-04: @openmouse/protocol 0.49.0 -> 0.51.x adds the Hitscan web
// protocol driver, Amkette XS, Attack Shark X3 Pro, MCHOSE A7 Ultra and
// L7 Pro+, Paro Aurora and Corsair Scimitar RGB Elite, about 70 kB of JS
// (3,743,762 -> 3,813,797 bytes measured); main is 1,384,701 bytes, below its cap.
//
// 2026-11-06: Incott macro card (library, recorder, step editor, button
// assignment) and its strings in every locale add about 33 kB of JS, measured
// against the protocol build it needs: 3,892,361 -> 3,925,511 bytes (the rest
// of that build's growth is protocol drivers released since 0.52.0). Main is
// 1,431,450 bytes, below its cap; CSS is 169,383 bytes, below its cap.
//
// 2026-11-07: @openmouse/protocol 0.52.0 -> 0.58.0 (six releases of new and
// extended drivers) adds about 77.5 kB of JS (3,816,912 -> 3,894,416 bytes
// measured in the Update Mouse Protocol workflow); main grew 27.7 kB to
// 1,413,917 bytes, below its cap. 3.95 MB leaves room for one more release.
export const BUDGET_BYTES: Record<string, number> = {
  // G6 HE/receiver panels, travel charts, battery tooltips and OLED theme,
  // with protocol 0.60.0: measured 177,450 bytes CSS and 3,992,589 bytes JS.
  // Main stays at 1,459,853 bytes, below its existing separate cap.
  // 2026-11-26: @openmouse/protocol 0.60.0 -> 0.62.0 (Kmart, G-Wolves receiver
  // names, Attack Shark X11 read-back, UtechSmart Venus, Cosmic Byte Kilonova
  // and the other drivers merged for this release) and keyboard-protocol
  // 1.7.0 -> 1.8.0 (ATK, MCHOSE, Glorious, Arbiter user mode) add 121,607 bytes
  // of JS (3,997,595 -> 4,119,202 measured); main grew to 1,494,869 bytes,
  // below its cap. 4.2 MB leaves room for one more protocol release.
  // 2026-11-26: Glorious keyboards on stock firmware (GMMK Pro, GMMK 2, GMMK 3,
  // HE, Numpad, GMBK, Eternal): model and key position tables, factory key
  // maps, the key deck, macro recorder and their strings add 1,172 bytes of
  // CSS (177,456 -> 178,628) and 58,744 bytes of JS (4,119,202 -> 4,177,946)
  // against keyboard-protocol 1.8.0; main grew 42,727 bytes to 1,537,596,
  // below its cap.
  // 2026-11-26: Rival 650 button editor, its localized labels, fresh read before
  // applying and the wireless persistence note add 135 bytes of CSS and 16,373
  // bytes of JS (4,177,946 -> 4,194,319); main grew to 1,543,844 bytes.
  // 2026-11-26: Xiaomi Mi Gaming Mouse (combo remapping, macro editor and tab,
  // product photo, strings in every locale) adds 1,624 bytes of CSS
  // (178,628 -> 180,252) and 55,745 bytes of JS (4,177,946 -> 4,233,691); main
  // grew to 1,568,467 bytes, below its cap. 4.3 MB also leaves room for the
  // Rival 650 button editor (#1589, about 16 kB).
  // 2026-11-26: MCHOSE Ace 68 Air panel (per-key travel and live depth,
  // keymap on four layers, macros, DKS/mod-tap/toggle/SOCD, lighting and
  // per-key colours, calibration, profile files, preview fixture, strings in
  // every locale). The panel and its driver are lazy-loaded; they add 270,881
  // bytes of JS (4,233,784 -> 4,504,665) and 6,371 bytes of CSS (180,252 ->
  // 186,623). Main grew 28,121 bytes to 1,596,681, just below its cap.
  // 2026-11-26: LEOBOG GM3 and VXE R1 SE controls add 60,891 bytes of JS
  // (4,505,286 -> 4,566,177) and 23 bytes of CSS; main grew past its cap, see
  // MAIN_CHUNK_BUDGET_BYTES.
  // 2026-12-03: @openmouse/protocol 0.62.0 -> 0.64.0 (Pulsar Nordic receivers,
  // A4Tech family checks, 8BitDo receiver reads and the other drivers in these
  // releases) and keyboard-protocol 1.8.0 -> 1.9.0 (MADLIONS MAD68 HE, MCHOSE
  // Mix 87 III, G915 and G915 X TKL LIGHTSYNC, Game Mode and onboard profiles)
  // add 119,659 bytes of JS (4,571,082 -> 4,690,741 measured); CSS unchanged,
  // main grew 38,256 bytes to 1,683,408, below its cap. 4.8 MB leaves room for
  // one more protocol release.
  // G915 X LIGHTSYNC rows and palette measured 189,344 bytes of CSS.
  // LIGHTSYNC zone editing, inactivity controls and their translations bring
  // the integrated build with shared LIGHTSPEED support to 4,609,301 bytes.
  // Host RGB power handling, startup colors and their controls bring that build to 4,622,972 bytes.
  // Verified LIGHTSYNC mode changes, retries and the named G915 zones measured 4,626,450 bytes.
  // LIGHTSYNC effect periods, ripple and translated LED labels measured 4,633,479 bytes with shared LIGHTSPEED.
  // Wave directions, Aurora and the key trail brought the integrated bundle to 4,646,980 bytes.
  // The lazy per-key effects panel, circular animation and translations measured 4,653,778 bytes.
  // The G915 X TKL Game Mode editor, HID++ commands and translations add about 12 kB.
  // The G915 X TKL onboard editor, filesystem and translations measure about 19 kB more.
  // Onboard lighting targets, key assignments and animation editing measure 4,717,327 bytes in the integrated build.
  // The G915 C547 wake and endpoint fixes bring the integrated bundle to 4,720,034 bytes.
  // 2026-12-03: LunaFury receiver lighting, bottom-button and button polling
  // cards (#1153) add 105 bytes of CSS (189,953 -> 190,058).
  // 2026-12-06: the ROG Harpe Ace Mini remap page, surface calibration and
  // profile panels add 20,603 bytes of CSS (190,870 -> 211,473), measured
  // against upstream main on the same protocol 0.69.0. The Razer Hypershift
  // layer in main's #1805 does not touch CSS, so the delta is unchanged. 214 kB
  // leaves the same kind of margin upstream keeps on its own 192 kB.
  // 2026-12-08: the K400 Plus editable, centred pointer-speed slider (#1886)
  // brings CSS to 214,480 bytes.
  // 2026-12-08: Redragon M913 button editor and macro library (#1709) bring
  // CSS to 223,066 bytes.
  // 2026-12-28: the Dareu EK75 PRO panel (#2253) brings CSS to 240,656 bytes.
  // 2026-12-29: the lazy Finalmouse and SUPERSTRIKE editor, travel meters,
  // button targets and responsive change review bring CSS to 257,708 bytes.
  ".css": 260_000,
  // 2026-12-03: shared LIGHTSPEED (#1651) plus the G915 X TKL editor (#1724)
  // measured 4,805,489 bytes of JS together; main 1,726,831 bytes.
  // 2026-12-06: the ROG Harpe Ace Mini brings the .js total to 5,159,614, still
  // inside 5.2 MB; the device delta over upstream main (5,005,580) is 154,034.
  // 2026-12-08: @openmouse/protocol 0.71.0 -> 0.72.0 (Bloody W70 Max, HECATE
  // G3M Pro, ROCCAT Kone XP, Instant A825 writes, INPHIC IN9, Dareu A950 Wing,
  // Lamzu Atlantis OG, Scimitar Elite Wireless SE, Redragon M913) measured
  // 5,248,645 bytes of JS. 5.35 MB leaves room for keyboard-protocol 1.14.0.
  // 2026-12-08: K721WRB support and recovery controls, plus upstream VIA,
  // firmware and localization changes: 5,397,794 bytes measured at b707a73.
  // AULA HERO 68 XS (#1912) brings upstream to 5,363,979 bytes.
  // Combined CI build at effd9c1: 5,497,601 bytes vs upstream 790b62a
  // at 5,370,898 (+126,703). Main and CSS remain within upstream caps.
  // 5.55 MB leaves 52,399 bytes of headroom for the combined build.
  // 2026-12-08: Redragon M913 support (#1709) brings the .js total to
  // 5,561,233 bytes; main stays at 1,905,178.
  // 2026-12-12: @openmouse/protocol 0.79.0 -> 0.81.0 (all ATK mice and
  // BITMOUSE receivers, Lamzu Aurora, Finalmouse SLX, Logitech remapping,
  // Razer button codecs) adds 79,065 bytes of JS (5,810,601 -> 5,889,666).
  // 2026-12-12: WLMOUSE Beast X V2 controls and dongle screen (#1812) on top of
  // #1971, #1995 and #2006 measured 6,012,323 bytes of JS.
  // 2026-12-13: @openmouse/keyboard-protocol 1.20.2 -> 1.21.0 and AULA MINI60HE
  // MAX workspace, lazy panel (18.20 kB), and i18n keys add 49,216 bytes of JS
  // (6,053,642 -> 6,102,858 bytes; main stays at 2,135,955 inside 2,150,000).
  // 2026-12-28: the Dareu EK75 PRO panel (#2253) brings JS to about 6,566,000 bytes.
  // 2026-12-29: the device workspace, per-destination write results and 12
  // locales measure 6,715,240 bytes with protocol 0.94.2. The editor itself
  // loads on demand. Main remains below its existing 2,300,000-byte cap.
  ".js": 6_730_000,
};

// main-*.js measured 1,511,619 bytes right after the split (posthog ~377 kB
// and the registry's 320 kB chunk are behind dynamic import() now). The
// remainder still holds the driver classes controller.ts references directly
// (instanceof checks and NEEDS_OPEN) — that is the follow-up slice for this
// issue. The budget keeps those honest: a driver that grows the initial load
// fails the check instead of silently riding along.
//
// 2026-11-26: LEOBOG GM3 and VXE R1 SE controls (GM3 button remapper and macro
// recorder, R1 SE button assignment and macro editor, their strings) grow main
// by 45,521 bytes to 1,642,508, past 1.6 MB: the cards and strings load with
// the main chunk. 1.7 MB until the panels move behind dynamic import().
// The G915 X TKL onboard entry points and English strings bring main to about 1,703,507 bytes.
// The extended G915 X TKL onboard entry points and strings bring main to 1,707,098 bytes.
// 2026-12-03: shared LIGHTSPEED receivers (#1651) discover each C547 pairing
// slot at startup, so the slot devices and their retry live in main: measured
// 1,700,309 bytes with protocol 0.64.0 and keyboard-protocol 1.9.0. 1.75 MB
// also covers the G915 X TKL editor wiring (#1724): 1,710,641 bytes.
// 2026-12-06: the ROG Harpe Ace Mini cards and their strings load with the
// main chunk: 1,854,987 bytes, of which 65,931 is the device (upstream main
// 85c89c4 measures 1,789,056 on the same tree and protocol). 1.87 MB keeps a
// margin for the next upstream merge instead of riding 13 bytes from the edge.
// 2026-12-08: protocol 0.72.0 drivers referenced from main measured 1,890,333
// bytes; 1.93 MB keeps a margin for the next bump.
// 2026-12-12: protocol 0.81.0 drivers referenced from main grow it 49,660
// bytes (1,980,387 -> 2,030,047).
// 2026-12-12: #1812 with #1971, #1995 and #2006 measured main at 2,093,156 bytes.
export const MAIN_CHUNK_BUDGET_BYTES = 2_300_000;

export const ASSETS = join("dist", "assets");

// Preview-fixture chunks only exist in local verification builds; the slack
// keeps the JS budget green for those runs without hiding real growth.
export const PREVIEW_FIXTURES_SLACK_BYTES = 18_000;

export interface BundleEntry {
  name: string;
  ext: string;
  bytes: number;
}

export function bundles(assetsDir: string = ASSETS): BundleEntry[] {
  return readdirSync(assetsDir)
    .filter((name) => name.endsWith(".css") || name.endsWith(".js"))
    .map((name) => ({
      name,
      ext: name.slice(name.lastIndexOf(".")),
      bytes: statSync(join(assetsDir, name)).size,
    }));
}

/** Check the bundles in assetsDir against the budgets. Returns true on failure. */
export function checkBundles(assetsDir: string = ASSETS): boolean {
  const found = bundles(assetsDir);
  if (found.length === 0) {
    console.error(`No bundles in ${assetsDir}. Run "npm run build" first.`);
    return true;
  }

  const budgets = {
    ...BUDGET_BYTES,
    ".js": BUDGET_BYTES[".js"] + (found.some(({ name }) => name.startsWith("preview-fixtures-")) ? PREVIEW_FIXTURES_SLACK_BYTES : 0),
  };

  const totals = new Map<string, number>();
  for (const { ext, bytes } of found) totals.set(ext, (totals.get(ext) ?? 0) + bytes);

  // The initial chunk is everything first paint waits on: main-*.js plus its
  // eager CSS. Lazy chunks (registry, posthog, secondary pages, locales) do not
  // count toward it.
  const mainBytes = found
    .filter(({ name }) => /^main-.*\.js$/.test(name))
    .reduce((sum, { bytes }) => sum + bytes, 0);

  let failed = false;
  {
    const percent = Math.round((mainBytes / MAIN_CHUNK_BUDGET_BYTES) * 100);
    const label = `MAIN ${String(mainBytes).padStart(7)} / ${MAIN_CHUNK_BUDGET_BYTES} bytes (${percent}%)`;
    if (mainBytes > MAIN_CHUNK_BUDGET_BYTES) {
      failed = true;
      console.error(`over budget  ${label}`);
    } else {
      console.log(`ok           ${label}`);
    }
  }
  for (const [ext, budget] of Object.entries(budgets)) {
    const bytes = totals.get(ext) ?? 0;
    const percent = Math.round((bytes / budget) * 100);
    const label = `${ext.slice(1).toUpperCase().padEnd(3)} ${String(bytes).padStart(7)} / ${budget} bytes (${percent}%)`;
    if (bytes > budget) {
      failed = true;
      console.error(`over budget  ${label}`);
    } else {
      console.log(`ok           ${label}`);
    }
  }

  if (failed) {
    console.error("");
    console.error("A bundle grew past its budget. Justify the growth and raise BUDGET_BYTES,");
    console.error("or find what was added. Adding a CSS framework once cost 19 kB unnoticed.");
  }
  return failed;
}

if (process.argv[1]?.endsWith("check-bundle-size.ts")) {
  if (checkBundles()) process.exit(1);
}
