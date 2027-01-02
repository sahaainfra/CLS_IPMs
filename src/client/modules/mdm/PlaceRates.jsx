// The basic rates of a place: each resource with our rate, the level it comes from and
// the book's own basic rate beside it.
import { Calculator, Copy, FileText, Plus, Route } from "lucide-react";
import { useState } from "react";
import { leadPath, rateLevels, rateLibraryPath, resourceKinds } from "../../../shared/basicRates";
import { bookPath } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { Row, Word } from "../ctr/labourParts";
import { Failed, useSend } from "./partners/parts";
import { RateForm } from "./RateForm";
import { RateSheetView } from "./RateSheet";
import { HeadAction, Pages, PaperState, Wait, per, useWords } from "./sorParts";
import { PlaceFields, PlaceSwitch, askPlace, placeBody, placeKey, projectRates, readPlace, share, sourceWords } from "./placeParts";
import "./rates.css";
import "./basicRates.css";
export default function PlaceRates({ actor, route, go, scope, hasPath, rateTools, rateBar }) {
  const { t, dates } = useWords(actor),
    { category, itemType = "", search = "", page = "1" } = route.listParams,
    place = readPlace(category || "CENTRAL"),
    sheetId = route.tab === "sheet" ? route.id : "",
    [rev, bump] = useState(0),
    [words, write] = useState(search),
    [opened, open] = useState(null),
    [form, edit] = useState(null),
    [copying, copy] = useState(false),
    { data, error } = useServerData(
      true,
      "mdm/resource-rates",
      "",
      { ...askPlace(place), page, ...(itemType && { kind: itemType }), ...(search && { search }) },
      String(rev),
      true,
    ),
    show = (more, sheet = "") =>
      go(
        rateLibraryPath,
        "All",
        sheet,
        scope,
        {
          ...Object.fromEntries(Object.entries({ category, itemType, search, ...more }).filter(([, v]) => v)),
          ...(sheet && { tab: "sheet" }),
        },
        true,
      ),
    refresh = (answer) => {
      edit(null);
      copy(false);
      open(null);
      bump((n) => n + 1);
      // A new place opens after its first draft; a sheet opens after it is written.
      if (answer?.place) show({ category: placeKey(answer.place), itemType: "", search: "", page: "" }, answer.id);
      else if (answer?.id) show({}, answer.id);
    };
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        glyph={<Calculator />}
        title={t("Basic rates")}
        detail={rateBar}
        back={() => go("/mdm/home")}
        primary={
          data?.canDraft ? <HeadAction icon={Plus} label={t("Add rate")} onClick={() => edit({ place: data.place })} /> : null
        }
        secondary={rateTools}
        more={
          <>
            {data?.leadOn && hasPath(leadPath) && (
              <button type="button" onClick={() => go(leadPath, "All", "", scope, place.state ? { category } : {})}>
                <Route size={16} aria-hidden="true" />
                {t("Lead and lift")}
              </button>
            )}
            {data?.canDraft && place.level === "CITY" && (
              <button type="button" onClick={() => copy(true)}>
                <Copy size={16} aria-hidden="true" />
                {t("Copy to another city")}
              </button>
            )}
          </>
        }
      />
      <PlaceSwitch
        t={t}
        first={[projectRates, ["CENTRAL||", "Central"]]}
        places={data?.places ?? []}
        value={placeKey(place)}
        choose={(key) => {
          write("");
          go(rateLibraryPath, "All", "", scope, key ? { category: key } : {});
        }}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <dl className="basicFigures">
            {[
              ["Rates here", data.total],
              ["Out of date here", data.stale],
              ["Out of date in all places", data.staleEverywhere],
            ].map(([label, n]) => (
              <div key={label} data-figure={label}>
                <dt>{t(label)}</dt>
                <dd>{n}</dd>
              </div>
            ))}
          </dl>
          {data.sheets.length > 0 && (
            <section className="noteCard" data-sheets>
              <h2 className="sorListHead">{t("Not released yet")}</h2>
              <ul className="sorFound">
                {data.sheets.map((x) => (
                  <li key={x.id} data-sheet={x.reference}>
                    <div>
                      <button type="button" className="sorCode" onClick={() => show({}, x.id)}>
                        {x.reference}
                      </button>
                      <PaperState state={x.state} t={t} />
                    </div>
                    <p>
                      {t("{n} rates", { n: x.lines })} · {x.maker}
                      {x.copiedFrom && " · " + t("Copied from {city}", { city: x.copiedFrom })}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Toolbar
            t={t}
            active={!!itemType}
            search={
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  show({ search: words.trim(), page: "" });
                }}
              >
                <input
                  type="search"
                  enterKeyHint="search"
                  maxLength={80}
                  value={words}
                  aria-label={t("Search a resource")}
                  placeholder={t("Search a resource")}
                  onChange={(e) => {
                    write(e.target.value);
                    if (!e.target.value && search) show({ search: "", page: "" });
                  }}
                />
              </form>
            }
            filters={
              <select aria-label={t("Kind")} value={itemType} onChange={(e) => show({ itemType: e.target.value, page: "" })}>
                <option value="">{t("All kinds")}</option>
                {Object.entries(resourceKinds).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            }
          />
          <section className="noteCard">
            <table className="sorTable basicTable" data-no-cards="">
              <thead>
                <tr>
                  <th scope="col">{t("Resource")}</th>
                  <th scope="col" className="num">
                    {t("Our rate")}
                  </th>
                  <th scope="col">{t("Level used")}</th>
                  <th scope="col" className="num">
                    {t("Basic rate of the book")}
                  </th>
                  <th scope="col" className="num basicDiff">
                    {t("Difference")}
                  </th>
                  <th scope="col">{t("Date")}</th>
                  <th scope="col">{t("Status")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} data-rate={r.code}>
                    <th scope="row">
                      <button type="button" className="sorCode" onClick={() => open(r)}>
                        {r.name}
                      </button>
                      <small>{sourceWords(r, t, dates)}</small>
                    </th>
                    <td className="num sorRate">
                      {cash(r.paise)}
                      <small>{t("per {unit}", { unit: r.unit })}</small>
                    </td>
                    <td className="basicLevel">{levelWords(r, t)}</td>
                    <td className="num basicBook" data-label={t("Book")}>
                      {r.book ? (
                        <>
                          {cash(r.book.paise)}
                          <small>
                            {r.book.book} {r.book.year}
                          </small>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="num basicDiff">{r.book?.diffBp == null ? "—" : share(r.book.diffBp)}</td>
                    <td className="basicDay">{dates(r.effective)}</td>
                    <td className="basicState">
                      <Word t={t} text={r.stale ? "Out of date" : "Current"} good={!r.stale} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && (
              <p className="noteEmpty">{t(search || itemType ? "Nothing found" : "No basic rate at this place yet")}</p>
            )}
            <Pages {...data} turn={(n) => show({ page: String(n) })} t={t} />
          </section>
        </>
      )}
      {opened && (
        <Detail
          {...{ r: opened, place: data.place, t, dates, go, scope, hasPath }}
          close={() => open(null)}
          change={
            data.canDraft
              ? () => {
                  open(null);
                  edit({ place: data.place, line: opened });
                }
              : null
          }
        />
      )}
      {form && data && (
        <RateForm
          {...{ actor, t, form }}
          states={data.states}
          places={data.places}
          sheets={data.sheets}
          close={() => edit(null)}
          done={refresh}
        />
      )}
      {copying && <CopyForm {...{ data, t }} close={() => copy(false)} done={refresh} />}
      {/* One window at a time: the sheet comes back when its form closes. */}
      {sheetId && !form && (
        <RateSheetView
          {...{ actor, id: sheetId, go, rev }}
          close={() => show({})}
          done={refresh}
          edit={(f) => edit(f)}
        />
      )}
    </section>
  );
}
const levelWords = (r, t) => t(r.levelWord) + (r.level === "CENTRAL" ? "" : " · " + r.levelPlace);
// One rate: every level that has it, the quotations behind it, and the book.
function Detail({ r, place, close, change, go, scope, hasPath, t, dates }) {
  const { data, error } = useServerData(true, "mdm/resource-rates/lookup", "", { code: r.code, ...askPlace(place) }, "", true);
  return (
    <Overlay title={r.name} close={close} t={t}>
      <div className="jmsPage jmsStack notePage sorSheet">
        <Row label={t("Our rate")}>{per(r.paise, r.unit, t)}</Row>
        <Row label={t("Level used")}>{levelWords(r, t)}</Row>
        <Row label={t("Source")}>{sourceWords(r, t, dates)}</Row>
        <Row label={t("Date")}>{dates(r.effective)}</Row>
        <Row label={t("Rate sheet")}>{r.sheet}</Row>
        {r.atSource && <p className="noteWords muted">{t("The rate is at the source. Its carriage is in Lead and lift.")}</p>}
        {r.quotes && <Quotes list={r.quotes} t={t} dates={dates} />}
        {data ? (
          <div className="sorWorking" data-steps>
            <ol>
              {data.steps.map((x) => (
                <li key={x.level} data-used={x.used || undefined}>
                  <span>
                    <b>{t(rateLevels[x.level])}</b>
                    <small>{[x.level !== "CENTRAL" && x.place, x.effective && dates(x.effective)].filter(Boolean).join(" · ")}</small>
                  </span>
                  <b className="num">{x.paise === null ? t("No rate") : cash(x.paise)}</b>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <Wait error={error} t={t} />
        )}
        {r.book && (
          <div className="sorWorking" data-book>
            <div className="noteRow">
              <span>
                {t("Basic rate of the book")} · {r.book.book} {r.book.year} {r.book.itemCode}
              </span>
              <b>{per(r.book.paise, r.book.unit, t)}</b>
            </div>
            {r.book.diffBp === null ? (
              <p className="noteWords muted">{t("The book has another unit, so the two are not compared.")}</p>
            ) : (
              <Row label={t("Ours against the book")}>{share(r.book.diffBp)}</Row>
            )}
            {r.book.index && (
              <Row label={t("With the cost index of the place")}>
                {cash(r.book.index.paise)}
                {r.book.index.diffBp !== null && " · " + share(r.book.index.diffBp)}
              </Row>
            )}
          </div>
        )}
        <div className="noteActs">
          {r.book && hasPath(bookPath) && (
            <button type="button" onClick={() => go(bookPath, "All", r.book.bookId, scope)}>
              <FileText size={16} aria-hidden="true" />
              {t("Open the book")}
            </button>
          )}
          {change && (
            <button type="button" className="primary" onClick={change}>
              {t("New rate")}
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
const Quotes = ({ list, t, dates }) => (
  <div className="sorWorking" data-quotes>
    <ol>
      {list.map((x) => (
        <li key={x.supplier}>
          <span>
            <b>{x.supplier}</b>
            <small>{[dates(x.date), x.chosen && t("Chosen")].filter(Boolean).join(" · ")}</small>
          </span>
          <b className="num">{cash(x.paise)}</b>
        </li>
      ))}
    </ol>
  </div>
);
function CopyForm({ data, close, done, t }) {
  const [to, set] = useState({ state: data.place.state, city: "" }),
    { busy, error, send } = useSend((answer) => done({ id: answer.id, place: placeBody(to) }));
  return (
    <Overlay title={t("Copy to another city")} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm sorForm"
        onSubmit={(e) => {
          e.preventDefault();
          send((key) =>
            api("mdm/resource-rates/copy-place", {
              method: "POST",
              key,
              body: { from: { state: data.place.state, city: data.place.city }, to: placeBody(to) },
            }),
          );
        }}
      >
        <p className="partnerNote">
          {t("The own rates of {city} become a draft for the other city. Change what differs, then send it for release.", {
            city: data.place.city,
          })}
        </p>
        <PlaceFields {...{ states: data.states, places: data.places, value: to, change: set, t }} cityNeeded />
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button className="primary" disabled={busy}>
            {t("Copy as a draft")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
