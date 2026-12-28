import { useState } from "react";
import { useItemGst } from "../../platform/tax/gst";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Pending, useMasterData } from "./Pending";
import { pageFor, taxPages } from "../../../shared/mdmPages";
const rupees = (n) =>
  (n / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
export function TaxTabs({ active, go, t }) {
  return (
    <nav className="mdmActions">
      {taxPages.map((key, i) => (
        <button
          key={key}
          aria-pressed={active === key}
          onClick={() => go(pageFor(key).path)}
        >
          {t(["Tax codes", "HSN and SAC", "States"][i])}
        </button>
      ))}
    </nav>
  );
}
function Example({ book, actor, t }) {
  const [id, pick] = useState(book.items[0]?.id);
  const [revision, reload] = useState(0);
  const [on, choose] = useState(book.day);
  const site = book.states.find((x) => x.site === "Yes"),
    other = book.states.find((x) => x.code !== site?.code);
  const local = useItemGst(
    id,
    on,
    site?.code,
    book.projectId,
    actor.userId,
    String(revision),
  );
  const away = useItemGst(
    other ? id : null,
    on,
    other?.code,
    book.projectId,
    actor.userId,
    String(revision),
  );
  return (
    <article className="panel padBox stack">
      <h2>{t("Tax on an item")}</h2>
      {!book.items.length ? (
        <p>{t("No item prices available")}</p>
      ) : (
        <>
          <label>
            {t("Item")}
            <select value={id} onChange={(e) => pick(e.target.value)}>
              {book.items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Date")}
            <input
              type="date"
              value={on}
              onChange={(e) => choose(e.target.value)}
            />
          </label>
          {!on ? (
            <p role="alert">{t("Check the HSN and effective date")}</p>
          ) : !local.data || (other && !away.data) ? (
            <Pending
              error={local.error || away.error}
              retry={() => reload((n) => n + 1)}
              t={t}
            />
          ) : (
            local.data && (
              <>
                <b>
                  {t("HSN/SAC")} {local.data.hsn || "—"} · {local.data.code} ·{" "}
                  {local.data.rate}%
                </b>
                <div className="taxSum">
                  {rupees(local.data.amount)} / {local.data.unit} + {t("GST")}{" "}
                  {rupees(
                    local.data.total - local.data.amount - local.data.cessPaise,
                  )}{" "}
                  {local.data.cessPaise > 0 &&
                    "+ " + t("Cess") + " " + rupees(local.data.cessPaise)}{" "}
                  = <strong>{rupees(local.data.total)}</strong>
                </div>
                <b>{site?.name}</b>
                <p>
                  {t("CGST")} {rupees(local.data.cgst)} + {t("SGST")}{" "}
                  {rupees(local.data.sgst)}
                </p>
                {away.data && (
                  <>
                    <b>{other.name}</b>
                    <p>{t("IGST")} {rupees(away.data.igst)}</p>
                  </>
                )}
              </>
            )
          )}
        </>
      )}
    </article>
  );
}
export function TaxView({ actor, scope, t, open, go, revision }) {
  const { data, error, retry } = useMasterData(
    actor.userId,
    "mdm/tax/overview",
    scope,
    undefined,
    String(revision),
  );
  const [project, set] = useState("");
  if (!data) return <Pending {...{ error, retry, t }} />;
  const book = data.find((x) => x.projectId === project) || data[0];
  return (
    <>
      {data.length > 1 && (
        <DeskTabs>
          {data.map((b) => (
            <button
              key={b.projectId}
              aria-pressed={b === book}
              onClick={() => set(b.projectId)}
            >
              {b.projectId}
            </button>
          ))}
        </DeskTabs>
      )}
      <div className="taxGrid">
        <div className="stack">
          <section className="panel">
            <h2 className="groupTitle">{t("Tax codes in force")}</h2>
            {!book.rows.length && (
              <p className="padBox">{t("No matching records")}</p>
            )}
            {book.rows
              .toSorted(
                (a, b) =>
                  Number(a.closed) - Number(b.closed) || a.rate - b.rate,
              )
              .map((r) => (
                <button
                  className={"workRow taxRow" + (r.closed ? " oldRate" : "")}
                  key={r.code}
                  onClick={() => open(r.id)}
                >
                  <span>
                    <b>
                      {r.code} · {r.rate}%
                    </b>
                    <small>
                      {t("CGST")} {r.cgst}% + {t("SGST")} {r.sgst}% · {t("IGST")} {r.igst}%{" "}
                      {r.cess > 0 && " · " + t("Cess") + " " + r.cess + "%"}
                    </small>
                  </span>
                  <span>
                    <b>
                      {r.closed
                        ? t("Old bills only")
                        : r.count.toLocaleString("en-IN") + " HSN/SAC"}
                    </b>
                    <small>
                      {r.closed
                        ? r.effectiveTo
                        : r.examples.join(", ") || r.effectiveFrom}
                    </small>
                  </span>
                </button>
              ))}
          </section>
          <section className="panel">
            <h2 className="groupTitle">
              {t("HSN and SAC codes with their tax code")}
            </h2>
            {!book.mappings.length && (
              <p className="padBox">{t("No matching records")}</p>
            )}
            {book.mappings.map((x) => (
              <button
                className="workRow"
                key={x.id}
                onClick={() =>
                  go(pageFor("hsn-sac").path, "All", x.id, book.projectId)
                }
              >
                <span>
                  {x.code} · {x.name}
                </span>
                <strong>{x.gst}</strong>
              </button>
            ))}
          </section>
        </div>
        <aside className="stack">
          <Example key={book.projectId} {...{ book, actor, t }} />
          <section className="panel padBox stack">
            <h2>{t("Checks")}</h2>
            <p>
              {t("Missing HSN or GST")} · {book.missing.toLocaleString("en-IN")}
            </p>
            <p>
              {t("Place of supply")} ·{" "}
              {book.states.find((r) => r.site === "Yes")?.name ||
                t("Not assigned")}
            </p>
            <button
              onClick={() =>
                go("/admin/items/reports", "All", "", book.projectId)
              }
            >
              {t("Item Master reports")}
            </button>
          </section>
        </aside>
      </div>
    </>
  );
}
