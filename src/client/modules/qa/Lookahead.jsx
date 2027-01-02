// The inspections of the coming days: days beside each other, one row for each Quality
// Engineer, and a day with more than one person can do in red. On a phone each engineer
// is a card with the days under each other.
import { useState } from "react";
import { CalendarDays, UserRound } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { clock, formPath, LinkButton, registerPath, shortDay } from "./rfiParts";
import { EntryForm } from "./testParts";
import { qaText } from "./words";
import "./additions.css";
const plus = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const Count = ({ c, t }) => (
  <b data-tone={c.over ? "bad" : undefined}>
    {c.count}
    {c.over && " " + t("Over")}
  </b>
);
const Witnesses = ({ c, t }) => c.witnesses > 0 && <small>{`${c.witnesses} ${t("with")} ${c.witnessNames.join(", ") || t("the client")}`}</small>;
export default function Lookahead({ actor, go, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    [from, move] = useState(""),
    [version, bump] = useState(0),
    [cell, look] = useState(null),
    { data, error } = useServerData(true, "qa/lookahead", "", { projectId: project, ...(from && { from }) }, String(version), true),
    rows = data ? [...data.rows, ...(data.open ? [data.open] : [])] : [],
    name = (r) => r.name ?? t("Nobody named yet"),
    shown = cell && rows.find((r) => r.id === cell.id)?.cells.find((c) => c.day === cell.day);
  return (
    <div className="sitePage lookPage">
      <PageHeader title={t("Inspections of the coming days")} parent={t("Quality")} glyph={<CalendarDays />} t={t} back={() => go("/home", "All", "", scope)} />
      <div className="siteScroll siteList">
        {error && <ApiState error={error} t={t} />}
        {!data && !error && <p role="status">{t("Loading")}</p>}
        {data && (
          <>
            <div className="siteActs lookWeeks">
              <button type="button" disabled={data.first <= data.today} onClick={() => move(plus(data.first, -7) < data.today ? "" : plus(data.first, -7))}>
                {t("Previous")}
              </button>
              <b>
                {shortDay(data.first)} – {shortDay(data.last)}
              </b>
              <button type="button" disabled={plus(data.first, 7) > data.until} onClick={() => move(plus(data.first, 7))}>
                {t("Next")}
              </button>
            </div>
            {phone ? (
              rows.map((r) => (
                <section className="siteCard" key={r.id ?? "open"} data-person={r.name ?? ""}>
                  <DeskSection title={name(r)} icon={UserRound} summary={r.capacity ? `${t("Capacity")} ${r.capacity}` : null}>
                    <ul className="siteRows">
                      {r.cells.map((c) => (
                        <li key={c.day}>
                          <button type="button" className="workRow sitePick deskRow" data-cell={c.day} disabled={!c.count} onClick={() => look({ id: r.id, day: c.day })}>
                            <span>{shortDay(c.day)}</span>
                            <span className="lookCell">
                              <Count c={c} t={t} />
                              <Witnesses c={c} t={t} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              ))
            ) : (
              <section className="siteCard">
                <div className="lookTable">
                  <table>
                    <thead>
                      <tr>
                        <th>{t("Engineer")}</th>
                        {data.days.map((d) => (
                          <th key={d}>{shortDay(d)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id ?? "open"} data-person={r.name ?? ""}>
                          <th scope="row">
                            {name(r)}
                            {r.capacity && (
                              <small>
                                {t("Capacity")} {r.capacity}
                              </small>
                            )}
                          </th>
                          {r.cells.map((c) => (
                            <td key={c.day} data-cell={c.day}>
                              {c.count ? (
                                <button type="button" className="lookOpen" aria-label={`${name(r)}, ${shortDay(c.day)}: ${c.count}`} onClick={() => look({ id: r.id, day: c.day })}>
                                  <Count c={c} t={t} />
                                </button>
                              ) : (
                                "0"
                              )}
                              <Witnesses c={c} t={t} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            <p className="siteCard siteNote">{t("A point without a person stands with the engineer who inspected there, or by this ITP, before. A point without a day stands on the first day of its activity.")}</p>
          </>
        )}
      </div>
      {shown && (
        <Day
          {...{ go, hasPath, t }}
          c={shown}
          can={data.can}
          name={name(rows.find((r) => r.id === cell.id))}
          close={() => look(null)}
          done={() => bump((n) => n + 1)}
        />
      )}
    </div>
  );
}
function Day({ c, name, can, go, hasPath, close, done, t }) {
  const [moving, move] = useState(null);
  if (moving)
    return (
      <EntryForm
        title={t("Move to another day")}
        close={() => move(null)}
        done={() => {
          move(null);
          done();
        }}
        t={t}
        save={(v, send) => send("qa/lookahead/points/" + moving.id, { version: moving.version, plannedOn: v.day, reason: v.reason })}
      >
        <p>
          <b>{moving.title}</b>
          <small>{moving.location}</small>
        </p>
        <label>
          {t("New day")}
          <input name="day" type="date" required defaultValue={plus(c.day, 1)} />
        </label>
        <label>
          {t("Reason")}
          <textarea name="reason" rows={3} maxLength={300} required />
        </label>
      </EntryForm>
    );
  return (
    <Overlay title={`${name}, ${shortDay(c.day)}`} close={close} t={t}>
      <div className="siteForm qaForm">
        {c.over && (
          <p className="siteWarn" role="note">
            {t("More than one engineer can do in a day. Hand the day over to another engineer, or move a point.")}
          </p>
        )}
        <ul className="siteLevels">
          {c.items.map((i) => (
            <li key={i.id} data-item={i.id}>
              <span>
                <b>{[i.reference, t(i.title)].filter(Boolean).join(" · ")}</b>
                <small>{[i.projectId, i.location, t(i.pointType), i.at && clock(i.at), i.fromPlan && `${t("from the plan")} ${i.activity ?? ""}`, i.witness && t("Client's witness")].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="lookActs">
                {i.kind === "REQUEST" && hasPath(registerPath) && <LinkButton onClick={() => go(registerPath, "All", i.id, i.projectId)}>{t("Open RFI")}</LinkButton>}
                {i.kind === "POINT" && hasPath(formPath) && <LinkButton onClick={() => go(formPath, "All", "", i.projectId, { q: "point." + i.id })}>{t("Raise RFI")}</LinkButton>}
                {i.kind === "POINT" && can.move.includes(i.projectId) && <LinkButton onClick={() => move(i)}>{t("Move")}</LinkButton>}
              </span>
            </li>
          ))}
        </ul>
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          {can.handOver && hasPath("/qa/portal") && (
            <button type="button" className={c.over ? "primary" : ""} onClick={() => go("/qa/portal", "All", "", c.items[0].projectId)}>
              {t("Hand over")}
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
