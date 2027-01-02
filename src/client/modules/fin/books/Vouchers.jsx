import {
  ClipboardCheck,
  FilePen,
  Paperclip,
  Plus,
  Scale,
  ScrollText,
} from "lucide-react";
import { useState } from "react";
import {
  manualReasons,
  voucherEntity,
  voucherStates,
  voucherTabs,
  vouchersPath,
  voucherType,
} from "../../../../shared/finBooks";
import { postingsPath } from "../../../../shared/finPostings";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../../platform/workdesk/RecordFiles";
import { useSend } from "../../proc/parts";
import { Journal } from "../Postings";
import { fullDate } from "../words";
import { bookText, Files, Link, Loaded, State } from "./parts";
import { VoucherForm } from "./VoucherForm";
// The manual vouchers of a month, what was entered by reason and person, one
// voucher with its lines, its paper and its approval, and its form.
export const stateTones = {
  APPROVED: "good",
  RETURNED: "bad",
  REJECTED: "bad",
  SUBMITTED: undefined,
  DRAFT: "off",
  WITHDRAWN: "off",
};
export default function Vouchers({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = bookText(lang),
    tools = { actor, lang, t, go, scope, hasPath },
    close = (id = "", q = {}) => go(vouchersPath, "All", id, scope, q, true);
  // On a phone a voucher is read, sent and approved. It is entered at a desk.
  if (route.id === "new" || (route.id && ["edit", "copy"].includes(route.q)))
    return (
      <VoucherForm
        key={route.id + route.q}
        {...tools}
        id={route.id === "new" ? null : route.id}
        copy={route.q === "copy"}
        close={close}
      />
    );
  if (route.id)
    return <Voucher key={route.id} {...tools} id={route.id} back={close} />;
  return <List {...tools} q={route.q === "reasons" ? "reasons" : ""} />;
}
function List({ lang, t, go, scope, q }) {
  const phone = usePhone(699),
    [month, choose] = useState(""),
    query = { projectId: scope || "all", ...(month && { month }) },
    answer = useServerData(true, "fin/vouchers", "", query, "", true),
    d = answer.data;
  return (
    <div className="accPage bookPage">
      <PageHeader
        title={t("Manual vouchers")}
        parent={t("Accounts")}
        t={t}
        glyph={<FilePen />}
        back={() => go("/home", "All", "", scope)}
        primary={
          d?.canCreate && !phone ? (
            <button
              type="button"
              className="primary"
              onClick={() => go(vouchersPath, "All", "new", scope)}
            >
              <Plus size={16} aria-hidden="true" />
              {t("Enter a voucher")}
            </button>
          ) : null
        }
      />
      <DeskTabs label={t("Manual vouchers")}>
        {voucherTabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={q === key}
            onClick={() =>
              go(vouchersPath, "All", "", scope, key ? { q: key } : {})
            }
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <section className="accCard">
        <div className="bookBar">
          <label>
            {t("Month")}
            <input
              type="month"
              required
              value={month || d?.month || ""}
              onChange={(e) => e.target.value && choose(e.target.value)}
            />
          </label>
          {d && (
            <Files
              path="fin/vouchers"
              name={"manual-vouchers-" + d.month}
              query={{ ...query, month: d.month }}
              {...{ lang, t }}
            />
          )}
        </div>
      </section>
      <Loaded of={answer} t={t}>
        {(x) =>
          q ? (
            <section className="accCard">
              <DeskSection
                title={t("In the books")}
                icon={Scale}
                count={x.reasons.length}
              >
                {!x.reasons.length ? (
                  <p className="accNote bookEmpty">
                    {t("No manual voucher in this month")}
                  </p>
                ) : (
                  <ul className="accLevels">
                    {x.reasons.map((r) => (
                      <li key={r.reason + r.maker} data-reason={r.reason}>
                        <span>
                          <b>{t(manualReasons[r.reason])}</b>
                          <small>
                            {r.maker} ·{" "}
                            {say(lang, "Vouchers: {n}", { n: r.count })}
                          </small>
                        </span>
                        <b className="postMoney">{cash(r.paise)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </DeskSection>
            </section>
          ) : (
            <section className="accCard">
              <DeskSection
                title={t("Vouchers")}
                icon={ScrollText}
                count={x.rows.length}
              >
                {!x.rows.length ? (
                  <p className="accNote bookEmpty">
                    {t("No manual voucher in this month")}
                  </p>
                ) : (
                  <ul className="accLevels bookVouchers">
                    {x.rows.map((v) => (
                      <li key={v.id} data-voucher={v.number}>
                        <span>
                          <Link
                            onClick={() => go(vouchersPath, "All", v.id, scope)}
                          >
                            {v.journal?.number ?? v.number}
                          </Link>
                          <span>{v.narration}</span>
                          <small>
                            {[
                              t(manualReasons[v.reason]),
                              v.maker,
                              fullDate(v.day),
                              v.project ?? t("Head office"),
                            ].join(" · ")}
                          </small>
                        </span>
                        <b className="postMoney">{cash(v.totalPaise)}</b>
                        <State tone={stateTones[v.state]}>
                          {t(voucherStates[v.state])}
                        </State>
                      </li>
                    ))}
                  </ul>
                )}
              </DeskSection>
            </section>
          )
        }
      </Loaded>
    </div>
  );
}
function Voucher({ actor, id, back, go, scope, hasPath, lang, t }) {
  const phone = usePhone(699),
    [version, refresh] = useState(0),
    [journal, open] = useState(null),
    reload = () => refresh((n) => n + 1),
    { busy, send, error: wrong } = useSend("fin/vouchers/", t),
    { data: v, error } = useServerData(
      true,
      "fin/vouchers/" + id,
      "",
      undefined,
      String(version),
      true,
    );
  const edit = (q) => () => go(vouchersPath, "All", id, scope, { q }),
    buttons = v
      ? [
          // One that was sent back goes again from its approval or its form.
          v.can.submit && !v.sent && (
            <button
              key="send"
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => send(v.id + "/submit", "POST", {}, reload)}
            >
              {t("Send for approval")}
            </button>
          ),
          v.can.edit && !phone && (
            <button key="edit" type="button" onClick={edit("edit")}>
              {t("Edit")}
            </button>
          ),
          v.can.drop && (
            <button
              key="drop"
              type="button"
              disabled={busy}
              onClick={() => send(v.id + "/drop", "POST", {}, reload)}
            >
              {t("Drop the draft")}
            </button>
          ),
          !v.can.edit && v.can.copy && !phone && (
            <button key="copy" type="button" onClick={edit("copy")}>
              {t("New one like this")}
            </button>
          ),
        ].filter(Boolean)
      : [],
    number = (x) =>
      hasPath(postingsPath) ? (
        <Link onClick={() => open(x.id)}>{x.number}</Link>
      ) : (
        x.number
      );
  return (
    <div className="accPage bookPage" data-voucher={v?.number}>
      <PageHeader
        title={v ? (v.journal?.number ?? v.number) : t("Manual voucher")}
        parent={t("Manual vouchers")}
        t={t}
        glyph={<FilePen />}
        back={() => back()}
        primary={phone ? null : buttons.find((x) => x.props.className) || null}
        secondary={
          phone ? null : <>{buttons.filter((x) => !x.props.className)}</>
        }
      />
      <Loaded of={{ data: v, error }} t={t}>
        {(x) => (
          <>
            <section className="accCard bookHead">
              <span>
                <small>
                  {[
                    t("Manual voucher"),
                    x.project ?? t("Head office"),
                    x.maker,
                  ].join(" · ")}
                </small>
                <b>{x.narration}</b>
                <small>
                  {[
                    t(manualReasons[x.reason]) +
                      (x.reasonWords ? ": " + x.reasonWords : ""),
                    fullDate(x.day),
                    x.journal && x.number,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <State tone={stateTones[x.state]}>
                {t(voucherStates[x.state])}
              </State>
            </section>
            {wrong}
            <div className="bookTwo">
              <section className="accCard">
                <DeskSection
                  title={t("Lines")}
                  icon={ScrollText}
                  count={x.lines.length}
                >
                  <Lines {...{ x, t }} />
                </DeskSection>
              </section>
              <div className="bookStack">
                <section className="accCard">
                  <DeskSection
                    title={t("Attachment")}
                    icon={Paperclip}
                    count={x.files}
                  >
                    <RecordFiles
                      actor={actor}
                      projectId={x.filedUnder}
                      entityType={voucherEntity}
                      entityId={x.id}
                      language={lang}
                      canAttach={x.can.submit}
                      addLabel={t("Add the photo or PDF")}
                      key={"files" + version}
                    />
                    {x.can.submit && x.needsPaper && !x.files && (
                      <p className="accNote">
                        {say(lang, "Above {amount} a voucher needs its paper", {
                          amount: cash(x.paperFromPaise),
                        })}
                      </p>
                    )}
                  </DeskSection>
                </section>
                {(x.journal || x.corrects || x.reverseOn || x.party) && (
                  <section className="accCard">
                    <ul className="accLevels">
                      {[
                        x.journal && ["In the books", number(x.journal)],
                        x.corrects && ["Corrects", number(x.corrects)],
                        x.party && [
                          "Party of the line",
                          x.party.name + " · " + x.party.code,
                        ],
                        x.reversedBy
                          ? ["Taken back", number(x.reversedBy)]
                          : x.reverseOn && [
                              "Taken back on",
                              fullDate(x.reverseOn),
                            ],
                      ]
                        .filter(Boolean)
                        .map(([label, value]) => (
                          <li key={label} data-fact={label}>
                            <span>{t(label)}</span>
                            <span>{value}</span>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}
                {x.sent && (
                  <section className="accCard">
                    <DeskSection title={t("Approval")} icon={ClipboardCheck}>
                      <ApprovalProtocol
                        key={"approval" + version}
                        docType={voucherType}
                        docId={x.id}
                        language={lang}
                        onChange={reload}
                      />
                    </DeskSection>
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </Loaded>
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t} note={v.number + " · " + cash(v.totalPaise)}>
          {buttons}
        </PhoneActionBar>
      )}
      {journal && (
        <Journal
          key={journal}
          id={journal}
          close={() => open(null)}
          read={open}
          {...{ lang, t }}
        />
      )}
    </div>
  );
}
function Lines({ x, t }) {
  const sum = (k) => x.lines.reduce((n, l) => n + l[k], 0),
    difference = sum("debitPaise") - sum("creditPaise");
  return (
    <>
      <div className="accTable bookTable">
        <table>
          <thead>
            <tr>
              <th>{t("Account")}</th>
              <th className="num">{t("Dr")}</th>
              <th className="num">{t("Cr")}</th>
            </tr>
          </thead>
          <tbody>
            {x.lines.map((l, i) => (
              <tr key={i} data-account={l.account}>
                <th scope="row">
                  {l.account} {t(l.accountName)}
                  <small>
                    {[l.project, l.wbs, l.costCode, l.costCentre, l.department]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </th>
                {["debitPaise", "creditPaise"].map((k, n) => (
                  <td
                    key={k}
                    className="num"
                    data-name={t(n ? "Cr" : "Dr")}
                    data-none={!l[k] || undefined}
                  >
                    {l[k] ? cash(l[k]) : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Balance paise={difference} t={t} />
    </>
  );
}
export const Balance = ({ paise, t }) => (
  <p
    className="bookBalance"
    role="status"
    data-tone={paise === 0 ? "good" : "bad"}
  >
    {paise === 0
      ? t("Balanced")
      : t("Difference") + " " + cash(Math.abs(paise))}
  </p>
);
