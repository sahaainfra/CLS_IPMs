import { useEffect, useRef, useState } from "react";
import { itemsPath, reorderType, stockWords } from "../../../shared/stores";
import { indentsPath } from "../../../shared/procurement";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fullDate } from "../fin/words";
import { milli, Shell, useSend } from "../proc/parts";
import { Fields, Sheet } from "./Receipt";
import { wordTone } from "./Stock";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const groups = [
  "Runs out before the next receipt",
  "All reserved or below minimum",
  "OK",
];
// What to buy in time, the most urgent first.
export default function Reorder(props) {
  const { actor, route, go, scope } = props,
    t = storesText(actor.language),
    [version, refresh] = useState(0),
    [edit, open] = useState(route.id ?? ""),
    [told, tell] = useState({}),
    title = t("Reorder"),
    back = () => go("/inv", "All", "", scope);
  const { data, error } = useServerData(
    true,
    "inv/reorder",
    "",
    { projectId: scope || "all" },
    String(version),
    true,
  );
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const row = data.rows.find((r) => r.id === edit),
    again = () => refresh((n) => n + 1);
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader t={t} title={title} parent={t("Stores")} back={back} />
      {!data.rows.length && (
        <p className="panel padBox">{t("No item is watched yet")}</p>
      )}
      {groups.map((name, i) => {
        const rows = data.rows.filter((r) => r.group === i);
        return (
          rows.length > 0 && (
            <section
              key={name}
              className="panel padBox storesReorder"
              aria-label={t(name)}
            >
              <h2>
                {t(name)} · {rows.length}
              </h2>
              <ul>
                {rows.map((r) => (
                  <Row
                    key={r.id}
                    {...props}
                    {...{ r, t, again }}
                    told={told[r.id]}
                    tell={(words) => tell({ ...told, [r.id]: words })}
                    here={r.id === route.id}
                    edit={() => open(r.id)}
                  />
                ))}
              </ul>
            </section>
          )
        );
      })}
      {row && (row.proposal || row.canAsk) && (
        <Level
          key={row.id + version}
          {...{ row, actor, t, again }}
          close={() => open("")}
        />
      )}
    </div>
  );
}
function Row({ r, here, told, tell, edit, again, go, hasPath, t }) {
  const ref = useRef(null),
    { busy, send, error } = useSend(
      `inv/reorder/${r.storeId}/${encodeURIComponent(r.itemId)}`,
      t,
    );
  useEffect(() => {
    if (here) ref.current.scrollIntoView({ block: "center" });
  }, [here]);
  const q = (v, unit = r.unit) => quantity(v, t(unit)),
    roads = r.receipts.filter((x) => x.kind === "TRANSFER"),
    orders = r.receipts.filter((x) => x.kind === "ORDER");
  const link = (path, id, text) =>
    hasPath(path) ? (
      <button
        type="button"
        className="storesRoad"
        onClick={() => go(path, "All", id, r.project)}
      >
        {text}
      </button>
    ) : (
      text
    );
  const [next] = orders;
  const facts = [
    ...roads.map(
      (x) => `${x.reference} ${q(x.quantityMilli, x.unit)} ${t("in transit")}`,
    ),
    next
      ? [
          t("Next") + ":",
          next.reference,
          q(next.quantityMilli, next.unit),
          next.late && t("late"),
          next.promised && t("promised"),
          next.on && fullDate(next.on),
        ]
          .filter(Boolean)
          .join(" ")
      : t("No open order"),
    ...r.pending.map((x) => x.reference + " " + t(x.words)),
    ...r.plans
      .slice(0, 1)
      .map((p) =>
        t(
          "On purchase plan " +
            p.reference +
            (p.orderBy ? ", order by " + fullDate(p.orderBy) : ""),
        ),
      ),
  ];
  const wants = r.group < 2;
  return (
    <li ref={ref} data-here={here || undefined}>
      <span>
        {link(itemsPath, r.id, <b>{r.item}</b>)}, {r.store}:{" "}
        {q(r.quantityMilli)}
        {r.freeMilli !== r.quantityMilli &&
          ", " + t("Free") + " " + q(r.freeMilli)}
        {r.days !== null && ", " + t("about " + r.days + " days")}
        {r.withTransitDays !== null &&
          " (" + r.withTransitDays + " " + t("with what is in transit") + ")"}
        . {facts.join(". ")}.
        <small>
          {r.words
            .filter((w) => w !== "OK")
            .map((w) => (
              <span key={w} className={"status " + wordTone[w]}>
                {t(stockWords[w])}
              </span>
            ))}{" "}
          {[
            r.runsOutOn &&
              r.runsOut &&
              t("Runs out about") + " " + fullDate(r.runsOutOn),
            r.gapDays > 0 && t(r.gapDays + " days without stock"),
            r.minimumMilli !== null && t("Minimum") + " " + q(r.minimumMilli),
            r.leadDays !== null && t(r.leadDays + " lead days"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
        {r.proposal && (
          <small>
            {t("New level")}: {q(r.proposal.minimumMilli)} ·{" "}
            {t(r.proposal.label)}
          </small>
        )}
        {told ? (
          <small role="status">{t(told)}</small>
        ) : (
          r.asked && (
            <small>
              {t("Draft indent")}{" "}
              {link(indentsPath, r.asked.id, r.asked.reference)} {t("with")}{" "}
              {r.asked.with}
            </small>
          )
        )}
        {wants && r.canAsk && r.askStop && !r.asked && (
          <small>{t(r.askStop)}</small>
        )}
        {error}
      </span>
      <span className="storesActs">
        {wants && r.canAsk && (!r.askStop || r.asked) && (
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              send("/suggest", "POST", {}, ({ already, indent }) => {
                tell(
                  (already ? "Already asked: draft " : "Asked: draft ") +
                    indent.reference +
                    " with " +
                    indent.with,
                );
                again();
              })
            }
          >
            {t("Ask Procurement")}
          </button>
        )}
        {r.canDismiss && (
          <button
            disabled={busy}
            onClick={() =>
              send("/dismiss", "POST", {}, () => {
                tell("");
                again();
              })
            }
          >
            {t("Not needed")}
          </button>
        )}
        {(r.canAsk || r.proposal) && (
          <button onClick={edit} aria-label={t("Level") + " · " + r.item}>
            {t("Level")}
          </button>
        )}
      </span>
    </li>
  );
}
// The Storekeeper proposes, the Project Manager approves. Until then the level
// in force stays.
function Level({ row, actor, close, again, t }) {
  const { busy, send, error } = useSend(
      `inv/reorder-levels/${row.storeId}/${encodeURIComponent(row.itemId)}`,
      t,
    ),
    { proposal } = row,
    waiting = proposal && proposal.label !== "Sent back",
    first = proposal ?? row,
    unit = " (" + t(row.unit) + ")";
  return (
    <Sheet label={t("Reorder level") + " · " + row.item} {...{ close, t }}>
      {!waiting && row.canAsk && (
        <Fields
          {...{ busy, error, t }}
          label="Send for approval"
          submit={(f) =>
            send(
              "",
              "PUT",
              {
                minQty: milli(f.minimum),
                reorderQty: f.reorder ? milli(f.reorder) : null,
                leadDays: f.lead === "" ? null : Number(f.lead),
              },
              () => again(),
            )
          }
        >
          <label>
            {t("Minimum")}
            {unit}
            <input
              name="minimum"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              required
              defaultValue={
                first.minimumMilli === null ? "" : first.minimumMilli / 1000
              }
            />
          </label>
          <label>
            {t("Quantity to order")}
            {unit}
            <input
              name="reorder"
              type="number"
              inputMode="decimal"
              min="0.001"
              step="0.001"
              defaultValue={first.reorderMilli ? first.reorderMilli / 1000 : ""}
            />
          </label>
          <label>
            {t("Lead days")}
            <input
              name="lead"
              type="number"
              inputMode="numeric"
              min="0"
              max="730"
              defaultValue={first.leadDays ?? ""}
            />
          </label>
          <p>
            {t(
              "The old level stays in force until the Project Manager approves.",
            )}
          </p>
        </Fields>
      )}
      {proposal && (
        <div className="sheetContents">
          {waiting && (
            <dl className="storesFigures">
              {[
                ["In force", row.minimumMilli],
                ["New level", proposal.minimumMilli],
                ["Quantity to order", proposal.reorderMilli],
              ]
                .filter(([, v]) => v !== null)
                .map(([label, v]) => (
                  <div key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{quantity(v, t(row.unit))}</dd>
                  </div>
                ))}
            </dl>
          )}
          <ApprovalProtocol
            docType={reorderType}
            docId={proposal.id}
            language={actor.language}
            onChange={again}
          />
        </div>
      )}
    </Sheet>
  );
}
