import { useState } from "react";
import { Check, MapPin } from "lucide-react";
import { drawingPath } from "../../../shared/enggRegister";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { OpenFile, rev, State, useWords } from "./drawingParts";
import { Pages } from "./Register";
import "./engg.css";
import "./register.css";
// The drawings that the site builds from today. A replaced drawing, or one that
// is not released, never stands here.
export default function SiteDrawings({ actor, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [q, ask] = useState({ q: "", wbs: "", location: "" }),
    [page, turn] = useState(1),
    { busy, send, error: refused } = useSend("engg/", t),
    { data, error } = useServerData(
      true,
      "engg/site-drawings",
      "",
      {
        projectId: scope || "all",
        ...Object.fromEntries(Object.entries(q).filter(([, v]) => v)),
        page: String(page),
      },
      String(version),
      true,
    );
  const change = (more) => {
      turn(1);
      ask((x) => ({ ...x, ...more }));
    },
    choice = (key, label, all, rows) => (
      <select
        aria-label={t(label)}
        value={q[key]}
        onChange={(e) => change({ [key]: e.target.value })}
      >
        <option value="">{t(all)}</option>
        {rows.map((x) => (
          <option key={x.code} value={x.code}>
            {x.code === x.name ? x.name : x.code + " · " + x.name}
          </option>
        ))}
      </select>
    );
  return (
    <div className="enggPage regPage">
      <PageHeader
        title={t(phone ? "Site drawings" : "Current drawings for my site")}
        parent={t("Drawings")}
        t={t}
        glyph={<MapPin />}
        back={() => go("/home", "All", "", scope)}
        status={data ? String(data.page.total) : null}
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Toolbar
            t={t}
            active={!!(q.wbs || q.location)}
            search={
              <input
                type="search"
                value={q.q}
                aria-label={t("Search by number or title")}
                placeholder={t("Search by number or title")}
                onChange={(e) => change({ q: e.target.value })}
              />
            }
            filters={
              <>
                {choice("wbs", "WBS code", "All WBS codes", data.wbs)}
                {choice("location", "Location", "All locations", data.locations)}
              </>
            }
          />
          {refused}
          <section className="enggCard" aria-label={t("Current drawings for my site")}>
            {data.rows.length ? (
              <ul className="enggRows siteRows">
                {data.rows.map((d) => (
                  <li key={d.revisionId} data-drawing={d.number}>
                    <Name
                      open={
                        hasPath(drawingPath)
                          ? () => go(drawingPath, "All", d.drawingId, d.projectId)
                          : null
                      }
                    >
                      <b>{d.number}</b>
                      <span>{d.title}</span>
                      <small>
                        <b>{rev(d.revision)}</b>
                        {d.issuedAt && " · " + t("Issued {date}", { date: dates(d.issuedAt) })}
                        {d.releasedTo && " · " + t("only for") + " " + d.releasedTo.join(", ")}
                      </small>
                    </Name>
                    <span className="enggSide">
                      {d.copy && <State word={d.copy.word} t={t} />}
                      {d.fileUrl ? (
                        <OpenFile url={d.fileUrl} label={t("Open|button")} />
                      ) : (
                        <small>{t("No file yet")}</small>
                      )}
                      {d.copy?.canAcknowledge && (
                        <button
                          type="button"
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            send(
                              "copies/" + d.copy.id + "/acknowledge",
                              "POST",
                              { device: phone ? "PHONE" : "WEB" },
                              () => refresh((n) => n + 1),
                            )
                          }
                        >
                          <Check size={16} aria-hidden="true" />
                          {t("Acknowledge")}
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="enggEmpty" role="status">
                {t("No drawing is released for this work yet")}
              </p>
            )}
            <Pages {...{ page: data.page, turn, t }} />
          </section>
        </>
      )}
    </div>
  );
}
// The words of a row open the page of the drawing.
const Name = ({ open, children }) =>
  open ? (
    <button type="button" className="workRow siteName" onClick={open}>
      <span>{children}</span>
    </button>
  ) : (
    <div>{children}</div>
  );
