import { useState } from "react";
import {
  issuesPath,
  returnChips,
  returnsPath,
  returnStates,
  returnType,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { Documents } from "./Documents";
import { Facts, Receipt, Sign } from "./Issue";
import { Pages, StoreChoice } from "./Issues";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const tone = (r) =>
  r.state === "POSTED" ? "Done" : r.state === "SUBMITTED" ? "Waiting" : "Late";
export default function Returns(props) {
  const t = storesText(props.actor.language);
  return props.route.id ? (
    <Return key={props.route.id} {...props} t={t} />
  ) : (
    <Register {...props} t={t} />
  );
}
function Register({ route, go, scope, t }) {
  const phone = usePhone(),
    chip = returnChips.includes(route.chip) ? route.chip : "",
    status =
      Object.entries(returnStates).find(([, v]) => v === chip)?.[0] ?? "",
    [storeId, choose] = useState(""),
    [at, turn] = useState({ chip, page: 1 }),
    several = !scope || scope === "all",
    title = t("Returns to store"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/returns",
    "",
    {
      projectId: scope || "all",
      status,
      storeId,
      page: String(at.chip === chip ? at.page : 1),
    },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    total = Object.values(data.counts).reduce((n, x) => n + x, 0),
    count = Object.fromEntries(
      Object.entries(returnStates).map(([key, v]) => [
        v,
        data.counts[key] ?? 0,
      ]),
    );
  // A return starts from the line of its issue.
  const start = data.canCreate.length > 0 && (
    <button
      className="primary"
      onClick={() => go(issuesPath, "All", "", scope)}
    >
      {t("Choose the issue")}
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
        <div className="chips">
          {["", ...returnChips].map((key) => (
            <button
              key={key}
              aria-pressed={chip === key}
              className={chip === key ? "active" : ""}
              onClick={() => go(returnsPath, key || "All", "", scope)}
            >
              {t(key || "All")} {key ? count[key] : total}
            </button>
          ))}
        </div>
        <StoreChoice
          stores={data.stores}
          value={storeId}
          choose={(id) => {
            choose(id);
            turn({ chip, page: 1 });
          }}
          t={t}
        />
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Return",
            "Date",
            "Issue",
            "From",
            "Item",
            "Quantity",
            "Condition",
            "Value",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(
              returnsPath,
              route.chip || "All",
              id,
              data.rows.find((r) => r.id === id).project,
            )
          }
          groups={[
            {
              id: "returns",
              label: "",
              flat: true,
              items: data.rows.map((r) => {
                const amount = r.unit
                    ? quantity(r.quantityMilli, t(r.unit))
                    : "",
                  condition = r.condition.split(", ").map(t).join(", ");
                return {
                  id: r.id,
                  title: phone ? r.reference + " · " + r.item : r.reference,
                  detail: [
                    amount,
                    condition,
                    r.issue,
                    fullDate(r.on),
                    several && name(r.project),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  status: t(r.label),
                  tone: tone(r),
                  cells: [
                    <span key="day" className="procDate">
                      {fullDate(r.on)}
                    </span>,
                    r.issue,
                    <span key="from">
                      {r.from}
                      {several && <small>{name(r.project)}</small>}
                    </span>,
                    r.item,
                    <span key="qty" className="procDate">
                      {amount || "—"}
                    </span>,
                    condition,
                    <span key="value" className="procDate">
                      {r.valuePaise === null ? "—" : cash(r.valuePaise)}
                    </span>,
                    <span key="status" className={"status " + tone(r)}>
                      {t(r.label)}
                    </span>,
                  ],
                };
              }),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("Nothing came back")}</p>
      )}
      <Pages page={data.page} turn={(page) => turn({ chip, page })} t={t} />
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
function Return({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { data, error } = useServerData(
      true,
      "inv/returns/" + route.id,
      "",
      undefined,
      String(version),
      true,
    );
  const title = t("Returns to store"),
    back = () => go(returnsPath, route.chip || "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const again = () => {
    show("");
    refresh((n) => n + 1);
  };
  const buttons = data.canSign
    ? [
        <button
          key="code"
          type="button"
          className="primary"
          onClick={() => show("code")}
        >
          {t("Enter the code")}
        </button>,
        <button key="paper" type="button" onClick={() => show("paper")}>
          {t("Signed note")}
        </button>,
      ]
    : [];
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={title}
        back={back}
        status={t(data.label)}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      {data.waitingWith && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
        </p>
      )}
      {data.subcontractor && (
        <Receipt
          said={data.acknowledgement}
          waits={data.canSign && "Not signed yet"}
          t={t}
        />
      )}
      <Facts
        t={t}
        rows={[
          [
            "Issue",
            <button
              key="issue"
              type="button"
              className="finLink"
              onClick={() => go(issuesPath, "All", data.issue.id, data.project)}
            >
              {data.issue.reference}
            </button>,
          ],
          ["From", data.from.name],
          ["Store", data.store],
          ["Date", fullDate(data.on) + " · " + data.by],
          ["Reason", data.reason],
          ["Value", data.amountPaise !== null && cash(data.amountPaise)],
        ]}
      />
      <ul className="panel procCards storesLines">
        {data.lines.map((l) => (
          <li key={l.id}>
            <div>
              <b>{l.item}</b>
              <span>{quantity(l.quantityMilli, t(l.unit))}</span>
            </div>
            <small>
              {[
                t(l.conditionLabel),
                l.bin && t("Bin") + ": " + t(l.bin),
                l.wbsCode,
                t("Issued") + " " + quantity(l.issuedMilli, t(l.unit)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </li>
        ))}
      </ul>
      <Documents
        path={"inv/returns/" + data.id}
        id={data.id}
        project={data.project}
        language={actor.language}
        {...{ version, go, hasPath, t }}
      />
      {data.sent && (
        <section className="panel padBox">
          <ApprovalProtocol
            docType={returnType}
            docId={data.id}
            language={actor.language}
            onChange={again}
          />
        </section>
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
      {sheet && (
        <Sign
          path={"inv/returns/" + data.id}
          name={data.acknowledgement.name ?? data.from.who}
          paper={sheet === "paper"}
          sent={data.codeSent}
          project={data.project}
          {...{ actor, t }}
          close={() => show("")}
          done={again}
        />
      )}
    </div>
  );
}
