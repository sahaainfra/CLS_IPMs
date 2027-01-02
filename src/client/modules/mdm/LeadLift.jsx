// Lead and lift by place: how far each material comes, how much of it the rate includes
// already, and what the rest costs; the same for the height.
import { Plus, Route, Trash2 } from "lucide-react";
import { useState } from "react";
import { carriageBases, includedBases, leadPath, leadSources, liftBases, rateLibraryPath } from "../../../shared/basicRates";
import { ownRateType } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Row } from "../ctr/labourParts";
import { Failed, useSend } from "./partners/parts";
import { useRateTabs } from "./RateTabs";
import { HeadAction, PaperState, Wait, useWords } from "./sorParts";
import { BookItem, PlaceSwitch, askPlace, km, paiseOf, placeKey, readPlace } from "./placeParts";
import "./rates.css";
import "./basicRates.css";
// "per cum", or "per 100 nos".
const perQuantity = (r, t) =>
  t("per {unit}", { unit: (r.perMilli === 1000 ? "" : r.perMilli / 1000 + " ") + r.unit });
const inKm = "(km)",
  eachWords = { FLOOR: "for each floor", METRE: "for each metre" },
  heights = { FLOOR: "{n} floors", METRE: "{n} metres" };
const includedWords = (r, t) =>
  r.kind === "LEAD" ? km(r.included) : t(heights[r.liftBasis], { n: r.liftBasis === "FLOOR" ? r.included : r.included / 1000 });
