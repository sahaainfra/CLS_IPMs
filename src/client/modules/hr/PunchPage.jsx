import { useState } from "react";
import { projects } from "../ui/home/homeConfig";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
export function PunchPage({ route, store, save, go, sites = projects }) {
  const site = sites.find((p) => p.code === route.project) || sites[0];
  const [inside, set] = useState(true);
  const [photo, preview] = useState(null);
  const [consent, agree] = useState(false);
  const selfie = site === projects[0];
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  const entry = store.punch[site.code];
  const previous = entry?.day === today ? entry : null;
  const label = previous?.in ? "Punch Out" : "Punch In";
  const action = (
    <button
      className="primary punchAction"
      disabled={!inside || (selfie && (!consent || !photo))}
      onClick={() => {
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
      {label}
    </button>
  );
  return (
    <section className="panel padBox punch">
      <select
        aria-label="Punch site"
        value={site.code}
        onChange={(e) => go(route.path, "All", "", e.target.value)}
      >
        {sites.map((p) => (
          <option key={p.code} value={p.code}>
            {p.site} · {p.place}
          </option>
        ))}
      </select>
      <h2 className={inside ? "Verified" : "Missing"}>
        {inside ? "Inside site" : "Outside site"}
      </h2>
      <p>Simulated site boundary · No live location check</p>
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
          {site.site}
        </text>
      </svg>
      <button onClick={() => set(!inside)}>
        Simulate {inside ? "outside" : "inside"} site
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
            I consent to a demo selfie preview and optional location stamp. The
            image is discarded after punching.
          </label>
          {consent && (
            <PhotoPicker label="Take selfie" receive={preview} facing="user" />
          )}
          {photo && consent && (
            <img className="thumb" src={photo.photo} alt="Selfie preview" />
          )}
        </>
      )}
      {!previous && <p>No punches today</p>}
      {previous && (
        <p role="status">
          {previous.in ? "Punched in" : "Punched out"} · {previous.time}
        </p>
      )}
      <div className="nonphone">{action}</div>
      <PhoneActionBar>{action}</PhoneActionBar>
    </section>
  );
}
