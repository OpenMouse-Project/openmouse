import { BLADE_MODEL, bladeShell } from "../device/shared-models.ts";

/**
 * Top-down product art for the persistent device panel.
 *
 * Resolved entirely by the device's own reported name (see
 * `resolveDeviceImageFilename`), not by VID:PID — a USB id is not always
 * unique to one product (see `SHARED_PID_KEYS`/`SHARED_PID_VENDOR_IDS`
 * below), and matching by name is the one identifier that's actually
 * specific to the physical product in every case, not just the shared ones.
 * The trade-off: a device's image can only resolve once its real name is
 * known (after a full connect and read), where a VID:PID map would have
 * resolved instantly from the raw `productName` string alone. Until then —
 * or if a model has no name rule yet — it shows the generic placeholder.
 *
 * Files are hosted in the `openmouse-devices` Cloudflare R2 bucket (public
 * access via its r2.dev URL, see `DEVICE_IMAGE_BASE_URL` below) rather than
 * committed to the repo, so only bare filenames appear below. A filename
 * whose file is missing in the bucket therefore fails at load rather than at
 * build time, so the panel drops the thumbnail on that error and keeps the
 * layout it had before any art existed. See `public/devices/README.md` for
 * how to upload new art.
 */

const filenameCache = new Map<string, string>();

function resolveDeviceImageFilename(_device: HIDDevice | null | undefined, displayName = ""): string {
  if (displayName === BLADE_MODEL) return bladeShell().image;
  const cached = filenameCache.get(displayName);
  if (cached !== undefined) return cached;
  const resolved = computeDeviceImageFilename(displayName);
  filenameCache.set(displayName, resolved);
  return resolved;
}