// "17 km × ₹4.20 + 3 km × ₹3.80"
const parts = (r) => r.parts.map((p) => km(p.metres) + " × " + cash(p.paise)).join(" + ");
export default function LeadLift({ actor, route, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    { rateTools, rateBar } = useRateTabs({ route, scope, go, hasPath, t }),
    { category } = route.listParams,
    [rev, bump] = useState(0),
    [opened, open] = useState(null),
    [form, edit] = useState(null),
    { data, error } = useServerData(
      true,
      "mdm/lead-lift",
      "",
      { ...(category && askPlace(readPlace(category))), ...(route.id && { id: route.id }) },
      String(rev),
      true,
    ),
    row = opened ?? (route.id ? data?.opened : null),
    close = () => {
      open(null);
      if (route.id) go(leadPath, "All", "", scope, data?.place ? { category: placeKey(data.place) } : {}, true);
    },
    refresh = () => {
      edit(null);
      close();
      bump((n) => n + 1);
    };
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        glyph={<Route />}
        title={t("Lead and lift")}
        detail={rateBar}
        back={() => go(rateLibraryPath, "All", "", scope, category ? { category } : {})}
        primary={data?.canDraft && data.place ? <HeadAction icon={Plus} label={t("Add lead or lift")} onClick={() => edit({})} /> : null}
        more={rateTools}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          {!data.on && (
            <p role="note" className="noteCard notePad">
              {t("Lead and lift are switched off")}
            </p>
          )}
          {data.place ? (
            <PlaceSwitch
              t={t}
              places={data.places}
              value={placeKey(data.place)}
              choose={(key) => go(leadPath, "All", "", scope, { category: key })}
            />
          ) : (
            <p className="noteEmpty">{t("No lead or lift yet")}</p>
          )}
          {data.open.length > 0 && (
            <section className="noteCard" data-open>
              <h2 className="sorListHead">{t("Not released yet")}</h2>
              <ul className="sorFound">
                {data.open.map((x) => (
                  <li key={x.id} data-draft={x.reference}>
                    <div>
                      <button type="button" className="sorCode" onClick={() => open(x)}>
                        {x.reference} · {x.name ?? t("Every material")}
                      </button>
                      <PaperState state={x.state} t={t} />
                    </div>
                    <p>
                      {t(x.kind === "LEAD" ? "Lead|carriage" : "Lift")} · {x.maker}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="basicColumns">
            <section className="noteCard" data-leads>
              <h2 className="sorListHead">{t("Lead|carriage")}</h2>
              <table className="sorTable leadTable" data-no-cards="">
                <thead>
                  <tr>
                    <th scope="col">{t("Material")}</th>
                    <th scope="col" className="num">
                      {t("Lead|carriage")}
                    </th>
                    <th scope="col" className="num">
                      {t("In the rate")}
                    </th>
                    <th scope="col" className="num">
                      {t("Extra distance")}
                    </th>
                    <th scope="col" className="num">
                      {t("Extra carriage")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id} data-lead={r.code}>
                      <th scope="row">
                        <button type="button" className="sorCode" onClick={() => open(r)}>
                          {r.name}
                        </button>
                        <small>{[t(leadSources[r.sourceKind]), r.sourceName].filter(Boolean).join(" · ")}</small>
                      </th>
                      <td className="num leadKm" data-label={t("Lead|carriage")}>
                        {km(r.leadM)}
                      </td>
                      <td className="num leadIn" data-label={t("In the rate")}>
                        {km(r.included)}
                      </td>
                      <td className="num leadExtra" data-label={t("Extra distance")}>
                        {r.parts.length ? parts(r) : km(0)}
                      </td>
                      <td className="num sorRate">
                        {cash(r.paise)}
                        <small>{perQuantity(r, t)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.rows.length && <p className="noteEmpty">{t("No lead at this place yet")}</p>}
            </section>
            <section className="noteCard" data-lifts>
              <h2 className="sorListHead">{t("Lift")}</h2>
              {data.lifts.map((l) => (
                <div key={l.id} className="basicLift" data-lift={l.unit}>
                  <p>
                    <button type="button" className="sorCode" onClick={() => open(l)}>
                      {l.name ?? t("Every material")}
                    </button>
                    <small>
                      {t("In the rate")}: {includedWords(l, t)} · {cash(l.liftPaise)} {perQuantity(l, t)} · {t(eachWords[l.liftBasis])}
                    </small>
                  </p>
                  <table className="basicFloors" data-no-cards="">
                    <thead>
                      <tr>
                        <th scope="col">{t(liftBases[l.liftBasis])}</th>
                        <th scope="col" className="num">
                          {t("Extra lift")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {l.table.map((x) => (
                        <tr key={x.at}>
                          <th scope="row">{x.at}</th>
                          <td className="num">{cash(x.paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
              {!data.lifts.length && <p className="noteEmpty">{t("No lift at this place yet")}</p>}
            </section>
          </div>
          {data.on && data.place && data.analyses.length > 0 && <ItemExtra {...{ data, t }} key={placeKey(data.place)} />}
        </>
      )}
      {row && (
        <Detail
          {...{ r: row, t, dates, close }}
          done={refresh}
          edit={() => edit(row)}
          paper={() => go("/work/approvals", "All", row.id, data.project, { q: ownRateType })}
        />
      )}
      {form && <LeadForm {...{ data, t }} old={form.id ? form : null} close={() => edit(null)} done={refresh} />}
    </section>
  );
}
function Detail({ r, close, done, edit, paper, t, dates }) {
  const { busy, error, send } = useSend(done);
  return (
    <Overlay title={t(r.kind === "LEAD" ? "Lead|carriage" : "Lift") + " · " + (r.name ?? t("Every material"))} close={close} t={t}>
      <div className="jmsPage jmsStack notePage sorSheet" data-lead-detail={r.reference}>
        <Row label={t("Place")}>{r.place}</Row>
        {r.kind === "LEAD" && (
          <>
            <Row label={t("Source")}>{[t(leadSources[r.sourceKind]), r.sourceName].filter(Boolean).join(" · ")}</Row>
            <Row label={t("Lead|carriage")}>{km(r.leadM)}</Row>
          </>
        )}
        <Row label={t("In the rate")}>{[includedWords(r, t), t(includedBases[r.includedBasis])].join(" · ")}</Row>
        {r.includedNote && <p className="noteWords muted">{r.includedNote}</p>}
        {r.kind === "LEAD" ? (
          <div className="sorWorking">
            <ol>
              {r.parts.map((p, i) => (
                <li key={i}>
                  <span>
                    <b>
                      {km(p.metres)} × {cash(p.paise)}
                    </b>
                    <small>{r.slabs.list.find((x) => x.paise === p.paise)?.item ?? t(carriageBases[r.slabs.basis])}</small>
                  </span>
                  <b className="num">{cash(p.amount)}</b>
                </li>
              ))}
            </ol>
            <div className="noteRow noteTotal">
              <span>{t("Extra carriage")}</span>
              <b>
                {cash(r.paise)} {perQuantity(r, t)}
              </b>
            </div>
            {r.atSite && (
              <Row label={t("Rate with its carriage")}>
                {cash(r.atSite.rate)} + {cash(r.paise)} = {cash(r.atSite.paise)}
              </Row>
            )}
          </div>
        ) : (
          <Row label={t(eachWords[r.liftBasis])}>
            {cash(r.liftPaise)} {perQuantity(r, t)}
          </Row>
        )}
        <Row label={t("Effective from")}>{dates(r.effective)}</Row>
        <Row label={t("Status")}>
          <PaperState state={r.state} t={t} />
        </Row>
        {r.note && <p className="noteWords muted">{r.note}</p>}
        <Failed t={t} words={error} />
        <div className="noteActs">
          {r.state !== "DRAFT" && (
            <button type="button" onClick={paper}>
              {t("Open approval")}
            </button>
          )}
          {r.mine && (
            <>
              <button type="button" onClick={edit}>
                {t("Edit")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => send((key) => api("mdm/lead-lift/" + r.id + "/release", { method: "POST", body: {}, key }))}
              >
                {t("Send for release")}
              </button>
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}
// What one unit of an item pays for its materials: the quantities of its rate analysis.
function ItemExtra({ data, t }) {
  const [id, pick] = useState(""),
    [height, set] = useState("0"),
    { data: x, error } = useServerData(
      !!id && /^\d{1,3}$/.test(height),
      "mdm/lead-lift/item",
      "",
      { analysisId: id, height, ...askPlace(data.place) },
      "",
      true,
    );
  return (
    <section className="noteCard" data-item-extra>
      <h2 className="sorListHead">{t("In one item")}</h2>
      <div className="sorAsk basicAsk">
        <label>
          {t("Rate analysis")}
          <select value={id} onChange={(e) => pick(e.target.value)}>
            <option value="">{t("Choose")}</option>
            {data.analyses.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} {a.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Floor or height in metres")}
          <input type="number" min="0" max="200" step="1" inputMode="numeric" value={height} onChange={(e) => set(e.target.value)} />
        </label>
      </div>
      {id &&
        (!x ? (
          <Wait error={error} t={t} />
        ) : x.rows.length ? (
          <div className="sorWorking basicAsk">
            <ol>
              {x.rows.map((r, i) => (
                <li key={i}>
                  <span>
                    <b>{r.label}</b>
                    <small>
                      {(r.quantityMilli / 1000).toFixed(3)} {r.unit} · {t("Lead|carriage")} {cash(r.leadPaise)} · {t("Lift")} {cash(r.liftPaise)}
                    </small>
                  </span>
                  <b className="num">{cash(r.leadPaise + r.liftPaise)}</b>
                </li>
              ))}
            </ol>
            <div className="noteRow noteTotal">
              <span>{t("Lead and lift")}</span>
              <b>
                {cash(x.paise)} {t("per {unit}", { unit: x.analysis.unit })}
              </b>
            </div>
          </div>
        ) : (
          <p className="noteEmpty">{t("No material of this item has a lead or a lift at this place.")}</p>
        ))}
    </section>
  );
}
const noSlab = { toKm: "", rupees: "", item: null };
function LeadForm({ data, old, close, done, t }) {
  const [kind, setKind] = useState(old?.kind ?? "LEAD"),
    [code, setCode] = useState(old?.code ?? data.materials[0]?.code ?? ""),
    [carriage, setCarriage] = useState(old?.slabs?.basis ?? "TRANSPORT"),
    [slabs, setSlabs] = useState(
      old?.slabs
        ? old.slabs.list.map((x) => ({
            toKm: x.toM === null ? "" : String(x.toM / 1000),
            rupees: String(x.paise / 100),
            item: x.itemId ? { id: x.itemId, code: x.item } : null,
          }))
        : [noSlab],
    ),
    [lift, setLift] = useState(old?.liftBasis ?? "FLOOR"),
    { busy, error, send } = useSend(done),
    lead = kind === "LEAD",
    material = data.materials.find((m) => m.code === code),
    slab = (i, more) => setSlabs(slabs.map((x, n) => (n === i ? { ...x, ...more } : x)));
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (k) => String(f.get(k) ?? "").trim(),
      release = /** @type {SubmitEvent} */ (e.nativeEvent).submitter?.getAttribute("value") === "send";
    send((key) =>
      api("mdm/lead-lift", {
        method: "POST",
        key,
        body: {
          ...(old && { id: old.id, version: old.version }),
          kind,
          state: data.place.state,
          city: data.place.city ?? undefined,
          code: code || null,
          unit: text("unit") || undefined,
          perMilli: Math.round(Number(text("per") || 1) * 1000),
          includedBasis: text("includedBasis"),
          includedNote: text("includedNote"),
          effective: text("effective"),
          note: text("note"),
          ...(lead
            ? {
                sourceKind: text("sourceKind"),
                sourceName: text("sourceName"),
                leadKm: Number(text("leadKm")),
                includedKm: Number(text("includedKm")),
                carriageBasis: carriage,
                slabs: slabs.map((x, i) => ({
                  toKm: i === slabs.length - 1 ? null : Number(x.toKm),
                  ...(carriage === "BOOK" ? { itemId: x.item?.id } : { paise: paiseOf(x.rupees) }),
                })),
              }
            : { liftBasis: lift, included: Number(text("included")), liftPaise: paiseOf(text("liftRate")) }),
          send: release,
        },
      }),
    );
  }
  return (
    <Overlay title={t(old ? "Edit" : "Add lead or lift") + " · " + data.place.name} close={close} t={t}>
      <form className="jmsPage jmsStack noteForm sorForm" onSubmit={submit}>
        {!old && (
          <DeskTabs label={t("Lead or lift")}>
            {[
              ["LEAD", "Lead|carriage"],
              ["LIFT", "Lift"],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setCode(k === "LEAD" ? (data.materials[0]?.code ?? "") : "");
                }}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
        )}
        <div className="sorAsk">
          <label>
            {t("Material")}
            <select required={lead} value={code} onChange={(e) => setCode(e.target.value)}>
              {!lead && <option value="">{t("Every material")}</option>}
              {data.materials.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {!material && (
            <label>
              {t("Unit")}
              <input name="unit" required maxLength={20} defaultValue={old?.unit} />
            </label>
          )}
          <label>
            {t("Quantity the rate is for")} {material && <small>({material.unit})</small>}
            <input name="per" type="number" required min="0.001" step="0.001" inputMode="decimal" defaultValue={(old?.perMilli ?? 1000) / 1000} />
          </label>
        </div>
        {lead ? (
          <>
            <div className="sorAsk">
              <label>
                {t("Source")}
                <select name="sourceKind" defaultValue={old?.sourceKind}>
                  {Object.entries(leadSources).map(([k, label]) => (
                    <option key={k} value={k}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Name of the source")} <small>({t("optional")})</small>
                <input name="sourceName" maxLength={120} defaultValue={old?.sourceName} />
              </label>
              <label>
                {t("Lead|carriage")} {inKm}
                <input name="leadKm" type="number" required min="0.001" max="3000" step="0.001" inputMode="decimal" defaultValue={old ? old.leadM / 1000 : ""} />
              </label>
              <label>
                {t("In the rate")} {inKm}
                <input name="includedKm" type="number" required min="0" max="3000" step="0.001" inputMode="decimal" defaultValue={old ? old.included / 1000 : ""} />
              </label>
            </div>
            <label>
              {t("Carriage rate from")}
              <select value={carriage} onChange={(e) => setCarriage(e.target.value)}>
                {Object.entries(carriageBases).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="basicQuotes">
              <legend>{t("Slabs of distance. Each kilometre is paid at its own slab.")}</legend>
              {slabs.map((x, i) => {
                const last = i === slabs.length - 1;
                return (
                  <div key={i} className="basicSlab" data-slab={i + 1}>
                    {last ? (
                      <span>{t(i ? "Beyond" : "Every kilometre")}</span>
                    ) : (
                      <label>
                        {t("Up to")} {inKm}
                        <input type="number" required min="0.001" step="0.001" inputMode="decimal" value={x.toKm} onChange={(e) => slab(i, { toKm: e.target.value })} />
                      </label>
                    )}
                    {carriage === "TRANSPORT" ? (
                      <label>
                        {t("Rate for a kilometre")} (₹)
                        <input type="number" required min="0.01" step="0.01" inputMode="decimal" value={x.rupees} onChange={(e) => slab(i, { rupees: e.target.value })} />
                      </label>
                    ) : (
                      <BookItem path="mdm/lead-lift/carriage-items" label="Carriage item of a book" picked={x.item} pick={(item) => slab(i, { item })} t={t} />
                    )}
                    {slabs.length > 1 && (
                      <button type="button" className="sorDrop" aria-label={t("Remove")} onClick={() => setSlabs(slabs.filter((_, n) => n !== i))}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button type="button" className="sorAdd" onClick={() => setSlabs([...slabs.slice(0, -1), noSlab, slabs.at(-1)])}>
                <Plus size={16} aria-hidden="true" />
                {t("Add a slab")}
              </button>
            </fieldset>
          </>
        ) : (
          <div className="sorAsk">
            <label>
              {t("Counted in")}
              <select value={lift} onChange={(e) => setLift(e.target.value)}>
                {Object.entries(liftBases).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t(lift === "FLOOR" ? "Floors in the rate" : "Metres in the rate")}
              <input
                name="included"
                type="number"
                required
                min="0"
                step={lift === "FLOOR" ? "1" : "0.001"}
                inputMode="decimal"
                defaultValue={old ? (old.liftBasis === "FLOOR" ? old.included : old.included / 1000) : ""}
              />
            </label>
            <label>
              {t(lift === "FLOOR" ? "Rate for each floor above" : "Rate for each metre above")} (₹)
              <input name="liftRate" type="number" required min="0.01" step="0.01" inputMode="decimal" defaultValue={old?.liftPaise ? old.liftPaise / 100 : ""} />
            </label>
          </div>
        )}
        <div className="sorAsk">
          <label>
            {t("What the rate includes comes from")}
            <select name="includedBasis" defaultValue={old?.includedBasis ?? "COMPANY"}>
              {Object.entries(includedBases).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Effective from")}
            <input name="effective" type="date" required defaultValue={old?.effective} />
          </label>
        </div>
        <label>
          {t("The note or rule")} ({t("optional")})
          <input name="includedNote" maxLength={200} defaultValue={old?.includedNote} />
        </label>
        <label>
          {t("Note")} ({t("optional")})
          <input name="note" maxLength={200} defaultValue={old?.note} />
        </label>
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button value="save" disabled={busy}>
            {t("Save draft")}
          </button>
          <button className="primary" value="send" disabled={busy}>
            {t("Send for release")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
