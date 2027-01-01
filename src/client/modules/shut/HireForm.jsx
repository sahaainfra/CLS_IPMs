// A bill of a hirer as it is checked: our own figures stand beside each box, so
// that the person types only what the paper says.
import { useState } from "react";
import { FileText, ListChecks, ReceiptIndianRupee } from "lucide-react";
import { billKinds, count, hirePath, outcomes } from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useServerData } from "../../platform/shell/useNavigation";
import { milli, paise, plain, useSend } from "../proc/parts";
import { Choice } from "./MoveForm";
import { Page, pieces } from "./parts";
const rupees = (v) => (v ? paise(v) : 0),
  shown = (v) => (v ? plain(v, 100) : "");
const Box = ({ label, name = label, value, change, step = "0.01", ...more }) => (
  <label>
    {label}
    <input
      type="number"
      inputMode="decimal"
      min="0"
      step={step}
      aria-label={name}
      value={value ?? ""}
      onChange={(e) => change(e.target.value)}
      {...more}
    />
  </label>
);
// The boxes of a bill that is changed, as they were typed.
const typed = (d) =>
  Object.fromEntries(
    (d?.lines ?? []).map((l) => [
      l.itemId + "|" + (l.outcome ?? ""),
      {
        n: l.billedMilli === null ? "" : String(l.billedMilli / 1000),
        paise: shown(l.billedPaise),
        passed: shown(l.passedPaise) || (l.billedPaise ? "0" : ""),
        reason: l.reason ?? "",
      },
    ]),
  );
