// The tracker (ERP-138): everything that waits with the client, with its day, how many days,
// and who follows it up. Nothing is ticked off here: a paper or a receipt moves a step.
import { useState } from "react";
import { BellRing, FilePlus2, IndianRupee, Mail, Percent } from "lucide-react";
import { trackerPath } from "../../../shared/bill";
import { certNewPath, receiptsPath, reminderKinds, trackerChips } from "../../../shared/billCert";
import { shortKinds } from "../../../shared/billCert";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./bookParts";
import { day, DueWord, Letter, ReminderState, Wait } from "./certParts";
import { percent, Register } from "./deductionParts";
import { certText } from "./certWords";
import { Tiles } from "./raParts";
export default function Tracker({ actor, go, route, scope }) {
  const t = certText(actor.language),
    phone = usePhone(),
    project = scope && scope !== "all" ? scope : "",
    chip = Object.hasOwn(trackerChips, route.q ?? "") ? route.q : "ALL",
    [version, bump] = useState(0),
    [letter, open] = useState(""),
    { data: d, error } = useServerData(true, "bill/tracker", "", { projectId: project || "all" }, String(version), true),
    rows = d?.rows.filter((r) => chip === "ALL" || r.chips.includes(chip)) ?? [],
    follow = (r) => r.link && (location.hash = "#" + r.link),
    records = d?.can.record ?? [],
    receives = d?.can.receive ?? [],
    buttons = [
      records.length > 0 && (
        <button key="record" type="button" className="primary" onClick={() => go(certNewPath, "All", "", records.length === 1 ? records[0] : project)}>
          <FilePlus2 size={16} aria-hidden="true" />
          {t("Record certification")}
        </button>
      ),
      receives.length > 0 && (
        <button key="receive" type="button" className={records.length ? "" : "primary"} onClick={() => go(receiptsPath, "All", "", project)}>
          <IndianRupee size={16} aria-hidden="true" />
          {t("Money received")}
        </button>
      ),
    ].filter(Boolean),
    what = (r) => [t(r.title), r.detail].filter(Boolean).join(" · "),
    waits = (r) => (r.dueOn ? day(r.dueOn) : r.waitedDays !== null ? t("Since {n} days").replace("{n}", String(r.waitedDays)) : "—"),
    reason = (r) => r.kind === "SHORT" && t(r.reason.kind ? shortKinds[r.reason.kind] : "Reason not given"),
    word = (r) =>
      r.dueOn ? (
        <DueWord d={r} t={t} />
      ) : (
        <span className="siteState" data-word="WITH_CLIENT">
          {t("No day in the contract")}
        </span>
      );
  return (
    <div className="sitePage bookPage cbPage certPage">
      <PageHeader title={t("Certification and payments")} parent={t("Client billing")} glyph={<BellRing />} t={t} back={() => go("/home", "All", "", scope)} />
      <div className="siteScroll siteList" data-tracker={d?.rows.length ?? ""}>
        <DeskTabs label={t("Filters")}>
          {Object.entries(trackerChips).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={chip === k} data-chip={k} onClick={() => go(trackerPath, "All", "", scope, k === "ALL" ? {} : { q: k })}>
              {t(label)} {d?.count[k] ?? 0}
            </button>
          ))}
        </DeskTabs>
        {!d ? (
          <Wait error={error} t={t} />
        ) : (
          <>
            <section className="siteCard" data-rows={rows.length}>
              {!rows.length ? (
                <p className="siteNote" role="status">
                  {t("Nothing waits with the client here")}
                </p>
              ) : phone ? (
                <ul className="siteRows">
                  {rows.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="workRow sitePick deskRow" data-track={r.reference} data-chosen={r.billId === route.id || undefined} onClick={() => follow(r)}>
                        <span>
                          {!project && <small>{r.projectName}</small>}
                          <b>{r.reference}</b>
                          <b>{[what(r), r.amountPaise && money(r.amountPaise)].filter(Boolean).join(" ")}</b>
                          <small data-tone={reason(r) ? "bad" : undefined}>{reason(r) || [r.withWhom, r.followUp && t("Follow-up") + " " + r.followUp].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className="bookEnd">
                          {word(r)}
                          <small>{waits(r)}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rfiTable cbTable certTable">
                  <table>
                    <thead>
                      <tr>
                        <th>{t("Item")}</th>
                        <th>{t("With")}</th>
                        <th className="bookNumber">{t("Amount")}</th>
                        <th>{t("Due")}</th>
                        <th>{t("Days")}</th>
                        <th>{t("Follow-up")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} data-track={r.reference} data-chosen={r.billId === route.id || undefined}>
                          <th scope="row">
                            <button type="button" className="rfiOpen" onClick={() => follow(r)}>
                              {r.reference}
                            </button>
                            <small>{[!project && r.projectName, what(r)].filter(Boolean).join(" · ")}</small>
                            {reason(r) && <small data-tone="bad">{reason(r)}</small>}
                          </th>
                          <td>{r.withWhom ?? "—"}</td>
                          <td className="bookNumber">{money(r.amountPaise)}</td>
                          <td>{waits(r)}</td>
                          <td>{word(r)}</td>
                          <td>{r.followUp ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            {d.reminders.length > 0 && (
              <section className="siteCard" data-letters={d.reminders.length}>
                <DeskSection title={t("Letters to the client")} icon={Mail} count={d.reminders.length} initial={route.q === "letters" || d.reminders.some((r) => r.state !== "SENT")}>
                  <ul className="siteRows">
                    {d.reminders.map((r) => (
                      <li key={r.id}>
                        <button type="button" className="workRow sitePick deskRow" data-letter-row={r.reference} onClick={() => open(r.id)}>
                          <span>
                            <b>{r.bill}</b>
                            <small>{[t(reminderKinds[r.kind]), money(r.amountPaise), r.level > 0 && t("Written at {n} days").replace("{n}", String(r.level))].filter(Boolean).join(" · ")}</small>
                          </span>
                          <span className="bookEnd">
                            <ReminderState r={r} t={t} />
                            <small>{day(r.sentOn ?? r.writtenOn)}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            )}
            {d.interest.map((x) => (
              <Interest key={x.projectId} x={x} t={t} />
            ))}
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
          </>
        )}
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {letter && <Letter {...{ actor, t }} id={letter} close={() => open("")} changed={() => bump((n) => n + 1)} />}
    </div>
  );
}
// Two statements, never a posting: by the contract, and under the MSMED Act.
const Interest = ({ x, t }) => (
  <section className="siteCard" data-interest={x.projectId}>
    <DeskSection title={t("Interest on late payment")} icon={Percent} summary={x.projectName}>
      <Tiles
        list={[
          x.contract && [t("Rate of the contract"), x.contractBp ? percent(x.contractBp) : t("the rate is not entered")],
          x.msme && [t("Bank rate of the Reserve Bank"), x.bankRateBp ? percent(x.bankRateBp) : t("the rate is not entered")],
        ].filter(Boolean)}
      />
      <Register
        name="interest"
        empty="Nothing is late"
        rows={x.rows}
        keyOf={(r) => r.reference}
        columns={[
          ["Bill", (r) => r.reference],
          ["Not paid yet", (r) => money(r.openPaise), true],
          ["Due", (r) => fullDate(r.dueOn)],
          ["By the contract", (r) => money(r.contractPaise), true],
          ["MSMED Act", (r) => money(r.msmePaise), true],
        ]}
        phoneRow={(r) => (
          <>
            <span>
              <b>{r.reference}</b>
              <small>
                {money(r.openPaise)} · {t("Due")} {fullDate(r.dueOn)}
              </small>
            </span>
            <span className="bookFigure">
              {x.contract && <b>{money(r.contractPaise)}</b>}
              {x.msme && <small>{t("MSMED Act")} {money(r.msmePaise)}</small>}
            </span>
          </>
        )}
        t={t}
      />
      <p className="siteNote">{t("Only a statement. Confirm with the legal adviser before it is claimed.")}</p>
    </DeskSection>
  </section>
);
