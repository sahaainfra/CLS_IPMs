import { BellRing, ChevronRight, FileText, ListChecks, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  alertReport,
  bcaPath,
  releaseStates,
  releaseType,
} from "../../../../shared/budgetActual";
import { longDateTime } from "../../../../shared/longDate";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { useSend } from "../../proc/parts";
import { Files } from "../books/parts";
import { Loaded, money, percent, RowSheet, State } from "./parts";
// The alerts of the budget lines: which line, the paper after which it came, who
// saw it and what was done. Above the budget the Project Manager gives the reason
// here, and the Project Director decides.
const words = {
    OPEN: ["New", "bad"],
    SEEN: ["Seen", undefined],
    ASKED: ["With the Project Director", "wait"],
    RELEASED: ["Approved above the budget", "good"],
    REVISED: ["A newer budget is in force", "good"],
  },
  tone = { SUBMITTED: "wait", RETURNED: "wait", APPROVED: "good", REJECTED: "bad" };
const lineOf = (r) => r.item ?? r.costCode;
export function Alerts(props) {
  return props.tools.route.id ? (
    <Alert key={props.tools.route.id} {...props} id={props.tools.route.id} />
  ) : (
    <List {...props} />
  );
}
function List({ tools, project, frame }) {
  const { go, scope, lang, t } = tools,
    page = useServerData(true, "fin/budget-alerts", "", { project: project || "all" }, "", true),
    d = page.data;
  return frame(
    d,
    <Loaded of={page} t={t}>
      {() => (
        <>
          <div className="bcaBar">
            <span className="accNote">
              {say(lang, "The Project Manager hears at {levels} of a line", {
                levels: [...d.levels].reverse().map(percent).join(", "),
              })}
            </span>
            <Files
              path="fin/budget-alerts"
              name={alertReport + "-" + d.project}
              query={{ project: d.project }}
              {...{ lang, t }}
            />
          </div>
          {!d.on && (
            <p className="accNote">
              {t("The alerts are switched off in the Accounts settings")}
            </p>
          )}
          <section className="accCard">
            <DeskSection title={t("Budget alerts")} icon={BellRing} count={d.rows.length}>
              {d.rows.length ? (
                <ul className="accRows">
                  {d.rows.map((r) => (
                    <li key={r.id} data-alert={r.wbs + "@" + r.levelBp}>
                      <button
                        type="button"
                        className="workRow accPick"
                        onClick={() =>
                          go(bcaPath, "All", r.id, scope, { q: "alerts" })
                        }
                      >
                        <span>
                          <span className="bcaLine">
                            <b>
                              {say(lang, "{line} at {level}", {
                                line: lineOf(r),
                                level: percent(r.usedBp),
                              })}
                            </b>
                            <State tone={words[r.done][1]}>{t(words[r.done][0])}</State>
                          </span>
                          <small>
                            {[r.wbs, r.costCode].join(" · ")} ·{" "}
                            {say(lang, "after {name}", { name: r.cause })}
                          </small>
                          <small>
                            {money(r.usedPaise)} / {money(r.budgetPaise)}
                          </small>
                          <small>
                            {[
                              longDateTime(r.at),
                              r.seenBy &&
                                say(lang, "Seen by {name}", { name: r.seenBy }),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="accNote">{t("No budget line has reached a level")}</p>
              )}
            </DeskSection>
          </section>
        </>
      )}
    </Loaded>,
  );
}
function Alert({ tools, id, frame }) {
  const { lang, t } = tools,
    phone = usePhone(),
    page = useServerData(true, "fin/budget-alerts/" + encodeURIComponent(id), "", {}, "", true),
    [changed, set] = useState(null),
    [sheet, open] = useState(null),
    { busy, send, error } = useSend("fin/budget-alerts/", t),
    r = changed ?? page.data;
  if (!r) return frame(null, <Loaded of={page} t={t} children={() => null} />);
  const back = r.releases.find((x) => x.state === "RETURNED"),
    done = (data) => {
      set(data);
      open(null);
    },
    actions = [
      <button key="line" type="button" onClick={() => open("line")}>
        {t("Open budget line")}
      </button>,
      ...(r.can.ask || back?.mine
        ? [
            <button
              key="ask"
              type="button"
              className="primary"
              onClick={() => open("ask")}
            >
              {say(lang, "Ask {name}", { name: r.director ?? t("Project Director") })}
            </button>,
          ]
        : r.can.see
          ? [
              <button
                key="seen"
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => send(r.id + "/seen", "POST", {}, done)}
              >
                {t("I have seen it")}
              </button>,
            ]
          : []),
    ];
  return frame(
    null,
    <div className="bcaAlert" data-alert={r.id}>
      <p className="accNote">
        {r.project} · {longDateTime(r.at)}
      </p>
      <h2>
        {say(lang, "{line} at {level}", { line: lineOf(r), level: percent(r.usedBp) })}
      </h2>
      <p className="bcaStop" data-over={r.usedBp >= 10000 || undefined}>
        <TriangleAlert size={18} aria-hidden="true" />
        <span>
          {say(
            lang,
            "{wbs}: committed and actual {used} of the Rev {n} budget {budget}",
            {
              wbs: r.wbs,
              used: money(r.usedPaise),
              n: r.budget.revision,
              budget: money(r.budgetPaise),
            },
          )}
        </span>
      </p>
      <section className="accCard">
        <dl className="bcaFacts">
          {[
            ["Budget in force", r.budget.reference + " Rev " + r.budget.revision + " · " + money(r.budgetPaise)],
            ["Committed open", money(r.committedPaise)],
            ["Actual", money(r.actualPaise)],
            r.overPaise > 0 && ["Over the budget by", money(r.overPaise)],
            ["After", r.cause],
            ["Told to", r.toldTo ?? "—"],
            ["Seen by", r.seenBy ? r.seenBy + ", " + longDateTime(r.seenAt) : "—"],
            r.waiting && [
              say(lang, "Rev {n} of the budget", { n: r.waiting.revision }),
              say(lang, "waiting with {name}", {
                name: r.waiting.names.join(", ") || "—",
              }),
            ],
          ]
            .filter(Boolean)
            .map(([label, value]) => (
              <div key={label} data-fact={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      </section>
      <section className="accCard">
        <DeskSection title={t("What happens now")} icon={ListChecks}>
          <p className="accNote" data-next="true">
            {next(r, lang, t)}
          </p>
        </DeskSection>
      </section>
      {error}
      {r.releases.map((x) => (
        <section key={x.id} className="accCard" data-release={x.number}>
          <DeskSection title={x.number} icon={FileText} summary={t(releaseStates[x.state])}>
            <dl className="bcaFacts">
              <div>
                <dt>{t("Above the budget")}</dt>
                <dd>{money(x.amountPaise)}</dd>
              </div>
              <div>
                <dt>{t("Reason")}</dt>
                <dd>{x.reason}</dd>
              </div>
              <div>
                <dt>{t("Asked by")}</dt>
                <dd>{x.askedBy + ", " + longDateTime(x.askedOn)}</dd>
              </div>
              <div>
                <dt>{t("Status")}</dt>
                <dd>
                  <State tone={tone[x.state]}>{t(releaseStates[x.state])}</State>
                </dd>
              </div>
            </dl>
            <ApprovalProtocol
              docType={releaseType}
              docId={x.id}
              language={lang}
              onChange={() => send(r.id, "GET", undefined, set)}
            />
          </DeskSection>
        </section>
      ))}
      {!phone && <div className="bcaMore">{actions}</div>}
      {phone && <PhoneActionBar t={t}>{actions}</PhoneActionBar>}
      {sheet === "line" && (
        <RowSheet
          title={r.wbs + " · " + lineOf(r)}
          query={{
            project: r.project,
            costCode: r.costCode,
            wbs: r.wbs,
            ...(r.item && { item: r.item }),
          }}
          close={() => open(null)}
          tools={tools}
        />
      )}
      {sheet === "ask" && (
        <Overlay
          title={say(lang, "Ask {name}", { name: r.director ?? t("Project Director") })}
          close={() => open(null)}
          t={t}
        >
          <form
            className="accForm"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget));
              send(
                r.id + "/release",
                "POST",
                {
                  amountPaise: Math.round(Number(f.amount) * 100),
                  quantityMilli: Math.round(Number(f.quantity || 0) * 1000),
                  reason: f.reason,
                },
                done,
              );
            }}
          >
            <p>
              {t("The approval opens this line for this much more. The budget itself stays as it is.")}
            </p>
            <div className="bcaPair">
              <label>
                {t("Amount above the budget (₹)")}
                <input
                  name="amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={back ? back.amountPaise / 100 : ""}
                />
              </label>
              <label>
                {t("Quantity above the budget")}
                <input
                  name="quantity"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.001"
                  defaultValue={back ? back.quantityMilli / 1000 : ""}
                />
              </label>
            </div>
            <label>
              {t("Reason")}
              <textarea
                name="reason"
                rows={4}
                required
                minLength={10}
                maxLength={500}
                defaultValue={back?.reason ?? ""}
              />
            </label>
            {error}
            <button type="submit" className="primary" disabled={busy}>
              {t("Send for approval")}
            </button>
          </form>
        </Overlay>
      )}
    </div>,
  );
}
function next(r, lang, t) {
  if (!r.inForce) return t("A newer budget is in force for this line");
  const last = r.releases.at(-1);
  if (last?.state === "SUBMITTED")
    return say(lang, "{number} waits with {name}", {
      number: last.number,
      name: last.waitingWith.join(", ") || "—",
    });
  if (last?.state === "APPROVED")
    return say(lang, "The line is open for {amount} more, by {number}", {
      amount: money(last.amountPaise),
      number: last.number,
    });
  return r.usedBp >= 10000
    ? say(
        lang,
        "The next order on this line needs the reason of {pm} and the approval of {pd}, or a budget revision.",
        { pm: r.toldTo ?? t("Project Manager"), pd: r.director ?? t("Project Director") },
      )
    : t("Orders go on. Above the budget the next one needs an approval.");
}
