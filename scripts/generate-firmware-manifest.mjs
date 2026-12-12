// Builds public/firmware-manifest.json from Logitech's own update CDN —
// no vendor software involved at any step.
//
// Each firmware depot is a small archive published at:
//   https://updates.ghub.logitechg.com/depots/<uuid>/<name>.depot
// (plain HTTPS, no auth — verified against live responses). Inside every
// depot sits a dfu.json describing which interfaces (VID_PID) the package
// fits, its dotted-decimal version, the binary's SHA256, and flashing
// constraints (blockers, force flags). This script downloads each depot in
// scripts/firmware-depots.seed.json, parses that metadata, and emits one
// manifest entry per dfu.json content block, keyed by interfaceId — the
// same "046d_xxxx" identity every HID device already reports, so the app
// matches locally with zero vendor traffic.
//
// The seed list maps depot names to listing UUIDs. Those UUIDs are
// Logitech-opaque and only discoverable from their Depository listing, so
// adding a brand-new device means adding one line there (name + uuid);
// everything else — versions, files, hashes, blockers — is re-derived from
// the CDN on every run. Prefer LVFS (fwupd.org) metadata where a device is
// published there; this script covers the G-HUB-only remainder.
//
// Usage:
//   node scripts/generate-firmware-manifest.mjs [--only <substring>] [--output <path>]
// (Requires Node ≥ 23.6, which runs the TypeScript converters it imports. Run from the openmouse repo root.)
//
// Encrypted depots: a few depots (some keyboards, some receivers) carry a
// {header-sha, key-id} index instead of a file list — per-depot
// encryption whose keys ship with vendor software. The generator skips
// those with a warning rather than reimplementing vendor crypto; cover
// such devices via firmware-manifest.extra.json instead.
//
// Hand entries: scripts/firmware-manifest.extra.json holds confirmed values
// for devices without usable depots (merged last, extra wins on id clash).
//
// Vendor version tables: some vendors publish a lookup from raw firmware codes
// to their own version names instead of depots. A converter per vendor turns
// the table into ordinary entries (`versionNames` for parts, `packageOf` for
// packages), so the app never needs vendor code. The browser cannot read those
// endpoints, so each run fetches them here. A table that fails to download
// keeps that vendor's entries from the previous manifest.
//
// Safety: downloads are verified (archive parses end-to-end; binaries are
// cross-checked against dfu.json hashes where present). A depot that fails
// to download or parse is skipped with a warning, never fatal — the
// manifest must always be publishable from whatever did resolve.

import { writeFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { AM30_ENTRY_PREFIX, AM30_VERSION_MAP_URL, am30ManifestEntries } from "../src/device/angry-miao/firmware.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const CDN_HOST = "https://updates.ghub.logitechg.com";
const MANIFEST_VERSION = 3;

const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? null);
}
const onlyFilter = flag("--only");
const outputPath = flag("--output") ?? join(root, "public", "firmware-manifest.json");

const seed = JSON.parse(readFileSync(join(here, "firmware-depots.seed.json"), "utf8"));

const VENDOR_TABLES = [
  { id: AM30_ENTRY_PREFIX, url: AM30_VERSION_MAP_URL, toEntries: am30ManifestEntries },
];

let previousManifest = null;
try {
  previousManifest = JSON.parse(readFileSync(outputPath, "utf8"));
} catch {
  // First run: nothing to carry forward.
}

function depotUrl(entry) {
  return `${CDN_HOST}/depots/${entry.uuid}/${entry.name}.depot`;
}

/** Depot archive: magic(4) + LE32 index length + JSON index + LE32-prefixed files. */
function parseDepot(buffer, label) {
  if (buffer.length < 8) throw new Error(`${label}: too short (${buffer.length}b)`);
  const indexLength = buffer.readUInt32LE(4);
  const index = JSON.parse(buffer.subarray(8, 8 + indexLength).toString("utf8"));
  let offset = 8 + indexLength;
  const files = new Map();
  for (const file of index.files) {
    if (offset + 4 > buffer.length) throw new Error(`${label}: truncated at ${file.name}`);
    const length = buffer.readUInt32LE(offset);
    offset += 4;
    if (offset + length > buffer.length) throw new Error(`${label}: truncated data for ${file.name}`);
    files.set(file.name, buffer.subarray(offset, offset + length));
    offset += length;
  }
  if (offset !== buffer.length) throw new Error(`${label}: ${buffer.length - offset} trailing bytes`);
  return files;
}

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex").toUpperCase();
}

