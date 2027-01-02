// One daily labour: who worked, against what is needed, the split by work, the
// punches of the day beside it, and its approval.
import { useState } from "react";
import {
  Building2,
  ClipboardCheck,
  HardHat,
  Pencil,
  ScanLine,
  Undo2,
  Users,
  Wrench,
} from "lucide-react";
import { labourCategories, labourType } from "../../../shared/site";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useSend } from "../proc/parts";
import { ItemWait } from "./DeskItem";
import { amount, Facts, rupees, SiteQueue } from "./deskParts";
import { byKey, LabourState, ShortWord } from "./labourParts";
import { SiteProtocol } from "./SiteProtocol";
const sum = (rows) => rows.reduce((n, l) => n + (l.amount_paise ?? 0), 0);
// One gang: its trade, what stands beside it, its people and its money.
function Gang({ l, t, money }) {
  return (
    <li data-gang={l.trade}>
      <span>
        <b>{l.trade}</b>
        <small>
          {[
            l.contractor,
            l.skill && t(l.skill),
            l.foreman_name,
            l.needed !== null && t("needed") + " " + l.needed,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
        {l.man_days_milli !== l.headcount * 1000 && (
          <small>
            {t("Man-days")} {amount(l.man_days_milli)}
          </small>
        )}
        {l.ot_hours_milli > 0 && (
          <small>
            {t("Overtime hours")} {amount(l.ot_hours_milli)}
            {money && l.ot_paise > 0 && " · " + rupees(l.ot_paise)}
          </small>
        )}
        {l.otUnpriced && (
          <small className="siteGap">
            {t("No approved overtime rate. The overtime is not in the cost.")}
          </small>
        )}
        {l.rate_note && (
          <small>
            {t("Agreed rate")} · {l.rate_note}
          </small>
        )}
        <ShortWord row={l} t={t} />
      </span>
      <span className="labourEnd">
        <b>{l.headcount}</b>
        {money && l.rate_paise != null && <small>{rupees(l.rate_paise)}</small>}
      </span>
    </li>
  );
}
function Gangs({ title, icon, rows, t, money }) {
  if (!rows.length) return null;
  return (
    <section className="siteCard">
      <DeskSection
        title={title}
        icon={icon}
        count={rows.reduce((n, l) => n + l.headcount, 0)}
        summary={money ? rupees(sum(rows)) : null}
      >
        <ul className="siteChanges">
          {rows.map((l) => (
            <Gang key={l.id} {...{ l, t, money }} />
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
export function LabourPaper({ id, actor, t, open, back }) {
  const [version, bump] = useState(0),
    [asking, ask] = useState(false),
    phone = usePhone(699),
    { busy, send, error: refused } = useSend("site/labour/", t),
    { data: d, error } = useServerData(
      true,
      "site/labour/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    refresh = () => bump((n) => n + 1),
    of = (kind) => d.lines.filter((l) => l.category === kind),
    money = d?.seesMoney,
    actions =
      d &&
      [
        d.canSend && (
          <button
            key="send"
            type="button"
            className="primary"
            disabled={busy || !d.lines.length}
            onClick={() => send(id + "/send", "POST", {}, refresh)}
          >
            {t("Send for check")}
          </button>
        ),
        d.canEdit && (
          <button
            key="edit"
            type="button"
            onClick={() => open(id, d.project_id, { q: "edit" })}
          >
            <Pencil size={15} aria-hidden="true" />
            {t("Change")}
          </button>
        ),
        d.canCorrect && (
          <button key="correct" type="button" onClick={() => ask(true)}>
            <Undo2 size={15} aria-hidden="true" />
            {t("Correct in a new entry")}
          </button>
        ),
      ].filter(Boolean),
    link = (r) => (
      <button type="button" onClick={() => open(r.id, d.project_id)}>
        {r.reference}
      </button>
    );
  return (
    <div className="sitePage">
      <PageHeader
        title={d?.reference ?? t("Daily labour")}
        parent={t("Daily labour")}
        glyph={<HardHat />}
        t={t}
        back={back}
      />
      <SiteQueue actor={actor} project={d?.project_id} />
      {!d ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteSplit siteLabourSplit siteScroll">
            <div className="siteList">
              <section className="siteCard labourHead" data-paper={d.reference}>
                <div className="siteHead">
                  <h3>
                    {fullDate(d.day)}
                    <small>
                      {[d.project_id, d.site, d.maker].filter(Boolean).join(" · ")}
                    </small>
                  </h3>
                  <LabourState row={d} t={t} />
                </div>
                {d.sent_back && (
                  <p className="siteWarn" role="note">
                    {t("Sent back")} · {d.sent_back}
                  </p>
                )}
                {d.corrects && (
                  <p className="siteNote">
                    {t("Corrects")} {link(d.corrects)} · {d.correct_reason}
                  </p>
                )}
                {d.correctedBy && (
                  <p className="siteNote">
                    {t("Corrected by")} {link(d.correctedBy)}
                  </p>
                )}
                <Facts
                  rows={[
                    [
                      t("Our labour cost"),
                      money ? rupees(d.amount_paise) : null,
                    ],
                    [
                      t("Entered"),
                      d.entered_offline ? t("Without signal") : null,
                    ],
                  ]}
                />
                {refused}
                {!phone && actions.length > 0 && (
                  <div className="siteButtons">{actions}</div>
                )}
              </section>
              <section className="siteCard">
                <DeskSection
                  title={t(labourCategories.STAFF)}
                  icon={Users}
                  count={d.staff}
                >
                  <p className="siteNote">
                    {t("From the punches of the day")}
                  </p>
                </DeskSection>
              </section>
              <Gangs
                title={t(labourCategories.OWN_GANG)}
                icon={HardHat}
                rows={of("OWN_GANG")}
                {...{ t, money }}
              />
              <Gangs
                title={t(labourCategories.HIRED)}
                icon={Wrench}
                rows={of("HIRED")}
                {...{ t, money }}
              />
              {of("SUBCONTRACTOR").length > 0 && (
                <section className="siteCard">
                  <DeskSection
                    title={t("Subcontractors")}
                    icon={Building2}
                    count={d.gangs}
                  >
                    <ul className="siteChanges">
                      {byKey(
                        of("SUBCONTRACTOR"),
                        (l) => l.work_order_id,
                      ).map(([order, rows]) => (
                        <li key={order} data-firm={rows[0].order}>
                          <span>
                            <b>
                              {rows[0].firm} · {rows[0].order}
                            </b>
                            <ul className="siteNeeds">
                              {rows.map((l) => (
                                <li key={l.id} data-gang={l.trade}>
                                  <span>
                                    {l.trade} <ShortWord row={l} t={t} />
                                  </span>
                                  <b>
                                    {l.headcount}
                                    {l.needed !== null && " / " + l.needed}
                                  </b>
                                </li>
                              ))}
                            </ul>
                          </span>
                        </li>
                      ))}
                    </ul>
                    {d.committed > 0 && (
                      <p className="labourTotal" data-total="gangs">
                        <span>{t("All together")}</span>
                        <b>
                          {d.gangs} / {d.committed}
                        </b>
                        <ShortWord row={d} t={t} />
                      </p>
                    )}
                  </DeskSection>
                </section>
              )}
              {d.works.length > 0 && (
                <section className="siteCard">
                  <DeskSection
                    title={t("Split by activity")}
                    icon={ClipboardCheck}
                  >
                    <Works rows={d.works} t={t} />
                  </DeskSection>
                </section>
              )}
            </div>
            <div className="siteList">
              {d.attendance.length > 0 && (
                <section className="siteCard">
                  <DeskSection
                    title={t("Beside the attendance")}
                    icon={ScanLine}
                  >
                    <Attendance rows={d.attendance} t={t} />
                  </DeskSection>
                </section>
              )}
              <SiteProtocol
                {...{ actor }}
                docType={labourType}
                docId={d.id}
                projectId={d.project_id}
                onChange={refresh}
              />
            </div>
          </div>
          {phone && <PhoneActionBar t={t}>{actions}</PhoneActionBar>}
          {asking && (
            <Overlay
              title={t("Correct in a new entry")}
              close={() => ask(false)}
              t={t}
            >
              <form
                className="siteForm"
                onSubmit={(e) => {
                  e.preventDefault();
                  send(
                    id + "/correct",
                    "POST",
                    {
                      reason: String(
                        new FormData(e.currentTarget).get("reason"),
                      ),
                    },
                    (r) => {
                      ask(false);
                      open(r.id, r.project_id, { q: "edit" });
                    },
                  );
                }}
              >
                <p>
                  {t(
                    "An approved entry does not change. The new entry takes its place and its cost when it is approved.",
                  )}
                </p>
                <label>
                  {t("Reason")}
                  <textarea name="reason" required maxLength={300} rows={3} />
                </label>
                {refused}
                <div className="siteActs">
                  <button type="button" onClick={() => ask(false)}>
                    {t("Close")}
                  </button>
                  <button className="primary" disabled={busy}>
                    {t("Make the correction")}
                  </button>
                </div>
              </form>
            </Overlay>
          )}
        </>
      )}
    </div>
  );
}
// The man-days by work, with the people that the plan needs for it.
export function Works({ rows, t, total = null }) {
  const all = rows.reduce((n, w) => n + w.manDaysMilli, 0);
  return (
    <>
      <ul className="siteChanges">
        {rows.map((w) => (
          <li key={w.key} data-work={w.title}>
            <span>
              {w.title}
              <small>
                {[
                  w.reference,
                  w.wbsCode,
                  w.needed != null && t("needed") + " " + w.needed,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <ShortWord row={w} t={t} />
              {w.heldMilli > 0 && (
                <small className="siteGap" data-held={w.heldMilli}>
                  {t("Held for a permit")}: {amount(w.heldMilli)} {t("man-days")}
                </small>
              )}
            </span>
            <b>{amount(w.manDaysMilli)}</b>
          </li>
        ))}
      </ul>
      <p className="labourTotal" data-total="split">
        <span>{t("Man-days")}</span>
        <b>
          {amount(all)}
          {total !== null &&
            total !== all &&
            " / " + amount(total)}
        </b>
        {total !== null && (
          <span
            className="siteState"
            data-tone={total === all ? "good" : "bad"}
          >
            {t(total === all ? "Adds up" : "Does not add up")}
          </span>
        )}
      </p>
    </>
  );
}
function Attendance({ rows, t }) {
  return (
    <table className="siteSums labourTable">
      <thead>
        <tr>
          <th>{t("Who")}</th>
          <th className="num">{t("Entered")}</th>
          <th className="num">{t("Punched")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name ?? r.label} data-punch={r.name ?? r.label}>
            <th scope="row">
              {r.name ?? t(r.label)}
              {r.punched !== null && r.punched !== r.entered && (
                <small className="siteGap">{t("Not the same")}</small>
              )}
            </th>
            <td className="num">{r.entered}</td>
            <td className="num">{r.punched ?? t("No punch")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
