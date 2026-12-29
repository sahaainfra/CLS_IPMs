import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileText,
  History,
  ListChecks,
  Plus,
  Ruler,
  Users,
} from "lucide-react";
import {
  certificatePath,
  closurePath as path,
  noDuesPath,
} from "../../../shared/closure";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./OrderList";
import { Row, Step } from "./labourParts";
import {
  ClosingPage,
  Decide,
  Failed,
  Papers,
  Projects,
  State,
  Tabs,
  Top,
  openWords,
  stateText,
  useClosing,
} from "./closingParts";
import { Departments } from "./NoDues";
const startTitle = "Start closing",
  finalTitle = "Final measurement",
  closeTitle = "Close the work order",
  bills = "/ctr/sub-bills";
const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
const root = (id) => "ctr/work-orders/" + id;
// One kind of open thing: what it is, how much, and the page to put it right.
function Item({ r, t, open }) {
  const text = (
    <>
      <span>
        <b>{t(r.label)}</b>
        {r.lines.slice(0, 3).map((l, i) => (
          <small key={i}>{openWords(l, t)}</small>
        ))}
        {r.lines.length > 3 && (
          <small>{t("{n} more", { n: r.lines.length - 3 })}</small>
        )}
        {r.note && <small>{r.note}</small>}
      </span>
      <span className="closingState">
        <State word={r.word} t={t} />
        {r.amountPaise != null && <b>{money(r.amountPaise)}</b>}
      </span>
    </>
  );
  return open && r.open ? (
    <button type="button" className="workRow closingItem" onClick={open}>
      {text}
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  ) : (
    <div className="closingItem">{text}</div>
  );
}
// Before the final measurement the difference is only what is left to do.
const Items = ({ items, t, final = true }) => (
  <div className="closingRows">
    {items.map((i) => (
      <div className="noteRow closingRow" key={i.id}>
        <span>
          <b>{i.description}</b>
          <small>
            {t("Ordered")} {quantity(i.orderedMilli)} {i.unit}
          </small>
          <small>
            {t(final ? "Final" : "Measured")} {quantity(i.finalMilli)} {i.unit}
          </small>
        </span>
        <span className="closingState">
          <State
            word={!final && i.word === "Saving" ? "Balance" : i.word}
            t={t}
          />
          {i.differenceMilli !== 0 && (
            <>
              <b>
                {quantity(Math.abs(i.differenceMilli))} {i.unit}
              </b>
              {i.differencePaise != null && (
                <small>{money(Math.abs(i.differencePaise))}</small>
              )}
            </>
          )}
        </span>
      </div>
    ))}
  </div>
);
function Ask({
  title,
  t,
  busy,
  error,
  close,
  send,
  children,
  label = "",
  required = false,
}) {
  return (
    <Overlay title={title} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          send(String(new FormData(e.currentTarget).get("words") ?? "").trim());
        }}
      >
        {children}
        {label && (
          <label>
            {t(label)}
            <textarea
              name="words"
              rows={3}
              maxLength={500}
              minLength={required ? 10 : undefined}
              required={required}
            />
          </label>
        )}
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(title === finalTitle ? "Mark as final" : title)}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
const stateWord = (d) =>
  d.order.state === "CLOSED"
    ? "Closed"
    : d.state === "SUBMITTED"
      ? "Waiting for approval"
      : d.started
        ? "Closing started"
        : "Live";