function computeDeviceImageFilename(displayName: string): string {
  if (/^redragon k721wrb(?: \(preview data\))?$/i.test(displayName)) return "redragon-k721wrb.png";
  if (/\bredragon\b.*\bm913\b|\bm913\b.*\bredragon\b|\bimpact\s*elite\b/i.test(displayName)) {
    return "redragon-m913.png";
  }
  if (/\bm910[\s-]*ks\b|\branger\s*lite\b/i.test(displayName)) return "redragon-m910-ks.png";
  // Match MG68 by name rather than 3151:502d, which is shared with R82 HE / X68 HE.
  if (/\birok\b.*\bmg68\b|\bmg68\b/i.test(displayName)) return "irok-mg68.png";
  if (/\bg915\s*x\b.*\btkl\b/i.test(displayName)) return "logitech-g915-x-tkl.png";
  if (/\bk400\s*plus\b/i.test(displayName)) return "logitech-k400-plus.png";
  // Lightspeed receivers are shared product IDs, so paired G502 X variants
  // must use the friendly name read from the mouse itself.
  if (/g502\s*x\s*plus/i.test(displayName)) return "logitech-g502-x-plus.png";
  if (/g502\s*x/i.test(displayName)) return "logitech-g502-x.png";
  if (/\bg502\b/i.test(displayName)) return "logitech-g502.png";
  if (/\bg703\b/i.test(displayName)) return "logitech-g703.png";
  // The original G Pro X Superlight reports as "PRO X Wireless" over HID++,
  // not "Superlight" — matched on the wireless name instead, reusing the
  // Superlight 2c's render (close enough a shell). The `superlight` check a
  // few lines down covers every other Superlight generation.
  if (/\bpro\s*x\s*wireless\b/i.test(displayName)) return "logitech-pro-x-superlight-2c.png";
  if (/mx\s*master\s*4/i.test(displayName)) return "unknown-device.png";
  // PRO X3 SUPERSTRIKE (0xc54f receiver) shares the Superstrike name with the
  // X2 but is a different shell revision ("PRO X3" on the clicks, midnight
  // black hero SKU), so it gets its own render. Must run before the X2
  // fallback below; requires "superstrike" in the match so Attack Shark X3
  // (no Superstrike in the name) never lands here.
  if (/superstrike/i.test(displayName) && /x\s*3/i.test(displayName)) return "logitech-pro-x3-superstrike.png";
  if (/superstrike/i.test(displayName)) return "logitech-pro-x2-superstrike.png";
  if (/superlight/i.test(displayName)) return "logitech-pro-x-superlight-2c.png";
  if (/op1we/i.test(displayName)) return "endgame-gear-op1we.png";
  if (/\bop1\b/i.test(displayName)) return "endgame-gear-op1-8k.png";
  if (/\bviper\s*v2\s*pro\b/i.test(displayName)) return "razer-viper-v2-pro.png";
  if (/\bviper\s*v3\s*pro\b(?!\s*se)/i.test(displayName)) return "razer-viper-v3-pro.png";
  if (/\bviper\s*mini\b/i.test(displayName)) return "razer-viper-mini.webp";
  if (/\borochi\s*v2\b/i.test(displayName)) return "razer-orochi-v2.png";
  if (/\bnaga\s*v2\s*hyperspeed\b/i.test(displayName)) return "razer-naga-v2-hyperspeed.png";
  if (/\bcobra\b/i.test(displayName)) return "razer-cobra.webp";
  if (/\bnape\s*pro\b/i.test(displayName)) return "unknown-device.png";
  if (/\bko-one\b/i.test(displayName)) return "crdrako-ko-one.png";
  // ROCCAT Kone XP (wired 0x1e7d:0x2c8b); the Kone XP Air is a different shell.
  if (/\bkone\s*xp\b(?!\s*air)/i.test(displayName)) return "roccat-kone-xp.png";
  // VXE R1 family: the series render was never uploaded to the bucket, so
  // this returns the locally committed R1 SE art (the family shares the shell).
  if (/\bvxe\s+r1(?:\s+(?:se\+?|pro(?:\s+max)?))?\b/i.test(displayName)) {
    return "vxe-r1-se.png";
  }
  if (/\br5\s*ultra\b/i.test(displayName)) return "attackshark-r5-ultra.png";
  if (/\battack\s*shark\s*rs3\s*ultra\b/i.test(displayName)) return "attackshark-rs3-ultra.png";
  if (/^(?:attack\s*shark\s+)?v2\s*air$/i.test(displayName.trim())) return "attackshark-v2-air.png";
  if (/\bfloat\s*88\b/i.test(displayName)) return "ipi-float-88.png";
  if (/\batk\s*zero\b/i.test(displayName)) return "atk-zero.png";
  // The A9 Plus 2.0+ (BITMOUSE: wired 0x373b:0x1263, Nano receiver 0x373b:0x1216)
  // is named by the driver on both transports, so its render resolves by name.
  // The plain A9 Plus and the other A9 variants are different revisions and
  // keep the placeholder until their own renders are mapped.
  if (/\batk\s*a9\s*plus\s*2(?:\.0)?\s*\+?\b/i.test(displayName)) return "atk-a9-plus-2-0.png";
  // R2 shares PID 0x402D with the Lingbao M5 Pro, so it can only be told apart
  // by the name the gearhub driver reads back from the device id.
  if (/\battack\s*shark\s*r2\b/i.test(displayName)) return "attackshark-r2.png";
  // Xinmeng M3 shares RY6601 PIDs (0x5043/0x5045/0x503C) with other brands,
  // so it resolves from the verified model name reported by the driver.
  if (/\bxinmeng\s*[-_]?\s*m3\b/i.test(displayName)) return "xinmeng-m3.png";
  if (/\bdelux\b.*\bm800/i.test(displayName) || /\bm800\s*(mini|pro)?\b/i.test(displayName)) {
    return "delux-m800-mini.png";
  }
  // X3 / X3 Pro share one shell. Brand-scoped so Pulsar X3 (matched by the
  // generic /pulsar/i rule below) never borrows this render, and so X11/X1
  // don't match.
  if (/\battack\s*shark\s*x3\b/i.test(displayName)) return "attackshark-x3.png";
  if (/\battack\s*shark\s*k85\b/i.test(displayName)) return "attackshark-k85.png";
  if (/\bm[23]k\b/i.test(displayName)) return "zaunkoenig-m3k.png";
  // Name, not PID: over the ROG Omni receiver the device is 0x1ACE.
  if (/\bgladius\s*iii\b.*\baimpoint\b/i.test(displayName)) return "asus-rog-gladius-iii-wireless-aimpoint.png";
  if (/\bharpe\s*ace\s*aim\s*lab\b/i.test(displayName)) return "asus-rog-harpe-ace-aim-lab.png";
  if (/\bredragon\s*m991\b/i.test(displayName)) return "redragon-m991.png";
  if (/\baqirys\s*polaris\b/i.test(displayName)) return "aqirys-polaris.png";
  if (/\bmx\s*master\s*3s\b/i.test(displayName)) return "logitech-mx-master-3s.png";
  if (/\bterra\s*pro\b/i.test(displayName)) return "teevolution-terra-pro.png";
  if (/\bm-001\b/i.test(displayName)) return "wallhack-m-001.png";
  if (/\bk-001\b/i.test(displayName)) return "wallhack-k-001.png";
  if (/\bnightsword\b/i.test(displayName)) return "unknown-device.png";
  // Newer supported-model artwork resolved from the reported product name. These
  // run after the shared-receiver checks above but before the Pulsar/unknown
  // catch-alls. Test-needed (likely) models are deliberately left out.
  if (/\bg(?:102|203)\b/i.test(displayName)) return "logitech-g203.png";
  if (/\bg303\b/i.test(displayName)) return "logitech-g303.png";
  if (/\bg402\b/i.test(displayName)) return "logitech-g402.png";
  if (/\bg403\b/i.test(displayName)) return "logitech-g403.png";
  if (/\bg903\b/i.test(displayName)) return "logitech-g903.png";
  if (/\bg30[45]\b/i.test(displayName)) return "logitech-g305.png";
  if (/\bg309\b/i.test(displayName)) return "logitech-g309.png";
  if (/\bg\s*pro\s*2\b/i.test(displayName)) return "logitech-g-pro-2.png";
  // Wireless resolves to its own render; the shared Lightspeed receiver PID
  // (0xc539) is why this has to be a name check rather than a PID entry.
  if (/\bg\s*pro\s*wireless\b/i.test(displayName)) return "logitech-gpro-wireless.png";
  if (/\bg\s*pro\b/i.test(displayName)) return "logitech-g-pro.png";
  if (/\bmx\s*anywhere\s*3\b/i.test(displayName)) return "logitech-mx-anywhere-3.png";
  if (/\bmx\s*ergo\b/i.test(displayName)) return "logitech-mx-ergo-s.png";
  if (/\bdeathadder\s*v4\b/i.test(displayName)) return "razer-deathadder-v4-pro.png";
  if (/\bdeathadder\s*v3\s*hyperspeed\b/i.test(displayName)) return "razer-deathadder-v3-hyperspeed.png";
  // V3 and V3 Pro are one shell (the Pro drops the cable), so the Pro shares
  // the V3 render the same way the V2 family shares one below. The Pro used
  // to be excluded here while it was still test-needed; it has since been
  // verified on hardware (mouse-protocol `0x00b7`). HyperSpeed is a different
  // shell and is matched above.
  if (/\bdeathadder\s*v3\b/i.test(displayName)) return "razer-deathadder-v3.png";
  if (/\bdeathadder\s*v2\b(?!\s*x\s*hyperspeed\b)/i.test(displayName)) return "razer-deathadder-v2.png";
  if (/\bdeathadder\s*essential\b/i.test(displayName)) return "razer-deathadder-v2.png";
  if (/\bviper\s*v3\s*hyperspeed\b/i.test(displayName)) return "razer-viper-v3-hyperspeed.png";
  if (/\bviper\s*v4\b/i.test(displayName)) return "razer-viper-v4-pro.png";
  // Catches the plain original Viper. Every other Viper generation is matched
  // above, so this must run last among the viper checks — excluding every
  // variant with no render of its own, so it falls to the placeholder rather
  // than borrowing this one.
  if (/\bviper\b(?!\s*(ultimate|8khz|mini|v2|v3|v4))/i.test(displayName)) return "razer-viper.webp";
  if (/\bxm2\s*8k\b/i.test(displayName)) return "endgame-gear-xm2-8k.png";
  if (/\bxm2w\b/i.test(displayName)) return "endgame-gear-xm2w.png";
  // WLMouse receivers are shared across models — the 1K dongle enumerates under
  // one product id whatever it is paired with — so the model only arrives in the
  // name the driver reads back from the mouse.
  if (/\bbeast\s*max\b/i.test(displayName)) return "wlmouse-beast-max.png";
  if (/\bbeast\s*g\b/i.test(displayName)) return "wlmouse-beast-g.png";
  if (/\bbeast\s*x\s*pro\b/i.test(displayName)) return "unknown-device.png";
  if (/\bbeast\s*mini\b/i.test(displayName)) return "unknown-device.png";
  if (/\bbeast\s*x\b/i.test(displayName)) return "unknown-device.png";
  if (/\bsword\s*x\b/i.test(displayName)) return "wlmouse-sword-x.png";
  if (/\bdragonfly\s*f2\b/i.test(displayName)) return "vgn-dragonfly-f2.png";
  if (/\bmaya\s*x\b/i.test(displayName)) return "lamzu-maya-x.png";
  // The original Maya shares its ids with the Atlantis family; the driver names it.
  if (/\blamzu\s+maya$/i.test(displayName)) return "lamzu-maya.png";
  // Scyrox shares CompX's vendor id, and the V6 sits on the V8's product ids
  // (0x3554:0xf5f6/0xf5f7), so only the name the driver reads from the mouse's
  // handshake tells the models apart. V8S before V8, so "V8S" never lands on
  // the V8's render; the receiver's own name ("SCYROX 8K Dongle") matches none.
  if (/\bscyrox\s*v8s\b/i.test(displayName)) return "scyrox-v8s.png";
  if (/\bscyrox\s*v8\b/i.test(displayName)) return "scyrox-v8.png";
  if (/\bscyrox\s*v6\b/i.test(displayName)) return "scyrox-v6.png";
  // VAXEE's receivers are shared across the lineup, and the driver reads the
  // paired model (including the NP-01S revision) from the mouse itself. Match
  // the longer names first so "XE-S-L" never lands on the XE-S render,
  // "NP-01S Ergo" never lands on the plain NP-01S, and a revision never falls
  // through to its base model. ZYGEN and OUTSET are the retail names on the
  // NP-01 and AX product strings; the driver prefixes those with "VAXEE".
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01s\b.*\bv3\b/i.test(displayName)) return "vaxee-np-01s-v3-wireless.png";
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01s\b.*\bv2\b/i.test(displayName)) return "vaxee-np-01s-v2-wireless.png";
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01s\b.*\bergo\b/i.test(displayName)) return "vaxee-np-01s-ergo-wireless.png";
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01s\b/i.test(displayName)) return "vaxee-np-01s-wireless.png";
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01\b.*\bergo\b/i.test(displayName)) return "vaxee-np-01-ergo-wireless.png";
  if (/\b(?:vaxee|zygen)\b.*\bnp[\s-]*01\b/i.test(displayName)) return "vaxee-np-01-wireless.png";
  if (/\bvaxee\b.*\bxe[\s-]*s[\s-]*l\b/i.test(displayName)) return "vaxee-xe-s-l-wireless.png";
  if (/\bvaxee\b.*\bxe[\s-]*s\b/i.test(displayName)) return "vaxee-xe-s-wireless.png";
  if (/\bvaxee\b.*\bxe\s*v2\b/i.test(displayName)) return "vaxee-xe-v2-wireless.png";
  if (/\bvaxee\b.*\bxe\b/i.test(displayName)) return "vaxee-xe-wireless.png";
  if (/\b(?:vaxee|outset)\b.*\bax\b/i.test(displayName)) return "vaxee-ax-wireless.png";
  if (/\bvaxee\b.*\be1\b/i.test(displayName)) return "vaxee-e1-wireless.png";
  if (/\bvaxee\b.*\bsora\b/i.test(displayName)) return "vaxee-sora-wireless.png";
  // Zaopin receivers are shared across models; the driver names the model from its handshake.
  if (/\bzaopin\s+z1\s+pro$/i.test(displayName)) return "zaopin-z1-pro.png";
  if (/\bnoir\s*s1\b/i.test(displayName)) return "noir-s1.png";
  if (/k[\s-]*snake/i.test(displayName)) return "ksnake-x11.png";
  if (/\bf1\s*v2\b/i.test(displayName)) return "atk-f1-v2-ultra-max.png";
  // The original A7 Ultra is the A7 shell, not the A7 V2/V3 shell. The driver
  // reports "MCHOSE A7 Ultra" over both the wired 5253:0011 link and the
  // 5253:1020 receiver, so the name is enough. `\s+` keeps the A7 V2 Ultra,
  // A7 V3 Ultra+ and A7X Ultra off this render.
  if (/\ba7\s+ultra\b/i.test(displayName)) return "mchose-a7-ultra.png";
  if (/\ba7\s*v3\b/i.test(displayName)) return "mchose-a7-v3.png";
  if (/\ba7\s*v2\b/i.test(displayName)) return "mchose-a7-v2.png";
  if (/\ba950\s*pro\s*mg\b/i.test(displayName)) return "dareu-a950-pro-mg.png";
  if (/\ba950\s*wing\b/i.test(displayName)) return "dareu-a950-wing.png";
  if (/\baerox\s*3\s*wireless\b/i.test(displayName)) return "steelseries-aerox-3-wireless.png";
  if (/\bhitscan\b|\bhyperlight\b/i.test(displayName)) return "hitscan-hyperlight.png";
  if (/\bmm711\b/i.test(displayName)) return "coolermaster-mm711.png";
  if (/\baula\s+sc380\s*pro\b/i.test(displayName)) return "aula-sc380-pro.png";
  if (/\baula[\s-]+sc590\s*pro\b/i.test(displayName)) return "aula-sc590-pro.png";
  // AULA HERO 68 XS shares its 8K wireless receiver PID (372e:106c); match by verified name.
  if (/\baula[\s-]+hero[\s-]*68[\s-]*xs\b/i.test(displayName)) return "aula-hero-68-xs.png";
  // INPHIC IN9 shares receiver PID 248a:5b2f with Delux M800 Pro; match by
  // reported model name (excluding IN9 Pro, which is a separate model).
  if (/\binphic[\s-]+in9\b(?![\s-]*pro\b)/i.test(displayName)) return "inphic-in9.png";
  if (/\bsora\s*v3\b/i.test(displayName)) return "ninjutso-sora-v3.png";
  if (/\bsora\s*v2\b/i.test(displayName)) return "ninjutso-sora-v2.png";
  // The original 2022 Sora has no version in its name, and its own shell.
  if (/^(?:ninjutso\s+)?sora$/i.test(displayName.trim())) return "ninjutso-sora.png";
  if (/\bninjutso\b.*\bten\b/i.test(displayName)) return "ninjutso-ten.png";
  // LEOBOG GM3: the driver reports "LEOBOG GM3" for both the wired and the
  // 2.4 GHz receiver connection, so the name is enough to pick the render.
  if (/\bleobog\s*gm3\b/i.test(displayName)) return "leobog-gm3.png";
  // AJAZZ AK820 Pro (wired 0c45:8009/800a and 2.4 GHz dongle 0c45:fdfd/fefe).
  if (/\bajazz\b.*\bak820\s*pro\b/i.test(displayName)) return "ajazz-ak820-pro.png";
  // ARDOR GAMING Ulta shares CompX/Areson PIDs (25a7:fa7b/fa7c) and is
  // identified by CID 0x08 / MID 0x07, so artwork resolves by reported name.
  if (/\bardor(?:\s+gaming)?\s+ulta\b/i.test(displayName)) return "ardor-gaming-ulta.png";
  // Incott: six model families, each sold in a base and a Pro version with
  // a different shell finish, so all twelve get their own render. The driver
  // reads the model from the device and appends "Pro" when the PAW3950 is
  // fitted (see incott/index.ts), giving names like "Ghero", "G23V2 Pro" or
  // "Zero 39". Wired with no identity read it falls back to the product
  // string, "Esports G23V2Pro", which these same patterns match because
  // every separator is optional.
  //
  // Each Pro pattern MUST precede its base model, and the G23V2 pair must
  // precede the plain G23 pair, or the looser rule swallows the tighter one.
  if (/\bg23\s*v2\s*pro\b/i.test(displayName)) return "incott-g23-v2-pro.png";
  if (/\bg23\s*v2\b/i.test(displayName)) return "incott-g23-v2.png";
  if (/\bg23\s*pro\b/i.test(displayName)) return "incott-g23-pro.png";
  if (/\bg23\b/i.test(displayName)) return "incott-g23.png";
  if (/\bg24\s*pro\b/i.test(displayName)) return "incott-g24-pro.png";
  if (/\bg24\b/i.test(displayName)) return "incott-g24.png";
  if (/\bghero\s*pro\b/i.test(displayName)) return "incott-ghero-pro.png";
  if (/\bghero\b/i.test(displayName)) return "incott-ghero.png";
  if (/\bzero\s*29\s*pro\b/i.test(displayName)) return "incott-zero-29-pro.png";
  if (/\bzero\s*29\b/i.test(displayName)) return "incott-zero-29.png";
  if (/\bzero\s*39\s*pro\b/i.test(displayName)) return "incott-zero-39-pro.png";
  if (/\bzero\s*39\b/i.test(displayName)) return "incott-zero-39.png";
  if (/\bkeychron\s*m6\b/i.test(displayName)) return "keychron-m6.png";
  if (/\bkeychron\s*turbo\s*link\b/i.test(displayName)) return "keychron-turbolink-8k.png";
  if (/\bkeychron\s*g6\s*he\b/i.test(displayName)) return "keychron-g6-he.png";
  // MCHOSE's 87-key HE board; the connected driver reports just "Mix 87 III".
  if (/\bmix\s*87\b/i.test(displayName)) return "mchose-mix87-iii.png";
  // Keychron Hall-effect keyboards share the keyboard placeholder until real art exists.
  if (/\bkeychron\b.*\b(he|tmr)\b/i.test(displayName)) return UNKNOWN_KEYBOARD_FILENAME;
  // Starlight X is a different shell from the ULX/Starlight-12, so it gets its
  // own render instead of borrowing the ULX's. Until the file is uploaded the
  // panel falls back to the placeholder at image-load time.
  if (/\bstarlight\s*x\b|\bslx\b/i.test(displayName)) return "finalmouse-slx.png";
  if (/\b(finalmouse|starlight|ulx)\b/i.test(displayName)) return "finalmouse-ulx.png";
  if (/\borbital\b/i.test(displayName)) return "unknown-device.png";
  if (/\bmoddo/i.test(displayName)) return "unknown-device.png";
  if (/\bintellimouse\s*classic\b/i.test(displayName)) return "microsoft-classic-intellimouse.png";
  if (/\bpro\s*intellimouse\b/i.test(displayName)) return "microsoft-pro-intellimouse.png";
  if (/\bintellimouse\b/i.test(displayName)) return "microsoft-classic-intellimouse.png";
  // Pulsefire Haste 2 S has a solid magnesium shell distinct from the gen-1 honeycomb Haste.
  if (/\bpulsefire\s*haste\s*2\s*s\b/i.test(displayName)) return "hyperx-pulsefire-haste-2-s.png";
  if (/\bpulsefire\s*haste\b/i.test(displayName)) return "hyperx-pulsefire-haste.png";
  // The X2A shell is its own render; the generic Pulsar fallback below still
  // covers the shared 4K receiver until a model name is known.
  if (/\bpulsar\s*x2a\b/i.test(displayName)) return "pulsar-x2a.png";
  // Pulsar 4K Wireless Receiver ships with the X2 V2 4K dongle kit; the receiver
  // product id is not yet published, so match the name reported by WebHID.
  if (/pulsar/i.test(displayName)) return "pulsar-x2-v2.png";
  // Noir Gear M2-NEX uses the shared K-snake transport, but has its own
  // retail shell. Keep its artwork match name-based so USB and 2.4 GHz
  // receiver connections resolve to the same product image.
  if (/m2\s*[-_]?\s*nex/i.test(displayName)) return "noir-m2-nex.png";
  if (/\bm1\s*[-_]?\s*nex\b/i.test(displayName)) return "noir-m1-nex.png";
  if (/\bnoir\s*e1\b/i.test(displayName)) return "noir-e1.png";
  if (/fantech/i.test(displayName)) return "unknown-device.png";
  // The driver reports the model as "Mi Gaming Mouse" for both the wired
  // (0x5009) and wireless (0x500b) PIDs, so one name rule covers both.
  if (/mi\s*gaming\s*mouse/i.test(displayName)) return "xiaomi-mi-gaming-mouse.png";
  if (/\bwireless\s*mouse\s*gt\b/i.test(displayName)) return "huawei-wireless-mouse-gt.png";
  if (/\bevofox\s*phantom\s*air\b/i.test(displayName)) return "evofox-phantom-air.png";
  // VortexSeries IGNIX F3 Pro shares the 0x1d57:0xfa60 receiver with other
  // Beken mice, so match by verified model name across wired and wireless.
  if (/\bvortexseries\s+ignix\s*f3\s*pro\b/i.test(displayName)) return "vortexseries-ignix-f3-pro.png";
  return "unknown-device.png";
}

