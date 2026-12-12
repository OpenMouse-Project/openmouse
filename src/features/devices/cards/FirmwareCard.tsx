import { displayText } from "../../../i18n/index";
import { useEffect, useState, type ReactNode } from "react";
import type { MouseStatus } from "@openmouse/protocol/drivers/mouse-types";
import {
  describeFirmware,
  dismissDfuVersion,
  dismissKeyFor,
  firmwareCheckOutcome,
  isDfuDismissed,
  loadFirmwareManifest,
  type DfuInfo,
  type FirmwareDeviceRef,
  type FirmwareManifest,
  type FirmwareManifestEntry,
  type FirmwareRow,
} from "../../../device/firmware-updates";
import type { ControlSnapshot, ToastKind } from "../../../device/types";
import * as control from "../../../device/controller";
import { t, tp, type I18nKey } from "../../../i18n/index";

function formatDate(locale: string, iso: string | null): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  try {
    return new Date(time).toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso.slice(0, 10);
  }
}

const CHECK_TOASTS = {
  available: ["info", "fw.toastAvailable"],
  current: ["success", "fw.toastUpToDate"],
  unknown: ["info", "fw.toastUnknown"],
} as const satisfies Record<ReturnType<typeof firmwareCheckOutcome>, readonly [ToastKind, I18nKey]>;

function deviceRef(status: MouseStatus): FirmwareDeviceRef {
  // HID identity ("046d_xxxx") lets generated manifest entries match by
  // interfaceId instead of name guessing; null falls back to name matching.
  const hid = control.getActiveDevice();
  return {
    brand: status.brand,
    name: status.name,
    modelId: status.modelId ?? null,
    firmware: status.firmware ?? [],
    interfaceId: hid ? (hid.vendorId.toString(16).padStart(4, '0') + '_' + hid.productId.toString(16).padStart(4, '0')) : null,
  };
}

// Entries the caller knows better than the downloaded manifest: vendors with
// no depot to generate from. They match through the same name/model rules and
// stay available when the fetch fails, which is when the card has nothing else.
function mergeManifest<M extends FirmwareManifest | null>(manifest: M, entries: readonly FirmwareManifestEntry[]): M | FirmwareManifest {
  if (entries.length === 0) return manifest;
  return {
    manifestVersion: manifest?.manifestVersion ?? 0,
    updatedAt: manifest?.updatedAt ?? "",
    source: manifest?.source ?? "local",
    devices: [...entries, ...(manifest?.devices ?? [])],
  };
}

