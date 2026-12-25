import { useState } from "react";
import { itemsPath, stockWords } from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { Shell } from "../proc/parts";
import { Pages } from "./Issues";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export const wordTone = {
  EXPIRED: "Late",
  RESERVED: "Waiting",
  RUNS_OUT: "Late",
  LOW: "Late",
  USE_FIRST: "Waiting",
  QUIET: "Waiting",
  OK: "Done",
};
// Prints the labels of some items of one store.
export function useLabels() {
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function print(store, itemIds) {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile("inv/labels", {
        storeId: store.id,
        itemIds: itemIds.join(","),
        format: "pdf",
      });
      saveBlob(blob, "labels-" + store.code + ".pdf");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { busy, error, print };
}
export default function Stock({ actor, route, go, scope }) {
  const t = storesText(actor.language),
    [storeId, choose] = useState(""),
    [q, find] = useState(""),
    [page, turn] = useState(1),
    labels = useLabels(),
    title = t("Stock"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/stock",
    "",
    { projectId: scope || "all", storeId, q, page: String(page) },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const store = data.stores.find((s) => s.id === storeId),
    shown = data.stores.filter((s) =>
      data.rows.some((r) => r.storeId === s.id),
    );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        secondary={
          store && data.rows.length > 0 ? (
            <button
              disabled={labels.busy}
              onClick={() =>
                labels.print(
                  store,
                  data.rows.map((r) => r.itemId),
                )
              }
            >
              {t("Print labels")}
            </button>
          ) : null
        }
      />
      {labels.error && <p role="alert">{t(labels.error)}</p>}
      <div className="storesBar">
        <input
          type="search"
          aria-label={t("Search")}
          placeholder={t("Item name or code")}
          maxLength={80}
          value={q}
          onChange={(e) => {
            find(e.target.value);
            turn(1);
          }}
        />
        <div className="chips" role="group" aria-label={t("Store")}>
          {[{ id: "", name: "All stores" }, ...data.stores].map((s) => (
            <button
              key={s.id}
              aria-pressed={storeId === s.id}
              className={storeId === s.id ? "active" : ""}
              onClick={() => {
                choose(s.id);
                turn(1);
              }}
            >
              {t(s.name)}
            </button>
          ))}
        </div>
        {data.totalPaise !== null && (
          <span className="storesTotal">
            {t("Stock value")} <b>{cash(data.totalPaise)}</b>
          </span>
        )}
      </div>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Item",
            "Quantity",
            "Free",
            "Reserved",
            "On hold",
            "In transit",
            "Average rate",
            "Value",
            "Days",
            "Status",
          ].map(t)}
          selected={route.id}
          select={(id) =>
            go(itemsPath, "All", id, data.rows.find((r) => r.id === id).project)
          }
          groups={shown.map((s) => ({
            id: s.id,
            label: s.name,
            items: data.rows
              .filter((r) => r.storeId === s.id)
              .map((r) => {
                const amount = (v) => (v ? quantity(v, "").trim() : "—"),
                  num = (key, content) => (
                    <span key={key} className="procDate">
                      {content}
                    </span>
                  );
                return {
                  id: r.id,
                  title: r.item,
                  detail: [
                    quantity(r.quantityMilli, t(r.unit)),
                    r.reservedMilli > 0 &&
                      t("Reserved") + " " + amount(r.reservedMilli),
                    r.days !== null && r.days + " " + t("days"),
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  status: t(stockWords[r.word]),
                  tone: wordTone[r.word],
                  cells: [
                    num("qty", quantity(r.quantityMilli, t(r.unit))),
                    num("free", amount(r.freeMilli)),
                    num("reserved", amount(r.reservedMilli)),
                    num("held", amount(r.heldMilli)),
                    num("road", amount(r.transitMilli)),
                    num("rate", r.ratePaise === null ? "—" : cash(r.ratePaise)),
                    num(
                      "value",
                      r.valuePaise === null ? "—" : cash(r.valuePaise),
                    ),
                    num("days", r.days ?? "—"),
                    <span key="word" className={"status " + wordTone[r.word]}>
                      {t(stockWords[r.word])}
                    </span>,
                  ],
                };
              }),
          }))}
        />
      ) : (
        <p className="panel padBox">{t("No stock here")}</p>
      )}
      <Pages page={data.page} turn={turn} t={t} />
    </div>
  );
}
