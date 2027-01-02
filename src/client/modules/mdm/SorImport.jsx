import { ArrowRight, BookOpenText, Columns3, FileUp, History, ListChecks, ListTree, Save, Send, Sheet, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { bookKinds, bookPath, libraryPath } from "../../../shared/rateSchedules";
import { changeKinds, columnKinds, errorWords, importPath, importType, inputKinds, mostBytes, warningWords } from "../../../shared/sorImport";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Row } from "../ctr/labourParts";
import { Failed, useSend } from "./partners/parts";
import { useRateTabs } from "./RateTabs";
import { LongWords, Pages, PaperState, per, useWords, Wait } from "./sorParts";
import "./rates.css";
import "./sorImport.css";
// The file goes as it is; its facts stand in the address of the request.
async function sendBook(file, facts, key) {
  const response = await fetch("/api/v1/mdm/sor/imports?" + new URLSearchParams(facts), {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": importType, "Idempotency-Key": key },
      body: file,
    }),
    result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error?.message || "Request failed"), { status: response.status });
  return result.data;
}
const steps = ["Upload", "Sheets and columns", "Preview", "Compare", "Save draft", "Release"];
const views = ["sheets", "preview", "compare"];
export default function SorImport({ actor, route, go, scope, hasPath }) {
  const words = useWords(actor),
    { t } = words,
    { rateTools, rateBar } = useRateTabs({ route, scope, go, hasPath, t }),
    id = route.id,
    tab = views.includes(route.tab) ? route.tab : "preview",
    show = (next, more = {}, other = id) => go(importPath, "All", other, scope, { tab: next, ...more }, true);
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader t={t} glyph={<FileUp />} title={t("Import a schedule")} detail={rateBar} back={() => go(id ? importPath : libraryPath, "All", "", scope)} more={rateTools} />
      {id ? <One key={id} {...{ id, tab, show, route, go, scope, words }} /> : <Start {...{ show, route, go, scope, words }} />}
    </section>
  );
}
const Bar = ({ at, t }) => (
  <div className="sorSteps">
    <StepBar steps={steps.map((s) => t(s))} current={at} />
  </div>
);
// ---------- upload, and the imports before ----------
function Start({ show, route, go, scope, words }) {
  const { t, dates } = words,
    page = Number(route.listParams.page ?? 1),
    { data, error } = useServerData(true, "mdm/sor/imports", "", { page: String(page) }, "", true),
    [file, pick] = useState(null),
    [code, choose] = useState(""),
    { busy, error: refused, fail, send } = useSend(({ id }) => show("sheets", {}, id));
  if (!data) return <Wait error={error} t={t} />;
  const { choices } = data,
    known = choices.books.find((b) => b.code === code);
  function submit(e) {
    e.preventDefault();
    if (!file) return fail("Choose the Excel file");
    if (file.size > mostBytes) return fail("The file is larger than 25 MB");
    const f = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()])),
      facts = known ? { ...f, code: known.code, authority_id: known.authority, discipline: known.discipline, book_kind: known.kind } : f;
    send((key) => sendBook(file, { ...facts, fileName: file.name }, key));
  }
  const list = (label, name, options, value = "") => (
    <label>
      {t(label)}
      <select name={name} required defaultValue={value}>
        <option value="" disabled>
          {t("Choose")}
        </option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {t(text)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <Bar at={0} t={t} />
      <form className="jmsStack noteForm sorForm" onSubmit={submit}>
        <section className="noteCard notePad jmsStack">
          <div className="sorAsk">
            <label>
              {t("Book")}
              <select value={code} onChange={(e) => choose(e.target.value)}>
                <option value="">{t("A new book")}</option>
                {choices.books.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.title || b.code} · {b.year}
                  </option>
                ))}
              </select>
            </label>
            {!known && (
              <>
                {list("Authority", "authority_id", choices.authorities.map((a) => [a.id, a.name]))}
                {list("Discipline", "discipline", choices.disciplines.map((d) => [d.code, d.name]))}
                {list("Kind", "book_kind", Object.entries(bookKinds))}
                <label>
                  {t("Book code")}
                  <input name="code" required maxLength={40} autoCapitalize="characters" />
                </label>
                <label>
                  {t("Name of the book")}
                  <input name="title" required maxLength={200} />
                </label>
              </>
            )}
          </div>
          <div className="sorAsk" key={code}>
            <label>
              {t("Year")}
              <input name="year_label" required maxLength={40} placeholder="2026-27" />
            </label>
            <label>
              {t("Effective from")}
              <input name="effective_from" type="date" required />
            </label>
            <label>
              {t("Region")}
              <input name="region_label" required maxLength={60} defaultValue={known?.region} />
            </label>
            <label>
              {t("State")} ({t("optional")})
              <select name="state_code" defaultValue={known?.state ?? ""}>
                <option value="">{t("All India")}</option>
                {choices.states.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="sorFile">
            {t("Excel file of the book")}
            <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => pick(e.target.files[0] ?? null)} />
          </label>
          <p className="noteWords muted">{t("The file as the department published it: .xlsx, .xls or .csv, up to 25 MB.")}</p>
        </section>
        <Failed t={t} words={refused} />
        <div className="noteActs">
          <button className="primary" disabled={busy}>
            <FileUp size={16} aria-hidden="true" />
            {t("Read the file")}
          </button>
        </div>
      </form>
      {data.rows.length > 0 && (
        <section className="noteCard">
          <DeskSection title={t("Imports")} icon={History} count={data.total}>
            <ul className="sorImports">
              {data.rows.map((r) => (
                <li key={r.id} data-import={r.code + " " + r.year}>
                  <div>
                    <button type="button" className="sorCode" onClick={() => show("preview", {}, r.id)}>
                      {r.title || r.code} · {r.year}
                    </button>
                    <PaperState state={r.book?.state ?? "DRAFT"} t={t} />
                  </div>
                  <p>{r.file}</p>
                  <small>
                    {[t("{n} items", { n: r.counts.items }), t("Errors: {n}", { n: r.counts.errors }), r.by, dates(r.at.slice(0, 10))].join(" · ")}
                  </small>
                </li>
              ))}
            </ul>
            <Pages {...data} turn={(n) => go(importPath, "All", "", scope, { page: String(n) }, true)} t={t} />
          </DeskSection>
        </section>
      )}
    </>
  );
}
// ---------- one file, from its columns to the draft ----------
function One({ id, tab, show, route, go, scope, words }) {
  const { t, dates } = words,
    [rev, bump] = useState(0),
    { category = "CHANGED", page = "1" } = route.listParams,
    path = "mdm/sor/imports/" + id,
    { data, error } = useServerData(true, path + (tab === "sheets" ? "" : "/" + tab), "", tab === "compare" ? { kind: category, page } : undefined, String(rev) + tab),
    save = useSend(() => bump((n) => n + 1));
  if (!data) return <Wait error={error} t={t} />;
  const saved = data.state === "SAVED",
    sent = saved && !["DRAFT", "RETURNED"].includes(data.book.state),
    clean = data.counts.errors === 0;
  return (
    <>
      <Bar at={sent ? 6 : saved ? 5 : 1 + views.indexOf(tab)} t={t} />
      <div className="noteCard sorHead">
        <div className="noteBand">
          <div>
            <small>
              {t(data.authority)} · {t(data.discipline)}
            </small>
            <strong>
              {data.title || data.code} {data.year}
            </strong>
          </div>
          <PaperState state={data.book?.state ?? "DRAFT"} t={t} />
        </div>
      </div>
      {tab === "sheets" ? (
        <Sheets key={data.version} {...{ data, path, show, words }} />
      ) : (
        <>
          <DeskTabs label={t("Import a schedule")}>
            {[
              ["sheets", "Sheets and columns"],
              ["preview", "Preview"],
              ["compare", "Compare"],
            ].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={tab === key} onClick={() => show(key)}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {tab === "preview" ? <Preview {...{ data, path, words }} again={() => bump((n) => n + 1)} /> : <Compare {...{ data, show, words }} />}
          <Failed t={t} words={save.error} />
          <div className="noteActs sorActs sorSave">
            {saved ? (
              <>
                <button type="button" onClick={() => go(bookPath, "All", data.book.id, scope)}>
                  <BookOpenText size={16} aria-hidden="true" />
                  {t("Open the book")}
                </button>
                {!sent && (
                  <button type="button" className="primary" disabled={save.busy} onClick={() => save.send((key) => api("mdm/sor/books/" + data.book.id + "/release", { method: "POST", body: {}, key }))}>
                    <Send size={16} aria-hidden="true" />
                    {t("Send for release")}
                  </button>
                )}
              </>
            ) : tab === "preview" ? (
              <button type="button" className="primary" onClick={() => show("compare")}>
                {t("Compare")}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="primary" disabled={save.busy || !clean || !data.mine} onClick={() => save.send((key) => api(path + "/apply", { method: "POST", body: {}, key }))}>
                <Save size={16} aria-hidden="true" />
                {t("Save draft edition")}
              </button>
            )}
          </div>
          {!saved && !clean && tab === "compare" && <p className="noteWords muted">{t("Correct the errors of the file first")}</p>}
          <p className="noteWords muted sorWho">{[data.by, dates(data.at.slice(0, 10))].join(" · ")}</p>
        </>
      )}
    </>
  );
}
// Which sheets count, and what each column of them is.
function Sheets({ data, path, show, words }) {
  const { t } = words,
    phone = usePhone(),
    [sheets, set] = useState(data.sheets),
    [touched, touch] = useState(false),
    { busy, error, send } = useSend(() => show("preview")),
    change = (name, more) => {
      touch(true);
      set((all) => all.map((x) => (x.name === name ? { ...x, ...more } : x)));
    },
    column = (sheet, at, more) => change(sheet.name, { columns: sheet.columns.map((c) => (c.at === at ? { ...c, ...more } : c)) });
  const forward = () =>
    touched
      ? send((key) => api(path + "/map", { method: "PUT", key, body: { version: data.version, sheets: sheets.map(({ name, use, header, columns }) => ({ name, use, header, columns: columns.map(({ at, as, region }) => ({ at, as, region })) })) } }))
      : show("preview");
  const facts = (
    <section className="noteCard">
      <Row label={t("File")}>
        {data.file.url ? (
          <a className="partnerFile" href={data.file.url}>
            <Sheet size={16} aria-hidden="true" />
            {data.file.name}
          </a>
        ) : (
          data.file.name
        )}
      </Row>
      <Row label={t("Check code of the file")}>{data.file.sha256.slice(0, 16)}</Row>
      {data.mappedFrom && (
        <p className="noteWords">
          <span className="noteState" data-tone="good">
            {t("Columns as in {year}", { year: data.mappedFrom })}
          </span>
        </p>
      )}
    </section>
  );
  const next = (
    <div className="noteActs sorActs">
      <button type="button" className="primary" disabled={busy || !sheets.some((x) => x.use)} onClick={forward}>
        {t("Preview")}
        <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
  if (phone)
    return (
      <>
        {facts}
        <p className="noteCard notePad">{t("Choose the sheets and their columns on a computer. The phone shows the result.")}</p>
        {next}
      </>
    );
  return (
    <>
      {facts}
      {sheets.map((sheet) => (
        <section className="noteCard" key={sheet.name} data-sheet={sheet.name}>
          <DeskSection title={sheet.name} icon={Columns3} count={sheet.rows} initial={sheet.use}>
            <div className="sorSheetHead">
              <label className="sorTick">
                <input type="checkbox" checked={sheet.use} disabled={!data.canChange || !sheet.header} onChange={(e) => change(sheet.name, { use: e.target.checked })} />
                {t("Read this sheet")}
              </label>
              <span className="muted">{sheet.header ? t("The heading is row {n}", { n: sheet.header }) : t("No heading was found")}</span>
            </div>
            {sheet.header && (
              <div className="sorGrid">
                <table data-no-cards="">
                  <thead>
                    <tr>
                      {sheet.columns.map((c) => (
                        <th key={c.at} scope="col">
                          <select aria-label={t("What {name} is", { name: c.label || String(c.at + 1) })} value={c.as} disabled={!data.canChange || !sheet.use} data-kind={c.as} onChange={(e) => column(sheet, c.at, { as: e.target.value, region: e.target.value === "REGION" ? c.region || c.label : null })}>
                            {Object.entries(columnKinds).map(([k, label]) => (
                              <option key={k} value={k}>
                                {t(label)}
                              </option>
                            ))}
                          </select>
                          {c.as === "REGION" && <input aria-label={t("Region")} value={c.region ?? ""} maxLength={60} disabled={!data.canChange || !sheet.use} onChange={(e) => column(sheet, c.at, { region: e.target.value })} />}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.first.map((r) => (
                      <tr key={r.n} data-heading={r.n <= sheet.last || undefined}>
                        {r.cells.map((cell, i) => (
                          <td key={i}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DeskSection>
        </section>
      ))}
      <Failed t={t} words={error} />
      {next}
    </>
  );
}
function Preview({ data, path, again, words }) {
  const { t } = words,
    { counts } = data,
    { busy, error, send } = useSend(again),
    // An unknown word is corrected once for all its rows.
    unknown = [...new Set(data.errors.filter((e) => e.kind === "UNIT").map((e) => e.value))],
    give = (word, unit) => send((key) => api(path + "/map", { method: "PUT", key, body: { version: data.version, units: { ...data.units, [word]: unit } } }));
  return (
    <>
      <dl className="sorTiles">
        {[
          ["Chapters", counts.chapters],
          ["Items", counts.items, t("Headings: {n}", { n: counts.heads }) + " · " + t("With a rate: {n}", { n: counts.priced })],
          ["Errors", counts.errors],
          ["Warnings", counts.warnings],
        ].map(([label, n, small]) => (
          <div className="noteCard" key={label} data-tile={label} data-bad={(label === "Errors" && n > 0) || undefined}>
            <dt>{t(label)}</dt>
            <dd>{n}</dd>
            {small && <small>{small}</small>}
          </div>
        ))}
      </dl>
      {(counts.joined > 0 || data.unitsChanged.length > 0) && (
        <p className="noteWords muted sorNote">
          {[counts.joined > 0 && t("Rows joined to the words above them: {n}", { n: counts.joined }), ...data.unitsChanged.map((u) => u.from + " → " + u.to + " (" + u.n + ")")].filter(Boolean).join(" · ")}
        </p>
      )}
      {unknown.length > 0 && data.canChange && (
        <section className="noteCard notePad jmsStack" data-units="">
          <b>{t("Units that are not known")}</b>
          <div className="sorAsk">
            {unknown.map((word) => (
              <label key={word}>
                {word}
                <select value="" disabled={busy} onChange={(e) => give(word, e.target.value)}>
                  <option value="">{t("Choose the unit")}</option>
                  {data.knownUnits.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </section>
      )}
      <Failed t={t} words={error} />
      <Faults bad list={data.errors} total={counts.errors} known={errorWords} note="Correct them in the file and read it again." t={t} />
      <Faults list={data.warnings} total={counts.warnings} known={warningWords} t={t} />
      <section className="noteCard">
        <DeskSection title={t("As it will be saved")} icon={ListTree} count={data.rows.length + data.more}>
          <table className="sorTable" data-no-cards="">
            <thead>
              <tr>
                <th scope="col">{t("Code")}</th>
                <th scope="col">{t("Description")}</th>
                <th scope="col" className="num">
                  {t("Rate")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.code} data-code={r.code} className={r.heading ? "sorHeading" : undefined} data-gone={r.deleted || undefined}>
                  <th scope="row">{r.code}</th>
                  <td className="sorWords" colSpan={r.heading ? 2 : 1}>
                    <LongWords text={r.words} t={t} />
                    {r.regions && (
                      <small>
                        {Object.entries(r.regions)
                          .map(([k, v]) => k + " " + cash(v))
                          .join(" · ")}
                      </small>
                    )}
                    {r.inputs.length > 0 && (
                      <small>{r.inputs.map((i) => t(inputKinds[i.kind]) + ": " + i.text + " " + i.quantityMilli / 1000 + " " + i.unit).join(" · ")}</small>
                    )}
                    <small className="muted">
                      {r.sheet} · {t("row {n}", { n: r.row })}
                    </small>
                  </td>
                  {!r.heading && <td className="num sorRate">{r.deleted ? t("Deleted") : r.rate ? per(r.rate, r.unit, t) : r.note || t("Not priced")}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {data.more > 0 && <p className="noteWords muted">{t("{n} more rows are read and not shown here", { n: data.more })}</p>}
        </DeskSection>
      </section>
    </>
  );
}
function Faults({ bad = false, list, total, known, note = "", t }) {
  if (!total) return null;
  const title = bad ? "Errors" : "Warnings";
  return (
    <section className="noteCard" data-faults={title}>
      <DeskSection title={t(title)} icon={bad ? TriangleAlert : ListChecks} count={total} initial={bad || total <= 5}>
        <ul className="sorFaults">
          {list.map((e, i) => (
            <li key={i}>
              <b>{t(known[e.kind])}</b>
              {e.value && <span>{e.value}</span>}
              <small>
                {e.sheet} · {t("row {n}", { n: e.row })} · {t(e.column)}
              </small>
            </li>
          ))}
        </ul>
        {note && <p className="noteWords muted">{t(note)}</p>}
      </DeskSection>
    </section>
  );
}
function Compare({ data, show, words }) {
  const { t } = words;
  if (!data.last) return <p className="noteCard notePad">{t("This book has no released edition yet, so every item is new.")}</p>;
  return (
    <section className="noteCard" data-compare={data.kind}>
      <div className="sorListHead">
        <b>{t("Compare with {year}", { year: data.last.year })}</b>
        {data.changes.alerts > 0 && (
          <span className="noteState" data-tone="bad">
            {t("More than {n} %: {count}", { n: data.alertPercent, count: data.changes.alerts })}
          </span>
        )}
      </div>
      <DeskTabs label={t("Compare")} className="sorKinds">
        {Object.entries(changeKinds).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={k === data.kind} onClick={() => show("compare", { category: k })}>
            {t(label)} · {data.changes[k]}
          </button>
        ))}
      </DeskTabs>
      {data.rows.length > 0 ? (
        <table className="sorTable" data-no-cards="">
          <thead>
            <tr>
              <th scope="col">{t("Code")}</th>
              <th scope="col">{t("Description")}</th>
              <th scope="col" className="num">
                {t("Rate")} {data.year}
              </th>
              <th scope="col" className="num">
                {data.last.year}
              </th>
              <th scope="col" className="num">
                {t("Change")}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.code} data-code={r.code}>
                <th scope="row">{r.code}</th>
                <td className="sorWords">
                  <LongWords text={r.words} t={t} />
                  {r.oldWords && (
                    <small>
                      {t("Old")}: <LongWords text={r.oldWords} t={t} />
                    </small>
                  )}
                </td>
                <td className="num sorRate">{r.rate == null ? "—" : r.rate ? per(r.rate, r.unit, t) : t("Not priced")}</td>
                <td className="num sorOld" data-label={data.last.year}>
                  {r.oldRate == null ? "—" : r.oldUnit !== r.unit ? per(r.oldRate, r.oldUnit, t) : cash(r.oldRate)}
                </td>
                <td className="num sorChange">
                  {r.percent ? (
                    <span className="noteState" data-tone={r.alert ? "bad" : undefined}>
                      {t(r.percent > 0 ? "Up" : "Down")} {Math.abs(r.percent).toFixed(2)} %
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="noteEmpty">{t("No matching items")}</p>
      )}
      <Pages {...data} turn={(n) => show("compare", { category: data.kind, page: String(n) })} t={t} />
    </section>
  );
}
