import { useState } from "react";
import {
  adjustType,
  approvalsPath,
  countReasons,
  countsPath,
  stockPath,
  transfersPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { longDateTime } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { Shell, useSend } from "../proc/parts";
import { PaperProtocol } from "./PaperProtocol";
import { signed } from "./Count";
import { countTone, Shots } from "./Counts";
import { Facts } from "./Issue";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
// A difference before it changes a figure: what the books say, what was
// counted, its worth and whose word it waits for.
export default function Adjustment({ actor, route, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [reasons, choose] = useState({}),
    { data: a, error } = useServerData(
      !!route.id,
      "inv/adjustments/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    title = t("Stock adjustment"),
    back = () =>
      a?.count
        ? go(countsPath, "All", a.count.id, scope)
        : go(hasPath(stockPath) ? stockPath : "/inv", "All", "", scope),
    { busy, send, error: refused } = useSend("inv/counts/", t);
  if (!route.id)
    return (
      <Shell
        {...{ title, t }}
        back={hasPath(countsPath) ? () => go(countsPath, "All", "", scope) : back}
        selection="Choose an adjustment"
      />
    );
  if (!a) return <Shell {...{ title, back, error, t }} />;
  const again = () => refresh((n) => n + 1),
    count = a.kind === "COUNT",
    amount = Math.abs(a.amountPaise ?? 0),
    buttons = [
      a.canCorrect && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy}
          onClick={() =>
            send(a.count.id + "/submit", "POST", { reasons }, again)
          }
        >
          {t("Send again")}
        </button>
      ),
      a.count && (
        <button
          key="count"
          type="button"
          onClick={() => go(countsPath, "All", a.count.id, a.project)}
        >
          {a.canCorrect ? t("Correct the count") : a.count.reference}
        </button>
      ),
      a.transfer && (
        <button
          key="transfer"
          type="button"
          onClick={() => go(transfersPath, "All", a.transfer.id, a.project)}
        >
          {a.transfer.reference}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={a.reference}
        parent={title}
        back={back}
        status={t(a.label)}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      {refused}
      <p
        className="panel padBox storesBand"
        data-tone={countTone(a.label) === "Done" ? "Done" : "Waiting"}
      >
        {a.postedOn
          ? t("Stock and cost changed on") + " " + fullDate(a.postedOn)
          : a.waitingWith.length
            ? t("Waiting with") + " " + a.waitingWith.join(", ")
            : t(a.label)}
        {!a.postedOn && (
          <small>{t("The stock changes with the last approval only")}</small>
        )}
      </p>
      <Facts
        t={t}
        rows={[
          ["Store", a.store],
          ["Kind", t(a.kindLabel)],
          ["Counted at", a.count && longDateTime(a.count.countedAt)],
          [
            count ? "Counted by" : "Made by",
            (a.count?.by ?? a.madeBy) +
              (a.count?.blind ? " · " + t("Blind count") : ""),
          ],
          !count && ["Reason", a.reason],
          [
            a.amountPaise < 0 ? "Gain" : "Loss",
            a.amountPaise !== null && cash(amount),
          ],
        ].filter(Boolean)}
      />
      <ul className="panel procCards storesLines">
        {a.lines.map((l) => {
          const unit = t(l.unit);
          return (
            <li key={l.id}>
              <div>
                <b>{l.item}</b>
                {l.within !== null && (
                  <span className={"status " + (l.within ? "Done" : "Late")}>
                    {t(l.within ? "Within allowance" : "Over allowance")}
                  </span>
                )}
              </div>
              <dl className="storesFigures">
                {[
                  l.bookMilli !== null && ["Book", quantity(l.bookMilli, unit)],
                  l.countedMilli !== null && [
                    "Counted",
                    quantity(l.countedMilli, unit),
                  ],
                  [
                    count ? "Difference" : "Quantity",
                    signed(l.differenceMilli, unit) +
                      (l.percent === null
                        ? ""
                        : " (" +
                          (l.percent > 0 ? "+" : l.percent < 0 ? "−" : "") +
                          Math.abs(l.percent).toFixed(2) +
                          " %)"),
                  ],
                  l.allowancePercent !== null && [
                    "Allowance",
                    l.allowancePercent + " %",
                  ],
                  l.valuePaise !== null && [
                    l.valuePaise < 0 ? "Gain" : "Value",
                    cash(Math.abs(l.valuePaise)),
                  ],
                  l.reducedPaise > 0 && [
                    "Reduced before",
                    cash(l.reducedPaise),
                  ],
                  l.reducedPaise > 0 && [
                    "Loss",
                    cash(l.valuePaise - l.reducedPaise),
                  ],
                  l.ratePaise !== null && ["Average rate", cash(l.ratePaise)],
                ]
                  .filter(Boolean)
                  .map(([label, value]) => (
                    <div key={label}>
                      <dt>{t(label)}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
              {a.canCorrect ? (
                <label>
                  {t("Reason")}
                  <select
                    value={reasons[l.countLineId] ?? l.reason}
                    onChange={(e) =>
                      choose({ ...reasons, [l.countLineId]: e.target.value })
                    }
                  >
                    {Object.entries(countReasons).map(([key, label]) => (
                      <option key={key} value={key}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>
                  {[
                    l.reasonLabel && t("Reason") + ": " + t(l.reasonLabel),
                    l.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              )}
              <Shots photos={l.photos} t={t} />
            </li>
          );
        })}
      </ul>
      {hasPath(approvalsPath) && (
        <div className="finButtons procStart">
          <a
            className="procCall"
            href={"/api/v1/inv/adjustments/" + a.id + "/print"}
            download
          >
            {title} {t("PDF")}
          </a>
        </div>
      )}
      <PaperProtocol
        key={version}
        docType={adjustType}
        docId={a.id}
        language={actor.language}
        onChange={again}
      />
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
    </div>
  );
}