function Record({ x, actor, go, hasPath }) {
  const { d, t, dates, refresh, post, busy, failed, fail } = x,
    [tab, pick] = useState("Details"),
    [asking, ask] = useState(""),
    phone = usePhone();
  const closed = d.order.state === "CLOSED",
    to = (page, id = "") => go(page, "All", id, d.projectId),
    base = root(d.order.id),
    done = () => {
      ask("");
      refresh();
    },
    begin = (more = {}) => post(base + "/closure", more, done);
  const undone = d.final.items.some((i) => i.finalMilli <= 0),
    started = !!d.started || !d.enabled;
  const act = (key, label, Icon, run, main = false) => (
    <button
      key={key}
      type="button"
      className={main ? "primary" : undefined}
      disabled={busy}
      onClick={() => {
        fail("");
        run();
      }}
    >
      <Icon size={16} aria-hidden="true" />
      {t(label)}
    </button>
  );
  // The next step comes first. The server decides which steps are open.
  const actions = [
    d.can.close && act("close", closeTitle, Check, () => ask("close"), true),
    d.can.certificate &&
      act("certificate", "Make the certificate", FileText, () =>
        post("ctr/completion-certificates", { workOrderId: d.order.id }, (r) =>
          to(certificatePath, r.id),
        ),
      ),
    started &&
      !closed &&
      !d.bill &&
      (!d.enabled || (d.noDues?.state === "APPROVED" && d.final.done)) &&
      hasPath(bills + "/new") &&
      act("bill", "Make the final bill", Plus, () =>
        to(bills + "/new", d.order.id),
      ),
    started &&
      d.can.final &&
      act("final", "Mark as final", Ruler, () => ask(finalTitle)),
    started &&
      d.can.noDues &&
      act("dues", "Start the no-dues", Users, () =>
        post("ctr/no-dues", { workOrderId: d.order.id }, (r) =>
          to(noDuesPath, r.id),
        ),
      ),
    d.can.start &&
      act(
        "start",
        startTitle,
        ListChecks,
        () => (d.why ? begin() : ask(startTitle)),
        true,
      ),
  ]
    .filter(Boolean)
    .slice(0, 2);
  const list = (
    <button
      type="button"
      className="deskAction"
      onClick={() => pick("Evidence")}
    >
      <ArrowUpRight size={16} aria-hidden="true" />
      {t("Open checklist")}
    </button>
  );
  const f = d.final;
  return (
    <ClosingPage
      title={t("Final bill")}
      t={t}
      d={d}
      error={null}
      back={() => to(path)}
      primary={list}
    >
      <Tabs {...{ t, tab, pick }} label={d.order.reference} />
      {!asking && <Failed t={t} words={failed} />}
      {!d.enabled && (
        <p role="status">
          {t("The closing checklist and no-dues are switched off")}
        </p>
      )}
      {tab === "Details" && (
        <div className="noteColumns">
          <section className="noteCard">
            <Top
              {...{ d, t, go, hasPath }}
              firm={d.order.firm}
              firmId={d.order.firmId}
              small=""
              reference={d.order.reference}
              word={stateWord(d)}
            />
            {d.sentBack && (
              <blockquote className="noteQuote">
                <small>{t("Sent back")}</small>
                {d.sentBack}
              </blockquote>
            )}
            <DeskSection title={t("Review details")} icon={ClipboardCheck}>
              {(d.order.closedOn || d.order.endsOn) && (
                <Row label={t(closed ? "Closed on" : "Ends")}>
                  {dates(closed ? d.order.closedOn : d.order.endsOn)}
                </Row>
              )}
              <Row label={t("No dues")}>
                {d.noDues ? d.noDues.reference : t("Not started")}
              </Row>
              {(!closed || f.sheet || f.certified) && (
                <Row label={t("Final measurement")}>
                  {f.sheet
                    ? f.sheet.reference
                    : t(f.certified ? "Marked as final" : "Not yet")}
                </Row>
              )}
              {(!closed || d.bill) && (
                <Row label={t("Final bill")}>
                  {d.bill
                    ? d.bill.reference + " · " + t(d.bill.word)
                    : t("Not made")}
                </Row>
              )}
              <Row label={t("Retention")}>{money(d.retention.heldPaise)}</Row>
              {d.retention.dueOn && (
                <Row
                  label={t(
                    d.retention.fixed
                      ? "Retention due"
                      : "Retention due if closed today",
                  )}
                >
                  {dates(d.retention.dueOn)}
                </Row>
              )}
              {d.released != null && (
                <Row label={t("Commitment set free")}>{money(d.released)}</Row>
              )}
            </DeskSection>
          </section>
          <section className="noteCard">
            <DeskSection title={t("Follow-up")} icon={ListChecks}>
              <Step
                icon={ListChecks}
                title={t("Open checklist")}
                detail={
                  closed
                    ? d.order.firm +
                      " · " +
                      t("Retention") +
                      " " +
                      money(d.retention.heldPaise)
                    : d.openCount
                      ? t("{n} things are open", { n: d.openCount })
                      : t("Nothing is open")
                }
                open={() => pick("Evidence")}
              />
              {d.noDues && (
                <Step
                  icon={Users}
                  title={t("No dues") + " · " + d.noDues.reference}
                  detail={
                    d.noDues.waitingWith
                      ? t("Waiting with {name}", { name: d.noDues.waitingWith })
                      : t(d.noDues.word)
                  }
                  open={() => to(noDuesPath, d.noDues.id)}
                />
              )}
              {d.bill && hasPath(bills) && (
                <Step
                  icon={FileText}
                  title={t("Final bill") + " · " + d.bill.reference}
                  detail={
                    d.bill.waitingWith
                      ? t("Waiting with {name}", { name: d.bill.waitingWith })
                      : t(d.bill.word) +
                        " · " +
                        (d.bill.carryPaise > 0
                          ? t("The firm still owes {amount}", {
                              amount: money(d.bill.carryPaise),
                            })
                          : money(d.bill.netPaise))
                  }
                  open={() => to(bills, d.bill.id)}
                />
              )}
              {d.certificate && (
                <Step
                  icon={FileText}
                  title={
                    t("Completion certificate") +
                    " · " +
                    d.certificate.reference
                  }
                  detail={t(d.certificate.word)}
                  open={() => to(certificatePath, d.certificate.id)}
                />
              )}
              <Step
                icon={History}
                title={t("Approval history")}
                detail={d.order.reference + " · " + stateText(stateWord(d), t)}
                open={() => pick("Approvals")}
              />
              {d.started && (
                <p className="noteWords">
                  <small>
                    {d.started.by} · {dates(d.started.at)}
                  </small>
                  <br />
                  {t(d.started.why)}
                </p>
              )}
            </DeskSection>
            <Decide {...{ post, pick, t, busy }} protocol={d.protocol} />
            {!phone && actions.length > 0 && (
              <div className="noteActs closingAnswers">{actions}</div>
            )}
          </section>
        </div>
      )}
      {tab === "Evidence" && (
        <div className="noteColumns">
          <section className="noteCard">
            <DeskSection
              title={t("Closing checklist")}
              count={closed ? null : d.openCount}
              icon={ListChecks}
            >
              {d.rows.map((r) => (
                <Item
                  key={r.code}
                  {...{ r, t }}
                  open={hasPath(r.path) ? () => to(r.path) : null}
                />
              ))}
              {!d.rows.length && (
                <p className="noteEmpty">
                  {t(
                    closed
                      ? "The work order is closed"
                      : "The closing checklist and no-dues are switched off",
                  )}
                </p>
              )}
            </DeskSection>
          </section>
          <section className="noteCard">
            <DeskSection
              title={t(finalTitle)}
              icon={Ruler}
              summary={
                f.sheet
                  ? f.sheet.reference
                  : t(f.certified ? "Marked as final" : "Not yet")
              }
            >
              <Items items={f.items} t={t} final={closed || f.done} />
              {f.words && <p className="noteWords">{f.words}</p>}
            </DeskSection>
            <DeskSection
              title={t("No dues")}
              icon={Users}
              summary={d.noDues?.reference ?? t("Not started")}
            >
              {d.noDues ? (
                <Departments rows={d.noDues.rows} {...{ t, dates }} />
              ) : (
                <p className="noteEmpty">{t("Not started")}</p>
              )}
            </DeskSection>
          </section>
        </div>
      )}
      {tab === "Approvals" &&
        (d.protocol ? (
          <ApprovalProtocol
            docType="CTR_WO_CLOSE"
            docId={d.id}
            language={actor.language}
            onChange={refresh}
            summary={d.order.reference + " · " + d.order.firm}
          />
        ) : (
          <p role="status">
            {t(
              closed
                ? "This work order was closed before the ERP"
                : "The closing is not with the managers yet",
            )}
          </p>
        ))}
      {phone && tab === "Details" && actions.length > 0 && (
        <PhoneActionBar t={t}>{actions}</PhoneActionBar>
      )}
      {asking === startTitle && (
        <Ask
          {...{ t, busy }}
          title={startTitle}
          label="Why it closes now"
          required
          error={failed}
          close={() => ask("")}
          send={(reason) => begin({ reason })}
        >
          <p>{t("The work is not complete. Say why it closes now")}</p>
        </Ask>
      )}
      {asking === finalTitle && (
        <Ask
          {...{ t, busy }}
          title={finalTitle}
          label={undone ? "Why some items were not done" : "Remarks"}
          required={undone}
          error={failed}
          close={() => ask("")}
          send={(words) => begin({ final: true, words })}
        >
          <Items items={f.items} t={t} />
        </Ask>
      )}
      {asking === "close" && (
        <Ask
          {...{ t, busy }}
          title={closeTitle}
          error={failed}
          close={() => ask("")}
          send={() => post(base + "/close", {}, done)}
        >
          <Row label={d.order.reference}>{d.order.firm}</Row>
          <p>
            {t(
              "It goes to the managers. After the last approval the open value is set free.",
            )}
          </p>
        </Ask>
      )}
    </ClosingPage>
  );
}
export default function Closing({ actor, scope, route, go, hasPath }) {
  const x = useClosing({
      actor,
      route,
      scope,
      record: (id) => root(id) + "/closure",
      list: "ctr/closures",
    }),
    { d, t, dates, error } = x;
  if (route.id && d)
    return <Record key={d.order.id} {...{ x, actor, go, hasPath }} />;
  return (
    <ClosingPage
      title={t("Final bill")}
      {...{ t, d, error }}
      back={() =>
        route.id
          ? go(path, "All", "", scope)
          : go("/ctr/sub", "All", "", d?.project ?? scope)
      }
    >
      {d && (!scope || scope === "all") && (
        <Projects {...{ d, t }} change={(p) => go(path, "All", "", p)} />
      )}
      {d && (
        <Papers
          {...{ t }}
          empty="No approved work orders here"
          open={(id) => go(path, "All", id, d.project)}
          heads={[
            "Work order",
            "Subcontractor",
            "No dues",
            "Ends",
            "Closed on",
            "State",
          ]}
          rows={(d.rows ?? []).map((r) => ({
            id: r.id,
            word: r.word,
            cells: [
              r.reference,
              r.firm,
              r.noDues
                ? r.noDues + " · " + t(r.noDuesWord)
                : t("No-dues not started"),
              dates(r.endsOn),
              r.closedOn ? dates(r.closedOn) : "",
            ],
          }))}
        />
      )}
    </ClosingPage>
  );
}
