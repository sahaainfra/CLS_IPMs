import {
  BookOpenText,
  Download,
  FileText,
  GitCompareArrows,
  Layers,
  ListTree,
  Plus,
  Send,
} from "lucide-react";
import { useState } from "react";
import {
  bookPath,
  editionType,
  libraryPath,
  slipActions,
} from "../../../shared/rateSchedules";
import { importPath } from "../../../shared/sorImport";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Row, Word } from "../ctr/labourParts";
import { Failed, useSend } from "./partners/parts";
import { SlipForm } from "./SlipForm";
import { useRateTabs } from "./RateTabs";
import {
  HeadAction,
  LongWords,
  Pages,
  PaperState,
  per,
  RateSheet,
  signed,
  stateWord,
  useWords,
  Wait,
} from "./sorParts";
import "./rates.css";
// One book: its years, its chapters and items, the change from the older year,
// and the correction slips over the edition.
export default function SorBook({ actor, route, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    [rev, bump] = useState(0),
    [slip, edit] = useState(null),
    { rateTools, rateBar } = useRateTabs({ route, scope, go, hasPath, t }),
    { data: book, error } = useServerData(
      !!route.id,
      "mdm/sor/books/" + route.id,
      "",
      undefined,
      String(rev),
      true,
    ),
    refresh = () => {
      edit(null);
      bump((n) => n + 1);
    },
    { busy, error: refused, send } = useSend(refresh);
  const { search = "", page = "1", category = "" } = route.listParams,
    tab = route.tab || "items",
    show = (more, id = route.id) => {
      const next = Object.fromEntries(
        Object.entries({ tab, search, category, ...more }).filter(
          ([, v]) => v && v !== "items",
        ),
      );
      go(bookPath, "All", id, scope, next, true);
    },
    paper = (id) =>
      go("/work/approvals", "All", id, book.project, { q: editionType });
  const released = book && ["APPROVED", "SUPERSEDED"].includes(book.state);
  if (book && slip)
    return (
      <SlipForm
        {...{ book, actor, t }}
        slip={slip.id ? slip : null}
        close={() => edit(null)}
        done={() => {
          show({ tab: "slips", search: "", category: "" });
          refresh();
        }}
      />
    );
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        glyph={<BookOpenText />}
        title={book ? book.title || book.code : t("Schedule book")}
        detail={rateBar}
        back={() => go(libraryPath, "All", "", scope)}
        primary={
          book?.canRelease ? (
            <HeadAction
              icon={Send}
              label={t("Send for release")}
              className="primary"
              disabled={busy}
              onClick={() =>
                send((key) =>
                  api("mdm/sor/books/" + book.id + "/release", {
                    method: "POST",
                    body: {},
                    key,
                  }),
                )
              }
            />
          ) : released && book.canDraft ? (
            <HeadAction
              icon={Plus}
              label={t("Correction slip")}
              onClick={() => edit({})}
            />
          ) : null
        }
        more={rateTools}
      />
      {!book ? (
        <Wait
          error={
            error ?? (route.id ? null : { message: "Schedule unavailable" })
          }
          t={t}
        />
      ) : (
        <>
          <Failed t={t} words={refused} />
          <div className="noteCard sorHead">
            <div className="noteBand">
              <div>
                <small>
                  {t(book.authority)} · {t(book.kind)}
                </small>
                <strong>{book.year}</strong>
              </div>
              <PaperState state={book.state} edition t={t} />
              <DeskTabs className="sorEditions" label={t("Editions")}>
                {book.editions.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={e.id === book.id}
                    onClick={() => show({ search: "", category: "" }, e.id)}
                  >
                    {e.year} {e.id !== book.id && stateWord(e.state, t)}
                  </button>
                ))}
              </DeskTabs>
            </div>
          </div>
          <div className="sorBar">
            <DeskTabs label={t("Schedule book")}>
              {[
                ["items", t("Items")],
                ["slips", t("Slips") + " · " + book.slips.length],
                ["about", t("About")],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  onClick={() => show({ tab: key })}
                >
                  {label}
                </button>
              ))}
            </DeskTabs>
            {tab === "items" && (
              <BookSearch
                key={book.id + search}
                {...{ search, t }}
                find={(text) => show({ search: text, page: "" })}
              />
            )}
          </div>
          {tab === "slips" ? (
            <Slips
              {...{ book, edit, paper, refresh, t, dates }}
              released={released}
            />
          ) : tab === "about" ? (
            <About {...{ book, paper, t, dates }} exports={hasPath(importPath)} />
          ) : (
            <Items
              key={book.id}
              {...{ book, search, category, show, t, dates }}
              page={Number(page)}
            />
          )}
        </>
      )}
    </section>
  );
}
const BookSearch = ({ search, find, t }) => (
  <form
    role="search"
    onSubmit={(e) => {
      e.preventDefault();
      find(String(new FormData(e.currentTarget).get("search")).trim());
    }}
  >
    <input
      type="search"
      name="search"
      enterKeyHint="search"
      maxLength={200}
      defaultValue={search}
      aria-label={t("Search this book")}
      placeholder={t("Search this book")}
      // The cross of the field goes back to the chapters at once.
      onChange={(e) => !e.target.value && search && find("")}
    />
  </form>
);
function Items({ book, search, category, page, show, t, dates }) {
  const phone = usePhone(),
    [compare, set] = useState(!phone),
    [item, open] = useState(null),
    chapters = useServerData(
      true,
      "mdm/sor/books/" + book.id + "/chapters",
    ).data,
    // A search goes through the whole book.
    chapter = search ? "" : category,
    { data, error } = useServerData(
      true,
      "mdm/sor/books/" + book.id + "/items",
      "",
      {
        page: String(page),
        ...(search && { search }),
        ...(chapter && { chapter }),
      },
      "",
      true,
    ),
    known = chapters?.rows.find((c) => c.code === chapter),
    against = compare && data?.against;
  return (
    <>
      <div className="sorColumns">
        <section className="noteCard sorChapters">
          <DeskSection
            key={String(phone)}
            title={t("Chapters")}
            icon={ListTree}
            initial={!phone}
            summary={phone && known ? known.code + " " + known.title : null}
          >
            <ul>
              <li>
                <button
                  type="button"
                  aria-pressed={!chapter}
                  onClick={() => show({ category: "", search: "", page: "" })}
                >
                  <span>{t("All chapters")}</span>
                </button>
              </li>
              {chapters?.rows.map((c) => (
                <li key={c.code}>
                  <button
                    type="button"
                    aria-pressed={c.code === chapter}
                    onClick={() => {
                      show({ category: c.code, search: "", page: "" });
                    }}
                  >
                    <b>{c.code}</b>
                    <span>{c.title}</span>
                    <small>{c.items}</small>
                  </button>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
        <section className="noteCard sorList">
          <div className="sorListHead">
            <b>
              {known
                ? known.code + " " + known.title
                : t(search ? "Search" : "All chapters")}
              {data && " · " + data.total}
            </b>
            {data?.against && (
              <button
                type="button"
                className="sorCompare"
                aria-pressed={compare}
                onClick={() => set(!compare)}
              >
                <GitCompareArrows size={16} aria-hidden="true" />
                {t("Compare with {year}", { year: data.against.year })}
              </button>
            )}
          </div>
          {known?.notes && (
            <p className="noteWords muted">
              <LongWords text={known.notes} t={t} />
            </p>
          )}
          {!data ? (
            <Wait error={error} t={t} />
          ) : (
            <table className="sorTable" data-no-cards="">
              <thead>
                <tr>
                  <th scope="col">{t("Code")}</th>
                  <th scope="col">{t("Description")}</th>
                  <th scope="col" className="num">
                    {t("Rate")} {book.year}
                  </th>
                  {against && (
                    <>
                      <th scope="col" className="num">
                        {against.year}
                      </th>
                      <th scope="col" className="num">
                        {t("Change")}
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <Line
                    key={r.id}
                    {...{ r, book, against, t, whole: !!search }}
                    open={() => open(r)}
                  />
                ))}
              </tbody>
            </table>
          )}
          {data && !data.rows.length && (
            <p className="noteEmpty">{t("No matching items")}</p>
          )}
          {data && (
            <Pages {...data} turn={(n) => show({ page: String(n) })} t={t} />
          )}
        </section>
      </div>
      {item && (
        <RateSheet {...{ item, book, t, dates }} close={() => open(null)} />
      )}
    </>
  );
}
function Line({ r, book, against, whole, open, t }) {
  const heading = r.kind === "NOT_PRICED",
    // Under its heading a sub-item shows its own words. A search shows them all.
    words = whole || !r.text ? r.words : r.text;
  if (heading)
    return (
      <tr className="sorHeading" data-code={r.code}>
        <th scope="row">{r.code}</th>
        <td colSpan={against ? 4 : 2}>
          <LongWords text={words} t={t} />
          {r.slip && (
            <Word
              t={t}
              text="Changed by slip {number}"
              values={{ number: r.slip.number }}
            />
          )}
        </td>
      </tr>
    );
  return (
    <tr data-code={r.code} data-gone={r.deleted || undefined}>
      <th scope="row">
        <button type="button" className="sorCode" onClick={open}>
          {r.code}
        </button>
      </th>
      <td className="sorWords">
        <LongWords text={words} t={t} />
        <span className="sorChips">
          {r.slip && (
            <Word
              t={t}
              text={
                r.slip.added
                  ? "Added by slip {number}"
                  : "Changed by slip {number}"
              }
              values={{ number: r.slip.number }}
            />
          )}
          {r.isNew && (
            <Word
              t={t}
              text="New in {year}"
              values={{ year: book.year }}
              good
            />
          )}
          {r.deleted && (
            <Word
              t={t}
              text="Deleted in {year}"
              values={{ year: book.year }}
              bad
            />
          )}
          {r.regions && <Word t={t} text="Rates by region" />}
        </span>
        {r.labour != null && r.material != null && !r.deleted && (
          <small>
            {t("Labour")} {cash(r.labour)} · {t("Material")} {cash(r.material)}
          </small>
        )}
      </td>
      <td className="num sorRate">
        {r.deleted
          ? "—"
          : r.rate
            ? per(r.rate, r.unit, t)
            : t("As per its analysis")}
      </td>
      {against && (
        <>
          <td className="num sorOld" data-label={against.year}>
            {r.old ? cash(r.old.rate) : "—"}
          </td>
          <td className="num sorChange">
            {r.change ? (
              <>
                {cash(r.change.paise)} <b>{signed(r.change.percent)}</b>
              </>
            ) : (
              "—"
            )}
          </td>
        </>
      )}
    </tr>
  );
}
function Slips({ book, released, edit, paper, refresh, t, dates }) {
  const { busy, error, send } = useSend(refresh);
  if (!book.slips.length)
    return (
      <section className="noteCard">
        <p className="noteEmpty">
          {t(
            released
              ? "No correction slip over this edition"
              : "A slip needs a released edition",
          )}
        </p>
      </section>
    );
  return (
    <div className="noteColumns">
      <Failed t={t} words={error} />
      {book.slips.map((c) => (
        <section className="noteCard" key={c.id} data-slip={c.number}>
          <div className="noteWho">
            <strong>{t("Slip {number}", { number: c.number })}</strong>
            <PaperState state={c.state} t={t} />
          </div>
          <Row label={t("Dated")}>{dates(c.date)}</Row>
          <Row label={t("Counts from")}>{dates(c.from)}</Row>
          <Row label={t("Made by")}>{c.maker}</Row>
          {c.note && <p className="noteWords muted">{c.note}</p>}
          {c.file?.url && (
            <Row label={t("Circular")}>
              <a
                className="partnerFile"
                href={c.file.url}
                target="_blank"
                rel="noreferrer"
              >
                <FileText size={16} aria-hidden="true" />
                {c.file.name}
              </a>
            </Row>
          )}
          <DeskSection
            title={t("Items")}
            icon={Layers}
            count={c.lines.length}
            initial={c.lines.length <= 5}
          >
            {c.lines.map((l) => (
              <div className="noteEvent" key={l.code} data-code={l.code}>
                <b>
                  {l.code} · {t(slipActions[l.action])}
                </b>
                {l.action !== "ADD" && l.oldWords !== l.words && (
                  <small>
                    {t("Old")}: <LongWords text={l.oldWords} t={t} />
                  </small>
                )}
                <span>
                  <LongWords text={l.words} t={t} />
                </span>
                {l.kind !== "NOT_PRICED" && (
                  <span className="sorMove">
                    {l.oldRate != null && per(l.oldRate, l.unit, t)}
                    {l.oldRate != null && " → "}
                    <strong>
                      {l.action === "DELETE"
                        ? t("Deleted")
                        : per(l.rate, l.unit, t)}
                    </strong>
                  </span>
                )}
              </div>
            ))}
          </DeskSection>
          <div className="noteActs sorActs">
            {c.state !== "DRAFT" && (
              <button type="button" onClick={() => paper(c.id)}>
                {t("Open approval")}
              </button>
            )}
            {c.mine && ["DRAFT", "RETURNED"].includes(c.state) && (
              <>
                <button type="button" onClick={() => edit(c)}>
                  {t("Edit")}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    send((key) =>
                      api("mdm/sor/corrections/" + c.id + "/release", {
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
        </section>
      ))}
    </div>
  );
}
function About({ book, paper, exports, t, dates }) {
  const prior = book.editions.find((e) => e.id === book.previous);
  return (
    <section className="noteCard sorAbout">
      <Row label={t("Code")}>{book.code}</Row>
      <Row label={t("Authority")}>{t(book.authority)}</Row>
      <Row label={t("Discipline")}>{t(book.discipline)}</Row>
      <Row label={t("Region")}>{book.region}</Row>
      {book.place && <Row label={t("Rates are for")}>{book.place}</Row>}
      <Row label={t("Effective from")}>{dates(book.from)}</Row>
      {book.to && <Row label={t("Effective to")}>{dates(book.to)}</Row>}
      <Row label={t("Items")}>{book.items}</Row>
      {prior && <Row label={t("Edition before")}>{prior.year}</Row>}
      {book.places.length > 0 && (
        <Row label={t("Cost index")}>{book.places.join(", ")}</Row>
      )}
      {book.source && (
        <>
          <Row label={t("Imported from")}>
            {book.source.url ? (
              <a className="partnerFile" href={book.source.url}>
                <FileText size={16} aria-hidden="true" />
                {book.source.name}
              </a>
            ) : (
              book.source.name
            )}
          </Row>
          <Row label={t("Imported by")}>{book.source.by}</Row>
        </>
      )}
      {book.note && <p className="noteWords muted">{book.note}</p>}
      {(book.state !== "DRAFT" || exports) && (
        <div className="noteActs sorActs">
          {exports && (
            <a
              className="sorDownload"
              href={"/api/v1/mdm/sor/books/" + book.id + "/export.xlsx"}
              download
            >
              <Download size={16} aria-hidden="true" />
              {t("Excel")}
            </a>
          )}
          {book.state !== "DRAFT" && (
            <button type="button" onClick={() => paper(book.id)}>
              {t("Open approval")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
