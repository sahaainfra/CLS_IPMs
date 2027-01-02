import { CalendarClock, FileText, HardHat, IndianRupee, Plus, Scale, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { inWords } from "../../../../shared/rupees";
import { bidTypes, newTenderPath, portals, tenderPath, tendersPath } from "../../../../shared/tenders";
import { api } from "../../../platform/api/client";
import { useServerData } from "../../../platform/shell/useNavigation";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Card, None } from "../tenderParts";
import { useDesk, Wait } from "./desk";
// A new tender from its NIT, in five short parts. The server checks every field and the
// order of the dates; the number of the tender comes with the save.
const paise = (text) => {
  const clean = String(text ?? "").replace(/[₹,\s]/g, "");
  if (!clean) return null;
  return /^\d{1,13}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN;
};
function Money({ name, label, initial = null, t, english }) {
  const [text, type] = useState(initial === null ? "" : String(initial / 100)),
    value = paise(text);
  return (
    <label>
      {t(label)}
      <input name={name} inputMode="decimal" autoComplete="off" value={text} placeholder="₹" onChange={(e) => type(e.target.value)} />
      <small className="tdrWords">{Number.isNaN(value) ? t("Enter rupees with at most two decimals") : value ? (english ? inWords(value) : (value / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" })) : ""}</small>
    </label>
  );
}
function Books({ rows, change, books, chosen, t }) {
  const fits = books.filter((b) => !chosen.length || chosen.includes(b.discipline)),
    set = (i, part) => change(rows.map((r, n) => (n === i ? { ...r, ...part } : r)));
  return (
    <>
      {!rows.length && <None>{t("No schedule is chosen for this tender yet")}</None>}
      {rows.map((r, i) => {
        const names = [...new Map(fits.map((b) => [b.code, b])).values()],
          years = books.filter((b) => b.code === r.code);
        return (
          <div key={i} className="tdrBook" data-book={i}>
            <label>
              {t("Schedule of rates")}
              <select required value={r.code} onChange={(e) => set(i, { code: e.target.value, year: (books.find((b) => b.code === e.target.value && b.inForce) ?? books.find((b) => b.code === e.target.value))?.year ?? "" })}>
                <option value="">{t("Choose")}</option>
                {names.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.code} · {t(b.title)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Year of the edition")}
              <select required value={r.year} onChange={(e) => set(i, { year: e.target.value })}>
                <option value="">{t("Choose")}</option>
                {years.map((b) => (
                  <option key={b.year} value={b.year}>
                    {b.year + (b.inForce ? " · " + t("In force") : "")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Cost index in %")}
              <input inputMode="decimal" value={r.index} onChange={(e) => set(i, { index: e.target.value })} placeholder="100" />
            </label>
            <button type="button" className="tdrDrop" aria-label={t("Take out")} onClick={() => change(rows.filter((_, n) => n !== i))}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <div className="rateFoot">
        <button type="button" className="rateAdd" onClick={() => change([...rows, { code: "", year: "", index: "" }])}>
          <Plus size={16} aria-hidden="true" />
          {t("Add a schedule")}
        </button>
      </div>
    </>
  );
}
export default function NewTender({ actor, route, go, scope }) {
  const { t } = useDesk({ actor, go, scope }),
    from = route.q ?? "",
    { data: d, error } = useServerData(true, "bd/tender-options", "", from ? { opportunityId: from } : undefined, "", true),
    back = () => go(tendersPath, "All", "", scope);
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("New tender")} glyph={<FileText />} parent={t("Tender register")} back={back} formTitle />
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <Form
          key={from}
          {...{ d, t, back, from }}
          english={actor.language !== "te" && actor.language !== "hi"}
          pickOpportunity={(id) => go(newTenderPath, "All", "", scope, id ? { q: id } : {})}
          done={(id) => go(tenderPath, "All", id, scope)}
        />
      )}
    </div>
  );
}
function Form({ d, t, back, from, english, pickOpportunity, done }) {
  const o = d.opportunity,
    request = useRef(crypto.randomUUID()),
    [works, choose] = useState([]),
    [books, set] = useState([]),
    [client, name] = useState(o?.clientCode ?? (o?.clientName ? "OTHER" : "")),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  async function send(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      text = (k) => String(f[k] ?? "").trim() || null,
      money = Object.fromEntries(["estimatedPaise", "emdPaise", "feePaise", "capacityNeededPaise"].map((k) => [k, paise(f[k])]));
    if (!works.length) return fail("Choose the disciplines");
    if (Object.values(money).some(Number.isNaN)) return fail("Enter rupees with at most two decimals");
    lock(true);
    fail("");
    try {
      const made = await api("bd/tenders", {
        method: "POST",
        key: request.current,
        body: {
          ...(client === "OTHER" ? { clientName: text("clientName") } : { clientCode: client }),
          nitNo: text("nitNo"),
          portal: f.portal,
          nameOfWork: text("nameOfWork"),
          opportunityId: from || null,
          location: text("location"),
          region: text("region"),
          placeCode: text("placeCode"),
          stateCode: text("stateCode"),
          bidType: f.bidType,
          disciplines: works,
          periodMonths: f.periodMonths ? Number(f.periodMonths) : null,
          ...money,
          publishedOn: text("publishedOn"),
          prebidAt: text("prebidAt"),
          submissionAt: text("submissionAt"),
          openingAt: text("openingAt"),
          ownerId: f.ownerId,
          schedules: books.map((b) => ({ code: b.code, year: b.year, useAs: "PRICE", ...(b.index && { indexMilli: Math.round(Number(b.index) * 1000), indexPlace: text("placeCode") }) })),
        },
      });
      done(made.id);
    } catch (x) {
      // The same request may be sent again only when its answer is not known.
      if (x.status) request.current = crypto.randomUUID();
      fail(x.message);
      lock(false);
    }
  }
  return (
    <form className="tdrForm" onSubmit={send}>
      <div className="rateGrid">
        <Card name="client" title={t("Client and reference")} icon={FileText}>
          <div className="tdrFields">
            {d.opportunities.length > 0 && (
              <label className="tdrWide">
                {t("From an opportunity")}
                <select value={from} onChange={(e) => pickOpportunity(e.target.value)}>
                  <option value="">{t("None")}</option>
                  {d.opportunities.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.reference} · {x.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t("Client")}
              <select required value={client} onChange={(e) => name(e.target.value)}>
                <option value="">{t("Choose")}</option>
                {d.clients.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
                <option value="OTHER">{t("Not in the partner master yet")}</option>
              </select>
            </label>
            {client === "OTHER" && (
              <label>
                {t("Name of the client")}
                <input name="clientName" required maxLength={200} defaultValue={o?.clientName ?? ""} />
              </label>
            )}
            <label>
              {t("NIT number")}
              <input name="nitNo" maxLength={200} />
            </label>
            <label>
              {t("Tender portal")}
              <select name="portal" required defaultValue="">
                <option value="" disabled>
                  {t("Choose")}
                </option>
                {Object.entries(portals).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("In charge")}
              <select name="ownerId" defaultValue={d.me}>
                {d.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </Card>
        <Card name="work" title={t("Work")} icon={HardHat}>
          <div className="tdrFields">
            <label className="tdrWide">
              {t("Name of work")}
              <textarea name="nameOfWork" required rows={2} maxLength={300} defaultValue={o?.title ?? ""} />
            </label>
            <label>
              {t("Location")}
              <input name="location" maxLength={200} />
            </label>
            <label>
              {t("City for the cost index")}
              <input name="placeCode" maxLength={80} />
            </label>
            <label>
              {t("Region")}
              <input name="region" maxLength={200} />
            </label>
            <label>
              {t("State")}
              <select name="stateCode" defaultValue="">
                <option value="">{t("Choose")}</option>
                {d.states.map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Bid type")}
              <select name="bidType" required defaultValue="">
                <option value="" disabled>
                  {t("Choose")}
                </option>
                {Object.entries(bidTypes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Completion period in months")}
              <input name="periodMonths" type="number" inputMode="numeric" min="1" max="600" step="1" />
            </label>
            <fieldset className="tdrWide tdrKinds">
              <legend>{t("Disciplines")}</legend>
              {d.disciplines.map((x) => (
                <label key={x.code}>
                  <input type="checkbox" checked={works.includes(x.code)} onChange={(e) => choose(e.target.checked ? [...works, x.code] : works.filter((w) => w !== x.code))} />
                  {t(x.name)}
                </label>
              ))}
            </fieldset>
          </div>
        </Card>
        <Card name="money" title={t("Money")} icon={IndianRupee}>
          <div className="tdrFields">
            <Money name="estimatedPaise" label="Estimated cost" initial={o?.valuePaise ?? null} {...{ t, english }} />
            <Money name="emdPaise" label="EMD" {...{ t, english }} />
            <Money name="feePaise" label="Tender fee" {...{ t, english }} />
            <Money name="capacityNeededPaise" label="Bid capacity needed" {...{ t, english }} />
          </div>
        </Card>
        <Card name="dates" title={t("Dates")} icon={CalendarClock}>
          <div className="tdrFields">
            <label>
              {t("Published")}
              <input name="publishedOn" type="date" />
            </label>
            <label>
              {t("Pre-bid meeting")}
              <input name="prebidAt" type="datetime-local" />
            </label>
            <label>
              {t("Bids close")}
              <input name="submissionAt" type="datetime-local" required />
            </label>
            <label>
              {t("Bids open")}
              <input name="openingAt" type="datetime-local" />
            </label>
          </div>
          <None>{t("Times are in India (IST)")}</None>
        </Card>
        <Card name="books" title={t("Schedules the NIT names")} icon={Scale} count={books.length}>
          <Books rows={books} change={set} books={d.books} chosen={works} t={t} />
        </Card>
      </div>
      {error && (
        <p role="alert" className="tdrWrong">
          {t(error)}
        </p>
      )}
      <div className="tdrActs">
        <button type="button" onClick={back}>
          {t("Cancel")}
        </button>
        <button type="submit" className="primary" disabled={busy}>
          {t("Save the tender")}
        </button>
      </div>
    </form>
  );
}
