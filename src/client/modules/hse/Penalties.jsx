// Violations and penalties of a month: the figures, each party with its rules and its
// money, every violation with its step and its debit note, who waits for the removal list
// and the penalties of the client. ?id= of an older link opens the violation itself.
import { useEffect, useState } from "react";
import { Ban, Gavel, Handshake, UserX, Users } from "lucide-react";
import { observationsPath } from "../../../shared/hseChecks";
import { clientPenaltiesPath, schedulePath } from "../../../shared/hsePenalties";
import { settingsPath } from "../../../shared/hse";
import { shortMoney } from "../../../shared/words/format";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { rupees, shortDay } from "../site/deskParts";
import { backWords, NoteWord, PenaltiesOff, PenaltyWord, ruleWords, timeWord, workingWords } from "./penaltyParts";
import { indiaDay, Wait } from "./workerParts";
import { hseText } from "./words";
export default function Penalties({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(1023),
    small = usePhone(),
    [month, pick] = useState(""),
    every = !scope || scope === "all",
    { data: d, error } = useServerData(!route.id, "hse/penalties", "", { projectId: every ? "all" : scope, ...(month && { month }) }, "", true),
    open = (x) => go(observationsPath, "All", x.id, x.projectId),
    many = d?.projects.length > 1,
    off = d?.projects.filter((p) => !p.on) ?? [],
    props = { d, many, phone, open, t };
  useEffect(() => {
    if (route.id) go(observationsPath, "All", route.id, scope);
  }, [route.id]);
  return (
    <div className="sitePage hsePenalties">
      <PageHeader
        title={t("Violations and penalties")}
        parent={t("Safety")}
        glyph={<Gavel />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        secondary={
          // On a phone the title needs the room; the schedule has its own place in the menu.
          !small && (
            <button type="button" className="siteView" onClick={() => go(schedulePath, "All", "", scope)}>
              {t("Penalty schedule")}
            </button>
          )
        }
      />
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteScroll hseStack">
          <label className="penaltyMonth">
            <span>{t("Month")}</span>
            <input type="month" value={d.month} onChange={(e) => e.target.value && pick(e.target.value)} />
          </label>
          {off.length === d.projects.length ? (
            <PenaltiesOff t={t} />
          ) : (
            off.length > 0 && (
              <p className="siteCard siteNote" role="status">
                {off.map((p) => p.name).join(", ")}: {t("Penalties are off for this project")}
              </p>
            )
          )}
          {off.some((p) => p.can.settings) && (
            <div className="siteButtons">
              <button type="button" onClick={() => go(settingsPath, "All", "", scope)}>
                {t("Safety options")}
              </button>
            </div>
          )}
          <Figures {...props} language={actor.language} />
          <Parties {...props} />
          <Violations {...props} />
          <Removals {...props} />
          <Client {...props} go={go} />
        </div>
      )}
    </div>
  );
}
function Figures({ d, phone, language, t }) {
  const money = (paise) => (phone ? shortMoney(paise, language) : rupees(paise));
  return (
    <dl className="stats qaCounts hseCounts penaltyCounts" aria-label={t("Violations and penalties")}>
      {[
        ["instances", "Instances", d.instances],
        ["warnings", "Warnings", d.warnings],
        ["proposed", "Proposed", d.proposed],
        ["approved", "Approved", money(d.approvedPaise), rupees(d.approvedPaise)],
        ["recovered", "Recovered on bills", money(d.recoveredPaise), rupees(d.recoveredPaise)],
        ["client", "Client penalties on us", money(d.clientPaise), rupees(d.clientPaise)],
      ].map(([key, label, value, full]) => (
        <div key={key} data-tile={key}>
          <dt>{t(label)}</dt>
          <dd title={full}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
const Rules = ({ p, t }) => (
  <span className="hseChips">
    {p.rules.map((r) => (
      <span key={r.code} className="siteState" data-rule={r.code} title={ruleWords(r, t)}>
        {r.code} × {r.count}
      </span>
    ))}
  </span>
);
function Parties({ d, many, phone, t }) {
  return (
    <section className="siteCard siteTable" data-parties={d.parties.length}>
      <DeskSection title={t("By party")} icon={Users} count={d.parties.length}>
        {!d.parties.length ? (
          <p className="siteNote">{t("No violation in this month")}</p>
        ) : phone ? (
          <ul className="siteRows">
            {d.parties.map((p) => (
              <li key={p.projectId + p.partyId} className="checkItem" data-party={p.party}>
                <div className="hseRow">
                  <span>
                    <b>{p.party}</b>
                    <small>{[many && p.project, `${t("Instances")} ${p.instances}`, `${t("Warnings")} ${p.warnings}`].filter(Boolean).join(" · ")}</small>
                    <Rules p={p} t={t} />
                  </span>
                  <span className="penaltyMoney">
                    <b>{rupees(p.approvedPaise)}</b>
                    <small>{t("Approved")}</small>
                    {p.proposedPaise > 0 && <small>{t("Proposed") + " " + rupees(p.proposedPaise)}</small>}
                    {p.recoveredPaise > 0 && <small>{t("Recovered") + " " + rupees(p.recoveredPaise)}</small>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{t("Party")}</th>
                <th>{t("Rules")}</th>
                <th className="num">{t("Instances")}</th>
                <th className="num">{t("Warnings")}</th>
                <th className="num">{t("Proposed")}</th>
                <th className="num">{t("Approved")}</th>
                <th className="num">{t("Recovered")}</th>
              </tr>
            </thead>
            <tbody>
              {d.parties.map((p) => (
                <tr key={p.projectId + p.partyId} data-party={p.party}>
                  <th scope="row">
                    {p.party}
                    {many && <small>{p.project}</small>}
                  </th>
                  <td>
                    <Rules p={p} t={t} />
                  </td>
                  <td className="num">{p.instances}</td>
                  <td className="num">{p.warnings}</td>
                  <td className="num">{rupees(p.proposedPaise)}</td>
                  <td className="num">{rupees(p.approvedPaise)}</td>
                  <td className="num">{rupees(p.recoveredPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DeskSection>
    </section>
  );
}
// What is asked or agreed, and until then what the schedule gives.
const amountOf = (x) => (x.penaltyState === "APPROVED" ? x.approvedPaise : x.penaltyState === "NONE" ? (x.working?.amountPaise ?? 0) : x.proposedPaise);
function Violations({ d, many, phone, open, t }) {
  return (
    <section className="siteCard siteTable" data-violations={d.rows.length}>
      <DeskSection title={t("Violations")} icon={Ban} count={d.rows.length}>
        {!d.rows.length ? (
          <p className="siteNote">{t("No violation in this month")}</p>
        ) : phone ? (
          <ul className="siteRows">
            {d.rows.map((x) => (
              <li key={x.id}>
                <button type="button" className="workRow sitePick deskRow" data-violation={x.reference} onClick={() => open(x)}>
                  <span>
                    <small>{[x.reference, shortDay(indiaDay(x.seenAt)), x.party, many && x.project].filter(Boolean).join(" · ")}</small>
                    <b>{[x.ruleCode, x.rule && ruleWords({ words: x.rule, te: x.te }, t)].filter(Boolean).join(" · ")}</b>
                    <small>{[timeWord(x.instanceNo, t), x.working && !x.working.warning && workingWords(x.working, t)].filter(Boolean).join(" · ")}</small>
                    <span className="hseChips">
                      <PenaltyWord x={x} t={t} />
                      <NoteWord x={x} t={t} />
                    </span>
                  </span>
                  <b className="penaltyMoney">{rupees(amountOf(x))}</b>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{t("Observation")}</th>
                <th>{t("Party")}</th>
                <th>{t("Rule")}</th>
                <th>{t("Instance")}</th>
                <th className="num">{t("People")}</th>
                <th className="num">{t("Amount")}</th>
                <th>{t("State")}</th>
                <th>{t("Debit note")}</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((x) => (
                <tr key={x.id} data-violation={x.reference}>
                  <th scope="row">
                    <button type="button" className="penaltyLink" onClick={() => open(x)}>
                      {x.reference}
                    </button>
                    <small>{shortDay(indiaDay(x.seenAt))}</small>
                  </th>
                  <td>
                    {x.party}
                    {many && <small>{x.project}</small>}
                  </td>
                  <td>
                    {x.ruleCode}
                    {x.rule && <small>{ruleWords({ words: x.rule, te: x.te }, t)}</small>}
                  </td>
                  <td>{timeWord(x.instanceNo, t)}</td>
                  <td className="num">{x.persons ?? "—"}</td>
                  <td className="num">
                    {rupees(amountOf(x))}
                    {x.working?.count > 1 && <small>{x.working.count + " × " + rupees(x.working.unitPaise)}</small>}
                  </td>
                  <td>
                    <PenaltyWord x={x} t={t} />
                  </td>
                  <td>
                    <NoteWord x={x} t={t} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DeskSection>
    </section>
  );
}
function Removals({ d, many, open, t }) {
  if (!d.removals.length) return null;
  return (
    <section className="siteCard" data-removals={d.removals.length}>
      <DeskSection title={t("Removal list")} icon={UserX} count={d.removals.length}>
        <ul className="siteRows">
          {d.removals.map((x) => (
            <li key={x.id}>
              <button type="button" className="workRow sitePick deskRow" data-removal={x.code} onClick={() => open({ id: x.observationId, projectId: x.projectId })}>
                <span>
                  <b>{[x.code, x.name].filter(Boolean).join(" · ")}</b>
                  <small>{[x.party, many && x.project, `${x.rule} × ${x.times}`].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="siteState" data-tone={x.state === "APPROVED" ? "bad" : undefined}>
                  {x.state === "WAITING" && x.with.length ? `${t("Waiting")}: ${x.with.join(", ")}` : t(x.stateWord)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function Client({ d, many, go, t }) {
  return (
    <section className="siteCard" data-client={d.client.length}>
      <DeskSection title={t("Client penalties")} icon={Handshake} count={d.client.length}>
        {!d.client.length && <p className="siteNote">{t("No penalty of the client in this month")}</p>}
        <ul className="siteRows">
          {d.client.map((x) => (
            <li key={x.id}>
              <button type="button" className="workRow sitePick deskRow" data-csp={x.reference} onClick={() => go(clientPenaltiesPath, "All", x.id, x.projectId)}>
                <span>
                  <small>{[x.reference, shortDay(x.noticeOn), x.firm, many && x.project].filter(Boolean).join(" · ")}</small>
                  <b>{x.words}</b>
                  <small>{[t(x.stateWord), x.party, backWords(x, t)].filter(Boolean).join(" · ")}</small>
                  <span className="hseChips">
                    <NoteWord x={x} t={t} />
                  </span>
                </span>
                <b className="penaltyMoney">{rupees(x.amountPaise)}</b>
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
