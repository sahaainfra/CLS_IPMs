// The register of the NCRs: what is open, whose work it is, what it costs and who pays,
// and how many bill lines wait. One NCR opens in NcrPage.jsx.
import { useEffect, useState } from "react";
import { Plus, ShieldAlert } from "lucide-react";
import { costOwners, dispositions, ncrKinds, ncrLists, ncrsPath, severities } from "../../../shared/qa";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { NcrPage } from "./NcrPage";
import { daysWord, linesHeld, ncrsApi, NcrWord, ncrWord, rupees, Severity } from "./ncrParts";
import { RaiseNcr } from "./ncrRaise";
import { shortDay } from "./rfiParts";
import { qaText } from "./words";
const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
// "from.INSPECTION.<id>": the page of a rejected request or a failed test asks for an NCR.
const sourceIn = (q) => {
  const [word, originKind, originId] = String(q ?? "").split(".");
  return word === "from" && originId ? { originKind, originId } : null;
};
export default function Ncrs({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    [version, bump] = useState(0),
    asked = sourceIn(route.q),
    [raising, raise] = useState(!!asked),
    project = scope || "all",
    refresh = () => bump((n) => n + 1),
    one = useServerData(!!route.id, ncrsApi + "/" + route.id, "", undefined, String(version), true),
    list = useList(project, version, !route.id),
    add = !route.id && list.data?.raiseIn.length > 0 && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => raise(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("Raise NCR")}
      </button>
    );
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage ncrPage">
      <PageHeader
        title={route.id ? (one.data?.reference ?? "NCR") : t("NCR register")}
        parent={t(route.id ? "NCR register" : "Quality")}
        glyph={<ShieldAlert />}
        t={t}
        back={() => (route.id ? go(ncrsPath, "All", "", project) : go("/home", "All", "", scope))}
        primary={!phone ? add || null : null}
      />
      {route.id ? (
        one.data ? (
          <NcrPage key={one.data.id} {...{ actor, phone, go, hasPath, refresh, t }} d={one.data} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <>
          <div className="siteScroll siteList">
            <List {...{ ...list, go, phone, t }} />
          </div>
          {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
        </>
      )}
      {raising && list.data?.raiseIn.length > 0 && (
        <RaiseNcr
          {...{ actor, t }}
          projects={list.data.raiseIn}
          projectId={project}
          from={asked}
          close={() => raise(false)}
          done={(ncr) => {
            raise(false);
            go(ncrsPath, "All", ncr.id, ncr.projectId);
          }}
        />
      )}
    </div>
  );
}
// ---------- the list ----------
function useList(project, version, on) {
  const [list, pick] = useState("all"),
    [find, set] = useState(/** @type {Record<string,string>} */ ({})),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      on,
      ncrsApi,
      "",
      { projectId: project, list, ...find, ...(page > 1 && { page }) },
      String(version),
      true,
    );
  return {
    data,
    error,
    list,
    page,
    turn,
    find,
    pick: (k) => {
      turn(1);
      pick(k);
    },
    // An empty choice leaves the filter out.
    seek: (key, value) => {
      turn(1);
      set((old) => Object.fromEntries(Object.entries({ ...old, [key]: value }).filter(([, v]) => v)));
    },
  };
}
const monthName = (m, t) =>
  new Date(m + "-01T12:00:00Z").toLocaleDateString(t.lang === "en" ? "en-GB" : t.lang + "-IN", { month: "short", year: "numeric" });
