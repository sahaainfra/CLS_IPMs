// The hirer and the cost of shuttering: the bills beside our own figures, the
// pieces that came and went back, and what our own pieces cost for one use.
import { useState } from "react";
import { Boxes, CalendarClock, Camera, FileText, IndianRupee, ListChecks, Pencil, Plus, ReceiptIndianRupee, Ruler } from "lucide-react";
import {
  billKinds,
  billStates,
  count,
  hirePath,
  homePath,
  monthName,
  movesPath,
  registerPath,
} from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useServerData } from "../../platform/shell/useNavigation";
import { useSend } from "../proc/parts";
import { HireForm } from "./HireForm";
import { Facts, Find, Line, List, Page, Pick, State, Tabs, Turn, pieces, square, useReport } from "./parts";
import { shutText } from "./words";
import "./hire.css";
const tabs = { bills: "Hire bills", returns: "What went back", costs: "Cost of our own" };
const tone = { APPROVED: "good" };
export default function Hire(props) {
  const { route, actor } = props,
    t = shutText(actor.language);
  if (route.id) return <Bill key={route.id} {...props} t={t} />;
  // "new~2026-11~<hirer>" is the bill that the list says is due.
  if (route.q?.startsWith("new")) return <HireForm key={route.q} {...props} t={t} />;
  const tab = Object.hasOwn(tabs, route.tab) ? route.tab : "bills",
    View = { bills: Bills, returns: Returns, costs: Costs }[tab];
  return (
    <View
      {...props}
      t={t}
      bar={
        <Tabs
          list={tabs}
          at={tab}
          label="Show"
          t={t}
          pick={(k) => props.go(hirePath, "All", "", props.scope, { tab: k })}
        />
      }
    />
  );
}
const frame = (t, go, scope) => ({
  title: t("Shuttering hire and cost"),
  parent: t("Shuttering"),
  glyph: <ReceiptIndianRupee />,
  back: () => go(homePath, "All", "", scope),
});
const Off = ({ t }) => (
  <p className="enggNote" role="status">
    {t("This part is switched off for this project")}
  </p>
);
const money = (v) => (v === undefined ? "—" : cash(v));
// ---------- the bills ----------
function Bills({ actor, go, scope, t, bar }) {
  const phone = usePhone(),
    [kind, pick] = useState(""),
    [state, choose] = useState(""),
    [q, find] = useState(""),
    [page, turn] = useState(1),
    query = { projectId: scope || "all", kind, state, q },
    { data, error } = useServerData(true, "shut/hire-bills", "", { ...query, page: String(page) }, "", true),
    report = useReport("hire-bills", query, t, actor.language),
    first = (set) => (v) => {
      set(v);
      turn(1);
    },
    start = data?.canCreate && (
      <button type="button" className="primary" onClick={() => go(hirePath, "All", "", scope, { q: "new" })}>
        <Plus size={16} aria-hidden="true" />
        {t("Check a bill")}
      </button>
    );
  return (
    <Page {...frame(t, go, scope)} primary={start || null} phoneAction more={report.actions} {...{ t, data, error }}>
      {data && (
        <>
          {report.sheet}
          {bar}
          {data.off ? (
            <Off t={t} />
          ) : (
            <>
              {data.due.length > 0 && (
                <section className="enggCard" data-due>
                  <DeskSection title={t("No bill for the last month yet")} icon={CalendarClock} count={data.due.length}>
                    <div className="shutLines">
                      {data.due.map((d) => (
                        <Line
                          key={d.project + d.vendorId}
                          title={d.vendor}
                          facts={[d.project + " · " + monthName(d.period)]}
                          figure={d.expectedPaise !== undefined && cash(d.expectedPaise)}
                          small={t("Our figure")}
                          open={
                            data.canCreate
                              ? () => go(hirePath, "All", "", d.project, { q: ["new", d.period, d.vendorId].join("~") })
                              : null
                          }
                        />
                      ))}
                    </div>
                  </DeskSection>
                </section>
              )}
              <div className="shutBar">
                <Pick
                  label={t("Kind")}
                  value={kind}
                  change={first(pick)}
                  empty={t("All kinds")}
                  options={Object.entries(billKinds).map(([k, w]) => [k, t(w)])}
                />
                <Pick
                  label={t("Status")}
                  value={state}
                  change={first(choose)}
                  empty={t("All")}
                  options={Object.entries(billStates).map(([k, w]) => [k, t(w)])}
                />
                <Find label={t("Search")} value={q} change={first(find)} />
              </div>
              <List
                t={t}
                empty="No hire bills here"
                heads={[["Number"], ["Hirer"], ["Bill"], ["Month"], ["Our figure", 1], ["Billed", 1], ["Difference", 1], ["Passed amount", 1], ["Status"]]}
                rows={data.rows.map((r) => {
                  const word = <State tone={tone[r.state]}>{t(r.label)}</State>,
                    about = r.period ? monthName(r.period) : t(r.kindLabel);
                  return {
                    id: r.id,
                    open: () => go(hirePath, "All", r.id, r.project),
                    line: {
                      title: r.reference + " · " + r.vendor,
                      facts: [
                        [about, r.billNo].join(" · "),
                        r.billedPaise !== undefined && t("Our figure") + " " + cash(r.expectedPaise),
                      ],
                      figure: r.billedPaise !== undefined && cash(r.billedPaise),
                      small: r.differencePaise > 0 ? "+ " + cash(r.differencePaise) : null,
                      tone: r.differencePaise > 0 ? "bad" : undefined,
                      state: word,
                    },
                    cells: [
                      r.reference,
                      r.vendor,
                      r.billNo,
                      <span key="m" className="shutDay">{about}</span>,
                      money(r.expectedPaise),
                      money(r.billedPaise),
                      money(r.differencePaise),
                      money(r.passedPaise),
                      word,
                    ],
                  };
                })}
              />
              <Turn page={data.page} turn={turn} t={t} />
            </>
          )}
          {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
        </>
      )}
    </Page>
  );
}
export const rangeWords = (ranges, unit, t) =>
  ranges
    .map((r) => pieces(r.milli, unit, t) + " · " + fullDate(r.from) + " – " + fullDate(r.to))
    .join(", ");
// ---------- one bill ----------
function Bill({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [editing, edit] = useState(false),
    { data: d, error } = useServerData(true, "shut/hire-bills/" + route.id, "", undefined, String(version), true),
    { busy, send, error: failed } = useSend("shut/hire-bills/" + route.id, t),
    again = () => refresh((n) => n + 1),
    list = () => go(hirePath, "All", "", scope),
    buttons = d?.canChange
      ? [
          <button key="send" type="button" className="primary" disabled={busy} onClick={() => send("/send", "POST", {}, again)}>
            {t("Send for approval")}
          </button>,
          <button key="edit" type="button" onClick={() => edit(true)}>
            <Pencil size={16} aria-hidden="true" />
            {t("Change")}
          </button>,
          <button key="drop" type="button" disabled={busy} onClick={() => send("/drop", "POST", {}, list)}>
            {t("Remove draft")}
          </button>,
        ]
      : [];
  if (editing && d)
    return (
      <HireForm
        {...{ actor, go, scope, t }}
        route={{ q: "" }}
        record={d}
        close={() => edit(false)}
        saved={() => {
          edit(false);
          again();
        }}
      />
    );
  const rent = d?.kind === "RENT",
    unit = (l) => (rent ? count : (v) => pieces(v, l.unitLabel, t));
  return (
    <Page
      title={d?.reference ?? t("Hire bill")}
      parent={t("Shuttering hire and cost")}
      glyph={<ReceiptIndianRupee />}
      back={list}
      primary={buttons[0] ?? null}
      more={phone ? null : buttons.slice(1)}
      phoneAction
      data={d}
      {...{ t, error }}
    >
      {d && (
        <div className="shutRecord hireRecord" data-alone={d.docType ? undefined : ""}>
          <div>
            <section className="enggCard">
              <div className="shutBig">
                <span>
                  <small>{t(d.kindLabel)}{d.period && " · " + monthName(d.period)}</small>
                  <strong>{d.vendor}</strong>
                </span>
                <State tone={tone[d.state]}>{t(d.label)}</State>
              </div>
              {d.sentBack && <p className="enggNote shutEmpty" role="note">{t("Sent back")} · {d.sentBack}</p>}
              {d.waitingWith.length > 0 && <p className="enggNote shutEmpty">{t("Waiting with")} {d.waitingWith.join(", ")}</p>}
              {d.billedPaise !== undefined && (
                <div className="hireSums" data-sums>
                  <Sum name={t("Our figure")} value={cash(d.expectedPaise)} />
                  <Sum name={t("Billed")} value={cash(d.billedPaise)} />
                  <Sum name={t("Difference")} value={cash(d.differencePaise)} tone={d.differencePaise > 0 ? "bad" : undefined} />
                  <Sum name={t("Passed amount")} value={cash(d.passedPaise)} />
                </div>
              )}
              <Facts
                t={t}
                rows={[
                  ["Number of the bill", d.billNo],
                  ["Date of the bill", fullDate(d.billOn)],
                  ["Work that carries the rent", d.wbsCode],
                  ["Tax on what is passed", d.taxPaise > 0 && cash(d.taxPaise)],
                  ["TDS", d.tdsPaise > 0 && cash(d.tdsPaise) + " · " + d.tdsCode],
                  ["To be paid", d.netPaise !== undefined && cash(d.netPaise)],
                  ["Approved on", d.approvedOn && fullDate(d.approvedOn)],
                  ["Note", d.note],
                  ["Made by", d.madeBy],
                ].filter(([, v]) => v !== false)}
              />
              {failed}
            </section>
            <section className="enggCard">
              <DeskSection title={t("Item by item")} icon={ListChecks} count={d.lines.length}>
                <div className="hireLines">
                  {d.lines.map((l) => (
                    <article key={l.id} data-line={l.item}>
                      <h3>
                        {l.item}
                        {l.outcome && <State tone="bad">{t(l.outcomeLabel)}</State>}
                      </h3>
                      {rent && l.ranges.length > 0 && <p>{rangeWords(l.ranges, l.unitLabel, t)}</p>}
                      <div className="hireSides">
                        <Side
                          name={t("Our figure")}
                          big={money(l.expectedPaise)}
                          small={unit(l)(l.heldMilli + l.shortMilli) + (rent ? " " + t("piece days") : "")}
                        />
                        <Side
                          name={t("Billed")}
                          big={money(l.billedPaise)}
                          small={l.billedMilli === null ? "—" : unit(l)(l.billedMilli) + (rent ? " " + t("piece days") : "")}
                        />
                        <Side
                          name={t("Difference")}
                          big={money(l.differencePaise)}
                          small={
                            l.billedMilli === null
                              ? ""
                              : unit(l)(l.billedMilli - l.heldMilli - l.shortMilli) + (rent ? " " + t("piece days") : "")
                          }
                          tone={l.differencePaise > 0 ? "bad" : undefined}
                        />
                        <Side name={t("Passed amount")} big={money(l.passedPaise)} />
                      </div>
                      <p>
                        {[
                          l.ratePaise != null && t("Rate") + " " + cash(l.ratePaise) + (rent ? " " + t(l.rateBasis === "DAY" ? "a day" : "a month") : ""),
                          l.noRate && t("The item has no rate for this"),
                          l.idleMilli > 0 && t("Idle") + " " + count(l.idleMilli) + " " + t("piece days"),
                          l.shortMilli > 0 && t("Minimum period") + " " + count(l.shortMilli) + " " + t("piece days"),
                          l.reason,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {l.papers.length > 0 && <Papers rows={l.papers} {...{ go, t, unit: l.unitLabel, project: d.project }} />}
                    </article>
                  ))}
                </div>
              </DeskSection>
            </section>
          </div>
          {d.docType && (
            <div>
              <section className="enggCard">
                <DeskSection title={t("Approval")} icon={FileText}>
                  <div className="shutApproval">
                    <ApprovalProtocol key={version} docType={d.docType} docId={d.id} language={actor.language} onChange={again} />
                  </div>
                </DeskSection>
              </section>
            </div>
          )}
          {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
        </div>
      )}
    </Page>
  );
}
const Sum = ({ name, value, tone = undefined }) => (
  <span data-tone={tone}>
    <small>{name}</small>
    <b className="num">{value}</b>
  </span>
);
const Side = ({ name, big, small = "", tone = undefined }) => (
  <span data-tone={tone}>
    <small>{name}</small>
    <b className="num">{big}</b>
    {small && <small className="num">{small}</small>}
  </span>
);
// Our papers of a return or a loss: the condition, the words and the photos.
const Papers = ({ rows, go, t, unit, project }) => (
  <div className="shutLines">
    {rows.map((p, i) => (
      <Line
        key={p.id + i}
        title={p.reference + " · " + t(p.condition)}
        facts={[
          [fullDate(p.day), p.note].filter(Boolean).join(" · "),
          p.photos > 0 && (
            <small key="p">
              <Camera size={13} aria-hidden="true" /> {t("Photos")} {p.photos}
            </small>
          ),
        ]}
        figure={pieces(p.milli, unit, t)}
        open={() => go(movesPath, "All", p.id, project)}
      />
    ))}
  </div>
);
// ---------- what came and what went back ----------
function Returns({ actor, go, scope, t, bar }) {
  const [vendorId, pick] = useState(""),
    [open, show] = useState(""),
    query = { projectId: scope || "all", vendorId },
    { data, error } = useServerData(true, "shut/returns", "", query, "", true),
    report = useReport("returns", query, t, actor.language),
    n = (r, key) => (r[key] ? count(r[key]) : "—"),
    chosen = data?.rows.find((r) => r.id === open);
  return (
    <Page {...frame(t, go, scope)} more={report.actions} {...{ t, data, error }}>
      {data && (
        <>
          {report.sheet}
          {bar}
          {data.off ? (
            <Off t={t} />
          ) : (
            <>
              <div className="shutBar">
                <Pick label={t("Hirer")} value={vendorId} change={pick} empty={t("All hirers")} options={data.hirers.map((h) => [h.id, h.name])} />
              </div>
              <List
                t={t}
                empty="No rented pieces here"
                heads={[["Item"], ["Hirer"], ["Received", 1], ["Returned good", 1], ["Returned damaged", 1], ["Missing", 1], ["Still with us", 1], ["Difference", 1], ["Claimed", 1], ["Agreed", 1]]}
                rows={data.rows.map((r) => ({
                  id: r.id,
                  tone: r.differenceMilli ? "bad" : undefined,
                  open: () => show(open === r.id ? "" : r.id),
                  line: {
                    title: r.item,
                    facts: [
                      r.vendor,
                      [
                        t("Received") + " " + n(r, "receivedMilli"),
                        t("Returned") + " " + n(r, "returnedMilli"),
                        t("Missing") + " " + n(r, "lostMilli"),
                      ].join(" · "),
                      r.differenceMilli !== 0 && t("Difference") + " " + count(r.differenceMilli),
                    ],
                    figure: pieces(r.withUsMilli, r.unitLabel, t),
                    small: t("Still with us"),
                  },
                  cells: [
                    r.item,
                    r.vendor,
                    n(r, "receivedMilli"),
                    n(r, "goodMilli"),
                    r.damagedMilli + r.repairMilli ? count(r.damagedMilli + r.repairMilli) : "—",
                    n(r, "lostMilli"),
                    n(r, "withUsMilli"),
                    r.differenceMilli ? count(r.differenceMilli) : t("None"),
                    n(r, "claimedMilli"),
                    n(r, "agreedMilli"),
                  ],
                }))}
              />
              {chosen && (
                <section className="enggCard" data-papers>
                  <DeskSection title={t("Returns and losses")} icon={Boxes} count={chosen.papers.length}>
                    <h3 className="hireItem">{chosen.item}</h3>
                    {chosen.papers.length ? (
                      <Papers rows={chosen.papers} {...{ go, t, unit: chosen.unitLabel, project: chosen.project }} />
                    ) : (
                      <p className="enggNote shutEmpty">{t("Nothing went back yet")}</p>
                    )}
                  </DeskSection>
                </section>
              )}
            </>
          )}
        </>
      )}
    </Page>
  );
}
// ---------- our own ----------
function Costs({ actor, go, scope, t, bar }) {
  const query = { projectId: scope || "all" },
    { data, error } = useServerData(true, "shut/costs", "", query, "", true),
    report = useReport("own-cost", query, t, actor.language);
  return (
    <Page {...frame(t, go, scope)} more={report.actions} {...{ t, data, error }}>
      {data && (
        <>
          {report.sheet}
          {bar}
          {data.off ? (
            <Off t={t} />
          ) : (
            <>
              <section className="enggCard">
                <DeskSection title={t("Cost for each use")} icon={IndianRupee}>
                  <div className="hireLines">
                    {data.rows.map((r) => (
                      <article key={r.id} data-cost={r.code}>
                        <h3>
                          <button type="button" className="shutOpen" onClick={() => go(registerPath, "All", r.id, scope, { tab: "items" })}>
                            {r.item}
                          </button>
                        </h3>
                        {data.money ? (
                          <div className="hireSides">
                            <Side name={t("Purchase")} big={r.buyPaise === null ? "—" : cash(r.buyPaise)} small={r.costPaise === null ? "" : cash(r.costPaise) + " ÷ " + (r.lifeUses ?? "—")} />
                            <Side name={t("Repair")} big={r.mendPaise === null ? "—" : cash(r.mendPaise)} small={r.repairPaise ? cash(r.repairPaise) + " ÷ " + count(r.usesMilli) : ""} />
                            <Side name={t("For each use")} big={r.usePaise === null ? "—" : cash(r.usePaise)} />
                            <Side name={t("A m² for each use")} big={r.squarePaise === null ? "—" : cash(r.squarePaise)} small={r.areaMilli ? square(r.areaMilli) : ""} />
                          </div>
                        ) : (
                          <p>{t("Uses")} {count(r.usesMilli)}</p>
                        )}
                        {r.missing.length > 0 && <p role="note">{r.missing.map((w) => t(w)).join(" · ")}</p>}
                      </article>
                    ))}
                    {!data.rows.length && <p className="enggNote shutEmpty">{t("No material here yet")}</p>}
                  </div>
                </DeskSection>
              </section>
              <section className="enggCard">
                <DeskSection title={t("Area shuttered in the month")} icon={Ruler}>
                  <div className="shutLines">
                    {data.months.map((m) => (
                      <Line key={m.month + m.project} title={monthName(m.month)} facts={[m.project + " · " + t("approved daily measurement")]} figure={square(m.squareMilli)} />
                    ))}
                    {!data.months.length && <p className="enggNote shutEmpty">{t("No approved measurement of shuttering yet")}</p>}
                  </div>
                </DeskSection>
              </section>
            </>
          )}
        </>
      )}
    </Page>
  );
}