export function FirmwareCard({
  snapshot,
  manifestEntries = [],
}: {
  snapshot: ControlSnapshot;
  /** Extra entries for vendors the generated manifest has no depot for. */
  manifestEntries?: readonly FirmwareManifestEntry[];
}): ReactNode {
  const status = snapshot.status;
  const locale = snapshot.preferences.locale;

  const [manifest, setManifest] = useState<FirmwareManifest | null>(null);
  const [manifestDate, setManifestDate] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissTick, setDismissTick] = useState(0);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void loadFirmwareManifest()
      .then(({ manifest: next }) => {
        if (cancelled) return;
        setManifest(next);
        setManifestDate(next.updatedAt ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Only a Check click toasts; the silent load on mount does not.
  async function checkNow(): Promise<void> {
    // Captured before the fetch: a device switch mid-check must not mix two devices' identities.
    const ref = status ? deviceRef(status) : null;
    const toastFailed = (): void => control.pushToast("error", t(locale, "fw.toastFailed"), t(locale, "fw.toastFailedDetail"));
    setChecking(true);
    setError(null);
    try {
      const { manifest: next, fromCache } = await loadFirmwareManifest({ force: true });
      setManifest(next);
      setManifestDate(next.updatedAt ?? null);
      // A forced load only returns the cache when the fetch failed: keep showing it, but don't call it a result.
      if (fromCache) {
        toastFailed();
      } else if (ref) {
        const [kind, key] = CHECK_TOASTS[firmwareCheckOutcome(describeFirmware(ref, mergeManifest(next, manifestEntries)))];
        control.pushToast(kind, tp(locale, key, { name: ref.name }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      toastFailed();
    } finally {
      setChecking(false);
    }
  }

  if (!status) return null;

  const ref = deviceRef(status);
  const deviceKey = dismissKeyFor(ref);

  // Re-read dismissals after a Later click (same render pass otherwise).
  void dismissTick;
  const mergedManifest = mergeManifest(manifest, manifestEntries);
  const rows: FirmwareRow[] = mergedManifest
    ? describeFirmware(ref, mergedManifest)
    : [{ device: "mouse", info: null, parts: ref.firmware.map((element) => ({ element, name: null, version: null })) }];
  const rowKey = (row: FirmwareRow): string => (row.device === "mouse" ? deviceKey : `${deviceKey}:${row.device}`);
  const visible = rows.map((row) => (
    row.info !== null && !isDfuDismissed(rowKey(row), row.info.latestVersion) ? row.info : null
  ));

  const receiver = snapshot.receiverFirmware;
  // Both MCU readouts are bootloader identifiers (proven static across a
  // real 14.3.19 -> 14.4.20 flash), so they identify hardware only. They
  // can never be compared against the manifest's package versions — doing
  // so reports "update available" on receivers that are already current
  // (issue #1111). No dfuInfo is produced for the receiver; the row below
  // is informational until an app-firmware source exists.
  const receiverMcus = receiver?.mcus ?? [];

  const available = visible.filter((info) => info?.dfuAvailable);
  const download = available.find((info) => info?.downloadUrl) ?? null;
  const linkUrl = download?.downloadUrl ?? null;
  const hasFirmwareData = mergedManifest !== null;

  let pill: string;
  if (checking && mergedManifest === null) {
    pill = t(locale, "fw.checking");
  } else if (available.length > 0) {
    pill = t(locale, "fw.available");
  } else if (visible.length > 0 && visible.every((info) => info !== null)) {
    // Every section known and current; an unknown or dismissed section keeps the pill at Unknown.
    pill = t(locale, "fw.upToDate");
  } else {
    pill = t(locale, "fw.unknown");
  }
  const pillBadge = available.length > 0 ? "fw-badge-available" : undefined;

  function dismissAll(): void {
    rows.forEach((row, index) => {
      const info = visible[index];
      if (info?.dfuAvailable) dismissDfuVersion(rowKey(row), info.latestVersion);
    });
    setDismissTick((n) => n + 1);
  }

  function partList(row: FirmwareRow): ReactNode {
    if (row.parts.length === 0) return null;
    return (
      <ul className="fw-history">
        {row.parts.map((part) => (
          <li key={part.element}>{displayText(locale, part.version ? `${part.name ?? part.element} v${part.version}` : part.element)}</li>
        ))}
      </ul>
    );
  }

  function rowBadge(info: DfuInfo | null): ReactNode {
    if (info?.dfuAvailable !== true) return null;
    return <output className="fw-badge-available">{t(locale, "fw.available")}</output>;
  }

  function deviceDetails(info: DfuInfo | null, current: string | null): ReactNode {
    if (info === null) return null;
    const notes = info.releaseNotes && info.dfuAvailable ? info.releaseNotes : null;
    const past = info.history ?? [];
    if (!info.dfuAvailable && notes === null && past.length === 0) return null;
    return (
      <details className="fw-details" open={info.dfuAvailable || undefined}>
        <summary className="fw-transition">
          {displayText(locale, !info.dfuAvailable
            ? t(locale, "fw.history")
            : current
              ? tp(locale, "fw.versions", { current, latest: info.latestVersion })
              : tp(locale, "fw.latestOnly", { latest: info.latestVersion }))}
        </summary>
        {notes ? (<><span className="setting-eyebrow">{t(locale, "fw.changelog")}</span><p>{displayText(locale, notes)}</p></>) : null}
        {past.length > 0 ? (
          <ul className="fw-history">
            {past.map((entry, index) => (
              <li key={`${entry.version}-${index}`}>
                v{displayText(locale, entry.version)}{displayText(locale, entry.date ? ` · ${formatDate(locale, entry.date)}` : null)}
              </li>
            ))}
          </ul>
        ) : null}
      </details>
    );
  }

  // The whole section is one dropdown, open by default: header row (title,
  // state pill, Check) always visible, device sections behind the toggle. The
  // Check button stops its click reaching the summary, otherwise every
  // check would also collapse the card.
  function stopToggle(event: { preventDefault: () => void; stopPropagation: () => void }): void {
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <article id="firmware-update" className="setting-card">
      <details className="fw-collapse" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
      <div className="fw-summary-row">
        <h2 className="fw-title">{t(locale, "fw.sectionLabel")}</h2>
        <span className="fw-head-actions">
          <output id="firmware-update-output" className={pillBadge}>{displayText(locale, pill)}</output>
          <button
            type="button"
            className="om-btn is-sm"
            disabled={checking}
            onClick={(event) => { stopToggle(event); void checkNow(); }}
          >
            {displayText(locale, checking ? t(locale, "fw.checking") : error ? t(locale, "fw.retry") : t(locale, "fw.check"))}
          </button>
        </span>
      </div>
      </summary>
      {rows.map((row, index) => (
        <div className="fw-device" key={row.device}>
          <div className="setting-heading compact">
            <div>
              <span>{row.device === "mouse" ? status.name : t(locale, "hw.receiver")}</span>
              {row.info?.currentVersion ? <small>{displayText(locale, `v${row.info.currentVersion}`)}</small> : null}
            </div>
            {rowBadge(visible[index] ?? null)}
          </div>
          {deviceDetails(visible[index] ?? null, row.info?.currentVersion ?? null)}
          {partList(row)}
        </div>
      ))}
      {error ? (
        <small className="setting-note">{t(locale, "fw.failed")}</small>
      ) : !hasFirmwareData ? (
        <small className="setting-note">
          {displayText(locale, checking ? t(locale, "fw.checking") : t(locale, "fw.unknownDetail"))}
        </small>
      ) : (
        <>
          {receiverMcus.length > 0 ? (
            <div className="fw-device">
              <div className="setting-heading compact">
                <div><p>{t(locale, "hw.receiver")}</p></div>
              </div>
              <small className="setting-note">{t(locale, "fw.receiverIdentity")}</small>
              <ul className="fw-history">
                {receiverMcus.map((mcu) => (
                  <li key={mcu.mcu}>{tp(locale, "fw.receiverMcu", { mcu: mcu.mcu, value: mcu.version ?? "–" })}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {manifestDate ? (
            <div className="fw-meta">{tp(locale, "fw.dataFrom", { date: formatDate(locale, manifestDate) })}</div>
          ) : null}
        </>
      )}
      {(linkUrl || available.length > 0) ? (
        <div className="setting-action">
          <span>
            {linkUrl ? (
              <button
                type="button"
                className="om-btn is-primary"
                onClick={() => window.open(linkUrl, "_blank", "noopener,noreferrer")}
                title={t(locale, "fw.comingSoon")}
              >
                {download ? t(locale, "fw.download") : t(locale, "fw.officialUpdate")}
              </button>
            ) : null}{' '}
            {available.length > 0 ? (
              <button type="button" className="om-btn is-ghost" onClick={dismissAll}>
                {t(locale, "fw.later")}
              </button>
            ) : null}
          </span>
        </div>
      ) : null}
      </details>
    </article>
  );
}
