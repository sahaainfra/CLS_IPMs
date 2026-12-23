import { Plus } from "lucide-react";
import { Toolbar } from "../../platform/workdesk/PageHeader";
import { Cases } from "./Cases";
import { casePages } from "../../../shared/hrCases";
import { Entries } from "./Entries";
import { entryPages } from "../../../shared/hrEntries";
import { Development } from "./Development";
import { developmentPages } from "../../../shared/hrDevelopment";
import { Labour, WorkerForm } from "./Labour";
import { LeavePages } from "./LeavePages";
import { RequestPages } from "./RequestPages";
import { PunchPages } from "./PunchPages";
import { links } from "./catalog";
import { AttendancePages } from "./AttendancePages";
import { Recruitment } from "./Recruitment";
import { useState, useEffect, useRef } from "react";
import "../../platform/workdesk/dashboard.css";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { hr } from "./index";
import { homeConfig } from "./home/homeConfig";
import { Employees, EmployeeForm } from "./Employees";
import { Requisitions } from "./Requisitions";
import { groupByDesignation } from "./people";

export const number = (n) => n.toLocaleString("en-IN");
export function StaffPages({ page, route, go, actor, t, language, pages, header }) {
  const [attempt, setAttempt] = useState(0),
    [failure, fail] = useState(null),
    [busy, setBusy] = useState(false);
  const request = useRef(null);
  const refresh = () => setAttempt((n) => n + 1);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const query = {
    q: route.q,
    ...((page >= 31 && page <= 36) || page >= 42
      ? { id: route.id || "", year: params.get("year") || "" }
      : {}),
    ...(page === 25 ? { day: params.get("day") || "" } : {}),
    ...([24, 29, 33].includes(page)
      ? { month: params.get("month") || "" }
      : {}),
    designation: params.get("designationId")||params.get("designation") || (route.q==="Without designation"?"none":""),
    sort: params.get("sort") || "",
    group: params.get("group") || "",
    page: params.get("page") || "1",
    chip: route.chip,
  };
  const id = route.id;
  const detail = id ? "/" + encodeURIComponent(id) : "";
  const resources = [
    "",
    "overview",
    "workforce",
    "employees",
    "employees/" + (id || "first"),
    "employees/options",
    "requisitions",
    id ? "requisitions/" + id : "requisitions",
    "requisitions",
    "candidates",
    id === "new"
      ? "candidates"
      : "candidates/" + encodeURIComponent(id || "first"),
    "offers",
    id && id !== "new" ? "offers/" + encodeURIComponent(id) : "offers",
    "onboarding",
    "attendance/shifts",
    "attendance/shifts" + detail,
    "attendance/policies",
    "attendance/policies" + detail,
    "attendance/assignments" + detail,
    "punch",
    "crew-punch",
    "kiosk",
    "anomalies",
    "today",
    "monthly",
    "daily",
    "regularisation" + detail,
    "overtime" + detail,
    "approvals",
    "periods",
    "leave" + detail,
    "leave/my",
    "leave/approvals",
    "leave/calendar",
    "leave/balances",
    "leave/types",
    "leave/year-end",
    "workers",
    "workers/options",
    "workers/" + encodeURIComponent(id || "first"),
    "contractors",
    "contractors/" + encodeURIComponent(id || "first"),
    "wages",
    ...developmentPages.map(([, path]) => path),
    ...entryPages.map(([, path]) => path),
    ...casePages.map(([, path]) => path),
  ];
  const path = "hr/" + resources[page];
  const listing =
    (page >= 31 && ![38, 39, 41].includes(page)) ||
    [1, 2, 3, 6, 9, 11, 13, 14, 16, 22, 23, 24, 25, 28].includes(page) ||
    ([26, 27, 30].includes(page) && !id) ||
    (page === 18 && !id);
  const { data, error } = useServerData(
    actor.userId,
    path,
    route.project || "all",
    listing || page === 29 ? query : undefined,
    String(attempt),
  );
  function change(values, replace = false) {
    const { chip, ...options } = { ...query, page: "1", ...values };
    for (const k of Object.keys(options))
      if (!options[k] || (k === "page" && options[k] === "1"))
        delete options[k];
    go(route.path, chip, "", route.project, options, replace);
  }
  async function save(path, method, body, done) {
    if (busy) return;
    const signature = JSON.stringify([path, method, body]);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    fail(null);
    try {
      const result = await api("hr/" + path, {
        method,
        body,
        key: request.current.key,
      });
      request.current = null;
      done(result);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  const props = {
    page,
    route,
    go,
    t,
    language,
    actor,
    pages,
    data,
    save,
    busy,
    refresh,
    change,
    query,
  };
  const totalPages = data ? Math.ceil(data.total / data.size) : 0;
  return (
    <>
      {header(page===3 && data?.editable.length>0 &&
        <button className="primary addStaff" aria-label={t("Add staff")} onClick={()=>go(hr[5].path)}>
          <Plus size={18}/><span className="nonphone">{t("Add staff")}</span>
        </button>)}
      {listing &&
        !(((page >= 31 && page <= 36) || page >= 42) && id) &&
        ![26, 27, 30, 36].includes(page) && (
          <Toolbar t={t} active={Boolean(query.sort||query.group||query.designation)}
          search={
            <input
              type="search"
              aria-label={t(
                page === 2 || page === 3 ? "Search people" : "Search records",
              )}
              placeholder={t(
                page === 2 || page === 3
                  ? "Name, code or role"
                  : "Search records",
              )}
              maxLength={120}
              value={route.q}
              onChange={(e) => change({ q: e.target.value }, true)}
            />
          }
          filters={<>
            <button
              aria-pressed={!!query.sort}
              onClick={() => change({ sort: query.sort ? "" : "name" })}
            >
              {t("Sort by name")}
            </button>
            {page===3 && data && <>
              <select
                aria-label={t("Designation")}
                value={query.designation}
                onChange={(e) => change({ designation: e.target.value, q: "" })}
              >
                <option value="">{t("All designations")}</option>
                <option value="none">{t("Without designation")}</option>
                {data.designations.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                aria-pressed={!!query.group}
                onClick={() => change({ group: query.group ? "" : "job" })}
              >
                {t("Group by designation")}
              </button>
            </>}
          </>}/>
        )}
      {failure && (
        <div role="alert">
          {page >= 19 && ["invalid", "conflict"].includes(failure.state) ? (
            <p>{t(failure.message)}</p>
          ) : (
            <ApiState error={failure} t={t} />
          )}
          <button
            onClick={() => {
              fail(null);
              refresh();
            }}
          >
            {t("Try again")}
          </button>
        </div>
      )}
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div
          className="setupLoading stats"
          role="status"
          aria-label={t("Loading")}
        >
          <div className="panel" />
          <div className="panel" />
        </div>
      ) : page === 1 ? (
        <Overview {...props} />
      ) : page === 5 ? (
        <EmployeeForm {...props} />
      ) : page === 38 ? (
        <WorkerForm {...props} />
      ) : page === 39 && !data.person ? (
        <p>{t("No matching people")}</p>
      ) : page <= 4 || page === 37 || page === 39 ? (
        <Employees
          {...props}
          groups={
            query.group
              ? groupByDesignation(data.rows)
              : new Map([["", data.rows]])
          }
        />
      ) : page <= 8 ? (
        <Requisitions {...props} />
      ) : page <= 12 ? (
        <Recruitment {...props} />
      ) : page >= 67 ? (
        <Cases {...props} />
      ) : page >= 61 ? (
        <Entries {...props} />
      ) : page >= 43 ? (
        <Development {...props} />
      ) : page >= 40 ? (
        <Labour {...props} />
      ) : page >= 31 ? (
        <LeavePages {...props} />
      ) : page >= 26 ? (
        <RequestPages {...props} />
      ) : page >= 19 ? (
        <PunchPages {...props} />
      ) : (
        <AttendancePages {...props} />
      )}
      {listing && totalPages > 1 && (
        <div className="chips">
          <button
            disabled={data.page === 1}
            onClick={() => change({ page: data.page - 1 })}
          >
            {t("Previous")}
          </button>
          <span>
            {number(data.page)} / {number(totalPages)}
          </span>
          <button
            disabled={data.page === totalPages}
            onClick={() => change({ page: data.page + 1 })}
          >
            {t("Next")}
          </button>
        </div>
      )}
      <div className="chips">
        {pages.includes(hr[0]) && (
          <button onClick={() => go(hr[0].path)}>{t("Staff and HR")}</button>
        )}
        {(page >= 19
          ? links[page] || []
          : page === 2
            ? [3, 37]
            : page === 3
              ? [2]
              : []
        )
          .filter((i) => pages.includes(hr[i]))
          .map((i) => (
            <button key={i} onClick={() => go(hr[i].path)}>
              {t(hr[i].label)}
            </button>
          ))}
      </div>
    </>
  );
}
function Overview({ data, t, go, pages }) {
  return (
    <div className="hrGrid">
      {!data.total && <p>{t("No matching records")}</p>}
      {data.rows.map((p) => (
        <section key={p.code} className="panel padBox">
          <h2>{p.name}</h2>
          <p className="muted">
            {t("Attendance date")} · {p.day}
          </p>
          <div className="stats">
            {p.tiles.map(({ key, value }) => {
              const tile = homeConfig.tiles.find((item) => item.key === key);
              return (
                <button
                  key={key}
                  onClick={() =>
                    go(
                      tile.to,
                      "All",
                      "",
                      p.code,
                      tile.query ? { q: tile.query } : {},
                    )
                  }
                >
                  {t(tile.labelKey)}
                  <strong className={String(tile.tone)}>{number(value)}</strong>
                </button>
              );
            })}
          </div>
          <dl className="facts">
            {p.groups.map((g) => (
              <div key={g.label}>
                <dt>{t(g.label)}</dt>
                <dd>{number(g.value)}</dd>
              </div>
            ))}
          </dl>
          <div className="chips">
            {[2, 3, 6, 37, 19, 23, 32, 49, 68]
              .filter((i) => pages.includes(hr[i]))
              .map((i) => (
                <button
                  key={i}
                  onClick={() => go(hr[i].path, "All", "", p.code)}
                >
                  {t(hr[i].label)}
                </button>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