function Filters({ data, find, seek, t }) {
  const select = (key, label, all, options) => (
    <label>
      {t(label)}
      <select value={find[key] ?? ""} aria-label={t(label)} onChange={(e) => seek(key, e.target.value)}>
        <option value="">{t(all)}</option>
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="siteForm">
      {select("severity", "Severity", "Every severity", Object.entries(severities).map(([k, v]) => [k, t(v)]))}
      {select("subcontractorId", "Subcontractor", "Every subcontractor", (data?.firms ?? []).map((f) => [f.id, f.name]))}
      {select("month", "Month", "Every month", (data?.months ?? []).map((m) => [m, monthName(m, t)]))}
    </div>
  );
}
function List({ data, error, list, pick, find, seek, page, turn, go, phone, t }) {
  const open = (d) => go(ncrsPath, "All", d.id, d.projectId);
  return (
    <>
      <Toolbar
        t={t}
        filterSheet
        active={Object.keys(find).some((k) => k !== "q")}
        search={
          <input
            type="search"
            placeholder={t("Search NCRs")}
            aria-label={t("Search NCRs")}
            value={find.q ?? ""}
            onChange={(e) => seek("q", e.target.value)}
          />
        }
        filters={<Filters {...{ data, find, seek, t }} />}
        tabs={
          <DeskTabs label={t("Filters")}>
            {Object.entries(ncrLists).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={list === k} data-list={k} onClick={() => pick(k)}>
                {t(ncrWord(label))} {data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && <ApiState error={error} t={t} />}
      {!data ? (
        !error && <p role="status">{t("Loading")}</p>
      ) : (
        <section className="siteCard">
          {!data.rows.length ? (
            <p className="siteNote" role="status">
              {t("No NCR here")}
            </p>
          ) : phone ? (
            <ul className="siteRows">
              {data.rows.map((d) => (
                <li key={d.id}>
                  <button type="button" className="workRow sitePick deskRow ncrRow" data-ncr={d.reference} onClick={() => open(d)}>
                    <span>
                      <small>{[d.reference, t(severities[d.severity] ?? d.severity), daysWord(d.daysOpen, t)].join(" · ")}</small>
                      <b>{d.defect}</b>
                      <small>{[d.whose ?? t("Our own work"), d.location].join(" · ")}</small>
                      {d.held > 0 && <small className="siteGap">{linesHeld(d.held, t)}</small>}
                      {d.waitingWith.length > 0 && (
                        <small>
                          {t("With")} {d.waitingWith.join(", ")}
                        </small>
                      )}
                    </span>
                    <NcrWord d={d} t={t} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Table {...{ data, open, t }} />
          )}
          {data.total > data.size && (
            <div className="siteActs">
              <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
                {t("Previous")}
              </button>
              <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
const Table = ({ data, open, t }) => (
  <div className="rfiTable ncrTable">
    <table>
      <thead>
        <tr>
          <th>{t("NCR")}</th>
          <th>{t("Work and place")}</th>
          <th>{t("Whose work")}</th>
          <th>{t("Severity")}</th>
          <th>{t("Decision")}</th>
          <th className="num">{t("Cost")}</th>
          <th className="num">{t("Days")}</th>
          <th>{t("Status")}</th>
        </tr>
      </thead>
      <tbody>
        {data.rows.map((d) => (
          <tr key={d.id} data-ncr={d.reference}>
            <th scope="row">
              <button type="button" className="rfiOpen" onClick={() => open(d)}>
                {d.reference}
              </button>
              <small className="rfiLine">{shortDay(d.foundOn)}</small>
            </th>
            <td>
              {d.defect}
              <small>{[d.projectId, d.location].join(" · ")}</small>
            </td>
            <td>{d.whose ?? t("Our own work")}</td>
            <td>
              <Severity value={d.severity} t={t} />
              {d.kind && <small>{t(ncrKinds[d.kind])}</small>}
            </td>
            <td>{d.disposition ? t(dispositions[d.disposition]) : "—"}</td>
            <td className="num">
              {"costPaise" in d && <span className="rfiLine">{rupees(d.costPaise)}</span>}
              {d.costOwner && <small>{t(costOwners[d.costOwner])}</small>}
            </td>
            <td className="num">{d.daysOpen}</td>
            <td>
              <NcrWord d={d} t={t} />
              {d.held > 0 && <small className="siteGap">{linesHeld(d.held, t)}</small>}
              {d.waitingWith.length > 0 && (
                <small>
                  {t("With")} {d.waitingWith.join(", ")}
                </small>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