function entryId(depotName, version, key) {
  return `${depotName}@${version}${key && key !== "dfu_binary" ? `:${key}` : ""}`;
}

function depotReleaseNotes(files) {
  const raw = files.get('release_notes/dfu_release_notes.html');
  if (!raw) return null;
  const text = Buffer.from(raw).toString('utf8')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > 400 ? text.slice(0, 397).trimEnd() + '...' : text;
}

function firmwareBlobs(files) {
  return [...files.keys()]
    .filter((name) => name.endsWith(".dfu") || name.endsWith(".bin") || name.endsWith(".img"))
    .map((name) => files.get(name));
}

async function fetchDepot(entry) {
  const url = depotUrl(entry);
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function fetchVendorEntries(source) {
  const response = await fetch(source.url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${source.url}`);
  return source.toEntries(await response.json());
}

const devices = [];
const warnings = [];
const seen = new Set();
let depotOkCount = 0;
let vendorOkCount = 0;

for (const entry of seed) {
  if (onlyFilter && !entry.name.toLowerCase().includes(onlyFilter.toLowerCase())) continue;
  const url = depotUrl(entry);
  try {
    const files = parseDepot(await fetchDepot(entry), entry.name);
    const dfuRaw = files.get("dfu.json");
    if (!dfuRaw) throw new Error("depot has no dfu.json");
    const dfu = JSON.parse(dfuRaw.toString("utf8"));
    if (!Array.isArray(dfu.contents)) throw new Error("dfu.json has no contents[]");
    const depotManifestRaw = files.get("manifest.json");
    const depotManifest = depotManifestRaw ? JSON.parse(depotManifestRaw.toString("utf8")) : null;
    for (const content of dfu.contents) {
      const interfaceIds = [...new Set(
        (content.interfaceInfos ?? [])
          .map((info) => (info.interfaceId ?? "").toLowerCase())
          .filter(Boolean),
      )];
      const binaryKey = content.binaryFileKey?.key ?? null;
      const resource = depotManifest?.resources?.find?.((r) => r.key === binaryKey);
      const blob = (resource && files.get(resource.src)) ?? firmwareBlobs(files)[0] ?? null;
      let binaryHash = content.binaryFileKey?.hash ?? null;
      if (blob && binaryHash && sha256Hex(blob) !== binaryHash.toUpperCase()) {
        warnings.push(`${entry.name}: hash mismatch for ${binaryKey}; keeping listing hash`);
      }
      if (blob && !binaryHash) binaryHash = sha256Hex(blob);
      const notes = depotReleaseNotes(files);
      const id = entryId(entry.name, content.version, interfaceIds[0] ?? binaryKey);
      if (seen.has(id)) continue;
      seen.add(id);
      devices.push({
        id,
        depot: entry.name,
        depotUrl: url,
        interfaceIds,
        ...(binaryKey ? { firmwareKey: binaryKey } : {}),
        latestVersion: content.version,
        ...((content.updateRequired ?? dfu.updateRequired) ? { required: true } : {}),
        ...(binaryHash ? { binaryHash } : {}),
        ...(notes ? { releaseNotes: notes } : {}),
        startBlockers: content.startBlockers ?? dfu.startBlockers ?? [],
        startWarnings: content.startWarnings ?? dfu.startWarnings ?? [],
      });
    }
    depotOkCount += 1;
    console.log(`ok   ${entry.name} (${devices.length} entries so far)`);
  } catch (error) {
    warnings.push(`${entry.name}: skipped (${error instanceof Error ? error.message : String(error)})`);
    console.log(`skip ${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

for (const source of VENDOR_TABLES) {
  if (onlyFilter && !source.id.includes(onlyFilter.toLowerCase())) continue;
  try {
    const entries = await fetchVendorEntries(source);
    devices.push(...entries);
    vendorOkCount += 1;
    console.log(`ok   ${source.id} (${entries.length} entries)`);
  } catch (error) {
    const kept = (previousManifest?.devices ?? []).filter((device) => device.id.startsWith(source.id));
    devices.push(...kept);
    warnings.push(`${source.id}: ${kept.length > 0 ? "kept the previous entries" : "skipped"} (${error instanceof Error ? error.message : String(error)})`);
  }
}


// Hand-maintained entries (confirmed values, non-depot devices). Extra wins.
const extraPath = join(here, 'firmware-manifest.extra.json');
try {
  const extra = JSON.parse(readFileSync(extraPath, 'utf8'));
  const generatedIds = new Set(devices.map((d) => d.id));
  for (const device of extra.devices ?? []) {
    if (generatedIds.has(device.id)) continue;
    devices.push(device);
  }
} catch (error) {
  warnings.push('extra entries unreadable: ' + (error instanceof Error ? error.message : String(error)));
}

// `--only` refreshes the selected sources and keeps every other entry of the previous manifest.
if (onlyFilter && previousManifest) {
  const filter = onlyFilter.toLowerCase();
  const selected = (entry) =>
    (typeof entry.depot === "string" && entry.depot.toLowerCase().includes(filter))
    || VENDOR_TABLES.some((source) => source.id.includes(filter) && entry.id.startsWith(source.id));
  const fresh = new Set(devices.map((d) => d.id));
  for (const entry of previousManifest.devices ?? []) {
    if (!fresh.has(entry.id) && !selected(entry)) devices.push(entry);
  }
}

// Version history: carry forward the previous manifest (if this run
// overwrites a real one) so each entry accumulates [{version, date}]
// whenever its version moves. First sightings start empty — history is
// earned, never invented.
if (previousManifest) {
  const previous = previousManifest;
  const prevById = new Map((previous.devices ?? []).map((d) => [d.id, d]));
  for (const device of devices) {
    const prev = prevById.get(device.id);
    if (!prev) continue;
    const history = Array.isArray(prev.history) ? [...prev.history] : [];
    if (prev.latestVersion && prev.latestVersion !== device.latestVersion) {
      history.unshift({ version: prev.latestVersion, date: previous.updatedAt ?? null });
    }
    if (history.length > 0) device.history = history.slice(0, 8);
  }
}

devices.sort((a, b) => a.id.localeCompare(b.id));

// A run that resolved nothing must never overwrite a good manifest: exit
// non-zero and leave the previous file (and its version history) in place.
// A full run needs the depots; a `--only` run needs one selected source.
const okCount = onlyFilter ? depotOkCount + vendorOkCount : depotOkCount;
if (okCount <= 0) {
  console.log(`\nwrote 0 entries to ${outputPath}`);
  for (const warning of warnings) console.log(`warn: ${warning}`);
  console.error(onlyFilter
    ? `error: no source matching "${onlyFilter}" resolved; refusing to overwrite the manifest`
    : "error: no depots resolved; refusing to overwrite the manifest");
  process.exit(1);
}

const manifest = {
  _comment:
    "AUTO-GENERATED — do not edit by hand. Regenerate with: node scripts/generate-firmware-manifest.mjs. " +
    "Sources: Logitech update CDN depots listed in scripts/firmware-depots.seed.json (plain HTTPS, no auth), " +
    "and vendor version tables (ammaster.angrymiao.com). " +
    "Versions/hashes/blockers are re-derived from each depot's dfu.json every run.",
  manifestVersion: MANIFEST_VERSION,
  updatedAt: new Date().toISOString(),
  source: "scripts/generate-firmware-manifest.mjs over updates.ghub.logitechg.com and ammaster.angrymiao.com",
  devices,
};

writeFileSync(outputPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`\nwrote ${devices.length} entries to ${outputPath}`);
for (const warning of warnings) console.log(`warn: ${warning}`);