/**
 * Base URL of the public R2 bucket that hosts device art (see
 * `public/devices/README.md` for the upload workflow). Kept as a single
 * constant so the bucket can move without touching every entry above.
 *
 * Served from a custom domain (img.openmouse.app) bound to the bucket
 * rather than its r2.dev URL — the r2.dev subdomain is unauthenticated,
 * shared, and rate-limited by Cloudflare, and isn't meant for production
 * traffic.
 */
const DEVICE_IMAGE_BASE_URL = "https://img.openmouse.app/";

/**
 * TEMPORARY local override — see `public/devices/README.md` →
 * `attackshark-r2.png`. The real Attack Shark R2 render is checked into the
 * repo (`public/devices/attackshark-r2.png`, served at `/devices/...`) so the
 * panel shows correct art while the R2 upload awaits. Once the file is up in
 * the bucket, delete this map, the file under `public/devices/`, and the
 * README note.
 */
const LOCAL_OVERRIDES: Readonly<Record<string, string>> = {
  // The keyboard placeholder: a black keyboard silhouette with a question mark,
  // the keyboard twin of unknown-device.png. Served locally until it is in the bucket.
  "unknown-keyboard.png": "/devices/unknown-keyboard.png",
};

export type DeviceImageKind = "mouse" | "keyboard";

