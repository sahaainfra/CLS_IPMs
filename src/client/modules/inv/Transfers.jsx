import { useState } from "react";
import {
  transferChips,
  transferCreate,
  transfersPath,
  transferTabs,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { GatePass, GatePasses, NewPass } from "./GatePasses";
import { Pages } from "./Issues";
import { Transfer } from "./Transfer";
import { NewTransfer } from "./TransferForm";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export default function Transfers(props) {
  const { route } = props,
    t = storesText(props.actor.language),
    passes = route.tab === "passes",
    fresh = route.q.startsWith("new"),
    Page = passes
      ? route.id
        ? GatePass
        : fresh
          ? NewPass
          : GatePasses
      : route.id
        ? Transfer
        : fresh
          ? NewTransfer
          : Register;
  return <Page key={route.id + route.q + route.tab} {...props} t={t} />;
}
// Incoming, Outgoing and Gate passes stand beside each other.
export const Tabs = ({ at, go, scope, t }) => (
  <div className="storesTabs" role="group" aria-label={t("Show")}>
    {Object.entries(transferTabs).map(([key, label]) => (
      <button
        key={key}
        type="button"
        aria-pressed={at === key}
        onClick={() => go(transfersPath, "All", "", scope, { tab: key })}
      >
        {t(label)}
      </button>
    ))}
  </div>
);
export const transferTone = (label) =>
  ({
    Received: "Done",
    "Damaged or short to settle": "Late",
    Rejected: "Late",
    "Sent back": "Late",
    Withdrawn: "Late",
  })[label] ?? "Waiting";
function Register({ access, route, go, scope, t }) {
  const phone = usePhone(),
    direction = route.tab === "out" ? "out" : "in",
    chip = transferChips.includes(route.chip) ? route.chip : "",
    [q, find] = useState(""),
    [at, turn] = useState({ chip, page: 1 }),
    title = t("Transfers and gate passes"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/transfers",
    "",
    {
      projectId: scope || "all",
      direction,
      status: chip,
      q,
      page: String(at.chip === chip ? at.page : 1),
    },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, back, t }} />;
  const total = Object.values(data.counts).reduce((n, x) => n + x, 0),
    start = data.canCreate && access.includes(transferCreate) && (
      <button
        className="primary"
        onClick={() => go(transfersPath, "All", "", scope, { q: "new" })}
      >
        {t("New transfer")}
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
      <Tabs at={direction} {...{ go, scope, t }} />
      <div className="storesBar">
        <input
          type="search"
          aria-label={t("Search")}
          placeholder={t("Number, store or item")}
          maxLength={80}
          value={q}
          onChange={(e) => {
            find(e.target.value);
            turn({ chip, page: 1 });
          }}
        />
        <div className="chips">
          {["", ...transferChips].map((key) => (
            <button
              key={key}
              aria-pressed={chip === key}
              className={chip === key ? "active" : ""}
              onClick={() =>
                go(transfersPath, key || "All", "", scope, { tab: direction })
              }
            >
              {t(key || "All")} {key ? (data.counts[key] ?? 0) : total}
            </button>
          ))}
        </div>
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Transfer",
            "Date",
            "From",
            "To",
            "Item",
            "Quantity",
            "Value",
            "Status",
          ].map(t)}
          selected=""
          select={(id) =>
            go(transfersPath, route.chip || "All", id, scope, {
              tab: direction,
            })
          }
          groups={[
            {
              id: "transfers",
              label: "",
              flat: true,
              items: data.rows.map((r) => {
                const amount = r.unit
                    ? quantity(r.quantityMilli, t(r.unit))
                    : "",
                  tone = transferTone(r.label);
                return {
                  id: r.id,
                  title: phone ? r.reference + " · " + r.item : r.reference,
                  detail: [
                    amount,
                    direction === "in"
                      ? t("From") + " " + r.from
                      : t("To") + " " + r.to,
                    fullDate(r.on),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  status: t(r.label),
                  tone,
                  cells: [
                    <span key="day" className="procDate">
                      {fullDate(r.on)}
                    </span>,
                    r.from,
                    r.to,
                    r.item,
                    <span key="qty" className="procDate">
                      {amount || "—"}
                    </span>,
                    <span key="value" className="procDate">
                      {r.valuePaise === null ? "—" : cash(r.valuePaise)}
                    </span>,
                    <span key="status" className={"status " + tone}>
                      {t(r.label)}
                    </span>,
                  ],
                };
              }),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No transfers here")}</p>
      )}
      <Pages page={data.page} turn={(page) => turn({ chip, page })} t={t} />
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
