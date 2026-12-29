import { useEffect, useState } from "react";
import {
  ClipboardCheck,
  Construction,
  Hourglass,
  Ellipsis,
  HardHat,
  Package,
  ShieldAlert,
  Tent,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { campServices } from "../../../shared/debitNotes";
import { todayIST } from "../../../shared/today";
import { api } from "../../platform/api/client";
import { enqueue, ownerKey, syncItem } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./OrderList";
import { lineWorking } from "./debitWords";
const root = "ctr/debit-notes",
  icons = {
    OUR_MACHINE: Construction,
    OUR_LABOUR: HardHat,
    MATERIAL_DAMAGE: Package,
    NCR_REWORK: TriangleAlert,
    SAFETY_PENALTY: ShieldAlert,
    CAMP_UTILITIES: Tent,
    DELAY: Hourglass,
    WAGES_ON_BEHALF: Wallet,
    OTHER: Ellipsis,
  };
const milli = (v) => Math.round(Number(v || 0) * 1000),
  paise = (v) => Math.round(Number(v || 0) * 100),
  plain = (n, by) => (n == null ? "" : String(n / by));
// What the person types, from a saved note.
/** @returns {Record<string, any>} */
const typed = (d = {}) => ({
  ...d,
  from: d.from ?? "",
  to: d.to ?? "",
  unit: d.unit ?? "day",
  quantity: plain(d.quantityMilli, 1000),
  rate: plain(d.ratePaise, 100),
  days: plain(d.daysMilli, 1000),
  cost: plain(d.costPaise, 100),
  amount: plain(d.amountPaise, 100),
  workers: (d.workers ?? [{}]).map((w) => ({
    name: w.name ?? "",
    days: plain(w.daysMilli, 1000),
    amount: plain(w.amountPaise, 100),
  })),
});
const paid = (f) =>
  f.workers.map((w) => ({
    name: w.name.trim(),
    daysMilli: milli(w.days),
    amountPaise: paise(w.amount),
  }));
// The same figures as the server finds: it works them out again when it saves.
function work(kind, f, d, log) {
  const line = (name, quantityMilli, unit, ratePaise, more = {}) => ({
    name,
    quantityMilli,
    unit,
    ratePaise,
    amountPaise: Math.round((quantityMilli * ratePaise) / 1000),
    ...more,
  });
  const hire = d.hire[f.hire] ?? null,
    unit = hire?.unit ?? f.unit;
  if (kind === "OUR_MACHINE") {
    const full = log ? (unit === "day" ? log.days * 1000 : log.hoursMilli) : 0;
    return line(
      "",
      f.quantity ? milli(f.quantity) : full,
      unit,
      hire?.ratePaise ?? paise(f.rate),
    );
  }
  if (kind === "OUR_LABOUR")
    return line("", Number(f.people || 0) * milli(f.days), "", paise(f.rate), {
      people: Number(f.people || 0),
      daysMilli: milli(f.days),
    });
  if (["MATERIAL_DAMAGE", "CAMP_UTILITIES"].includes(kind))
    return line("", milli(f.quantity), f.unit, paise(f.rate));
  if (kind === "WAGES_ON_BEHALF") {
    const list = paid(f),
      sum = (key) => list.reduce((n, w) => n + w[key], 0);
    return {
      ...line("", sum("daysMilli"), "man-day", 0, { count: list.length }),
      amountPaise: sum("amountPaise"),
    };
  }
  if (kind === "DELAY") {
    const { weekBp, orderPaise, leftPaise } = d.delay,
      full = Math.round(
        (orderPaise * weekBp * Number(f.daysLate || 0)) / 70000,
      );
    return {
      ...line(
        "",
        milli(f.daysLate),
        "day",
        Math.round((orderPaise * weekBp) / 70000),
      ),
      amountPaise: leftPaise == null ? full : Math.min(full, leftPaise),
    };
  }
  const fixed =
    kind === "NCR_REWORK"
      ? (d.ncrs.find((n) => n.id === f.ncrId)?.costPaise ?? paise(f.cost))
      : kind === "SAFETY_PENALTY"
        ? (d.observations.find((x) => x.id === f.observationId)?.amountPaise ??
          0)
        : paise(f.amount);
  return line(
    kind === "NCR_REWORK"
      ? "Repair cost"
      : kind === "SAFETY_PENALTY"
        ? "Penalty"
        : "Amount",
    1000,
    "lump sum",
    fixed,
  );
}
const body = (kind, f, d) =>
  ({
    OUR_MACHINE: {
      machineId: f.machineId,
      from: f.from,
      to: f.to,
      ...(f.quantity && { quantityMilli: milli(f.quantity) }),
      ...(d.hire.length
        ? { hire: Number(f.hire) }
        : {
            unit: f.unit,
            ratePaise: paise(f.rate),
            rateReference: f.rateReference,
          }),
    },
    OUR_LABOUR: {
      gang: f.gang,
      people: Number(f.people),
      daysMilli: milli(f.days),
      ratePaise: paise(f.rate),
    },
    MATERIAL_DAMAGE: {
      item: f.item,
      unit: f.unit,
      quantityMilli: milli(f.quantity),
      ratePaise: paise(f.rate),
    },
    NCR_REWORK: { ncrId: f.ncrId, ...(f.cost && { costPaise: paise(f.cost) }) },
    SAFETY_PENALTY: { observationId: f.observationId },
    CAMP_UTILITIES: {
      service: f.service || "CAMP",
      unit: f.unit,
      quantityMilli: milli(f.quantity),
      ratePaise: paise(f.rate),
    },
    DELAY: { daysLate: Number(f.daysLate) },
    WAGES_ON_BEHALF: { from: f.from, to: f.to, workers: paid(f) },
    OTHER: { reason: f.reason, amountPaise: paise(f.amount) },
  })[kind];
function Fields({ kind, f, set, d, note, log, t, dates }) {
  const field = (key, label, more = {}) => (
    <label key={key}>
      {t(label)}
      <input
        required
        value={f[key] ?? ""}
        onChange={(e) => set({ [key]: e.target.value })}
        {...more}
      />
    </label>
  );
  const amount = (key, label, step = "0.01", more = {}) =>
    field(key, label, {
      type: "number",
      inputMode: "decimal",
      min: step,
      step,
      ...more,
    });
  const pick = (key, label, options, more = {}) => (
    <label key={key}>
      {t(label)}
      <select
        required
        value={f[key] ?? ""}
        onChange={(e) => set({ [key]: e.target.value })}
        {...more}
      >
        <option value="">{t("Choose")}</option>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const own = (type, row) =>
    note?.source?.type === type && f[row] === note.input[row]
      ? [[note.input[row], note.source.reference + " · " + note.source.words]]
      : [];
  switch (kind) {
    case "OUR_MACHINE":
      return (
        <>
          {pick(
            "machineId",
            "Machine",
            d.machines.map((m) => [m.id, m.name + " · " + m.tag]),
          )}
          {field("from", "From", { type: "date", max: d.day })}
          {field("to", "To", { type: "date", min: f.from, max: d.day })}
          {d.hire.length
            ? pick(
                "hire",
                "Hire rate of the work order",
                d.hire.map((h) => [
                  String(h.index),
                  h.name + " · " + money(h.ratePaise) + " / " + t(h.unit),
                ]),
              )
            : [
                pick("unit", "Rate per", [
                  ["day", t("day")],
                  ["hour", t("hour")],
                ]),
                amount("rate", "Rate ₹"),
                field("rateReference", "Paper with the hire rate"),
              ]}
          {log &&
            amount("quantity", "Days or hours to charge", "0.001", {
              required: false,
              placeholder: String(
                (d.hire[f.hire]?.unit ?? f.unit) === "day"
                  ? log.days
                  : log.hoursMilli / 1000,
              ),
            })}
          {log && (
            <p className="noteWide" role="status">
              {log.days
                ? t("Machine log") +
                  ": " +
                  log.rows
                    .map(
                      (r) =>
                        dates(r.day) + " " + r.hoursMilli / 1000 + " " + t("h"),
                    )
                    .join(", ")
                : t("No machine log for these days")}
            </p>
          )}
        </>
      );
    case "OUR_LABOUR":
      return (
        <>
          {field("gang", "Gang")}
          {amount("people", "People", "1")}
          {amount("days", "Days", "0.5")}
          {amount("rate", "Rate per person per day ₹")}
        </>
      );
    case "MATERIAL_DAMAGE":
      return (
        <>
          {field("item", "Item")}
          {field("unit", "Unit")}
          {amount("quantity", "Quantity", "0.001")}
          {amount("rate", "Rate ₹")}
        </>
      );
    case "NCR_REWORK": {
      const n = d.ncrs.find((x) => x.id === f.ncrId);
      return (
        <>
          {pick("ncrId", "NCR", [
            ...own("NCR", "ncrId"),
            ...d.ncrs.map((x) => [x.id, x.reference + " · " + x.defect]),
          ])}
          {n && !n.costPaise && amount("cost", "Repair cost ₹")}
          {d.tickets.length > 0 &&
            pick(
              "ticketId",
              "Concrete ticket",
              d.tickets.map((x) => [
                x.id,
                [x.number, dates(x.day), x.grade].filter(Boolean).join(" · "),
              ]),
              { required: false },
            )}
        </>
      );
    }
    case "SAFETY_PENALTY":
      return pick("observationId", "Safety record", [
        ...own("SAFETY", "observationId"),
        ...d.observations.map((x) => [x.id, x.reference + " · " + x.finding]),
      ]);
    case "CAMP_UTILITIES":
      return (
        <>
          {pick(
            "service",
            "Service",
            Object.entries(campServices).map(([k, v]) => [k, t(v)]),
          )}
          {field("unit", "Unit")}
          {amount("quantity", "Quantity", "0.001")}
          {amount("rate", "Rate ₹")}
        </>
      );
    case "WAGES_ON_BEHALF": {
      const edit = (i, more) =>
        set({
          workers: f.workers.map((w, k) => (k === i ? { ...w, ...more } : w)),
        });
      return (
        <>
          {field("from", "From", { type: "date", max: d.day })}
          {field("to", "To", { type: "date", min: f.from, max: d.day })}
          <div className="noteWide jmsStack">
            {f.workers.map((w, i) => (
              <div className="wageLine" key={i}>
                <label>
                  {t("Worker")}
                  <input
                    required
                    value={w.name}
                    onChange={(e) => edit(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  {t("Days")}
                  <input
                    required
                    type="number"
                    inputMode="decimal"
                    min="0.5"
                    step="0.5"
                    value={w.days}
                    onChange={(e) => edit(i, { days: e.target.value })}
                  />
                </label>
                <label>
                  {t("Amount ₹")}
                  <input
                    required
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={w.amount}
                    onChange={(e) => edit(i, { amount: e.target.value })}
                  />
                </label>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set({
                  workers: [...f.workers, { name: "", days: "", amount: "" }],
                })
              }
            >
              {t("Add a worker")}
            </button>
            <small>{t("Add a photo of the signed wage sheet as proof")}</small>
          </div>
        </>
      );
    }
    case "DELAY":
      return (
        <>
          {amount("daysLate", "Days late", "1")}
          <p className="noteWide">
            {d.delay.weekBp && d.delay.endsOn
              ? t("{rate} % a week, {cap} % at the most, from {date}", {
                  rate: d.delay.weekBp / 100,
                  cap: d.delay.capBp / 100,
                  date: dates(d.delay.endsOn),
                })
              : t("The work order has no delay terms")}
          </p>
        </>
      );
    default:
      return (
        <>
          {field("reason", "Reason", { maxLength: 200 })}
          {amount("amount", "Amount ₹")}
        </>
      );
  }
}
export function DebitNoteForm({
  note,
  scope,
  wanted,
  hindrance = "",
  t,
  dates,
  actor,
  close,
  done,
}) {
  const [order, choose] = useState(note?.workOrderId ?? wanted ?? ""),
    [kind, pick] = useState(note?.kind ?? ""),
    [f, put] = useState(typed(note?.input)),
    [head, write] = useState({
      day: note?.day ?? todayIST(),
      words: note?.words ?? "",
      costCode: note?.costCode?.code ?? "",
      wbs: note?.wbs ?? "",
    }),
    [photos, attach] = useState([]),
    [log, read] = useState(null),
    [busy, lock] = useState(false),
    [message, say] = useState("");
  const { data: d, error } = useServerData(
    true,
    root + "/choices",
    note?.projectId ?? (scope || "all"),
    order ? { workOrderId: order } : {},
    "",
    true,
  );
  // Lost days of the hindrance register: the draft starts with its days and words.
  const { data: lost } = useServerData(!!hindrance, "site/hindrances/" + hindrance),
    behind = note?.input?.hindranceId ?? (order === wanted ? lost?.id : undefined);
  useEffect(() => {
    if (!lost) return;
    pick("DELAY");
    put({ ...typed(), daysLate: String(Math.max(1, Math.floor(lost.daysMilli / 1000))) });
    write((old) => ({ ...old, words: old.words || lost.reference + " · " + lost.title }));
  }, [lost]);
  const set = (more) => put((old) => ({ ...old, ...more })),
    change = (more) => write((old) => ({ ...old, ...more })),
    machine = kind === "OUR_MACHINE" && f.machineId && f.from && f.to;
  useEffect(() => {
    read(null);
    if (!machine || !d || f.from > f.to) return;
    let active = true;
    api(root + "/machine-log", {
      project: d.project,
      query: { machineId: f.machineId, from: f.from, to: f.to },
    })
      .then((x) => active && read(x))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [machine, f.machineId, f.from, f.to, d?.project]);
  const ready = d?.order && kind,
    line = ready ? work(kind, f, d, log) : null;
  async function save(e) {
    e.preventDefault();
    if (busy || !ready) return;
    const ask = e.nativeEvent.submitter?.value === "send";
    lock(true);
    say("");
    try {
      const item = {
        owner: ownerKey(actor),
        key: crypto.randomUUID(),
        jms: {
          path: root + (note ? "/" + note.id : ""),
          method: note ? "PATCH" : "POST",
          body: {
            workOrderId: d.order.id,
            kind,
            ...head,
            costCode: head.costCode || null,
            wbs: head.wbs || null,
            working: {
              ...body(kind, f, d),
              ...(kind === "DELAY" && behind && { hindranceId: behind }),
              ...(kind === "NCR_REWORK" &&
                f.ticketId && { ticketId: f.ticketId }),
            },
            ...(note && { version: note.version }),
          },
          photos,
          ask: ask ? root : false,
        },
      };
      await enqueue(item);
      const result = await syncItem(item, sendFile);
      if (result.queued) say("Draft queued on this device");
      else done(result.result.id, d.project);
    } catch (x) {
      say(x.message);
      lock(false);
    }
  }
  return (
    <form className="jmsPage jmsStack notePage noteForm" onSubmit={save}>
      <PageHeader
        title={note ? note.reference : t("New debit note")}
        glyph={<ClipboardCheck />}
        t={t}
        formTitle
        back={close}
      />
      {!d ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <div className="noteColumns">
          <section className="noteCard notePad jmsStack">
            <label>
              {t("Work order")}
              <select
                required
                disabled={!!note}
                value={d.order?.id ?? order}
                onChange={(e) => {
                  choose(e.target.value);
                  put(typed());
                  change({ wbs: "" });
                }}
              >
                <option value="">{t("Choose an approved work order")}</option>
                {d.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.reference} · {o.firm}
                  </option>
                ))}
              </select>
            </label>
            <div className="noteKinds" role="group" aria-label={t("Kind")}>
              {d.kinds.map((k) => {
                const Icon = icons[k.code];
                return (
                  <button
                    key={k.code}
                    type="button"
                    aria-pressed={k.code === kind}
                    disabled={!!note?.source && k.code !== note.kind}
                    onClick={() => {
                      pick(k.code);
                      if (k.code !== kind) put(typed());
                      change({ costCode: k.costCode });
                    }}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{t(k.label)}</span>
                  </button>
                );
              })}
            </div>
            {ready && (
              <div className="jmsFields">
                <Fields {...{ kind, f, set, d, note, log, t, dates }} />
              </div>
            )}
          </section>
          {ready && (
            <section className="noteCard notePad jmsStack">
              <div className="jmsFields">
                <label>
                  {t("Event date")}
                  <input
                    required
                    type="date"
                    max={d.day}
                    value={head.day}
                    onChange={(e) => change({ day: e.target.value })}
                  />
                </label>
                <label>
                  {t("Cost code it gives back to")}
                  <select
                    value={head.costCode}
                    onChange={(e) => change({ costCode: e.target.value })}
                  >
                    <option value="">{t("Choose")}</option>
                    {d.costCodes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                {d.wbs.length > 1 && (
                  <label>
                    {t("WBS")}
                    <select
                      value={head.wbs || d.wbs[0].code}
                      onChange={(e) => change({ wbs: e.target.value })}
                    >
                      {d.wbs.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.code} {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <label>
                {t("What happened")}
                <textarea
                  required
                  rows={2}
                  maxLength={500}
                  value={head.words}
                  onChange={(e) => change({ words: e.target.value })}
                />
              </label>
              <div className="notePhoto">
                <PhotoField
                  language={actor.language}
                  label={t("Add photo")}
                  context={{ projectId: d.project, purpose: "OTHER" }}
                  receive={(photo) => attach((list) => [...list, photo])}
                />
                <span>
                  {t("Photos")} · {photos.length + (note?.photos.length ?? 0)}
                </span>
              </div>
              <div className="noteRow noteTotal" aria-live="polite">
                <span>{lineWorking(line, t)}</span>
                <b>{money(line.amountPaise)}</b>
              </div>
            </section>
          )}
        </div>
      )}
      {message && <p role="alert">{t(message)}</p>}
      {ready && (
        <PhoneActionBar t={t}>
          <button type="submit" disabled={busy}>
            {t("Save draft")}
          </button>
          <button
            type="submit"
            value="send"
            className="primary"
            disabled={busy || !head.costCode}
          >
            {t("Send to the subcontractor")}
          </button>
        </PhoneActionBar>
      )}
    </form>
  );
}
