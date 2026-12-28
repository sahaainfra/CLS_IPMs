import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { Defaults } from "./Defaults";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { estText, rateTabs } from "./labels";
import { ageWord, sourceOf } from "../../platform/rates/rateSources";
import { Pending, rupees, useWrite, Actions } from "./common";
import "./est.css";
import "./pages.css";
import "./pricing.css";
export default function Rates({ actor, scope, route, go, hasPath }) {
  const t = estText(actor.language),
    { plantId, period } = route.listParams;
  const [rev, set] = useState(0),
    [selected, choose] = useState("");
  const { data, error } = useServerData(
    actor.userId,
    "est/rate-sources",
    scope,
    period && /^\d{4}-(0[1-9]|1[012])$/.test(period)
      ? {
          date:
            new Date(Date.parse(period + "-01") + 31 * 86400000)
              .toISOString()
              .slice(0, 7) + "-01",
        }
      : undefined,
    String(rev),
  );
  const write = useWrite(t);
  if (!data || error)
    return <Pending t={t} error={error} reload={() => set(rev + 1)} />;
  const tab = route.tab || (period ? "plant" : "materials");
  const open = (key, project = scope) => {
    choose("");
    go("/est/rates", "All", "", project, { tab: key });
  };
  const list = (k) => data.rows.filter((r) => r.tab === k);
  const rows = list(tab).filter((r) => !plantId || r.plantId === plantId);
  const checks = data.rows.filter(
    (r) =>
      r.ageDays > 90 ||
      r.changed ||
      (r.tab === "materials" &&
        r.ratePaise != null &&
        (!r.hsn || r.gst == null)) ||
      r.currentMonth > r.month ||
      r.wageDate > r.effective,
  );
  const send = (r, kind = "contract") =>
    write.save(
      "resource-rates/" + r.id,
      { projectId: r.projectId, kind, date: data.day },
      () => {
        choose("");
        set(rev + 1);
      },
      "PUT",
    );
  const chosen = rows.find((r) => r.id === selected);
  return (
    <section className="rmcRegister estRecords estPages stack">
      <PageHeader
        t={t}
        title={t("Rates for analysis")}
        parent={t("Estimates home")}
        back={() => go("/est/home", "All", "", scope)}
      />
      <Toolbar
        t={t}
        search={
          <nav className="priceTiles chips estTabs">
            {Object.entries(rateTabs).map(([key, name]) => {
              const a = list(key);
              return (
                <button
                  key={key}
                  aria-pressed={key === tab}
                  onClick={() => open(key)}
                >
                  <b>
                    {t(name)} · {a.length}
                  </b>
                  <small>
                    {key === "materials"
                      ? a.filter((r) => r.gst != null).length +
                        " / " +
                        a.length +
                        " GST"
                      : a
                          .map((x) => x.wageDate || x.currentMonth || x.month)
                          .sort()
                          .at(-1)}
                  </small>
                </button>
              );
            })}
          </nav>
        }
        filters={
          <select
            aria-label={t("Project")}
            value={scope}
            onChange={(e) => open(tab, e.target.value)}
          >
            <option value="all">{t("Both")}</option>
            {data.projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        }
      />{" "}
      {write.error}
      {rows.length === 0 && <p>{t("No matching records")}</p>}
      {!!rows.length && (
        <div className="panel priceTable rateTable">
          <table data-no-cards="" aria-label={t("Rates for analysis")}>
            <thead>
              <tr>
                <th scope="col" aria-label={t("Items")}><span>{t("Items")}</span></th>
                <th scope="col" aria-label={t("Project")}><span>{t("Project")}</span></th>
                <th scope="col" aria-label={t("Rates")}><span>{t("Rates")}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows
                .slice()
                .sort(
                  (a, b) =>
                    Number(b.id === selected) - Number(a.id === selected),
                )
                .map((r) => (
                  <tr key={r.id}>
                    <td className="priceItem">
                      <details open={selected === r.id}>
                        <summary>
                          <b>
                            {r.code} · {r.name}
                          </b>
                        </summary>
                        <div className="stack padBox">
                          {" "}
                          {r.missingItem && hasPath("/admin/items/new") && (
                            <button
                              onClick={() =>
                                go("/admin/items/new", "All", "", r.projectId)
                              }
                            >
                              {t("New item")}
                            </button>
                          )}
                          {tab === "materials" && (
                            <>
                              {r.gst != null && (
                                <span>
                                  {t("HSN")} {r.hsn || "—"} · {t("GST")} {r.gst}% ·{" "}
                                  {rupees(r.gross)} · {t("CGST")}{" "}
                                  {rupees(r.local.cgst)} + {t("SGST")}{" "}
                                  {rupees(r.local.sgst)} / {t("IGST")}{" "}
                                  {rupees(r.interstate.igst)}
                                </span>
                              )}
                              {r.ratePaise != null &&
                                (!r.hsn || r.gst == null) && (
                                  <button
                                    onClick={() =>
                                      go(
                                        "/admin/items",
                                        "All",
                                        "",
                                        r.projectId,
                                        { q: r.code },
                                      )
                                    }
                                  >
                                    {t(
                                      r.gst == null
                                        ? "No GST set"
                                        : "HSN missing",
                                    )}{" "}
                                    · {t("Item Master")}
                                  </button>
                                )}
                            </>
                          )}
                          {tab === "plant" && (
                            <>
                              <small>{t("Own plant · No GST")}</small>
                              {Object.entries(r.perM3 || {}).map(([k, v]) => (
                                <div className="estLine" key={k}>
                                  <span>
                                    {t(k)}{" "}
                                    <progress value={v} max={r.current} />
                                  </span>
                                  <b>{rupees(v)}</b>
                                </div>
                              ))}
                            </>
                          )}
                          {tab === "labour" && (
                            <span>
                              {r.hr
                                ? r.minimum
                                  ? t("Minimum") +
                                    " " +
                                    rupees(r.minimum) +
                                    " · " +
                                    r.skill +
                                    " · " +
                                    r.wageDate
                                  : "—"
                                : t("Ask HR for wage rates")}
                            </span>
                          )}
                          {r.current != null && (
                            <p>
                              {r.currentMonth} · {rupees(r.current)}{" "}
                              {r.changed && (
                                <b>
                                  {t("Changed")} · {rupees(r.diff)} ·{" "}
                                  {r.analyses} {t("Rate analyses")}
                                </b>
                              )}
                            </p>
                          )}
                          {r.canEdit ? (
                            <div className="chips" onFocus={() => choose(r.id)}>
                              <button
                                disabled={write.busy}
                                onClick={() => send(r)}
                              >
                                {t(
                                  tab === "machines"
                                    ? "Update library rate"
                                    : "Put in rate library",
                                )}
                              </button>
                              {r.minimum && (
                                <button onClick={() => send(r, "minimum")}>
                                  {t("Minimum")}
                                </button>
                              )}
                            </div>
                          ) : (
                            r.changed && t("Ask the estimator")
                          )}
                        </div>
                      </details>
                    </td>
                    <td className="priceSource">
                      {" "}
                      <small>
                        {r.projectId} · {r.level} · {sourceOf(r).label} ·{" "}
                        {r.effective} · {t(ageWord(r.ageDays))} ·{" "}
                        {t(r.unpublished ? "Not in library" : "In library")}
                      </small>
                    </td>
                    <td className="priceValue">
                      <b>
                        {r.ratePaise ? rupees(r.ratePaise) : "—"} / {r.unit}
                      </b>
                    </td>
                  </tr>
                ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={2}>
                  {t(rateTabs[tab])} · {rows.length} {t("Items")}
                </th>
                <td>
                  {t("Checks")} · {checks.length}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {period && rows.length > 0 && (
        <b className="priceNote">
          {t("Plant cost received")} · {period} ·{" "}
          {rows
            .map((x) => x.grade + " " + (x.current ? rupees(x.current) : "—"))
            .join(" · ")}
        </b>
      )}
      <details className="panel padBox">
        <summary>
          {t("Checks")} · {checks.length}
        </summary>
        {checks.map((r) => (
          <button
            key={r.id}
            onClick={() => {
              open(r.tab);
              choose(r.id);
            }}
          >
            {r.code} ·{" "}
            {t(
              r.changed
                ? "Changed"
                : r.ageDays > 90
                  ? "Older than 90 days"
                  : r.tab === "materials"
                    ? r.gst == null
                      ? "No GST set"
                      : "HSN missing"
                    : "Newer rate",
            )}
          </button>
        ))}
      </details>
      {actor.permissions.includes("est.settings.edit") &&
        data.projects.length > 0 && (
          <Defaults
            project={scope === "all" ? data.projects[0].code : scope}
            t={t}
          />
        )}
      {tab === "materials" && (
        <small>
          {t("Input credit excludes GST from cost. Confirm with tax adviser.")}
        </small>
      )}
      {tab === "machines" && hasPath("/plant/machine-rates") && (
        <button onClick={() => go("/plant/machine-rates", "All", "", scope)}>
          {t("Machine rates")}
        </button>
      )}
      {chosen?.canEdit && (
        <Actions>
          <button onClick={() => send(chosen)}>
            {t("Put in rate library")} · {chosen.code}
          </button>
        </Actions>
      )}
    </section>
  );
}
