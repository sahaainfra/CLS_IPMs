import { FileText, Plus, TrendingUp } from "lucide-react";
import { useState } from "react";
import {
  editionType,
  indexPath,
  indexText,
  libraryPath,
} from "../../../shared/rateSchedules";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { Row, Word } from "../ctr/labourParts";
import { Failed, PickPaper, sendPapers, useSend } from "./partners/parts";
import { useRateTabs } from "./RateTabs";
import { Pages, PaperState, useWords, Wait } from "./sorParts";
import "./rates.css";
// The percentages that the authorities give for a place and from a day, over the
// base of one edition. A new one is a new row; the older ones stay.
export default function CostIndex({ actor, route, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    { rateTools, rateBar } = useRateTabs({ route, scope, go, hasPath, t }),
    { itemType = "", search = "", page = "1" } = route.listParams,
    [rev, bump] = useState(0),
    [form, edit] = useState(null),
    [opened, open] = useState(null),
    [place, write] = useState(search),
    { data, error } = useServerData(
      true,
      "mdm/sor/cost-index",
      "",
      {
        page,
        ...(itemType && { authority: itemType }),
        ...(search && { place: search }),
        ...(route.id && { id: route.id }),
      },
      String(rev),
      true,
    ),
    show = (more) =>
      go(
        indexPath,
        "All",
        "",
        scope,
        Object.fromEntries(
          Object.entries({ itemType, search, ...more }).filter(([, v]) => v),
        ),
        true,
      ),
    refresh = () => {
      edit(null);
      open(null);
      bump((n) => n + 1);
    };
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        glyph={<TrendingUp />}
        title={t("Cost index")}
        detail={rateBar}
        back={() => go(libraryPath, "All", "", scope)}
        primary={
          data?.canDraft ? (
            <button type="button" onClick={() => edit({})}>
              <Plus size={16} aria-hidden="true" />
              {t("Add cost index")}
            </button>
          ) : null
        }
        more={rateTools}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          {!data.on && (
            <p role="note" className="noteCard notePad">
              {t("Cost indexes are switched off")}
            </p>
          )}
          <Toolbar
            t={t}
            active={!!itemType}
            search={
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  show({ search: place.trim() });
                }}
              >
                <input
                  type="search"
                  list="sorPlaces"
                  enterKeyHint="search"
                  maxLength={80}
                  value={place}
                  aria-label={t("Search a place")}
                  placeholder={t("Search a place")}
                  onChange={(e) => {
                    write(e.target.value);
                    if (
                      (!e.target.value && search) ||
                      data.places.includes(e.target.value)
                    )
                      show({ search: e.target.value });
                  }}
                />
                <datalist id="sorPlaces">
                  {data.places.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </form>
            }
            filters={
              <select
                aria-label={t("Authority")}
                value={itemType}
                onChange={(e) => show({ itemType: e.target.value })}
              >
                <option value="">{t("All authorities")}</option>
                {data.authorities.map((a) => (
                  <option key={a.id} value={a.id}>
                    {t(a.name)}
                  </option>
                ))}
              </select>
            }
          />
          <section className="noteCard">
            <table className="sorTable sorIndexes" data-no-cards="">
              <thead>
                <tr>
                  <th scope="col">{t("Place")}</th>
                  <th scope="col">{t("Book")}</th>
                  <th scope="col" className="num">
                    {t("Cost index")}
                  </th>
                  <th scope="col">{t("Effective from")}</th>
                  <th scope="col">{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} data-index={r.place + " " + r.year}>
                    <th scope="row">
                      <button
                        type="button"
                        className="sorCode"
                        onClick={() => open(r)}
                      >
                        {r.place}
                      </button>
                    </th>
                    <td className="sorWords">
                      {bookOf(r, t)}
                      <small>{t(r.authority)}</small>
                    </td>
                    <td className="num sorRate">{indexText(r.milli)}</td>
                    <td className="sorFrom">{dates(r.from)}</td>
                    <td className="sorState">
                      {r.counts ? (
                        <Word t={t} text="In force" good />
                      ) : (
                        <PaperState state={r.state} t={t} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && (
              <p className="noteEmpty">{t("No cost index yet")}</p>
            )}
            <Pages {...data} turn={(n) => show({ page: String(n) })} t={t} />
          </section>
        </>
      )}
      {opened && (
        <Detail
          {...{ r: opened, refresh, t, dates }}
          close={() => open(null)}
          edit={() => {
            open(null);
            edit(opened);
          }}
          paper={() =>
            go("/work/approvals", "All", opened.id, data.project, {
              q: editionType,
            })
          }
        />
      )}
      {form && (
        <IndexForm
          {...{ data, actor, t }}
          old={form.id ? form : null}
          close={() => edit(null)}
          done={refresh}
        />
      )}
    </section>
  );
}
const bookOf = (r, t) =>
  (r.code ?? t("Every book of the authority")) + " · " + r.year;