/**
 * A keyboard with no art of its own gets the keyboard placeholder, not the
 * mouse one. That covers anything the app labels a keyboard, plus any device
 * whose reported name says "keyboard".
 */
function withPlaceholder(filename: string, displayName: string, kind: DeviceImageKind): string {
  if (filename !== UNKNOWN_DEVICE_FILENAME) return filename;
  return kind === "keyboard" || /\bkeyboard\b/i.test(displayName) ? UNKNOWN_KEYBOARD_FILENAME : filename;
}

function imageUrl(filename: string): string {
  return LOCAL_OVERRIDES[filename] ?? DEVICE_IMAGE_BASE_URL + filename;
}

/**
 * Kebab-case filename guesses derived from a device's display name for
 * `img.openmouse.app/<slug>.png` (e.g. "Endgame Gear EL1" ->
 * ["endgame-gear-el1.png"], "Keychron G6 HE 8K" ->
 * ["keychron-g6-he-8k.png", "keychron-g6-he.png"]).
 * Mirrors the desktop app's automatic title-based artwork lookup so newly
 * uploaded renders work without hardcoding a rule per model.
 */
function slugImageCandidates(displayName: string): string[] {
  const base = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!base) return [];
  const out: string[] = [];
  const push = (slug: string) => {
    if (!slug) return;
    const file = `${slug}.png`;
    if (!out.includes(file)) out.push(file);
  };
  push(base);
  const suffixes = [
    "-gaming-mouse",
    "-wireless-mouse",
    "-mouse",
    "-wireless",
    "-wired",
    "-receiver",
    "-dongle",
    "-8k",
    "-4k",
    "-2k",
    "-1k",
  ];
  let cur = base;
  for (let pass = 0; pass < 3; pass += 1) {
    let stripped = false;
    for (const suffix of suffixes) {
      if (cur.endsWith(suffix) && cur.length > suffix.length) {
        cur = cur.slice(0, -suffix.length);
        push(cur);
        stripped = true;
        break;
      }
    }
    if (!stripped) break;
  }
  return out;
}

