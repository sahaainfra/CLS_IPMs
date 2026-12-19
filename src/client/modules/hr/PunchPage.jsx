import { useState } from "react";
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
  const [inside, set] = useState(true);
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
        !inside ||
        (selfie && (!consent || !photo))
      }
      onClick={() => {
        if (live)
          return save(
            "punch",
            "POST",
            {
              projectId: site.code,
              direction: entered ? "out" : "in",
              inside,
              consent,
              previewed: !!photo,
            },
            live.refresh,
          );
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
      <h2 className={inside ? "Verified" : "Missing"}>
        {t(inside ? "Inside site" : "Outside site")}
      </h2>
      <p>{t("Simulated site boundary · No live location check")}</p>
      <svg
        viewBox="0 0 320 115"
        role="img"
        aria-label="Sample site boundary"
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
        <circle
          cx={inside ? 157 : 270}
          cy="47"
          r="8"
          fill={inside ? "var(--good)" : "var(--error)"}
        />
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
      <button onClick={() => set(!inside)}>
        {t(inside ? "Simulate outside site" : "Simulate inside site")}
      </button>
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
              "I consent to a demo selfie preview. The image is discarded after punching.",
            )}
          </label>
          {consent && (
            <PhotoPicker
              label={t("Take selfie")}
              receive={preview}
              facing="user"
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
      <div className="nonphone">{action}</div>
      <PhoneActionBar>{action}</PhoneActionBar>
    </section>
  );
}