export function HireForm({ go, scope, route, t, record = null, close = null, saved = null }) {
  const [, month = "", hirer = ""] = (route.q ?? "").split("~"),
    [project, choose] = useState(record?.project ?? (scope || "all")),
    [kind, turn] = useState(record?.kind ?? "RENT"),
    [vendorId, hire] = useState(record?.vendorId ?? hirer),
    [period, at] = useState(record?.period ?? month),
    back = close ?? (() => go(hirePath, "All", "", scope)),
    { data, error } = useServerData(
      true,
      "shut/hire-bills/start",
      "",
      {
        projectId: project,
        ...(vendorId && { vendorId }),
        ...(period && { period }),
        ...(record && { billId: record.id }),
      },
      "",
      true,
    );
  return (
    <Page
      title={record?.reference ?? t("Check a bill")}
      parent={t("Shuttering hire and cost")}
      glyph={<ReceiptIndianRupee />}
      back={back}
      phoneAction
      {...{ t, data, error }}
      project={
        !record &&
        data?.projects.length > 1 && (
          <select
            className="singleProject"
            aria-label={t("Project")}
            value={data.project}
            onChange={(e) => {
              choose(e.target.value);
              hire("");
            }}
          >
            {data.projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        )
      }
    >
      {data &&
        (data.hirers.length ? (
          <Boxes
            // Another hirer, month or kind starts with empty boxes.
            key={[data.project, data.vendorId, data.period, kind].join("|")}
            {...{ data, kind, turn, hire, at, t, record, back }}
            done={saved ?? ((d) => go(hirePath, "All", d.id, d.project))}
          />
        ) : (
          <p className="enggNote" role="status">
            {t("No rented pieces here")}
          </p>
        ))}
    </Page>
  );
}
function Boxes({ data, kind, turn, hire, at, t, record, back, done }) {
  const phone = usePhone(),
    rent = kind === "RENT",
    [v, write] = useState(() => typed(record)),
    [f, note] = useState({
      wbs: record?.wbsCode ?? data.wbsCode ?? "",
      no: record?.billNo ?? "",
      on: record?.billOn ?? data.day,
      half: shown(record?.cgstPaise),
      igst: shown(record?.igstPaise),
      note: record?.note ?? "",
    }),
    { busy, send, error } = useSend("shut/hire-bills", t),
    rows = data.items.flatMap((i) =>
      rent
        ? [{ ...i, key: i.id + "|", ours: i.expectedPaise, oursMilli: i.heldMilli + i.shortMilli }]
        : ["SCRAP", "LOST"].map((outcome) => {
            const have = outcome === "LOST" ? i.lostMilli : i.damagedMilli,
              rate = outcome === "LOST" ? i.lossPaise : i.damagePaise;
            return { ...i, key: i.id + "|" + outcome, outcome, have, rate, oursMilli: have };
          }),
    ),
    // Our figure for a claim: the pieces that our papers know, at the agreed rate.
    oursOf = (r) =>
      rent
        ? r.ours
        : Math.round((Math.min(milli(v[r.key]?.n || 0), r.have) * (r.rate ?? 0)) / 1000),
    lines = rows.flatMap((r) => {
      const x = v[r.key] ?? {};
      if (!x.paise && !x.n) return [];
      return [
        {
          itemId: r.id,
          ...(r.outcome && { outcome: r.outcome }),
          billedMilli: x.n ? milli(x.n) : null,
          billedPaise: rupees(x.paise),
          ...(x.passed !== undefined && x.passed !== "" && { passedPaise: rupees(x.passed) }),
          ...(x.reason && { reason: x.reason }),
        },
      ];
    }),
    billed = lines.reduce((n, l) => n + l.billedPaise, 0),
    ours = rows.reduce((n, r) => n + oursOf(r), 0);
  const save = (away) =>
    send(
      record ? "/" + record.id : "",
      record ? "PUT" : "POST",
      {
        projectId: data.project,
        ...(record && { version: record.version }),
        kind,
        vendorId: data.vendorId,
        ...(rent && { period: data.period, wbsCode: f.wbs || undefined }),
        billNo: f.no,
        billOn: f.on,
        cgstPaise: rupees(f.half),
        sgstPaise: rupees(f.half),
        igstPaise: rupees(f.igst),
        note: f.note || undefined,
        lines,
        send: away,
      },
      done,
    );
  const ready = !busy && billed > 0 && !!f.no.trim() && (!rent || !!f.wbs),
    buttons = [
      <button key="send" type="button" className="primary" disabled={!ready} onClick={() => save(true)}>
        {t("Send for approval")}
      </button>,
      <button key="save" type="button" disabled={!ready} onClick={() => save(false)}>
        {t("Save draft")}
      </button>,
      <button key="close" type="button" onClick={back}>
        {t("Cancel")}
      </button>,
    ];
  return (
    <div className="shutForm enggForm" data-form>
      <section className="enggCard">
        <DeskSection title={t("The bill")} icon={FileText}>
          <div className="shutFields">
            <Choice label={t("Kind")} value={kind} change={turn} disabled={!!record} options={Object.entries(billKinds).map(([k, w]) => [k, t(w)])} />
            <Choice label={t("Hirer")} value={data.vendorId} change={hire} disabled={!!record} options={data.hirers.map((h) => [h.id, h.name])} />
            {rent && (
              <label>
                {t("Month")}
                <input type="month" required max={data.lastPeriod} value={data.period} onChange={(e) => e.target.value && at(e.target.value)} />
              </label>
            )}
            {rent && (
              <Choice
                label={t("Work that carries the rent")}
                value={f.wbs}
                change={(wbs) => note({ ...f, wbs })}
                empty={t("Choose")}
                options={data.works.map((x) => [x.code, x.code + " · " + x.name])}
              />
            )}
            <label>
              {t("Number of the bill")}
              <input required maxLength={40} value={f.no} onChange={(e) => note({ ...f, no: e.target.value })} />
            </label>
            <label>
              {t("Date of the bill")}
              <input type="date" required max={data.day} value={f.on} onChange={(e) => note({ ...f, on: e.target.value })} />
            </label>
            <Box label={t("CGST and SGST, each")} value={f.half} disabled={!!f.igst} change={(half) => note({ ...f, half })} />
            <Box label={t("IGST")} value={f.igst} disabled={!!f.half} change={(igst) => note({ ...f, igst })} />
          </div>
        </DeskSection>
      </section>
      <section className="enggCard">
        <DeskSection title={t(rent ? "Rent of the month" : "Damaged and missing pieces")} icon={ListChecks} count={lines.length || null}>
          <div className="hireLines">
            {rows.map((r) => {
              const x = v[r.key] ?? {},
                set = (more) => write({ ...v, [r.key]: { ...x, ...more } }),
                own = oursOf(r),
                low = Math.min(rupees(x.paise), own),
                over = x.passed ? rupees(x.passed) > own : false,
                called = r.name + (r.outcome ? ", " + t(outcomes[r.outcome]) : "");
              return (
                <article key={r.key} data-line={r.code}>
                  <h3>{called}</h3>
                  <p>
                    {rent ? (
                      <>
                        {t("Our figure")} <b>{cash(own)}</b> · {count(r.oursMilli)} {t("piece days")}
                        {r.ranges.map((x) => (
                          <small key={x.from}>
                            {pieces(x.milli, r.unitLabel, t)} · {fullDate(x.from)} – {fullDate(x.to)}
                          </small>
                        ))}
                        {r.shortMilli > 0 && (
                          <small>
                            {t("Minimum period")} {count(r.shortMilli)} {t("piece days")}
                          </small>
                        )}
                      </>
                    ) : (
                      <>
                        {t("Our papers say")} <b>{pieces(r.have, r.unitLabel, t)}</b>
                        {" · "}
                        {r.rate === null ? t("The item has no rate for this") : cash(r.rate) + " " + t("each")}
                      </>
                    )}
                  </p>
                  <div className="shutFields">
                    <Box label={t(rent ? "Billed piece days" : "Claimed pieces")} name={called + ", " + t(rent ? "Billed piece days" : "Claimed pieces")} step={r.unit === "M2" ? "0.001" : "1"} value={x.n} change={(n) => set({ n })} />
                    <Box label={t("Billed amount")} name={called + ", " + t("Billed amount")} value={x.paise} change={(paise) => set({ paise })} />
                    <Box label={t("Passed amount")} name={called + ", " + t("Passed amount")} placeholder={shown(low)} value={x.passed} change={(passed) => set({ passed })} />
                    {over && (
                      <label className="wide">
                        {t("Why more than our own figure")}
                        <input required maxLength={300} value={x.reason ?? ""} onChange={(e) => set({ reason: e.target.value })} />
                      </label>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <div className="hireSums" data-sums>
            <span>
              <small>{t("Our figure")}</small>
              <b className="num">{cash(ours)}</b>
            </span>
            <span>
              <small>{t("Billed")}</small>
              <b className="num">{cash(billed)}</b>
            </span>
            <span data-tone={billed > ours ? "bad" : undefined}>
              <small>{t("Difference")}</small>
              <b className="num">{cash(billed - ours)}</b>
            </span>
          </div>
        </DeskSection>
      </section>
      <section className="enggCard">
        <div className="shutFields">
          <label className="wide">
            {t("Note")}
            <input maxLength={300} value={f.note} onChange={(e) => note({ ...f, note: e.target.value })} />
          </label>
        </div>
      </section>
      {error}
      {!phone && <div className="shutActs">{[...buttons].reverse()}</div>}
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
