import { ChevronRight, Download } from "lucide-react";
import { useState } from "react";
import { traceTo } from "../../../shared/finTrace";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
import "./trace.css";
/** The question behind a figure, as the server takes it.
 * @param {{account?:string,dims?:Record<string,string|null>,from?:string,to?:string}} x */
export const drillQuery = ({ account, dims, from, to }) => ({
  ...(account && { account }),
  ...(dims && Object.keys(dims).length && { dims: JSON.stringify(dims) }),
  ...(from && { from }),
  ...(to && { to }),
});
/** An amount with its side: ₹1,000.00 Dr. */
export const sided = (paise, t) =>
  cash(Math.abs(paise)) + (paise ? " " + t(paise > 0 ? "Dr" : "Cr") : "");
export async function saveSheet(name, columns, rows, file) {
  const { toWorkbook } = await import("../../platform/print/toXlsx");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(toWorkbook([{ name, columns, rows }]), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  link.download = file + ".xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export const lineColumns = (t) => [
  { label: t("Date"), type: "date" },
  { label: t("Voucher"), type: "" },
  { label: t("Paper"), type: "" },
  { label: t("Account"), type: "" },
  { label: t("Name"), type: "" },
  { label: t("Dr"), type: "money" },
  { label: t("Cr"), type: "money" },
  { label: t("Project"), type: "" },
  { label: "WBS", type: "" },
  { label: t("Cost code"), type: "" },
  { label: t("Party name"), type: "" },
];
const rupees = (paise) => (paise == null ? "" : paise / 100);
export const lineRow = (l, day, number, paper, t) => [
  day,
  number,
  paper ?? "",
  l.account,
  t(l.accountName),
  rupees(l.debitPaise),
  rupees(l.creditPaise),
  l.project ?? "",
  l.wbs ?? "",
  l.costCode ?? "",
  l.partner ?? "",
];
export const placeWords = (l) =>
  [l.project, l.wbs, l.costCode, l.partner, l.employee, l.reference]
    .filter(Boolean)
    .join(" · ");
/** Any figure of Accounts, opened: the lines of the books that make it, each
 * with its paper. `figure` is the question that the figure answers. */
export function DrillPanel({ figure, title, close, actor, go, scope = "" }) {
  const lang = actor.language,
    t = finText(lang),
    [page, turn] = useState(1),
    [busy, wait] = useState(false),
    [wrong, tell] = useState(null),
    query = { ...drillQuery(figure), page: String(page) },
    { data: d, error } = useServerData(true, "fin/drill", "", query, "", true);
  async function excel() {
    wait(true);
    tell(null);
    try {
      const all = await api("fin/drill", {
        query: { ...drillQuery(figure), all: "true" },
      });
      await saveSheet(
        t("Lines in the books"),
        lineColumns(t),
        all.lines.map((l) =>
          lineRow(l, l.day, l.journal.number, l.paper?.no, t),
        ),
        "ledger-" + (all.account?.code ?? "lines") + "-" + all.to,
      );
    } catch (e) {
      tell(e);
    } finally {
      wait(false);
    }
  }
  return (
    <Overlay title={title} close={close} t={t}>
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <div className="accAbout drillPanel" data-drill={d.account?.code}>
          <dl className="drillSums">
            {[
              ["Total debit", d.debitPaise == null ? null : cash(d.debitPaise)],
              [
                "Total credit",
                d.creditPaise == null ? null : cash(d.creditPaise),
              ],
              ["Balance", d.netPaise == null ? null : sided(d.netPaise, t)],
            ].map(([label, value]) => (
              <div key={label} data-sum={label}>
                <dt>{t(label)}</dt>
                <dd>{value ?? t("Hidden")}</dd>
              </div>
            ))}
          </dl>
          <div className="drillHead">
            <small>
              {[
                d.from
                  ? fullDate(d.from) + " – " + fullDate(d.to)
                  : say(lang, "Up to {day}", { day: fullDate(d.to) }),
                say(lang, "Lines: {n}", { n: d.count }),
              ].join(" · ")}
            </small>
            {d.count > 0 && (
              <button type="button" disabled={busy} onClick={excel}>
                <Download size={15} aria-hidden="true" />
                {t("Excel")}
              </button>
            )}
          </div>
          {wrong && <ApiState error={wrong} t={t} />}
          {d.lines.length ? (
            <ul className="accLevels drillLines">
              {d.lines.map((l) => (
                <li key={l.id} data-line={l.journal.number}>
                  <span>
                    <b>{l.paper?.no || l.journal.number}</b>
                    <small>
                      {[
                        fullDate(l.day),
                        l.journal.number,
                        l.paper && t(l.paper.label),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    <small>
                      {l.account} {t(l.accountName)}
                      {placeWords(l) && " · " + placeWords(l)}
                    </small>
                  </span>
                  <span className="postMoney">
                    {l.debitPaise == null
                      ? t("Hidden")
                      : sided(l.debitPaise - l.creditPaise, t)}
                  </span>
                  {l.paper && (
                    <button
                      type="button"
                      aria-label={
                        t("Where this money went") + ": " + l.paper.no
                      }
                      onClick={() => {
                        close();
                        go(traceTo(l.paper.type, l.paper.id), "All", "", scope);
                      }}
                    >
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("Nothing is posted here yet")}</p>
          )}
          {(page > 1 || d.more) && (
            <div className="accActs">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => turn(page - 1)}
              >
                {t("Previous page")}
              </button>
              <button
                type="button"
                disabled={!d.more}
                onClick={() => turn(page + 1)}
              >
                {t("Next page")}
              </button>
            </div>
          )}
        </div>
      )}
    </Overlay>
  );
}
