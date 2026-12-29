// The entry of a day, made for one hand on a phone: our gangs, hired labour and
// the gangs of the subcontractors with their people, and the work that ours did.
// It can be saved and sent without signal. Rates and amounts are not in here: the
// server takes them from the approved rates.
import { useState } from "react";
import {
  Building2,
  ClipboardCheck,
  HardHat,
  Plus,
  Trash2,
  Users,
  Wrench,
} from "lucide-react";
import { crewWord } from "../../../shared/siteDesk";
import { labourCategories, shortOf } from "../../../shared/site";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { useEntry } from "./deskParts";
import { Works } from "./LabourPaper";
import { byKey, ShortWord, Stepper } from "./labourParts";
const newKey = () => crypto.randomUUID();
const row = (category, more) => ({
  key: newKey(),
  category,
  trade: "",
  skill: null,
  contractor: null,
  workOrderId: null,
  head: null,
  man: null,
  ot: 0,
  foreman: "",
  rate: "",
  otRate: "",
  note: "",
  parts: [part()],
  ...more,
});
const part = (more = {}) => ({ key: newKey(), work: "", man: null, ...more });
const paidKinds = ["OWN_GANG", "HIRED"];
const manOf = (l) => l.man ?? l.head ?? 0;
const milli = (n) => Math.round(Number(n) * 1000);
const paise = (text) =>
  text === "" ? undefined : Math.round(Number(text) * 100);
// A line of the server as a row of the form.
const rowOf = (l) =>
  row(l.category, {
    trade: l.trade,
    skill: l.skill,
    contractor: l.contractor,
    workOrderId: l.work_order_id,
    head: l.headcount,
    man:
      l.man_days_milli === l.headcount * 1000 ? null : l.man_days_milli / 1000,
    ot: l.ot_hours_milli / 1000,
    foreman: l.foreman_name ?? "",
    rate:
      l.rate_source === "AGREED" && l.rate_paise != null
        ? String(l.rate_paise / 100)
        : "",
    otRate:
      l.rate_source === "AGREED" && l.ot_rate_paise
        ? String(l.ot_rate_paise / 100)
        : "",
    note: l.rate_note ?? "",
    parts: l.split.length
      ? l.split.map((p) =>
          part({
            work: p.workItemId ? "item:" + p.workItemId : "wbs:" + p.wbsCode,
            note: p.note,
            title: p.title,
            activityId: p.workItemId ? undefined : p.activityId,
            man: l.split.length > 1 ? p.manDaysMilli / 1000 : null,
          }),
        )
      : [part()],
  });
