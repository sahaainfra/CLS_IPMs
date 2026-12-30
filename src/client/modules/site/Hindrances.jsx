// The hindrance register: why work stopped, whose cause it was and the days lost.
// The list stands beside the hindrance on a wide screen; on a phone it opens on a
// page of its own.
import { useEffect, useState } from "react";
import { CalendarClock, FileSpreadsheet, Plus, Printer, TriangleAlert } from "lucide-react";
import { hindranceCauses } from "../../../shared/site";
import {
  dayCount,
  hindranceChips,
  hindrancePath,
} from "../../../shared/siteHindrance";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { ItemWait } from "./DeskItem";
import { HindranceDetail } from "./HindranceDetail";
import { HindranceForm } from "./HindranceForm";
import { daysWord, HindranceState, stateWord } from "./hindranceParts";
import { clock, shortDay, SiteQueue } from "./deskParts";
import { compareWith } from "./SiteQueue";
import { siteText } from "./words";
const moment = (at, t) => (at ? shortDay(at) + " " + clock(at) : t("Not ended"));
compareWith(hindrancePath.slice(1), (mine, now, t) => [
  [t("What stopped"), mine.title ?? now.title, now.title],
  [t("Cause"), t(hindranceCauses[mine.cause ?? now.cause]), t(hindranceCauses[now.cause])],
  [t("From"), moment(mine.from ?? now.from_at, t), moment(now.from_at, t)],
  [t("To"), moment(mine.to, t), moment(now.to_at, t)],
]);
export default function Hindrances({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    // "new" is an empty form, "new:<id>" one for a blocked work item.
    fresh = route.q === "new" || route.q?.startsWith("new:"),
    home = (id = "", where = project) => go(hindrancePath, "All", id, where);
  useEffect(() => {
    scrollTo(0, 0);
  }, [fresh]);
  const page = { actor, t, go, hasPath };
  if (fresh && project !== "all")
    return (
      <HindranceForm
        key={project + route.q}
        {...page}
        projectId={project}
        workItemId={route.q.slice(4)}
        back={() => home()}
        done={(id) => home(id)}
      />
    );
  return <Register {...{ ...page, project, route, home }} />;
}
function Register({ actor, t, go, hasPath, project, route, home }) {
  const wide = !usePhone(1023),
    phone = usePhone(699),
    [version, bump] = useState(0),
    [chip, pick] = useState("ALL"),
    [search, find] = useState(""),
    [period, span] = useState({ from: "", to: "" }),
    [offset, move] = useState(0),
    [editing, edit] = useState(false),
    [fault, tell] = useState(""),
    refresh = () => bump((n) => n + 1),
    query = {
      projectId: project,
      ...hindranceChips[chip][1],
      ...(search.trim() && { q: search.trim() }),
      ...(period.from && { from: period.from }),
      ...(period.to && { to: period.to }),
    },
    { data, error } = useServerData(
      true,
      "site/hindrances",
      "",
      { ...query, ...(offset && { offset }) },
      String(version),
      true,
    ),
    // Beside the list the first one stands open.
    id = route.id || (wide ? (data?.rows[0]?.id ?? "") : ""),
    item = useServerData(!!id, "site/hindrances/" + id, "", undefined, String(version), true),
    reset = (set) => (value) => {
      move(0);
      set(value);
    };
  useEffect(() => {
    const again = () => bump((n) => n + 1);
    window.addEventListener("cls-files-synced", again);
    return () => window.removeEventListener("cls-files-synced", again);
  }, []);
  useEffect(() => edit(false), [id]);
  const lone = !wide && !!route.id,
    start = data?.projects.filter((p) => p.canCreate) ?? [],
    enter = (p) => go(hindrancePath, "All", "", p.code, { q: "new" });
  async function paper(format) {
    tell("");
    try {
      const { blob } = await paperFile("site/hindrances/export", { ...query, format });
      saveBlob(blob, "hindrances-" + project + "." + format);
    } catch (e) {
      tell(e.message);
    }
  }
  if (editing && item.data)
    return (
      <HindranceForm
        key={item.data.id + item.data.version}
        {...{ actor, t, go, hasPath }}
        projectId={item.data.projectId}
        record={item.data}
        back={() => edit(false)}
        done={() => {
          edit(false);
          refresh();
        }}
      />
    );
  const detail = item.data ? (
      <HindranceDetail
        key={item.data.id}
        {...{ actor, t, go, hasPath, refresh }}
        d={item.data}
        edit={() => edit(true)}
      />
    ) : (
      id && <ItemWait error={item.error} t={t} />
    ),
    totals = <Days {...{ t, project, version }} line={wide} />;
  return (
    <div className="sitePage">
      <PageHeader
        title={lone ? (item.data?.reference ?? t("Hindrance")) : t("Hindrance register")}
        parent={t(lone ? "Hindrance register" : "Site work")}
        glyph={<TriangleAlert />}
        t={t}
        back={() => (lone ? home() : go("/home", "All", "", project))}
        primary={
          !lone && start.length === 1 ? (
            <button type="button" className="primary" onClick={() => enter(start[0])}>
              <Plus size={16} aria-hidden="true" />
              {t("New hindrance")}
            </button>
          ) : null
        }
        more={
          !lone && data?.rows.length ? (
            <>
              <button type="button" onClick={() => paper("xlsx")}>
                <FileSpreadsheet size={16} aria-hidden="true" />
                {t("Excel")}
              </button>
              <button type="button" onClick={() => paper("pdf")}>
                <Printer size={16} aria-hidden="true" />
                {t("PDF")}
              </button>
            </>
          ) : null
        }
      />
      <SiteQueue actor={actor} project={project} />
      {fault && <p role="alert">{t(fault)}</p>}
      {lone ? (
        detail
      ) : !data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          {wide && totals}
          <Toolbar
            t={t}
            active={!!(period.from || period.to)}
            // On a phone the chips stay in sight; only the period is in the sheet.
            filterSheet={phone}
            search={
              <input
                type="search"
                placeholder={t("Search hindrances")}
                aria-label={t("Search hindrances")}
                value={search}
                maxLength={100}
                onChange={(e) => reset(find)(e.target.value)}
              />
            }
            filters={["from", "to"].map((k) => (
              <input
                key={k}
                type="date"
                aria-label={t(k === "from" ? "From" : "To")}
                value={period[k]}
                max={data.today}
                onChange={(e) => reset(span)({ ...period, [k]: e.target.value })}
              />
            ))}
            tabs={
              <DeskTabs label={t("Filters")}>
                {Object.entries(hindranceChips).map(([k, [label]]) => (
                  <button
                    key={k}
                    type="button"
                    data-chip={k}
                    aria-pressed={chip === k}
                    onClick={() => reset(pick)(k)}
                  >
                    {k === "OPEN" ? stateWord(k, t) : t(label)} {data.chips[k]}
                  </button>
                ))}
              </DeskTabs>
            }
          />
          {start.length > 1 && (
            <div className="siteButtons">
              {start.map((p) => (
                <button key={p.code} type="button" onClick={() => enter(p)}>
                  <Plus size={15} aria-hidden="true" />
                  {t("New hindrance")} · {p.name}
                </button>
              ))}
            </div>
          )}
          <div className={"siteSplit" + (wide && detail ? " hindSplit" : " siteLone")}>
            <div className="siteList">
              <section className="siteCard" data-register>
                {!data.rows.length ? (
                  <p className="siteNote" role="status">
                    {t("No hindrance here")}
                  </p>
                ) : wide ? (
                  <Table {...{ t, home }} rows={data.rows} current={id} />
                ) : (
                  <List {...{ t, home, phone }} rows={data.rows} />
                )}
                {data.total > data.limit && (
                  <div className="siteActs">
                    <button
                      type="button"
                      disabled={!offset}
                      onClick={() => move(Math.max(0, offset - data.limit))}
                    >
                      {t("Previous")}
                    </button>
                    <button
                      type="button"
                      disabled={offset + data.limit >= data.total}
                      onClick={() => move(offset + data.limit)}
                    >
                      {t("Next")}
                    </button>
                  </div>
                )}
              </section>
              {!wide && totals}
            </div>
            {wide && detail}
          </div>
        </>
      )}
    </div>
  );
}
function List({ rows, home, t }) {
  return (
    <ul className="siteRows">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            className="workRow sitePick deskRow"
            data-ref={r.reference}
            onClick={() => home(r.id, r.projectId)}
          >
            <span>
              <small>
                {r.reference} · {r.projectId} · {shortDay(r.from)}
                {r.to && shortDay(r.to) !== shortDay(r.from) && " – " + shortDay(r.to)}
              </small>
              <b>{r.title}</b>
              <small>
                {[t(hindranceCauses[r.cause]), r.responsible].filter(Boolean).join(" · ")}
              </small>
            </span>
            <span className="hindEnd">
              <HindranceState row={r} t={t} />
              <small>{daysWord(r.daysMilli, t)}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
const When = ({ at, t }) =>
  at ? (
    <>
      {shortDay(at)}
      <small>{clock(at)}</small>
    </>
  ) : (
    <span aria-label={t("Not ended")}>—</span>
  );
function Table({ rows, current, home, t }) {
  return (
    <table className="siteSums hindTable">
      <thead>
        <tr>
          <th>{t("Number")}</th>
          <th>{t("What stopped")}</th>
          <th>{t("Cause")}</th>
          <th className="num">{t("From")}</th>
          <th className="num">{t("To")}</th>
          <th className="num">{t("Days")}</th>
          <th>{t("Status")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-ref={r.reference} aria-current={r.id === current || undefined}>
            <td>
              <button
                type="button"
                className="hindOpen"
                onClick={() => home(r.id, r.projectId)}
              >
                {r.reference}
              </button>
              <small>{r.projectId}</small>
            </td>
            <th scope="row">
              {r.title}
              <small>{r.responsible}</small>
            </th>
            <td>{t(hindranceCauses[r.cause])}</td>
            <td className="num">
              <When at={r.from} t={t} />
            </td>
            <td className="num">
              <When at={r.to} t={t} />
            </td>
            <td className="num">{dayCount(r.daysMilli)}</td>
            <td>
              <HindranceState row={r} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
// The days lost this year, by cause and by the work that stood.
function Days({ t, project, version, line }) {
  const [by, group] = useState("cause"),
    { data, error } = useServerData(
      true,
      "site/hindrances/summary",
      "",
      { projectId: project },
      String(version),
      true,
    );
  if (data && !data.projects.length) return null;
  return (
    <section className={"siteCard hindDays" + (line ? " hindLine" : "")} data-days>
      <DeskSection title={t("Days lost this year")} icon={CalendarClock}>
        {!data ? (
          <ItemWait error={error} t={t} />
        ) : (
          <>
            <DeskTabs label={t("Days lost this year")}>
              {[
                ["cause", "By cause"],
                ["work", "By work"],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  data-by={k}
                  aria-pressed={by === k}
                  onClick={() => group(k)}
                >
                  {t(label)}
                </button>
              ))}
            </DeskTabs>
            <dl className="hindSums">
              {by === "cause"
                ? data.projects.map((p) => (
                    <div key={p.projectId} data-project={p.projectId}>
                      <dt>{p.name}</dt>
                      <dd>
                        {p.causes.map((c) => (
                          <span key={c.cause} data-cause={c.cause}>
                            {t(hindranceCauses[c.cause])} <b>{dayCount(c.daysMilli)}</b>
                            {c.open > 0 && " (" + stateWord("OPEN", t).toLowerCase() + ")"}
                          </span>
                        ))}
                      </dd>
                    </div>
                  ))
                : data.activities.slice(0, 12).map((a) => (
                    <div key={a.projectId + a.code} data-work={a.code}>
                      <dt>
                        {a.title || a.code}
                        <small>{a.code}</small>
                      </dt>
                      <dd>
                        <span>
                          <b>{dayCount(a.daysMilli)}</b> {t(a.daysMilli === 1000 ? "day" : "days")}
                        </span>
                      </dd>
                    </div>
                  ))}
            </dl>
          </>
        )}
      </DeskSection>
    </section>
  );
}
