import { boundary } from "../../../shared/fence";
import { position } from "../../platform/device/camera";
import {
  enqueue,
  ownerKey,
  pendingFiles,
  syncItem,
  discard,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { useState, useEffect } from "react";
import { projects } from "../ui/home/homeConfig";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
export function PunchPage({
  route,
  store = null,
  save,
  go,
  sites = projects,
  live = null,
  t = (k) => k,
}) {
  const site = sites.find((p) => p.code === route.project) || sites[0];
  const [sample, set] = useState(true);
  const [gps, locate] = useState(null);
  const [pending, queue] = useState(null);
  const [sending, send] = useState(false);
  const [failed, fail] = useState(false);
  const actor = live?.actor;
  useEffect(() => {
    if (!actor) return;
    let current = true;
    position().then((p) => {
      if (current) locate(p);
    });
    const check = () =>
      pendingFiles(actor)
        .then((list) => {
          if (current)
            queue(list.find((i) => i.punch?.projectId === site.code));
        })
        .catch(() => {
          if (current) fail(true);
        });
    check();
    window.addEventListener("cls-file-queue", check);
    return () => {
      current = false;
      window.removeEventListener("cls-file-queue", check);
    };
  }, [actor, site.code]);
  const result =
    live && site.fence && gps?.lat != null ? boundary(site.fence, gps) : null;
  const inside = live ? result?.inside : sample;
  const distance = result
    ? Math.min(54, (result.metres / site.fence.radius) * 51)
    : 0;
  async function submit() {
    send(true);
    fail(false);
    try {
      const phoneTime = new Date().toISOString();
      const item = {
        owner: ownerKey(actor),
        key: crypto.randomUUID(),
        file: photo?.file,
        facts: {
          ...gps,
          taken_at: phoneTime,
          projectId: site.code,
          purpose: "ATTENDANCE",
        },
        punch: {
          projectId: site.code,
          lat: gps.lat,
          lng: gps.lng,
          accuracy: gps.accuracy_m,
          direction: entered ? "out" : "in",
          consent,
          phoneTime,
        },
      };
      await enqueue(item);
      await syncItem(item, sendFile);
      agree(false);
      preview(null);
    } catch {
      fail(true);
    } finally {
      send(false);
    }
  }
  const [photo, preview] = useState(null);
  const [consent, agree] = useState(false);
  const selfie = live ? site.selfie === 1 : site === projects[0];
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  const entry = store?.punch[site.code];
  const previous = live ? site.previous : entry?.day === today ? entry : null;
  const entered = live ? previous?.direction === "in" : previous?.in;
  const label = entered ? "Punch Out" : "Punch In";
  const action = (
    <button
      className="primary punchAction"
      disabled={
        (live && (!site.person || !site.editable || live.busy)) ||
        (live ? !result || !!pending || sending : !inside) ||
        (selfie && (!consent || !photo))
      }
      onClick={() => {
        if (live) return submit();
        if (
          save((s) => ({
            ...s,
            punch: {
              ...s.punch,
              [site.code]: {
                in: !previous?.in,
                day: today,
                time: new Date().toLocaleTimeString("en-IN", {
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: "Asia/Kolkata",
                }),
              },
            },
          }))
        ) {
          agree(false);
          preview(null);
        }
      }}
    >
      {t(label)}
    </button>
  );
  return (
    <section className="panel padBox punch">
      <select
        aria-label={t("Punch site")}
        value={site.code}
        onChange={(e) => go(route.path, "All", "", e.target.value)}
      >
        {(live?.data.choices || sites).map((p) => (
          <option key={p.code} value={p.code}>
            {live ? p.code : p.site + " · " + p.place}
          </option>
        ))}
      </select>
      {live && (
        <div>
          <strong>{site.name}</strong>
          <div className="muted">
            {site.employee || t("No staff link")} · {live.data.day}
          </div>
        </div>
      )}
      {live && !result ? (
        <p role="status">
          {t(gps ? "Location unavailable" : "Checking location")}
        </p>
      ) : (
        <h2 className={inside ? "Verified" : "Missing"}>
          {t(inside ? "Inside site" : "Outside site")}
        </h2>
      )}
      {live ? (
        <button onClick={async () => locate(await position())}>
          {t("Refresh location")}
          {result ? " · " + result.metres.toLocaleString("en-IN") + " m" : ""}
        </button>
      ) : (
        <p>{t("Simulated site boundary · No live location check")}</p>
      )}
      <svg
        viewBox="0 0 320 115"
        role="img"
        aria-label={t("Site boundary")}
        width="100%"
      >
        <rect width="320" height="115" fill="var(--bg-hover)" />
        <path
          d="M-5 77L330 10M32 -8L114 125M262 125L200 -10"
          fill="none"
          stroke="var(--edge)"
          strokeWidth="9"
        />
        <circle
          cx="160"
          cy="58"
          r="51"
          stroke="var(--brand-primary)"
          strokeDasharray="5 3"
          fill="var(--brand-primary-tint)"
        />
        {(!live || result) && (
          <circle
            cx={
              result
                ? 160 + distance * Math.cos(result.angle)
                : inside
                  ? 157
                  : 270
            }
            cy={result ? 58 + distance * Math.sin(result.angle) : 47}
            r="8"
            fill={inside ? "var(--good)" : "var(--error)"}
          />
        )}
        <text
          x="160"
          y="80"
          textAnchor="middle"
          fontSize="11"
          fill="var(--ink)"
        >
          {live ? site.code : site.site}
        </text>
      </svg>
      {!live && (
        <button onClick={() => set(!inside)}>
          {t(inside ? "Simulate outside site" : "Simulate inside site")}
        </button>
      )}
      {selfie && (
        <>
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                agree(e.target.checked);
                preview(null);
              }}
            />
            {t(
              live
                ? "I consent to saving my selfie with this attendance punch."
                : "I consent to a demo selfie preview. The image is discarded after punching.",
            )}
          </label>
          {consent && (
            <PhotoPicker
              label={t("Take selfie")}
              receive={preview}
              facing="user"
              context={
                live
                  ? { projectId: site.code, purpose: "ATTENDANCE" }
                  : undefined
              }
            />
          )}
          {photo && consent && (
            <img className="thumb" src={photo.photo} alt="Selfie preview" />
          )}
        </>
      )}
      {!previous && <p>{t("No punches today")}</p>}
      {previous && (
        <p role="status">
          {t(entered ? "Punched in" : "Punched out")} · {previous.time}
        </p>
      )}
      {pending && (
        <p role="status">
          {t(pending.blocked ? "Punch failed" : "Waiting to sync")}
          {pending.blocked && (
            <button
              onClick={async () => {
                await discard(pending);
                fail(false);
              }}
            >
              {t("Discard and retry")}
            </button>
          )}
        </p>
      )}
      {failed && !pending && <p role="alert">{t("Punch failed")}</p>}
      <div className="nonphone">{action}</div>
      <PhoneActionBar>{action}</PhoneActionBar>
    </section>
  );
}
