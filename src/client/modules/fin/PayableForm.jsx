import { FileText, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  apKinds,
  billEntity,
  costPlaces,
  expenseHeads,
} from "../../../shared/payables";
import { splitGst } from "../../../shared/gst";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { say } from "../../../shared/words/say";
import { api } from "../../platform/api/client";
import { uploadFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { finText } from "./words";
// The form of a supplier bill. It offers what was ordered and received; the
// person types what the paper of the supplier says. The server works every
// figure out again.
const milli = (v) => Math.round(Number(v || 0) * 1000),
  paise = (v) => Math.round(Number(v || 0) * 100),
  plain = (n, by) => (n == null ? "" : String(n / by));
const emptyLine = {
  source: "",
  machineId: "",
  month: "",
  description: "",
  unit: "",
  quantity: "",
  rate: "",
  gstCode: "",
  wbsCode: "",
  costCode: "",
  amount: "",
  itcBlocked: false,
  itcReason: "",
};
/** @returns {any} */
const blank = (project) => ({
  projectId: project,
  kind: "GOODS",
  supplier: "",
  invoiceNo: "",
  invoiceDate: "",
  receivedOn: todayIST(),
  total: "",
  tdsCode: null,
  reverseCharge: false,
  place: "PROJECT",
  department: "",
  expenseHead: "RENT",
  note: "",
  lines: [],
});
const typed = (b) => ({
  projectId: b.project,
  kind: b.kind,
  supplier: b.supplierCode,
  invoiceNo: b.invoiceNo,
  invoiceDate: b.invoiceDate,
  receivedOn: b.receivedOn,
  total: plain(b.totalPaise, 100),
  tdsCode: b.tdsCode ?? "",
  reverseCharge: b.reverseCharge,
  place: b.place,
  department: b.department ?? "",
  expenseHead: b.expenseHead ?? "RENT",
  note: b.note ?? "",
  lines: b.lines.map((l) => ({
    ...emptyLine,
    source: l.grnLineId
      ? "grn:" + l.grnLineId
      : l.agreementId
        ? "agreement:" + l.agreementId
        : l.orderLineId
          ? "order:" + l.orderLineId
          : "",
    // What this bill took itself is still there to take.
    own: l.quantityMilli,
    machineId: l.machineId ?? "",
    month: l.month ?? "",
    description: l.description,
    unit: l.unit,
    quantity: plain(l.quantityMilli, 1000),
    rate: plain(l.ratePaise, 100),
    gstCode: l.gstCode ?? "",
    wbsCode: l.wbsCode ?? "",
    costCode: l.costCode ?? "",
    amount: plain(l.taxablePaise, 100),
    itcBlocked: l.itcBlocked,
    itcReason: l.creditReason ?? "",
  })),
});
const taxableOf = (f, l) =>
  f.kind === "DIRECT"
    ? paise(l.amount)
    : Math.round((milli(l.quantity) * paise(l.rate)) / 1000);
export function PayableForm({ actor, scope, lang, id, close }) {
  const t = finText(lang),
    [chosen, project] = useState(
      scope && scope !== "all" ? scope : (actor.projects?.[0]?.code ?? ""),
    ),
    old = useServerData(!!id, "fin/ap/bills/" + id, "", undefined, "", true),
    desk = useServerData(!id, "fin/ap/match-desk", "", { projectId: "all" }),
    places = desk.data?.projects ?? [],
    at = old.data?.project ?? (chosen || places[0]?.code);
  if ((id && !old.data) || !at)
    return (
      <div className="accPage payPage">
        <PageHeader
          title={t("Supplier bill")}
          t={t}
          glyph={<FileText />}
          back={() => close(id)}
        />
        {old.error || desk.error ? (
          <ApiState error={old.error || desk.error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  return (
    <Entry
      key={at + (old.data?.version ?? "")}
      bill={old.data}
      {...{ actor, lang, t, close, places, project, at }}
    />
  );
}
function Entry({ actor, lang, t, close, places, project, at, bill }) {
  const phone = usePhone(),
    [f, put] = useState(() => (bill ? typed(bill) : blank(at))),
    [photos, attach] = useState([]),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    made = useRef(null),
    key = useRef(crypto.randomUUID()),
    { data: c, error } = useServerData(
      true,
      "fin/ap/choices",
      "",
      { projectId: at, supplier: f.supplier },
      "",
      true,
    ),
    own = c?.supplier?.code === f.supplier ? c.supplier : null,
    set = (more) => put((x) => ({ ...x, ...more })),
    line = (i, more) =>
      put((x) => ({
        ...x,
        lines: x.lines.map((l, n) => (n === i ? { ...l, ...more } : l)),
      })),
    section = f.tdsCode ?? own?.sections[f.kind] ?? "",
    head = expenseHeads[f.expenseHead],
    tds = f.kind === "DIRECT" && f.tdsCode == null ? head.tds : section;
  // A bill without lines offers the first one.
  useEffect(() => {
    if (!f.lines.length && own) set({ lines: [{ ...emptyLine }] });
  }, [own, f.lines.length]);
  const ours = c?.ourGstin,
    theirs =
      own?.gstins.find((g) => g.stateCode === ours?.slice(0, 2)) ??
      own?.gstins[0],
    same = !theirs || !ours || theirs.stateCode === ours.slice(0, 2),
    reverse = f.reverseCharge || (!!own && !theirs),
    worked = f.lines.map((l) => {
      const taxable = taxableOf(f, l),
        rate = c?.gstCodes.find((g) => g.code === l.gstCode)?.rate ?? 0,
        tax = taxable > 0 ? splitGst(taxable, rate, same).total - taxable : 0;
      return { taxable, tax };
    }),
    taxable = worked.reduce((n, l) => n + l.taxable, 0),
    tax = worked.reduce((n, l) => n + l.tax, 0),
    total = taxable + (reverse ? 0 : tax),
    off = f.total === "" ? 0 : paise(f.total) - total;
  const body = {
    projectId: at,
    kind: f.kind,
    supplier: f.supplier,
    invoiceNo: f.invoiceNo.trim(),
    invoiceDate: f.invoiceDate,
    receivedOn: f.receivedOn,
    totalPaise: paise(f.total),
    ...(f.tdsCode != null && { tdsCode: f.tdsCode }),
    reverseCharge: f.reverseCharge,
    note: f.note.trim(),
    ...(f.kind === "DIRECT" && {
      expenseHead: f.expenseHead,
      place: f.place,
      ...(f.place === "HO" && { department: f.department.trim() }),
    }),
    lines: f.lines.map((l) => {
      const [from, ref] = l.source.split(/:(.*)/s),
        credit = l.itcBlocked && {
          itcBlocked: true,
          itcReason: l.itcReason.trim(),
        };
      if (f.kind === "DIRECT")
        return {
          description: l.description.trim(),
          costCode: l.costCode,
          ...(f.place === "PROJECT" && { wbsCode: l.wbsCode }),
          amountPaise: paise(l.amount),
          gstCode: l.gstCode,
          ...credit,
        };
      return {
        ...(from === "grn" && { grnLineId: ref }),
        ...(from === "order" && { orderLineId: ref }),
        ...(from === "agreement" && { agreementId: ref }),
        ...(f.kind === "HIRE" && {
          machineId: l.machineId,
          month: l.month,
          wbsCode: l.wbsCode,
        }),
        description: l.description,
        unit: l.unit,
        quantityMilli: milli(l.quantity),
        ratePaise: paise(l.rate),
        gstCode: l.gstCode,
        ...credit,
      };
    }),
  };
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const send = e.nativeEvent.submitter?.value === "send";
    lock(true);
    tell("");
    try {
      // The bill first, then its photo, then the approval. A second try goes on
      // where the first one stopped and never makes the bill twice.
      const now =
        bill || made.current
          ? await api("fin/ap/bills/" + (bill ?? made.current).id, {
              method: "PUT",
              body: { ...body, version: (made.current ?? bill).version },
              key: crypto.randomUUID(),
            })
          : await api("fin/ap/bills", {
              method: "POST",
              body,
              key: key.current,
            });
      made.current = now;
      for (const p of photos) {
        const sent = await uploadFile(
          actor,
          {
            file: p.file,
            facts: {
              ...p.facts,
              projectId: at,
              entityType: billEntity,
              entityId: now.id,
              purpose: "OTHER",
            },
          },
          "PROOF",
          body.invoiceNo,
        );
        if (sent.queued) return close(now.id);
        attach((list) => list.filter((x) => x !== p));
      }
      if (send)
        await api("fin/ap/bills/" + now.id + "/submit", {
          method: "POST",
          body: {},
          key: crypto.randomUUID(),
        });
      close(now.id);
    } catch (x) {
      tell(x.message);
      lock(false);
    }
  }
  const pick = (i, source) => {
    const [from, ref] = source.split(/:(.*)/s),
      g = from === "grn" && own.receipts.find((r) => r.id === ref),
      o = from === "order" && own.orders.find((r) => r.id === ref),
      a = from === "agreement" && own.agreements.find((r) => r.id === ref);
    line(i, {
      source,
      ...(g && {
        description: g.item,
        unit: g.unit,
        quantity: plain(g.openMilli, 1000),
        rate: plain(g.ratePaise, 100),
        gstCode: g.gstCode ?? "",
      }),
      ...(o && {
        description: o.item,
        unit: o.unit,
        quantity: f.kind === "HIRE" ? "" : plain(o.openMilli, 1000),
        rate: plain(o.ratePaise, 100),
        gstCode: o.gstCode ?? "",
      }),
      ...(a && {
        description: a.machine,
        machineId: a.machineId,
        unit: { HOUR: "hour", DAY: "day", MONTH: "month" }[a.basis],
        month: a.to.slice(0, 7),
        rate: plain(a.ratePaise, 100),
        gstCode: a.gstCode ?? "",
      }),
    });
  };
  const buttons = [
    <button key="draft" type="submit" disabled={busy}>
      {t("Save draft")}
    </button>,
    <button
      key="send"
      type="submit"
      value="send"
      className="primary"
      disabled={busy}
    >
      {t("Send for approval")}
    </button>,
  ];
  return (
    <form className="accPage accForm payPage payForm" onSubmit={save}>
      <PageHeader
        title={t(bill ? "Change the bill" : "Enter a bill")}
        t={t}
        glyph={<FileText />}
        formTitle
        back={() => close(bill?.id)}
      />
      {!c ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <div className="paySplit">
          <div className="payStack">
            <section className="accCard payFields">
              {!bill && places.length > 1 && (
                <label>
                  {t("Project")}
                  <select value={at} onChange={(e) => project(e.target.value)}>
                    {places.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {t("Kind of bill")}
                <select
                  value={f.kind}
                  disabled={!!bill}
                  onChange={(e) =>
                    set({ kind: e.target.value, lines: [], tdsCode: null })
                  }
                >
                  {Object.entries(apKinds).map(([k, label]) => (
                    <option key={k} value={k}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="payWide">
                {t("Supplier")}
                <select
                  required
                  value={f.supplier}
                  onChange={(e) => set({ supplier: e.target.value, lines: [] })}
                >
                  <option value="">{t("Choose")}</option>
                  {c.suppliers.map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Invoice number")}
                <input
                  required
                  maxLength={40}
                  value={f.invoiceNo}
                  onChange={(e) => set({ invoiceNo: e.target.value })}
                />
              </label>
              <label>
                {t("Invoice date")}
                <input
                  required
                  type="date"
                  max={todayIST()}
                  value={f.invoiceDate}
                  onChange={(e) => set({ invoiceDate: e.target.value })}
                />
              </label>
              <label>
                {t("Bill came on")}
                <input
                  required
                  type="date"
                  min={f.invoiceDate || undefined}
                  max={todayIST()}
                  value={f.receivedOn}
                  onChange={(e) => set({ receivedOn: e.target.value })}
                />
              </label>
              {f.kind === "DIRECT" && (
                <>
                  <label>
                    {t("Expense head")}
                    <select
                      value={f.expenseHead}
                      onChange={(e) =>
                        set({
                          expenseHead: e.target.value,
                          reverseCharge: !!c.heads.find((h) => h.key === e.target.value)?.reverse,
                        })
                      }
                    >
                      {Object.entries(expenseHeads).map(([k, h]) => (
                        <option key={k} value={k}>
                          {t(h.label)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Who spends the money")}
                    <select
                      value={f.place}
                      onChange={(e) =>
                        set({
                          place: e.target.value,
                          lines: f.lines.map((l) => ({ ...l, costCode: "" })),
                        })
                      }
                    >
                      {Object.entries(costPlaces).map(([k, label]) => (
                        <option key={k} value={k}>
                          {t(label)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {f.place === "HO" && (
                    <label>
                      {t("Department")}
                      <input
                        required
                        minLength={2}
                        maxLength={80}
                        value={f.department}
                        onChange={(e) => set({ department: e.target.value })}
                      />
                    </label>
                  )}
                </>
              )}
            </section>
            {own &&
              f.lines.map((l, i) => (
                <section className="accCard payFields" key={i} data-line={i + 1}>
                  <Line
                    {...{ f, l, i, own, c, t, line, pick }}
                    remove={
                      f.lines.length > 1
                        ? () =>
                            set({ lines: f.lines.filter((_x, n) => n !== i) })
                        : null
                    }
                  />
                </section>
              ))}
            {own && (
              <button
                type="button"
                className="payAdd"
                onClick={() => set({ lines: [...f.lines, { ...emptyLine }] })}
              >
                <Plus size={16} aria-hidden="true" /> {t("Add a line")}
              </button>
            )}
          </div>
          <div className="payStack">
            <section className="accCard payFields">
              <label className="payWide">
                {t("Total of the invoice (₹)")}
                <input
                  required
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={f.total}
                  onChange={(e) => set({ total: e.target.value })}
                />
              </label>
              <dl className="payFacts payWide" aria-live="polite">
                {[
                  ["Taxable", cash(taxable)],
                  [reverse ? "GST under reverse charge" : "GST", cash(tax)],
                  ["Total of the lines", cash(total)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{t(k)}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {f.total !== "" && Math.abs(off) >= 100 && (
                <p className="payWide postWhy" data-off>
                  {say(lang, "The paper and its lines differ by {amount}", {
                    amount: cash(Math.abs(off)),
                  })}
                </p>
              )}
              <label className="payWide">
                {t("Nature for the TDS")}
                <select
                  value={tds}
                  onChange={(e) => set({ tdsCode: e.target.value })}
                >
                  <option value="">{t("No TDS on this bill")}</option>
                  {c.sections.map((x) => (
                    <option key={x.code} value={x.code}>
                      {t(x.nature)} · {x.section}
                      {x.section2025 && " · " + x.section2025}
                    </option>
                  ))}
                </select>
              </label>
              <label className="payCheck payWide">
                <input
                  type="checkbox"
                  checked={reverse}
                  disabled={!!own && !theirs}
                  onChange={(e) => set({ reverseCharge: e.target.checked })}
                />
                <span>{t("GST under reverse charge")}</span>
              </label>
              <label className="payWide">
                {t("Note")}
                <textarea
                  rows={2}
                  maxLength={500}
                  value={f.note}
                  onChange={(e) => set({ note: e.target.value })}
                />
              </label>
              <div className="payWide payPhotos">
                <PhotoField
                  gallery
                  language={lang}
                  label={t("Add the photo or PDF")}
                  context={{ projectId: at, purpose: "OTHER" }}
                  receive={(p) => attach((list) => [...list, p])}
                />
                {photos.length > 0 && (
                  <span role="status">
                    {t("Photos")} · {photos.length}
                  </span>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
      {message && <p role="alert">{t(message)}</p>}
      {own &&
        (phone ? (
          <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
        ) : (
          <div className="payActions payEndActions">{buttons}</div>
        ))}
    </form>
  );
}
const amount = (milliQty, unit) =>
  (milliQty / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) +
  " " +
  unit;
function Line({ f, l, i, own, c, t, line, pick, remove }) {
  const direct = f.kind === "DIRECT",
    hire = f.kind === "HIRE",
    sources =
      f.kind === "GOODS"
        ? own.receipts.map((r) => [
            "grn:" + r.id,
            [r.grnNo, r.item, amount(r.openMilli, r.unit)].join(" · "),
          ])
        : hire
          ? [
              ...own.agreements.map((a) => [
                "agreement:" + a.id,
                [a.number, a.machine].join(" · "),
              ]),
              ...own.orders
                .filter((o) => o.type === "HIRE")
                .map((o) => ["order:" + o.id, o.reference + " · " + o.item]),
            ]
          : own.orders
              .filter((o) => o.type === "SERVICE")
              .map((o) => ["order:" + o.id, o.reference + " · " + o.item]),
    // A line of an old bill may name a receipt that is billed in full now.
    known = !l.source || sources.some(([k]) => k === l.source),
    input = (name, label, more = {}) => (
      <label className={more.wide ? "payWide" : undefined}>
        {t(label)}
        {more.unit && " (" + more.unit + ")"}
        <input
          type={more.number ? "number" : (more.type ?? "text")}
          inputMode={more.number ? "decimal" : undefined}
          min={more.number ? "0" : undefined}
          step={more.step}
          maxLength={more.max}
          required={more.required ?? true}
          value={l[name]}
          onChange={(e) => line(i, { [name]: e.target.value })}
        />
      </label>
    ),
    choice = (name, label, options, more = {}) => (
      <label className={more.wide ? "payWide" : undefined}>
        {t(label)}
        <select
          required={more.required ?? true}
          value={l[name]}
          onChange={(e) =>
            (more.change ?? ((v) => line(i, { [name]: v })))(e.target.value)
          }
        >
          <option value="">{t(more.none ?? "Choose")}</option>
          {options.map(([k, label2]) => (
            <option key={k} value={k}>
              {label2}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <>
      <h3 className="payWide payLineHead">
        {t("Line")} {i + 1}
        {remove && (
          <button
            type="button"
            aria-label={t("Remove the line") + " " + (i + 1)}
            onClick={remove}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </h3>
      {!direct &&
        choice(
          "source",
          f.kind === "GOODS"
            ? "Receipt that is billed"
            : "Order or agreement that is billed",
          known ? sources : [...sources, [l.source, l.description]],
          {
            wide: true,
            required: false,
            none: "Not on an order",
            change: (v) => pick(i, v),
          },
        )}
      {(direct || !l.source) &&
        input("description", "What was billed", {
          wide: true,
          max: 200,
          required: !direct,
        })}
      {hire && (
        <>
          {choice(
            "machineId",
            "Machine",
            c.machines.map((m) => [m.id, m.name]),
            { required: !!l.source },
          )}
          {input("month", "Month", { type: "month" })}
          {!l.source.startsWith("order:") &&
            choice("wbsCode", "Work", c.works.map((w) => [w, w]))}
        </>
      )}
      {direct ? (
        <>
          {choice(
            "costCode",
            "Cost code",
            c.costCodes
              .filter((x) => x.place === f.place)
              .map((x) => [x.code, x.code + " · " + t(x.name)]),
          )}
          {f.place === "PROJECT" &&
            choice("wbsCode", "Work", c.works.map((w) => [w, w]))}
          {input("amount", "Taxable amount (₹)", { number: true, step: "0.01" })}
        </>
      ) : (
        <>
          {!l.source && !hire && input("unit", "Unit", { max: 20 })}
          {input("quantity", "Quantity", {
            number: true,
            step: "0.001",
            unit: l.unit,
          })}
          {input("rate", "Rate (₹)", { number: true, step: "0.01" })}
        </>
      )}
      {choice(
        "gstCode",
        "GST",
        c.gstCodes.map((g) => [g.code, g.rate + " %"]),
        { required: false, none: "No GST" },
      )}
      <label className="payCheck payWide">
        <input
          type="checkbox"
          checked={
            l.itcBlocked ||
            (direct && c.heads.find((h) => h.key === f.expenseHead)?.blocked)
          }
          disabled={
            direct && c.heads.find((h) => h.key === f.expenseHead)?.blocked
          }
          onChange={(e) => line(i, { itcBlocked: e.target.checked })}
        />
        <span>{t("GST is no credit, section 17(5)")}</span>
      </label>
      {l.itcBlocked &&
        !direct &&
        input("itcReason", "Why the credit is blocked", { wide: true, max: 200 })}
    </>
  );
}
