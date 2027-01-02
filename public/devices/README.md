# Device artwork

Top-down product images shown in the persistent device panel. These are
**not committed to the repo** — they're hosted in the `openmouse-devices`
Cloudflare R2 bucket (public read via its r2.dev URL, upload access
restricted to maintainers) and served from
`DEVICE_IMAGE_BASE_URL` in `src/ui/device-images.ts`. This file stays as
the provenance/licensing record for every image that's been uploaded.

## Button layout diagrams

`steelseries-rival-650-button-layout.svg` is used in the Buttons editor, not as a
product render. It comes from the [Rivalcfg Rival 650 documentation](https://flozz.github.io/rivalcfg/devices/rival650.html#buttons),
under the Rivalcfg project's [WTFPL v2 license](https://github.com/flozz/rivalcfg/blob/master/LICENSE).
OpenMouse adds a high-contrast background and uses number-only labels to match
the localized button rows.

## Contributing artwork (no bucket access needed)

Only a maintainer can upload to the bucket, so don't open a PR with a binary
image file — it has nowhere to go. Instead:

1. Open a [Device artwork request](https://github.com/OpenMouse-Project/openmouse/discussions/categories/artwork-request)
   discussion with a direct link to a source image (a transparent PNG/WebP is
   ideal; a photo on a plain background is fine too) and what you know about
   its licensing.
2. Optionally, open a PR alongside it that adds the device's
   `vendorId:productId` → `<name>.png` entry to `src/ui/device-images.ts`
   (or the name-fallback regex, if the PID isn't pinned yet) using the
   filename you'd expect the art to get. The mapping can land before the
   file exists in the bucket — a missing file just fails at image-load time,
   not at build time, so it won't break the site.
3. A maintainer normalizes the image (transparent background, ~340px-wide
   product panel size), uploads it to the bucket, and adds the
   source/licensing note below.

## Maintainer upload steps

For the G6 HE use `keychron-g6-he.png`; for a separate TurboLink receiver render
use `keychron-turbolink-8k.png`. Upload at the bucket root. Both name mappings are
in `src/shared/device-images.ts`; the G6 mapping precedes the generic HE keyboard
fallback. These mappings are ready for upload and do not imply the files exist.

1. Save a **transparent** PNG or WebP named after the model in kebab-case,
   e.g. `razer-viper-v3-pro.png`. The panel sits on a dark background, so an
   image with a white backdrop shows as a white block.
2. Keep enough resolution for a product panel up to roughly 340 px wide.
3. Upload it to the bucket:
   ```bash
   npx wrangler r2 object put openmouse-devices/<name>.png --file=<name>.png --remote
   ```
   (requires `wrangler login` against the OpenMouse Cloudflare account first).
4. Map the device to it in `src/ui/device-images.ts`, keyed by
   `vendorId:productId` in lowercase hex — value is the bare filename, not a
   path. A mouse with separate wired and receiver product ids needs an entry
   for each.
5. Record the source/licensing note for the file below, for provenance.

## Licensing

Vendor product renders are usually copyrighted marketing assets, and this
repository is public. Prefer artwork you made or can redistribute — a traced
silhouette is enough at this size — over an official render lifted from a
product page.

`logitech-pro-x-superlight-2c.png` was supplied for the redesign from Logitech's
official PRO X SUPERLIGHT 2c product gallery. Confirm redistribution terms
before including it in a public release package.

`logitech-pro-x2-superstrike.png` was supplied from Logitech G's official
PRO X2 SUPERSTRIKE product gallery
(`resource.logitechg.com/.../pro-x2-superstrike-pdp/2026/pro-x2-superstrike-top-angle-lifestyle-gallery-2.png`,
direct DAM file, transparent). The hosted canvas is 4886×2748. Replaces an earlier R2 entry
that was a 16:9 lifestyle shot with an opaque green background. Confirm
redistribution terms before including it in a public release package.

`logitech-pro-x3-superstrike.png` was supplied from Logitech G's official
PRO X3 SUPERSTRIKE product gallery
(`resource.logitechg.com/.../pro-x3-superstrike-pdp/gallery/pro-x3-superstrike-mouse-midnight-black-top-angle-gallery-1.png`,
direct DAM file, transparent, Midnight Black hero SKU to distinguish it from
the white X2 render). The hosted canvas is 2500×2160. The mapping in
`src/shared/device-images.ts` keys on `superstrike` + `x 3` in the reported
name (receiver `0x046d:0xc54f`, mouse-protocol #117). Confirm redistribution
terms before including it in a public release package.

Both Superstrike renders have wide transparent margins. If either image is
replaced, recheck the `object-view-box` inset and the matching fallback dimensions in
`src/styles/device.css` so the entire mouse stays visible at the same scale
as the Superlight.

The three `logitech-g502*.png` files were supplied from Lenovo, Logitech G,
and MyXprs product-image URLs. They were normalized to matching 700×700
transparent canvases; the original G502 backdrop was extracted from its source
render. Confirm redistribution terms before including them in a public release
package.

`logitech-g703.png` was supplied from Logitech G's official G703 HERO product
gallery (`resource.logitechg.com` DAM `g703-mouse-top-angle-gallery-1.png`)
and normalized to the same 700×700 transparent canvas as the G502 set. Confirm
redistribution terms before including it in a public release package.

`logitech-mx-master-4.png` is a line-art trace made for this repository, not a
vendor render. Only geometry derives from the source: the outer silhouette and
the shell seams — button split, scroll-wheel housing, thumb rest, thumb wheel,
side-panel crease and the wheel-mode button — were authored as paths against a
product image. No colour, shading, texture or lettering was carried over, and
the Logitech wordmark on the shell was deliberately excluded rather than faded,
since it is a trademark and this repository is public. This render is currently
parked (no acceptable re-render was sourced), so the MX Master 4 resolves to the
generic `unknown-device.png` placeholder until a clean render is supplied.

`endgame-gear-op1-8k.png` was supplied from an Overclockers UK product-image
URL for the OP1 8K. Confirm redistribution terms before including it in a
public release package.

`endgame-gear-op1we.png` was supplied from an Overclockers UK product-image
URL for the OP1we.

`razer-viper-v2-pro.png` was supplied from Razer's support FAQ device-layout
asset (`dl.razerzone.com/src/6048-1-en-v10.png`). Ideally replace it with a
higher-resolution image if one is found. Confirm redistribution terms before
including it in a public release package.

`razer-orochi-v2.png` was supplied from Razer's own product-image CDN
(`dl.razerzone.com/src/OrochiV2-1-en-v1.png`), keyed out of its white
backdrop and downscaled onto a transparent canvas. Confirm redistribution
terms before including it in a public release package.

`teevolution-terra-pro.png` was supplied from Teevolution's Terra PRO Shopify
CDN product render. Confirm redistribution terms before including it in a
public release package.

`crdrako-ko-one.png` was supplied from CRDRAKO's KO-ONE Shopify CDN product
render and converted to a transparent PNG. Confirm redistribution terms before
including it in a public release package.

`razer-viper-mini.webp` was supplied from a Discord attachment URL for the
Razer Viper Mini (wired). Confirm redistribution terms before including it in
a public release package.

`zaunkoenig-m3k.png` was supplied from the OpenMouse product-image storage URL
for Zaunkoenig M3K and is also used for the M2K entry. Confirm redistribution
terms before including it in a public release package.

`attackshark-r2.png` — the name-fallback mapping in `src/ui/device-images.ts`
is in place (keyed on the reported name "Attack Shark R2", since PID 0x402D is
shared with the Lingbao M5 Pro). The render was supplied from igEEKJO's
product page (`igeekjo.com` Shopify CDN,
`.../files/download_fc6e45b7-7ddb-40ad-89da-e75cab39120a.jpg`, fetched
2026), keyed out of its white backdrop and centered on a transparent 700×700
canvas.

**Needs a maintainer upload.** An earlier unmoderated crowd upload overwrote
the bucket entry with unrelated artwork (a dog photo), so the bucket file must
not be trusted. Delete the leftover crowd objects (the dog picture lives under
the `crowd/` prefix): in the Cloudflare dashboard, R2 → `openmouse-devices` →
`crowd/` → select all → Delete, or delete each key with
`npx wrangler r2 object delete openmouse-devices/crowd/<key>`. Vendor product
art: treat as a request pending licensing review.

`noir-m2-nex.png` is reserved for the name-fallback mapping for Noir Gear's
M2-NEX. A local render from the vendor configurator may be used for development
previews, but it is deliberately not committed here. Before publishing the
asset, Noir Gear must confirm redistribution rights or OpenMouse should use a
maintainer-created silhouette instead.

`leobog-gm3.png` is reserved for the LEOBOG GM3 name-fallback mapping. The
render must not be committed or uploaded to R2 until LEOBOG confirms
redistribution rights or OpenMouse uses a maintainer-created replacement.

`noir-s1.png` is reserved for the NOIR S1 name-fallback mapping. The code PR
does not include a vendor configurator render; request artwork separately via
the Device artwork request template and confirm redistribution rights before
the asset is uploaded.

`delux-m800-mini.png` — the name-fallback mapping in `src/ui/device-images.ts`
is in place (keyed on reported names like "Delux M800 Mini", "Delux M800 Pro",
"Delux M800 Mini (Wireless)"). The render was supplied from Delux's official
product portal (`deluxworld.com`, `/uploads/admin/image/20251226/M800mini黑.png`),
centered on a transparent 700×700 canvas.

`redragon-m991.png` is the top-down render of the original 2.4 GHz Redragon
M991 (2022 listing, `25a7:fa07`), from Redragon's own Shopify product gallery
(`cdn.shopify.com/s/files/1/0012/4957/4961/products/WirelessGamingMouse_2.png`,
already transparent). Trimmed and centered at 644 px tall on a transparent
700×700 canvas to match the other mice. **Needs a maintainer
upload.** Vendor product art: confirm redistribution
terms before including it in a public release package.

`scyrox-v6.png`, `scyrox-v8.png` and `scyrox-v8s.png` are the top-down renders
from Scyrox's official product galleries
([V6](https://scyrox.com/products/scyrox-v6), blue;
[V8](https://scyrox.com/products/scyrox-v8), black;
[V8S](https://scyrox.com/products/scyrox-v8s), pink). The V6 and V8S renders
had their white backdrop keyed out (the V8 render is already transparent).
Each is trimmed and centered at 644 px tall on a transparent 700×700 canvas to
match the other mice. They are matched by the name the driver reads from the
mouse ("Scyrox V6", "Scyrox V8", "Scyrox V8S"), since the V6 shares the V8's
product ids. **Needs a maintainer upload.** Vendor product
art: confirm redistribution terms before including it in a public release
package. An earlier mapping-only attempt was #1451.

`attackshark-r5-ultra.png` is the top-down render of the Attack Shark R5 Ultra
extracted from Attack Shark's official product gallery
(`cdn.shopify.com/s/files/1/0823/5050/6282/files/R5ULTRA_C06_3.png`), keyed
out of its white backdrop and downscaled. Confirm redistribution terms before
including it in a public release package.

`attackshark-rs3-ultra.png` is reserved for the Attack Shark RS3 Ultra name
fallback. The mapping is in place, but the image must be supplied and uploaded
to the `openmouse-devices` bucket by a maintainer after its redistribution
rights are confirmed; until then the panel falls back to the placeholder.

`razer-viper.webp` was supplied from a Best Buy shopping page for the device. Confirm redistribution
terms before including it in a public release package.

`logitech-mx-master-3s.png` was supplied from Logitech's product CDN (MX Master
3S Bluetooth Edition graphite top view). Confirm redistribution terms before
including it in a public release package.

`pulsar-x2-v2.png` was supplied from Pulsar Gaming Gears' Japan CDN product
render for the X2 v2 [Red Edition] Gaming Mouse (top-down view of the Medium
shell), cropped to the mouse, resized, and centered on a transparent canvas.
Confirm redistribution terms before including it in a public release package.

`pulsar-x2a.png` is the top-down X2A render from Pulsar Gaming Gears' Shopify
product gallery
(`cdn.shopify.com/s/files/1/0455/0914/8840/products/X2AgamingMouse_top-234273.png`),
cropped to the mouse and centered on an 800×800 transparent canvas to match
`pulsar-x2-v2.png`. **Needs a maintainer upload** — the name mapping in
`src/shared/device-images.ts` is in place, so the panel falls back to its
placeholder until the file is in the bucket. Confirm redistribution terms
before including it in a public release package.

`mchose-mix87-iii.png` is the white colourway from MCHOSE's official Shopify
product gallery
(`cdn.shopify.com/s/files/1/0846/5727/5175/files/mchose-official-keyboard-mchose-mix-87-hall-effect-magnetic-switch-gaming-keyboard-1249282013.jpg`),
white background removed, cropped to the board and centered on an 1800×900
transparent canvas. **Needs a maintainer upload** — the name mapping in
`src/shared/device-images.ts` is in place, so the panel falls back to its
placeholder until the file is in the bucket. Confirm redistribution terms
before including it in a public release package.

`wlmouse-beast-max.png` is the black colorway, extracted from WL Mouse Hub
(`gm.wlmouse.gg`, the official WLMouse configurator) after pairing a Beast Max
over WebHID — the driver only serves the connected device's own product
renders, so this can't be fetched without real hardware. Confirm
redistribution terms before including it in a public release package.

The following were added to cover additional `supported` devices from the
support catalog, sourced from official brand/media CDNs and retailer product
renders, then normalized to transparent PNGs (white backgrounds keyed out where
needed). Confirm redistribution terms before including any in a public release
package:

- `logitech-g203.png` (G203 LIGHTSYNC / PRODIGY, G102 share the shell) — Logitech / retailer render
- `logitech-g402.png` — Logitech G402 render
- `logitech-g303.png` — Logitech G303 render
- `logitech-g403.png` — Logitech G403 render
- `logitech-g903.png` — Logitech G903 render
- `logitech-g305.png` — Logitech G305 LIGHTSPEED (G304 shares the shell)
- `logitech-g-pro.png` — Logitech G Pro (2017) / G Pro Hero / G Pro Wireless classic shell
- `logitech-g-pro-2.png` — Logitech G Pro 2
- `logitech-g309.png` — Logitech G309 Lightspeed
- `logitech-mx-anywhere-3.png` — Logitech MX Anywhere 3 top-view render
- `logitech-mx-ergo-s.png` — Logitech MX Ergo S top-view render
- `razer-deathadder-v2.png` — Razer DeathAdder V2 (V2 / V2 Pro / Essential share the shell)
- `razer-deathadder-v3.png` — Razer DeathAdder V3 render (V3 Pro shares the shell)
- `razer-deathadder-v4-pro.png` — Razer DeathAdder V4 Pro (Carbon Fiber SKU shares the shell)
- `razer-viper-v3-hyperspeed.png` — Razer Viper V3 HyperSpeed render
- `razer-viper-v4-pro.png` — Razer Viper V4 Pro render
- `endgame-gear-xm2-8k.png` — Endgame Gear XM2 8K top-down render
- `endgame-gear-xm2w.png` — Endgame Gear XM2w 4K top-down render
- `wlmouse-sword-x.png` — WLMouse Sword X render (Beast X / Beast Mini / Beast X Pro have no render yet; they resolve to the generic placeholder)
- `vgn-dragonfly-f2.png` — VGN Dragonfly F2 Master+ render
- `lamzu-maya-x.png` — Lamzu Maya X render
- `atk-f1-v2-ultra-max.png` — ATK F1 V2 Ultra Max render
- `finalmouse-ulx.png` — Finalmouse Starlight-12 / ULX low-profile shape render
- `finalmouse-slx.png` — Finalmouse Starlight X (SLX) render. The name-fallback
  mapping in `src/ui/device-images.ts` is in place (keyed on "Starlight X" /
  "SLX", before the ULX catch-all). **Needs a maintainer upload**; until the
  file is in the bucket the panel falls back to the placeholder. Vendor product
  art — request licensing review before publishing it in R2.
- `mchose-a7-v2.png` — MCHOSE A7 V2 render, from MCHOSE's own M HUB configurator
  (`https://cdn.mchose.com.cn/configCenter/assets/img/mouse/A7V2Pro_white.png`).
  MCHOSE only publishes `A7V2Pro_*` renders and the Pro / Pro+ / Ultra / Ultra+
  are one shell, so this single image covers the whole A7 V2 family. **Needs a
  maintainer upload**, the mapping in `src/ui/device-images.ts` is already in
  place and falls back to the placeholder until then. Not yet cleared for
  licensing: it is vendor product art, so treat it as a request rather than an
  approved asset.
- `keychron-m6.png`: Keychron M6 (1K, PixArt 3395; PID 0x3434:0xd060, receiver
  0x3434:0xd029) render, from Keychron Launcher's own product catalogue
  (`https://sysmgr.keychron.cn/api/upload/cover/25/1751522970525.png`; a second
  angled view is at `.../1751522970560.png`). Transparent 2560×2560 PNG, needs
  the usual crop/downscale to the ~340 px panel size. **Needs a maintainer
  upload**, the mapping in `src/ui/device-images.ts` is in place and falls back
  to the placeholder until then. Vendor product art, not yet cleared for
  licensing, so treat it as a request rather than an approved asset.
- `vxe-r1-series.png` — shared by the VXE R1 family (R1, R1 SE, R1 SE+, R1 Pro,
  and R1 Pro Max), which use the same external shell. The render was extracted
  from ATK Hub, ATK/VXE's official device configurator, and normalized as a
  transparent PNG for the device panel. **Needs a maintainer upload**, the
  mapping in `src/ui/device-images.ts` is already in place and falls back
  cleanly until then. Vendor product art, not yet cleared for licensing, so
  treat it as a request rather than an approved asset.
- `mchose-a7-v3.png` — MCHOSE A7 V3 render. Same story as the V2 above:
  MCHOSE publishes only `A7V3Pro_*` renders and the four V3 models share a
  shell, so one image covers the family. **Needs a maintainer upload**, and
  carries the same unresolved licensing question.
- `mchose-a7-ultra.png` — MCHOSE A7 Ultra (the original A7 shell; wired
  `5253:0011` / `5253:1011`, receiver `5253:1020`), render from MCHOSE's own
  M HUB configurator
  (`https://cdn.mchose.com.cn/configCenter/assets/img/mouse/A7_white.png`).
  Transparent 504×952 PNG. The driver reports "MCHOSE A7 Ultra" over both the
  cable and the receiver, so the name rule in `src/shared/device-images.ts`
  covers both; it does not match the A7 V2 Ultra, A7 V3 Ultra+ or A7X Ultra.
  **Needs a maintainer upload**, the mapping is already in place and falls
  back to the placeholder until then. Vendor product art, not yet cleared for
  licensing, so treat it as a request rather than an approved asset. Requested
  in discussions #1638, #1727 and #1746.

- `dareu-a950-pro-mg.png` — **needs a maintainer upload.** The mapping covers
  the A950 PRO Mg mouse (`0x260d:0x1117`) and dedicated receiver
  (`0x260d:0x1114`). Suggested source: the contributor-supplied transparent
  render from Dareu's driver panel
  (`https://driver.dareu.com/allinone/products/1117/TM271F.png?v=1.3.24`). It
  is vendor product art; request licensing review before publishing it in R2.
- `dareu-a950-wing.png` — **needs a maintainer upload.** The mapping covers
  the A950 Wing mouse (`0x260d:0x1196`) and its 8K receiver (`0x260d:0x1154`),
  by the name the driver reports ("Dareu A950 Wing"). Suggested source: the
  transparent 330×620 top-down render from Dareu's driver panel
  (`https://driver.dareu.com/allinone/products/1196/TM275D.png`). It is vendor
  product art; request licensing review before publishing it in R2.

- `coolermaster-mm711.png` — Cooler Master MM711 wired gaming mouse (`0x2516:0x0101`).
  **Needs a maintainer upload** to the `openmouse-devices` R2 bucket; the mapping in
  `src/ui/device-images.ts` is in place and falls back cleanly to the placeholder until then.

- `zaopin-z1-pro.png` — Zaopin Z1 PRO (PAW3395). The mouse shares receiver
  `0x3554:0xf524` and cable `0xf526` with the rest of the Zaopin line, so the
  name-fallback mapping in `src/shared/device-images.ts` keys on the reported
  name "Zaopin Z1 PRO" (the driver reads the model from its handshake,
  mouse-protocol #322); "Zaopin Z1 PRO MAX" keeps the placeholder.
  **Needs a maintainer upload.** Suggested source: the white Z1 PRO 4K variant
  render from the Mechkeys Shopify listing
  (`https://cdn.shopify.com/s/files/1/0631/9590/6271/files/zaopin-z1-pro-three-mode-4k-paw3395-mouse-mechkeysshop-z1-pro-4k-white-845944.png?v=1769525596`,
  listing `https://mechkeys.com/products/zaopin-z1-pro-three-mode`). It is an
  800×800 straight top-down PNG on an opaque light-grey backdrop with the 4K
  dongle and a "Z1 PRO" / Nordic 4K badge beside the mouse, so it needs the
  mouse cropped out and the backdrop keyed to transparent. Reseller-hosted
  vendor product art with no stated licence; request licensing review before
  publishing it in R2.

- `vaxee-xe-wireless.png`, `vaxee-np-01s-wireless.png`,
  `vaxee-ax-wireless.png`, `vaxee-np-01-wireless.png`,
  `vaxee-xe-s-wireless.png`, `vaxee-xe-s-l-wireless.png`,
  `vaxee-sora-wireless.png`, `vaxee-e1-wireless.png`,
  `vaxee-np-01s-v2-wireless.png`, `vaxee-xe-v2-wireless.png`,
  `vaxee-np-01s-ergo-wireless.png`, `vaxee-np-01s-v3-wireless.png` and
  `vaxee-np-01-ergo-wireless.png` are the top-down renders from VAXEE's official
  product galleries ([wireless mice
  list](https://www.vaxee.co/en/product.php?act=list&cid=43); XE 216, NP-01S
  217, AX 218, NP-01 219, XE-S 227, XE-S-L 247, Sora 262, E1 248, NP-01S V2
  264, XE V2 271, NP-01S Ergo 285, NP-01S V3 309, NP-01 Ergo 314). The black or
  darkest gallery colour is used where offered; XE-S-L and E1 use the ice-blue
  render and NP-01S V2 uses the navy one. Each is trimmed and centered at 644 px
  tall on a transparent 700×700 canvas to match the other mice. The driver reads
  the paired model from the mouse (the receiver ids are shared), so the files
  are matched by the reported name, including the XE-S-L, NP-01S Ergo and
  NP-01S revision suffixes and the ZYGEN/OUTSET retail strings. **Needs a
  maintainer upload** to the `openmouse-devices` R2 bucket; the mapping in
  `src/shared/device-images.ts` is in place and falls back cleanly to the
  placeholder until then. Vendor product art: confirm redistribution terms
  before publishing it in R2.

- `inphic-in9.png` is the top-down render of the white INPHIC IN9 from INPHIC's
  [official product page](https://www.inphic.com/zh-hans/products/inphic-in9-gaming-mouse-hybrid-wired-wireless-rechargeable-rgb-10000-dpi-programmable-buttons-bluetooth-5-0-2-4ghz)
  (shared receiver `0x248a:0x5b2f`, matched by verified model name `INPHIC IN9`).
  **Needs a maintainer upload** to the `openmouse-devices` R2 bucket (tracked in
  Discussion #1933); the mapping in `src/shared/device-images.ts` falls back
  cleanly to the placeholder until uploaded. Vendor product art: confirm
  redistribution terms before publishing it in R2.

- `aula-hero-68-xs.png` is the top-down render of the AULA HERO 68 XS from
  AULA's [official AULA HUB web driver](https://hub.aulacn.com/checkDevice)
  (shared 8K wireless receiver `0x372e:0x106c`, matched by verified model name
  `AULA HERO 68 XS`). **Needs a maintainer upload** to the `openmouse-devices`
  R2 bucket (tracked in Discussion #1933); the mapping in
  `src/shared/device-images.ts` falls back cleanly to the placeholder until
  uploaded. Vendor product art: confirm redistribution terms before publishing
  it in R2.


`unknown-keyboard.png` is the keyboard placeholder, the keyboard twin of
`unknown-device.png`: a flat black silhouette with a white Arial Bold question
mark, on a transparent 1428×716 canvas. Every device labelled a keyboard that
has no art of its own resolves to it, and keyboard images fall back to it on a
load error. Only the outline derives from a source image, a transparent pngtree
stock render of a 60% keyboard (`pngtree-compact-60-mechanical-gaming-keyboard-with-retro-carbon-pbt-keycaps-png-image_18714675.webp`);
no colour, keycaps, legends or shading carried over. It is committed at
`public/devices/unknown-keyboard.png` and served from the repo until a
maintainer uploads it to the bucket; then drop its `LOCAL_OVERRIDES` entry in
`src/shared/device-images.ts` and point the tests at `CDN + "unknown-keyboard.png"`.


`logitech-g915-x-tkl.png` is the [black G915 X LIGHTSPEED TKL product render](https://resource.logitechg.com/content/dam/gaming/en/products/g915-x-lightspeed-tkl/gallery/g915-x-tkl-wireless-keyboard-gallery-1-us.png)
from Logitech G. The render is the official CDN's transparent trim at 900
pixels wide. **Needs a maintainer upload.** Use the existing artwork upload workflow when preparing
the upstream contribution.

`steelseries-aerox-3-wireless.png` is the SteelSeries Aerox 3 Wireless (wired `0x1038:0x183a`,
2.4 GHz `0x1038:0x1838`; the CS2 Dragon Lore Edition, wired `0x1038:0x187a` and
2.4 GHz `0x1038:0x1878`, and the Gen 2 match the same name rule). Normalized from
the official product render on a transparent 700×700 canvas. **Needs a maintainer upload.**

`xinmeng-m3.png` is the top-down render of the black forged-carbon Xinmeng M3
(`0x3151:0x5043` wired, `0x3151:0x5045` 2.4 GHz, `0x3151:0x503C` Bluetooth;
matched by the verified model name `XINMENG M3` / `XINMENG-M3` because the
RY6601 PIDs are shared across brands). Sourced from a retail product render
(`https://bitbyte.com.bd/wp-content/uploads/2026/08/m3-black.webp`), white
backdrop keyed out with edge de-haloing, trimmed and centered at 644 px tall on
a transparent 700×700 canvas to match the other mice. **Needs a maintainer
upload** to the `openmouse-devices` R2 bucket — the name mapping in
`src/shared/device-images.ts` is in place, so the panel falls back to its
placeholder until the file is uploaded. Vendor product art: confirm
redistribution terms before including it in a public release package.

`evofox-phantom-air.png` is the Amkette EvoFox Phantom Air (wired `0x30fa:0x1440`,
Instant A825; matched by name because `0x30fa:0x1440` reports the generic
`INSTANT USB  Gaming Mouse` string shared with Sades Kaze, AJAZZ NJ08, etc.).
Source image: `https://www.amkette.com/cdn/shop/files/phantom-Air-RD.png?v=1749807947`
from Amkette's official product page. **Needs a maintainer upload** to the
`openmouse-devices` R2 bucket.

`razer-naga-v2-hyperspeed.png` — **needs a maintainer upload.** The name rule
in `src/shared/device-images.ts` matches the reported name "Razer Naga V2
HyperSpeed" (receiver `0x1532:0x00b4`); other Nagas keep the placeholder.
Suggested source: the near-top-down render from Razer's own US store gallery
(`RZ01-03600100-R3U1`, slide 4 of 6,
`https://medias-p1.phoenix.razer.com/sys-master-phoenix-images-container/h8d/h1e/9451886673950/221110-naga-v2-hyperspeed-1500x1000-4.jpg`).
It sits on a near-black studio backdrop; a version with the backdrop removed
and the mouse centred at 644 px tall on a transparent 700×700 canvas is
attached to discussion #991. Vendor product art: confirm redistribution terms
before publishing it in R2.

`vortexseries-ignix-f3-pro.png` — **needs a maintainer upload.** The name rule
in `src/shared/device-images.ts` matches the verified reported names
`"VortexSeries IGNIX F3 Pro (Wired)"` (`0x1d57:0x211b`) and
`"VortexSeries IGNIX F3 Pro (Wireless)"` (`0x1d57:0xfa60`, model `0xbc`),
without claiming other `0x1d57:0xfa60` mice or the unverified non-Pro IGNIX F3.
Suggested source: VortexSeries's official IGNIX support page
(`https://vortexseries.net/ignix`,
`https://vortexseries.net/storage/support/images/01M13KSBB771CR1RD47MDA3FTV.webp`,
natively transparent 1600×2729 top-down WebP of the white IGNIX F3 Pro, trimmed
and centered at 644 px tall on a transparent 700×700 canvas). Vendor product
art: confirm redistribution terms before publishing it in R2.

`aqirys-polaris.png` was supplied from the top-down gallery render on AQIRYS's
official Polaris White page (`aqirys.com/product/polaris-white`), with the
backdrop and cable removed, the lights softened and outlined, on a 700×700
transparent canvas. **Needs a
maintainer upload** — until then the mapping falls back to a missing image.
Confirm redistribution terms before including it in a public release package.

`huawei-wireless-mouse-gt.png` is a drawing made for OpenMouse, not vendor art. Only
its outline is traced from Huawei's top-down product image
(`consumer.huawei.com/.../wireless-mouse-gt/imgs/pc/huawei-wireless-mouse-gt-high-performance-mouse.png`);
shading, seams, wheel, DPI indicator and side light strips are drawn by hand, with no
logo. Transparent 700×700 canvas. **Needs a maintainer upload** through an Artwork
Request; until then the mapping falls back to a missing image.

`redragon-m910-ks.png` is the top-down product photo of the black Redragon
M910-KS Ranger Lite (`0x258a:0x002e` wired / `0x258a:0x002f` 2.4 GHz wireless)
from Redragon's official store listing
(`https://redragon.com/products/redragon-m910-ks-ranger-lite-wireless-gaming-mice`,
`https://cdn.shopify.com/s/files/1/0655/1289/8735/files/2682663_4b708244-cca1-49c1-b840-227f82af3894_2_-Photoroom.png?v=1735965977`).
The USB-C plug and wireless receiver were removed, keeping only the mouse,
trimmed and centered at 644 px tall on a transparent 700×700 canvas. **Needs a
maintainer upload** to the `openmouse-devices` R2 bucket. Vendor product art:
confirm redistribution terms before publishing it in R2.

`irok-mg68.png` is the top-down product photo of the black/red IROK MG68 Hall-effect
keyboard (`0x3151:0x502d`, internal device id `2504`; matched by name rather than
the shared USB ID) from MechKeys' IROK MG68 series listing
(`https://mechkeys.com/products/irok-mg68`,
`https://cdn.shopify.com/s/files/1/0631/9590/6271/files/irok-mg68-series-aluminium-alloy-hall-effect-keyboard-mechkeysshop-mg68-ace-black-271829.png?v=1774708923`).
Title text and white background were removed with exterior flood-fill and edge
de-haloing, trimmed and scaled to a transparent 1068×421 canvas matching the
other keyboard artwork. **Needs a maintainer upload** to the `openmouse-devices`
R2 bucket. Vendor product art: confirm redistribution terms before publishing
it in R2.

`attackshark-x3.svg` is an original top-down schematic for the base X3.
It appears when the hosted artwork is unavailable. The X3 Pro and other
models that share the receiver do not use this schematic.