/**
 * Ordered artwork URL candidates for a device: explicit name rule first when
 * known, then kebab-case slug guesses derived from the display name, and the
 * mouse/keyboard placeholder last.
 */
export function deviceImageCandidates(
  device: HIDDevice | null | undefined,
  displayName = "",
  kind: DeviceImageKind = "mouse",
): string[] {
  const urls: string[] = [];
  const push = (url: string) => {
    if (url && !urls.includes(url)) urls.push(url);
  };
  const resolved = resolveDeviceImageFilename(device, displayName);
  if (resolved !== UNKNOWN_DEVICE_FILENAME && resolved !== UNKNOWN_KEYBOARD_FILENAME) {
    push(imageUrl(resolved));
  }
  for (const slug of slugImageCandidates(displayName)) {
    push(imageUrl(slug));
  }
  if (kind === "mouse" && /^attack\s*shark\s*x3$/i.test(displayName.trim())) {
    push("/devices/attackshark-x3.svg");
  }
  push(imageUrl(withPlaceholder(UNKNOWN_DEVICE_FILENAME, displayName, kind)));
  return urls;
}

export function deviceImage(
  device: HIDDevice | null | undefined,
  displayName = "",
  kind: DeviceImageKind = "mouse",
): string {
  return imageUrl(withPlaceholder(resolveDeviceImageFilename(device, displayName), displayName, kind));
}