function Detail({ r, close, edit, paper, refresh, t, dates }) {
  const { busy, error, send } = useSend(refresh);
  return (
    <Overlay title={t("Cost index") + " · " + r.place} close={close} t={t}>
      <div className="jmsPage jmsStack notePage sorSheet">
        <Row label={t("Cost index")}>{indexText(r.milli)}</Row>
        <Row label={t("Authority")}>{t(r.authority)}</Row>
        <Row label={t("Book")}>{bookOf(r, t)}</Row>
        <Row label={t("Effective from")}>{dates(r.from)}</Row>
        <Row label={t("Status")}>
          <PaperState state={r.state} t={t} />
        </Row>
        {r.circular && <Row label={t("Circular")}>{r.circular}</Row>}
        {r.file?.url && (
          <Row label={t("File")}>
            <a
              className="partnerFile"
              href={r.file.url}
              target="_blank"
              rel="noreferrer"
            >
              <FileText size={16} aria-hidden="true" />
              {r.file.name}
            </a>
          </Row>
        )}
        <Row label={t("Made by")}>{r.maker}</Row>
        {r.note && <p className="noteWords muted">{r.note}</p>}
        <Failed t={t} words={error} />
        <div className="noteActs">
          {!["DRAFT", "APPROVED"].includes(r.state) && (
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
                onClick={() =>
                  send((key) =>
                    api("mdm/sor/cost-index/" + r.id + "/release", {
                      method: "POST",
                      body: {},
                      key,
                    }),
                  )
                }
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
function IndexForm({ data, old, actor, close, done, t }) {
  const [authority, choose] = useState(
      old?.authorityId ?? data.authorities[0]?.id ?? "",
    ),
    [state, setState] = useState(old?.stateCode ?? ""),
    [picked, pick] = useState(null),
    { busy, error, send } = useSend(done),
    editions = data.authorities.find((a) => a.id === authority)?.editions ?? [],
    // A value names a year, and a book of it or every book.
    value = (code, year) => JSON.stringify([code, year]);
  function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      text = (k) => String(f.get(k) ?? "").trim(),
      [code, year] = JSON.parse(text("edition")),
      release =
        /** @type {SubmitEvent} */ (e.nativeEvent).submitter?.getAttribute(
          "value",
        ) === "send";
    send(async (key) => {
      const papers = picked
        ? await sendPapers(actor, data.project, { file: picked })
        : null;
      return api("mdm/sor/cost-index", {
        method: "POST",
        key,
        body: {
          ...(old && { id: old.id, version: old.version }),
          authority_id: authority,
          code,
          year_label: year,
          place: text("place"),
          state_code: state || null,
          index_milli: Math.round(Number(text("percent")) * 1000),
          effective_from: text("from"),
          circular: text("circular"),
          source_note: text("note"),
          fileId: papers?.file.fileId ?? old?.file?.id ?? null,
          send: release,
        },
      });
    });
  }
  return (
    <Overlay
      title={t(old ? "Edit cost index" : "Add cost index")}
      close={close}
      t={t}
    >
      <form className="jmsPage jmsStack noteForm sorForm" onSubmit={submit}>
        <label>
          {t("Authority")}
          <select
            required
            value={authority}
            onChange={(e) => choose(e.target.value)}
          >
            {data.authorities.map((a) => (
              <option key={a.id} value={a.id}>
                {t(a.name)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Book")}
          <select
            key={authority}
            name="edition"
            required
            defaultValue={old ? value(old.code, old.year) : undefined}
          >
            {editions.map((x) => (
              <option key={value(x.code, x.year)} value={value(x.code, x.year)}>
                {x.code} {x.year}
              </option>
            ))}
            {[...new Set(editions.map((x) => x.year))].map((year) => (
              <option key={value(null, year)} value={value(null, year)}>
                {t("Every book of the authority")} {year}
              </option>
            ))}
          </select>
        </label>
        <div className="sorAsk">
          <label>
            {t("State")}
            <select value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {data.states.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("City or district")}
            <input
              name="place"
              required
              maxLength={80}
              list="sorDistricts"
              defaultValue={old?.place}
            />
            <datalist id="sorDistricts">
              {[
                ...new Set([
                  ...data.places,
                  ...data.districts
                    .filter((d) => !state || d.state === state)
                    .map((d) => d.name),
                ]),
              ].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            {t("Cost index")} (%)
            <input
              name="percent"
              type="number"
              required
              min="0.001"
              max="1000"
              step="0.001"
              inputMode="decimal"
              defaultValue={old ? old.milli / 1000 : ""}
            />
          </label>
          <label>
            {t("Effective from")}
            <input name="from" type="date" required defaultValue={old?.from} />
          </label>
        </div>
        <p className="partnerNote">
          {t("112 % means 12 % above the rates of the book.")}
        </p>
        <label>
          {t("Circular number")} ({t("optional")})
          <input name="circular" maxLength={200} defaultValue={old?.circular} />
        </label>
        <label>
          {t("Note")} ({t("optional")})
          <input name="note" maxLength={200} defaultValue={old?.note} />
        </label>
        <PickPaper
          label="Circular"
          has={!!old?.file}
          {...{ picked, pick, actor, t }}
          projectId={data.project}
        />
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
