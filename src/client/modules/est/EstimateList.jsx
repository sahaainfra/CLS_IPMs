import { useState } from "react";
import { counts, filterRows } from "../../platform/workdesk/workFilters";
import { WorkList } from "../../platform/workdesk/WorkList";
import { DetailPanel } from "../../platform/workdesk/DetailPanel";
import { fmtDate } from "./common";
import { money } from "./labels";
export function EstimateList({
  data,
  route,
  scope,
  go,
  follow,
  t,
  hasPath,
  title,
}) {
  const [chosen, select] = useState("");
  const params = route.listParams;
  const update = (extra) =>
    go(
      route.path,
      route.chip,
      "",
      scope,
      { ...params, q: route.q, page: "1", ...extra },
      true,
    );
  const entries = data.rows
    .filter((row) =>
      [row.code, row.title, row.tender, row.project]
        .join(" ")
        .toLowerCase()
        .includes((params.search || "").toLowerCase()),
    )
    .sort((a, b) =>
      params.sort === "basis"
        ? b.basisDay?.localeCompare(a.basisDay)
        : a.code.localeCompare(b.code),
    )
    .map((r) => ({
      ...r,
      title: r.code + " · v" + (r.revision || 1) + " · " + t(r.title),
      step: r.stepBar.at,
      label: t(r.label),
      meta: [
        r.tender || r.project,
        fmtDate(r.basisDay),
        r.margin != null ? t("Margin") + " " + r.margin + "%" : "",
      ]
        .filter(Boolean)
        .join(" · "),
      date:
        (r.sellingValue ?? r.sellingPaise) != null
          ? money(r.sellingValue ?? r.sellingPaise)
          : t("Not priced"),
      owner: "",
      permission: "",
      contact: r.owner,
    }));
  const visible = filterRows(entries, route.chip);
  const totals = counts(entries);
  const dashboard = {
    projects: data.projects,
    chips: Object.entries(totals).map(([key, count]) => ({
      key: key.toLowerCase(),
      count,
    })),
    byProject: Object.fromEntries(
      data.projects.map((p) => {
        const c = counts(entries.filter((r) => r.project === p.code));
        return [p.code, { open: c.All - c.Done, late: c.Late }];
      }),
    ),
  };
  const n = Math.max(1, Math.ceil(visible.length / 15)),
    page = Math.min(n, Math.max(1, parseInt(params.page) || 1));
  const rows = visible.slice((page - 1) * 15, page * 15);
  const row = rows.find((r) => r.id === chosen) || rows[0];
  const detail = row && (
    <DetailPanel
      row={{ ...row, date: fmtDate(row.due), owner: row.contact }}
      config={{
        steps: row.stepBar.steps.map(t),
        extraFacts: () => (
          <div className="stack">
            <b>
              {t("Selling value")} · {row.date}
            </b>
            <span>
              {t("Items")} · {row.itemCount} · {t("Not priced")} ·{" "}
              {row.unpriced}
            </span>
            <span>
              {t("Versions")} ·{" "}
              {[row.revision, ...row.availableVersions]
                .filter(Boolean)
                .map((v) => "v" + v)
                .join(" · ")}
            </span>
          </div>
        ),
      }}
      open={() => follow(row.link)}
      advance={null}
      scan={null}
      t={t}
    />
  );
  return (
    <>
      <div className="heading">
        <h1>{title}</h1>
        {hasPath("/est/estimate/new") && (
          <button
            className="primary"
            onClick={() => go("/est/estimate/new", "All", "", scope)}
          >
            {t("New estimate")}
          </button>
        )}
      </div>
      <div className="estSearch">
        <input
          type="search"
          placeholder={t("Search estimates")}
          aria-label={t("Search estimates")}
          value={params.search || ""}
          onChange={(e) => update({ search: e.target.value })}
        />
        <select
          aria-label={t("Sort")}
          value={params.sort || "code"}
          onChange={(e) => update({ sort: e.target.value })}
        >
          <option value="code">{t("Number")}</option>
          <option value="basis">{t("Basis date")}</option>
        </select>
      </div>
      <div className="estSplit">
        <WorkList
          dashboard={dashboard}
          rows={rows}
          chip={route.chip}
          selected={row?.id}
          filter={(c) =>
            go(route.path, c, "", scope, { ...params, q: route.q, page: "1" })
          }
          select={(id) =>
            window.matchMedia("(min-width:1024px)").matches &&
            route.path === "/est/estimates"
              ? select(id)
              : follow(rows.find((r) => r.id === id).link)
          }
          detail={null}
          t={t}
        />
        <div className="estAside">{detail}</div>
      </div>
      {n > 1 && (
        <div className="chips">
          <button
            disabled={page === 1}
            onClick={() => update({ page: String(page - 1) })}
          >
            {t("Previous")}
          </button>
          {page}/{n}
          <button
            disabled={page === n}
            onClick={() => update({ page: String(page + 1) })}
          >
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}