// A new paper starts with our trades and with the trades that were promised for
// the day, all of them without people: nobody is present until he is counted.
const firstRows = (start) => [
  ...(start.fromPunches ? [] : [row("STAFF", { trade: "Staff" })]),
  ...start.rates
    .filter((r) => !r.contractor)
    .map((r) => row("OWN_GANG", { trade: r.trade, skill: r.skill })),
  ...start.orders.flatMap((o) =>
    o.trades.map((x) =>
      row("SUBCONTRACTOR", { trade: x.trade, workOrderId: o.id }),
    ),
  ),
];
const partMan = (l, p) => (l.parts.length === 1 ? manOf(l) : (p.man ?? 0));
const lineBody = (l) => ({
  category: l.category,
  trade: l.trade,
  headcount: l.head,
  ...(l.man !== null && { manDaysMilli: milli(l.man) }),
  ...(l.ot > 0 && { otHoursMilli: milli(l.ot) }),
  ...(l.foreman.trim() && { foreman: l.foreman.trim() }),
  ...(l.category === "OWN_GANG" && l.skill && { skill: l.skill }),
  ...(l.category === "SUBCONTRACTOR" && { workOrderId: l.workOrderId }),
  ...(l.category === "HIRED" && {
    ...(l.contractor && { contractor: l.contractor }),
    ...(l.rate !== "" && {
      ratePaise: paise(l.rate),
      otRatePaise: paise(l.otRate),
      rateNote: l.note,
    }),
  }),
  ...(paidKinds.includes(l.category) && {
    split: l.parts.map((p) => ({
      ...(p.work.startsWith("item:")
        ? { workItemId: p.work.slice(5) }
        : {
            wbsCode: p.work.slice(4),
            ...(p.activityId && { activityId: p.activityId }),
          }),
      ...(p.note && { note: p.note }),
      manDaysMilli: milli(partMan(l, p)),
    })),
  }),
});
export function LabourEntry({
  id,
  projectId,
  day: asked,
  actor,
  t,
  open,
  back,
  home,
}) {
  const [day, setDay] = useState(asked),
    paper = useServerData(
      !!id,
      "site/labour/" + id,
      "",
      undefined,
      "",
      true,
    ),
    start = useServerData(
      true,
      "site/labour/start",
      "",
      id ? { id } : { projectId, day },
      "",
      true,
    ),
    // The rows stay when another day is chosen, until its answer is here.
    [last, keep] = useState(null);
  if (start.data && start.data !== last) keep(start.data);
  const facts = start.data ?? last,
    ready = facts && (!id || paper.data);
  return (
    <div className="sitePage">
      <PageHeader
        title={
          paper.data?.reference
            ? t("Change") + " " + paper.data.reference
            : t("Enter labour")
        }
        parent={t("Daily labour")}
        glyph={<HardHat />}
        t={t}
        back={back}
      />
      {!ready || (start.error && !start.data) ? (
        <ItemWait error={start.error || paper.error} t={t} />
      ) : (
        <EntryForm
          {...{ actor, t, open, home, day, setDay }}
          start={facts}
          paper={id ? paper.data : null}
        />
      )}
    </div>
  );
}
function EntryForm({ actor, t, open, home, start, paper, day, setDay }) {
  const phone = usePhone(699),
    { busy, save, error } = useEntry(actor, t),
    [rows, set] = useState(() =>
      paper
        ? paper.lines
            .filter((l) => l.category !== "STAFF" || !start.fromPunches)
            .map(rowOf)
        : firstRows(start),
    ),
    [site, chooseSite] = useState(paper?.site_id ?? ""),
    [adding, add] = useState(null),
    [missing, say] = useState(""),
    change = (key, more) =>
      set((all) => all.map((l) => (l.key === key ? { ...l, ...more } : l))),
    remove = (key) => set((all) => all.filter((l) => l.key !== key)),
    of = (kind) => rows.filter((l) => l.category === kind),
    there = start.entered.find((e) => (e.site_id ?? "") === site),
    taken = !paper && there,
    counted = rows.filter((l) => l.head !== null),
    paid = counted.filter((l) => paidKinds.includes(l.category) && l.head > 0),
    works = worksOf(paid, start),
    total = paid.reduce((n, l) => n + milli(manOf(l)), 0),
    draft = paper && { ...paper },
    projectId = start.projectId,
    theDay = paper?.day ?? day;
  function gap(send) {
    if (
      paid.some((l) => l.parts.some((p) => !p.work || (l.parts.length > 1 && !p.man)))
    )
      return "Choose the work of every gang";
    if (
      paid.some(
        (l) =>
          l.parts.length > 1 &&
          l.parts.reduce((n, p) => n + milli(p.man ?? 0), 0) !==
            milli(manOf(l)),
      )
    )
      return "The parts must add up to the man-days of the gang";
    if (!send) return "";
    if (of("SUBCONTRACTOR").some((l) => l.head === null))
      return "Enter the people of every subcontractor, 0 where nobody came";
    if (!counted.length && !start.staff) return "Enter the labour first";
    return "";
  }
  function submit(send) {
    const words = gap(send);
    say(words);
    if (words) return;
    save(
      {
        path: "site/labour" + (paper ? "/" + paper.id : ""),
        method: paper ? "PUT" : "POST",
        record:
          "labour/" + (paper?.id ?? [projectId, theDay, site].join("/")),
        name: t("Daily labour") + " · " + fullDate(theDay),
        projectId,
        body: {
          ...(paper
            ? { version: draft.version }
            : { projectId, day: theDay, ...(site && { siteId: site }) }),
          // A gang with nobody has no man-days and no work.
          lines: counted
            .filter((l) => l.head > 0 || !paidKinds.includes(l.category))
            .map(lineBody),
          ...(send && { send: true }),
        },
      },
      (r) => (r.result?.id ? open(r.result.id, projectId) : home()),
    );
  }
  const mine = !paper || paper.canSend,
    buttons = [
      <button
        key="save"
        type="button"
        className={mine ? undefined : "primary"}
        disabled={busy || !!taken}
        onClick={() => submit(false)}
      >
        {t("Save")}
      </button>,
      mine && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy || !!taken}
          onClick={() => submit(true)}
        >
          {t("Send for check")}
        </button>
      ),
    ].filter(Boolean),
    gang = (l) => (
      <GangRow
        key={l.key}
        {...{ l, t, start }}
        change={(more) => change(l.key, more)}
        remove={() => remove(l.key)}
      />
    ),
    more = (kind, label) => (
      <div className="siteButtons">
        <button type="button" onClick={() => add(kind)}>
          <Plus size={15} aria-hidden="true" />
          {t(label)}
        </button>
      </div>
    ),
    head = (list) => list.reduce((n, l) => n + (l.head ?? 0), 0),
    orders = byKey(of("SUBCONTRACTOR"), (l) => l.workOrderId);
  return (
    <>
      <div className="siteSplit siteLabourSplit siteScroll">
        <div className="siteList">
          <section className="siteCard">
            <div className="siteForm labourDay">
              <label>
                {t("Date")}
                <input
                  type="date"
                  value={theDay}
                  min={start.earliest}
                  max={start.today}
                  disabled={!!paper}
                  onChange={(e) => e.target.value && setDay(e.target.value)}
                />
              </label>
              {start.sites.length > 0 && (
                <label>
                  {t("Site")}
                  <select
                    value={site}
                    disabled={!!paper}
                    onChange={(e) => chooseSite(e.target.value)}
                  >
                    <option value="">{t("Whole project")}</option>
                    {start.sites.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {taken && (
              <p className="siteNote" role="status">
                {t("The labour of this day is entered already")}{" "}
                <button
                  type="button"
                  onClick={() => open(there.id, projectId)}
                >
                  {there.reference}
                </button>
              </p>
            )}
            {paper?.correct_reason && (
              <p className="siteNote">
                {t("Corrects")} {paper.corrects?.reference} ·{" "}
                {paper.correct_reason}
              </p>
            )}
            {paper?.sent_back && (
              <p className="siteWarn" role="note">
                {t("Sent back")} · {paper.sent_back}
              </p>
            )}
          </section>
          <section className="siteCard">
            <DeskSection
              title={t(labourCategories.STAFF)}
              icon={Users}
              count={start.fromPunches ? start.staff : head(of("STAFF"))}
            >
              {start.fromPunches ? (
                <p className="siteNote" data-staff={start.staff}>
                  {t("From the punches of the day")}.{" "}
                  {t("Counted again when the entry is sent.")}
                </p>
              ) : (
                <ul className="siteChanges">
                  {of("STAFF").map((l) => (
                    <li key={l.key}>
                      <span>{t(labourCategories.STAFF)}</span>
                      <Stepper
                        label={t(labourCategories.STAFF)}
                        value={l.head}
                        change={(n) => change(l.key, { head: n })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection
              title={t(labourCategories.OWN_GANG)}
              icon={HardHat}
              count={head(of("OWN_GANG"))}
            >
              {of("OWN_GANG").length ? (
                <ul className="siteChanges labourGangs">
                  {of("OWN_GANG").map(gang)}
                </ul>
              ) : (
                <p className="siteNote">
                  {t("No trade with an approved wage rate")}
                </p>
              )}
              {start.rates.some((r) => !r.contractor) &&
                more("OWN_GANG", "Add gang")}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection
              title={t(labourCategories.HIRED)}
              icon={Wrench}
              count={head(of("HIRED"))}
            >
              {of("HIRED").length > 0 && (
                <ul className="siteChanges labourGangs">
                  {of("HIRED").map(gang)}
                </ul>
              )}
              {more("HIRED", "Add hired labour")}
            </DeskSection>
          </section>
        </div>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection
              title={t("Subcontractors")}
              icon={Building2}
              count={head(of("SUBCONTRACTOR"))}
            >
              {orders.map(([order, list]) => (
                <Firm
                  key={order}
                  order={start.orders.find((o) => o.id === order)}
                  {...{ list, t, change, remove }}
                />
              ))}
              {start.orders.length ? (
                more("SUBCONTRACTOR", "Add trade")
              ) : (
                <p className="siteNote">{t("No approved work order here")}</p>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Split by activity")} icon={ClipboardCheck}>
              {works.length ? (
                <Works rows={works} total={total} t={t} />
              ) : (
                <p className="siteNote">
                  {t("Choose the work of each gang above")}
                </p>
              )}
            </DeskSection>
          </section>
          {missing && (
            <p role="alert" className="siteCard siteNote siteGap">
              {t(missing)}
            </p>
          )}
          {error}
          {!phone && <div className="siteButtons">{buttons}</div>}
        </div>
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {adding && (
        <AddLine
          kind={adding}
          {...{ start, t }}
          close={() => add(null)}
          done={(l) => {
            set((all) => [...all, l]);
            add(null);
          }}
        />
      )}
    </>
  );
}
// The man-days of the gangs by work, as the server will add them up.
function worksOf(paid, start) {
  const works = new Map();
  for (const l of paid)
    for (const p of l.parts.filter((x) => x.work)) {
      const item =
          p.work.startsWith("item:") &&
          start.plan.find((i) => i.id === p.work.slice(5)),
        code = item ? item.wbsCode : p.work.slice(4),
        key = p.work + "|" + (p.note ?? ""),
        w = works.get(key) ?? {
          key,
          title:
            p.note ??
            (item || null)?.title ??
            start.wbs.find((x) => x.code === code)?.name ??
            code,
          reference: item ? item.reference : null,
          wbsCode: code,
          needed: item ? item.needed : null,
          manDaysMilli: 0,
        };
      w.manDaysMilli += milli(partMan(l, p));
      works.set(key, w);
    }
  return [...works.values()].map((w) => ({
    ...w,
    word: w.needed == null ? null : crewWord(w.manDaysMilli, w.needed * 1000),
  }));
}
function WorkSelect({ value, change, start, label, t }) {
  // Work that is not in the lists, or that has a name of its own, keeps it.
  const known =
    !value.work ||
    start.plan.some((i) => value.work === "item:" + i.id) ||
    start.wbs.some((w) => value.work === "wbs:" + w.code);
  return (
    <select
      aria-label={label}
      value={value.work}
      onChange={(e) =>
        change({ work: e.target.value, note: undefined, activityId: undefined })
      }
    >
      <option value="">{t("Choose the work")}</option>
      {(value.note || !known) && (
        <option value={value.work}>
          {value.note ?? value.title ?? value.work.slice(4)}
        </option>
      )}
      {start.plan.length > 0 && (
        <optgroup label={t("Planned work")}>
          {start.plan.map((i) => (
            <option key={i.id} value={"item:" + i.id}>
              {i.title}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={t("Other work by WBS code")}>
        {start.wbs.map((w) => (
          <option key={w.code} value={"wbs:" + w.code}>
            {w.code} · {w.name}
          </option>
        ))}
      </optgroup>
    </select>
  );
}
function GangRow({ l, t, start, change, remove }) {
  const name = [l.trade, l.contractor].filter(Boolean).join(" · "),
    rate = start.rates.find(
      (r) =>
        r.trade === l.trade &&
        r.skill === l.skill &&
        (r.contractor ?? null) === (l.contractor ?? null),
    ),
    setPart = (key, more) =>
      change({
        parts: l.parts.map((p) => (p.key === key ? { ...p, ...more } : p)),
      });
  return (
    <li data-gang={l.trade}>
      <span>
        <b>{l.trade}</b>
        <small>
          {[l.contractor, l.skill && t(l.skill), l.note && t("Agreed rate")]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      <Stepper
        label={name}
        value={l.head}
        change={(n) => change({ head: n })}
      />
      {l.head > 0 && (
        <div className="labourWork">
          {l.parts.map((p) => (
            <div key={p.key} className="labourPart">
              <WorkSelect
                value={p}
                label={t("Work") + " · " + name}
                change={(more) => setPart(p.key, more)}
                {...{ start, t }}
              />
              {l.parts.length > 1 && (
                <>
                  <Stepper
                    label={t("Man-days") + " · " + name}
                    value={p.man}
                    step={0.5}
                    change={(n) => setPart(p.key, { man: n })}
                  />
                  <button
                    type="button"
                    className="labourOff"
                    aria-label={t("Remove") + " " + t("Work")}
                    onClick={() =>
                      change({ parts: l.parts.filter((x) => x !== p) })
                    }
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          ))}
          <details>
            <summary>
              {t("Overtime, man-days, foreman")}
              {l.ot > 0 && " · " + t("Overtime hours") + " " + l.ot}
            </summary>
            <div className="siteForm">
              <div className="labourPair">
                <span>
                  {t("Overtime hours")}
                  <Stepper
                    label={t("Overtime hours") + " · " + name}
                    value={l.ot}
                    step={0.5}
                    change={(n) => change({ ot: n ?? 0 })}
                  />
                </span>
                <span>
                  {t("Man-days")}
                  <Stepper
                    label={t("Man-days") + " · " + name}
                    value={manOf(l)}
                    step={0.5}
                    most={l.head}
                    change={(n) => change({ man: n })}
                  />
                </span>
              </div>
              {l.ot > 0 && !(rate ? rate.overtime : l.otRate) && (
                <p className="siteGap">
                  {t(
                    "No approved overtime rate. The overtime is not in the cost.",
                  )}
                </p>
              )}
              <label>
                {t("Foreman")}
                <input
                  value={l.foreman}
                  maxLength={200}
                  onChange={(e) => change({ foreman: e.target.value })}
                />
              </label>
              <div className="siteButtons">
                <button
                  type="button"
                  onClick={() =>
                    change({
                      parts: [
                        ...(l.parts.length === 1
                          ? [{ ...l.parts[0], man: manOf(l) }]
                          : l.parts),
                        part({ man: 0 }),
                      ],
                    })
                  }
                >
                  <Plus size={15} aria-hidden="true" />
                  {t("Divide between works")}
                </button>
                <button type="button" onClick={remove}>
                  <Trash2 size={15} aria-hidden="true" />
                  {t("Remove")}
                </button>
              </div>
            </div>
          </details>
        </div>
      )}
    </li>
  );
}
// The gangs of one work order: who came of each trade that was promised.
function Firm({ order, list, t, change, remove }) {
  const came = list.reduce((n, l) => n + (l.head ?? 0), 0),
    due = (order?.trades ?? []).reduce((n, x) => n + (x.committed ?? 0), 0),
    entered = list.some((l) => l.head !== null);
  return (
    <div data-firm={order?.reference}>
      <p className="labourFirm">
        <b>
          {order?.firm} · {order?.reference}
        </b>
      </p>
      <ul className="siteChanges labourGangs">
        {list.map((l) => {
          const promised = order?.trades.find((x) => x.trade === l.trade);
          return (
            <li key={l.key} data-gang={l.trade}>
              <span>
                {l.trade}
                <small>
                  {promised
                    ? t("needed") + " " + promised.committed
                    : t("Not promised for this day")}
                </small>
                {promised && l.head !== null && (
                  <ShortWord
                    t={t}
                    row={{
                      word: crewWord(l.head, promised.committed),
                      short: shortOf(l.head, promised.committed),
                    }}
                  />
                )}
              </span>
              <Stepper
                label={l.trade}
                value={l.head}
                change={(n) => change(l.key, { head: n })}
              />
              {!promised && (
                <button
                  type="button"
                  className="labourOff"
                  aria-label={t("Remove") + " " + l.trade}
                  onClick={() => remove(l.key)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {due > 0 && entered && (
        <p className="labourTotal" data-total={order.reference}>
          <span>{t("All together")}</span>
          <b>
            {came} / {due}
          </b>
          <ShortWord
            t={t}
            row={{ word: crewWord(came, due), short: shortOf(came, due) }}
          />
        </p>
      )}
    </div>
  );
}
// Another gang: one of our trades, a contractor with its rate card or with an
// agreed rate, or a trade of a work order.
function AddLine({ kind, start, close, done, t }) {
  const titles = {
      OWN_GANG: "Add gang",
      HIRED: "Add hired labour",
      SUBCONTRACTOR: "Add trade",
    },
    [contractor, hire] = useState(""),
    // Our rates are never those of a contractor without a rate card.
    rates =
      kind === "HIRED" && !contractor
        ? []
        : start.rates.filter((r) => (r.contractor ?? "") === contractor),
    [rate, pick] = useState(""),
    byCard = kind === "OWN_GANG" || (rates.length > 0 && rate !== "agreed");
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (k) => String(f.get(k) ?? "").trim(),
      card = rates[Number(rate)];
    done(
      row(
        kind,
        kind === "SUBCONTRACTOR"
          ? { workOrderId: text("order"), trade: text("trade") }
          : byCard
            ? { ...card, contractor: contractor || null, parts: [part()] }
            : {
                contractor: contractor || null,
                trade: text("trade"),
                rate: text("rate"),
                otRate: text("otRate"),
                note: text("note"),
              },
      ),
    );
  }
  return (
    <Overlay title={titles[kind]} close={close} t={t}>
      <form className="siteForm" onSubmit={submit}>
        {kind === "SUBCONTRACTOR" && (
          <label>
            {t("Work order")}
            <select name="order" required>
              {start.orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.reference} · {o.firm}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "HIRED" && (
          <label>
            {t("Contractor")}
            <select
              value={contractor}
              onChange={(e) => {
                hire(e.target.value);
                pick("");
              }}
            >
              <option value="">{t("No registered contractor")}</option>
              {start.contractors.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                  {c.expired && " · " + t("Licence expired")}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind !== "SUBCONTRACTOR" &&
          (kind === "OWN_GANG" || (contractor && rates.length > 0)) && (
            <label>
              {t("Trade")}
              <select
                required
                value={rate}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">{t("Choose the trade")}</option>
                {rates.map((r, i) => (
                  <option key={r.trade + r.skill} value={i}>
                    {r.trade} · {t(r.skill)}
                  </option>
                ))}
                {kind === "HIRED" && (
                  <option value="agreed">{t("Another trade")}</option>
                )}
              </select>
            </label>
          )}
        {!byCard && (
          <label>
            {t("Trade")}
            <input name="trade" required maxLength={80} />
          </label>
        )}
        {kind === "HIRED" && !byCard && (
          <>
            <div className="sitePair">
              <label>
                {t("Agreed rate for a day")} (₹)
                <input
                  name="rate"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.01"
                  required
                />
              </label>
              <label>
                {t("Overtime for an hour")} (₹)
                <input
                  name="otRate"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                />
              </label>
            </div>
            <label>
              {t("Where the rate was agreed")}
              <input name="note" required maxLength={200} />
            </label>
          </>
        )}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary">{t("Add")}</button>
        </div>
      </form>
    </Overlay>
  );
}
