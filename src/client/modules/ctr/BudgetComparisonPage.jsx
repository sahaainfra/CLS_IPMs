import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import {
  comparisonPath,
  comparisonWays,
  openingPath,
  subHomePath,
} from "../../../shared/subcontracts";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Shell } from "../proc/parts";
import { BudgetComparisonTable } from "./BudgetComparisonTable";
import { subText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./subcontracts.css";
const ordersPath = "/ctr/work-orders",
  path = "ctr/budget-comparison";
// How the subcontract work of a project stands against its budget, added up in
// four ways. The address keeps the way and the subcontractor.
export default function BudgetComparisonPage({
  actor,
  route,
  go,
  scope,
  hasPath,
}) {
  const t = subText(actor.language),
    phone = usePhone(),
    by = comparisonWays.some(([key]) => key === route.tab) ? route.tab : "line",
    firm = route.q ?? "",
    [printing, print] = useState(false),
    [error, fail] = useState("");
  const query = {
    projectId: scope,
    by,
    ...(firm && { subcontractorId: firm }),
  };
  const { data, error: refused } = useServerData(
    true,
    path,
    "",
    query,
    "",
    true,
  );
  const title = t("Budget and work orders"),
    back = () => go(subHomePath, "All", "", scope);
  if (!data) return <Shell {...{ title, back, t }} error={refused} />;
  const turn = (tab, q = firm, id = "") =>
    go(comparisonPath, "All", id, scope, { tab, ...(q && { q }) });
  // The work order of a row, its budget line, or the orders of a subcontractor.
  function open(r) {
    const order = r.source === "OPENING" ? openingPath : ordersPath;
    if (r.orderId)
      return hasPath(order)
        ? () => go(order, "All", r.orderId, r.project)
        : null;
    if (r.subcontractorId) return () => turn("workorder", r.subcontractorId);
    return r.budgetId && hasPath("/bud/budget")
      ? () => go("/bud/budget", "All", r.budgetId, r.project)
      : null;
  }
  const file = (format) =>
    ["budget-and-work-orders", by, scope].join("-") + "." + format;
  async function excel() {
    fail("");
    try {
      const { blob } = await paperFile(path, { ...query, format: "xlsx" });
      saveBlob(blob, file("xlsx"));
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div className="finMaster procPage subPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Subcontracts")}
        back={back}
        secondary={
          data.rights.money
            ? [
                <button key="excel" type="button" onClick={excel}>
                  {t("Excel")}
                </button>,
                <button key="pdf" type="button" onClick={() => print(true)}>
                  {t("PDF")}
                </button>,
              ]
            : null
        }
      />
      {error && <p role="alert">{t(error)}</p>}
      <DeskTabs className="subTabs subWays" label={t("Add up")}>
        {comparisonWays.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={by === key}
            // The chosen way is in sight when the row scrolls.
            ref={
              by === key
                ? (el) =>
                    el?.scrollIntoView({ block: "nearest", inline: "nearest" })
                : undefined
            }
            onClick={() => turn(key)}
          >
            {t(label)}
          </button>
        ))}
        {firm && (
          <button type="button" onClick={() => turn(by, "")}>
            {t("All subcontractors")}
          </button>
        )}
      </DeskTabs>
      <BudgetComparisonTable
        rows={data.rows}
        totals={data.totals}
        rights={data.rights}
        t={t}
        selected={route.id}
        open={open}
        select={(id) => {
          const row = data.rows.find((r) => r.id === id);
          if (phone) turn(by, firm, route.id === id ? "" : id);
          else if (row) open(row)?.();
        }}
      />
      <p className="muted subNote">
        {t(
          "Forecast is the work order value and what waits for approval. The total counts the budget of each line once.",
        )}{" "}
        {data.rights.money && t("Paid") + ": " + t(data.paidWord) + "."}
      </p>
      {printing && (
        <PrintSheet
          path={path}
          fileName={file("pdf")}
          extra={{ ...query, format: "pdf" }}
          plain
          t={t}
          language={actor.language}
          close={() => print(false)}
        />
      )}
    </div>
  );
}
