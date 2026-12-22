import { useState } from "react";
import { projectPage } from "../../../shared/projectPages";
import { money } from "./labels";
const chain = (n) =>
  Math.floor(n / 1000).toLocaleString("en-IN") +
  "+" +
  String(n % 1000).padStart(3, "0");
function Site({ site, layers, t }) {
  const pin = site.pin;
  if (!pin?.radius_m)
    return (
      <p>
        {site.title} · {t("No geofence")}
      </p>
    );
  const lat = pin.lat_micro / 1e6,
    lng = pin.lng_micro / 1e6;
  return (
    <section className="stack">
      <h3>{site.title}</h3>
      <svg
        viewBox="0 0 340 160"
        role="img"
        aria-label={t("Site boundary") + " " + site.title}
      >
        <rect
          width="340"
          height="160"
          fill="var(--brand-primary-tint)"
          rx="10"
        />
        <path
          d="M0 80H340M170 0V160M85 0V160M255 0V160M0 40H340M0 120H340"
          stroke="var(--line)"
        />
        <circle
          cx="170"
          cy="80"
          r="63"
          fill="var(--brand-primary)"
          opacity=".55"
          stroke="currentColor"
          strokeDasharray="4 3"
        />
        <circle cx="170" cy="80" r="6" fill="currentColor" />
        <path
          d="M176 80H233M310 35V10L304 20M310 10L316 20"
          stroke="currentColor"
          fill="none"
        />
        <g fill="currentColor" fontSize="12">
          <text x="306" y="50">
            N
          </text>
          <text x="185" y="73">
            {pin.radius_m} m
          </text>
        </g>
      </svg>
      <a
        className="projectMapLink"
        href={
          "https://www.openstreetmap.org/?mlat=" +
          lat +
          "&mlon=" +
          lng +
          "#map=16/" +
          lat +
          "/" +
          lng
        }
        target="_blank"
        rel="noreferrer"
      >
        {t("Open map")} · {lat}°, {lng}°
      </a>
      {layers
        .filter((l) => site.id === l.siteId)
        .map((l) => (
          <p key={l.id}>
            {l.title} · {chain(l.fromM)} – {chain(l.toM)} · {l.percent}%
          </p>
        ))}
    </section>
  );
}
export function Field({ page, rows, t, go, hasPath }) {
  const [hidden, hide] = useState([]);
  return (
    <div className="projGrid">
      {rows.map((r) => {
        const jump = (k, id = "") => go("/proj/" + k, "All", id, r.projectId);
        const layers = r.layers
          .filter((l) => !hidden.includes(l.id))
          .sort((a, b) => a.fromM - b.fromM);
        const map = page === "map",
          strip = page === "strip-chart";
        return (
          <article key={r.id} className="panel padBox stack">
            <small>
              {r.projectId} · {r.place}
            </small>
            <h2>{r.title}</h2>
            {map || strip ? (
              <>
                {map &&
                  r.sites.map((s) => (
                    <Site key={s.id} site={s} layers={layers} t={t} />
                  ))}
                {strip &&
                  layers.map((l) => (
                    <div key={l.id} className="compareLine stack">
                      <strong>{l.title}</strong>
                      <span>
                        {chain(l.fromM)} – {chain(l.toM)} m · {l.percent}%{" "}
                        {t(l.percent === 100 ? "Done" : "In progress")}
                      </span>
                      <progress
                        max="100"
                        value={l.percent}
                        aria-label={l.title}
                      />
                    </div>
                  ))}
                {!layers.length && <p>{t("No visible layers")}</p>}
                <div className="chips">
                  {r.layers.map((l) => (
                    <button
                      key={l.id}
                      aria-pressed={!hidden.includes(l.id)}
                      onClick={() =>
                        hide(
                          hidden.includes(l.id)
                            ? hidden.filter((x) => x !== l.id)
                            : [...hidden, l.id],
                        )
                      }
                    >
                      {t(hidden.includes(l.id) ? "Show" : "Hide")} · {l.title}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p>{r.client}</p>
                <strong>{money(r.report.contract)}</strong>
                <div>
                  {t("Work done")} {r.report.done}% · {t("Planned")}{" "}
                  {r.report.planned == null ? "—" : r.report.planned + "%"}
                </div>
                <progress
                  value={r.report.done}
                  max="100"
                  aria-label={t("Work done")}
                />
                <div>
                  {t("Milestones late")} · {r.late}　{t("Issues")} ·{" "}
                  {r.issues.length}
                </div>
                {page === "project-360" && (
                  <>
                    <p>
                      {r.start} – {r.end}
                    </p>
                    <p>
                      {t("Project Team")} · {r.team.join(", ") || "—"}
                    </p>
                    {r.issues.map((issue) => (
                      <button
                        key={issue.id}
                        onClick={() => jump("issue", issue.id)}
                      >
                        {issue.title} · {issue.due}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
            <div className="chips">
              {(map || strip
                ? ["map", "strip-chart", "gis-config"]
                : ["project", "project-360", "issues", "map"]
              )
                .filter((k) => k !== page && hasPath("/proj/" + k))
                .map((k) => (
                  <button key={k} onClick={() => jump(k)}>
                    {t(projectPage(k).label)}
                  </button>
                ))}
            </div>
          </article>
        );
      })}
    </div>
  );
}
