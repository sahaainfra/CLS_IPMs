import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { projectPage } from "../../../shared/projectPages";
import { HeaderActions, usePhone } from "../../platform/workdesk/PageHeader";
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
            {t("N")}
          </text>
          <text x="185" y="73">
            {pin.radius_m} {t("m")}
          </text>
        </g>
      </svg>
      <a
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
  const [hidden, hide] = useState([]),
    phone = usePhone();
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
            <div className="heading">
              <h2>{r.title}</h2>
              <small className="muted">
                {r.projectId} · {r.place}
              </small>
            </div>
            {map || strip ? (
              <>
                {map &&
                  r.sites.map((s) => (
                    <Site key={s.id} site={s} layers={layers} t={t} />
                  ))}
                {strip &&
                  layers.map((l) => (
                    <div key={l.id} className="lineRow">
                      <strong>{l.title}</strong>
                      <span>
                        {chain(l.fromM)} – {chain(l.toM)} {t("m")} · {l.percent}%{" "}
                        {t(l.percent === 100 ? "Done" : "In progress")}
                      </span>
                      <progress
                        className="lineBar"
                        max="100"
                        value={l.percent}
                        aria-label={l.title}
                      />
                    </div>
                  ))}
                {!layers.length && <p>{t("No visible layers")}</p>}
                <DeskTabs>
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
                </DeskTabs>
              </>
            ) : (
              <>
                <p>{r.client}</p>
                <progress
                  value={r.report.done}
                  max="100"
                  aria-label={t("Work done")}
                />
                <dl className="facts">
                  {[
                    ["Contract value", money(r.report.contract)],
                    ["Work done", r.report.done + "%"],
                    [
                      "Planned",
                      r.report.planned == null ? "—" : r.report.planned + "%",
                    ],
                    ["Milestones late", r.late],
                    ["Issues", r.issues.length],
                    ...(page === "project-360"
                      ? [
                          ["Start", r.start],
                          ["End", r.end],
                          ["Project Team", r.team.join(", ") || "—"],
                        ]
                      : []),
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{t(k)}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                {page === "project-360" &&
                  r.issues.map((issue) => (
                    <button
                      className="workRow"
                      key={issue.id}
                      onClick={() => jump("issue", issue.id)}
                    >
                      <b>{issue.title}</b>
                      <span className="muted">{issue.due}</span>
                    </button>
                  ))}
              </>
            )}
            <div className="projActions">
              <HeaderActions limit={phone ? 2 : 4} t={t}>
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
              </HeaderActions>
            </div>
          </article>
        );
      })}
    </div>
  );
}