/** The placeholder an image falls back to when its own art fails to load. */
export function placeholderImage(kind: DeviceImageKind = "mouse"): string {
  return imageUrl(kind === "keyboard" ? UNKNOWN_KEYBOARD_FILENAME : UNKNOWN_DEVICE_FILENAME);
}

export function deviceImageFilename(displayName = ""): string {
  return resolveDeviceImageFilename(null, displayName);
}

// Every filename here is checked against the R2 bucket directly (curl -o
// /dev/null -w '%{http_code}') before landing on this list — several
// filenames resolveDeviceImageFilename can return above 404 because the art
// was never uploaded (attackshark-r2.png, mchose-a7-v2.png, atk-zero.png,
// and the Microsoft IntelliMouse renders among them), which silently fails
// on the device panel but breaks a showcase that's shown unconditionally.
const SHOWCASE_DEVICE_FILENAMES: readonly string[] = [
  "logitech-g502-x-plus.png",
  "razer-viper-v3-pro.png",
  "endgame-gear-xm2-8k.png",
  "finalmouse-ulx.png",
  "pulsar-x2-v2.png",
  "lamzu-maya-x.png",
  "zaunkoenig-m3k.png",
  "attackshark-r5-ultra.png",
  "logitech-g-pro-2.png",
  "razer-deathadder-v3.png",
  "wlmouse-sword-x.png",
  "wlmouse-beast-max.png",
];

export function showcaseDeviceImageUrls(): readonly string[] {
  return SHOWCASE_DEVICE_FILENAMES.map((filename) => DEVICE_IMAGE_BASE_URL + filename);
}

export const UNKNOWN_DEVICE_FILENAME = "unknown-device.png";
export const UNKNOWN_KEYBOARD_FILENAME = "unknown-keyboard.png";

export function isUnknownDevice(device: HIDDevice | null | undefined, displayName = ""): boolean {
  return resolveDeviceImageFilename(device, displayName) === UNKNOWN_DEVICE_FILENAME;
}
