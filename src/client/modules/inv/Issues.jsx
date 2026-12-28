import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { issueKinds, issuesPath } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { Issue } from "./Issue";
import { NewIssue } from "./IssueForm";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export const issueTone = (r) =>
  r.label === "Acknowledged"
    ? "Done"
    : r.label === "Receipt not signed" ||
        ["RETURNED", "REJECTED", "WITHDRAWN"].includes(r.state)
      ? "Late"
      : "Waiting";
export default function Issues(props) {
  const { actor, route } = props,
    t = storesText(actor.language);
  if (route.id) return <Issue key={route.id} {...props} t={t} />;
  if (route.q?.startsWith("new")) return <NewIssue {...props} t={t} />;
  return <Register {...props} t={t} />;
}
// The pages of a register, under its table.
export function Pages({ page, turn, t }) {
  const last = Math.ceil(page.total / page.size);
  return (
    last > 1 && (
      <div className="finButtons">
        <button
          type="button"
          disabled={page.page === 1}
          onClick={() => turn(page.page - 1)}
        >
          {t("Previous")}
        </button>
        <span>
          {page.page} / {last}
        </span>
        <button
          type="button"
          disabled={page.page === last}
          onClick={() => turn(page.page + 1)}
        >
          {t("Next")}
        </button>
      </div>
    )
  );
}
export const StoreChoice = ({ stores, value, choose, t }) =>
  stores.length > 1 && (
    <select
      aria-label={t("Store")}
      value={value}
      onChange={(e) => choose(e.target.value)}
    >
      <option value="">{t("All stores")}</option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
function Register({ route, go, scope, t }) {
  const phone = usePhone(),
    kind =
      Object.entries(issueKinds).find(([, v]) => v === route.chip)?.[0] ?? "",
    [storeId, choose] = useState(""),
    [at, turn] = useState({ kind, page: 1 }),
    several = !scope || scope === "all",
    title = t("Issues");
  const back = () => go("/inv", "All", "", scope),
    { data, error } = useServerData(
      true,
      "inv/issues",
      "",
      {
        projectId: scope || "all",
        kind,
        storeId,
        page: String(at.kind === kind ? at.page : 1),
      },
      "",
      true,
    );
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    total = Object.values(data.counts).reduce((n, x) => n + x, 0);
  const start = data.canCreate.length > 0 && (
    <button
      className="primary"
      onClick={() => go(issuesPath, "All", "", scope, { q: "new" })}
    >
      {t("New issue")}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={start}
        phoneAction
      />
      <div className="storesBar">
        <DeskTabs>
          {["", ...Object.keys(issueKinds)].map((key) => (
            <button
              key={key}
              aria-pressed={kind === key}
              className={kind === key ? "active" : ""}
              onClick={() =>
                go(issuesPath, issueKinds[key] ?? "All", "", scope)
              }
            >
              {t(issueKinds[key] ?? "All")}{" "}
              {key ? (data.counts[key] ?? 0) : total}
            </button>
          ))}
        </DeskTabs>
        <StoreChoice
          stores={data.stores}
          value={storeId}
          choose={(id) => {
            choose(id);
            turn({ kind, page: 1 });
          }}
          t={t}
        />
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Issue",
            "Date",
            "Kind",
            "To",
            "Item",
            "Quantity",
            "Value",
            "WBS code",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              issuesPath,
              route.chip || "All",
              id,
              data.rows.find((r) => r.id === id).project,
            )
          }
          groups={[
            {
              id: "issues",
              label: "",
              flat: true,
              items: data.rows.map((r) => {
                const amount = r.unit
                  ? quantity(r.quantityMilli, t(r.unit))
                  : "";
                return {
                  id: r.id,
                  title: phone ? r.reference + " · " + r.item : r.reference,
                  detail: [
                    amount,
                    r.to,
                    fullDate(r.issuedOn),
                    several && name(r.project),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  status: t(r.label),
                  tone: issueTone(r),
                  cells: [
                    <span key="day" className="procDate">
                      {fullDate(r.issuedOn)}
                    </span>,
                    t(r.kindLabel),
                    <span key="to">
                      {r.to}
                      <small>
                        {[r.receiver, several && name(r.project)]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>,
                    r.item,
                    <span key="qty" className="procDate">
                      {amount || "—"}
                      {r.returnedMilli > 0 && (
                        <small>
                          {t("Came back")}{" "}
                          {quantity(r.returnedMilli, t(r.unit))}
                        </small>
                      )}
                    </span>,
                    <span key="value" className="procDate">
                      {r.valuePaise === null ? "—" : cash(r.valuePaise)}
                    </span>,
                    <span key="wbs" className="procDate">
                      {r.wbsCode ?? "—"}
                    </span>,
                    <span key="status" className={"status " + issueTone(r)}>
                      {t(r.label)}
                    </span>,
                  ],
                };
              }),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No issues here")}</p>
      )}
      <Pages page={data.page} turn={(page) => turn({ kind, page })} t={t} />
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
