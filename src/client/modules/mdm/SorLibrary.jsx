import { BookOpenText, FileUp, FolderOpen, Plus, TrendingUp } from "lucide-react";
import { useState } from "react";
import {
  bookPath,
  indexPath,
  indexText,
  libraryPath as path,
} from "../../../shared/rateSchedules";
import { importPath } from "../../../shared/sorImport";
import { useServerData } from "../../platform/shell/useNavigation";
import {
  DeskSection,
  DeskTabs,
  RecordLink,
} from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { ProjectBooks } from "./Schedules";
import {
  HeadAction,
  LongWords,
  Pages,
  PaperState,
  per,
  RateSheet,
  stateWord,
  useWords,
  Wait,
} from "./sorParts";
import "./rates.css";
// The schedules as each authority published them, year by year. An authority's
// rate never stands beside another's without its name.
export default function SorLibrary({
  actor,
  route,
  go,
  scope,
  hasPath,
  rateTools,
  rateBar,
}) {
  const { t, dates } = useWords(actor),
    { data, error } = useServerData(true, "mdm/sor/library"),
    {
      category = "CIVIL",
      search = "",
      page = "1",
      type = "",
    } = {
      ...route.listParams,
      type: route.listParams.itemType,
    },
    [text, write] = useState(search);
  const show = (more) => {
    const next = Object.fromEntries(
      Object.entries({ category, search, itemType: type, ...more }).filter(
        ([, v]) => v,
      ),
    );
    go(path, "All", "", scope, next, true);
  };
  const shown = (data?.authorities ?? [])
    .filter((a) => !type || a.id === type)
    .flatMap((a) =>
      a.disciplines
        .filter((d) => d.code === category)
        .flatMap((d) => d.books.map((b) => ({ ...b, authority: a }))),
    );
  return (
    <section className="raPages sorPage jmsPage jmsStack notePage">
      <PageHeader
        t={t}
        title={t("Schedule of rates")}
        detail={rateBar}
        back={() =>
          go(hasPath("/tenders") ? "/tenders" : "/mdm/home", "All", "", scope)
        }
        primary={
          <HeadAction
            icon={TrendingUp}
            label={t("Cost index")}
            onClick={() => go(indexPath, "All", "", scope)}
          />
        }
        secondary={
          hasPath(importPath) && (
            <button
              type="button"
              onClick={() => go(importPath, "All", "", scope)}
            >
              <FileUp size={16} aria-hidden="true" />
              {t("Import from Excel")}
            </button>
          )
        }
        more={rateTools}
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <DeskTabs className="sorWorks" label={t("Disciplines")}>
            {data.disciplines.map((d) => (
              <button
                key={d.code}
                type="button"
                aria-pressed={d.code === category}
                onClick={() => show({ category: d.code, page: "" })}
              >
                {t(d.name)}
              </button>
            ))}
          </DeskTabs>
          <Toolbar
            t={t}
            active={!!type}
            search={
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  show({ search: text.trim(), page: "" });
                }}
              >
                <input
                  type="search"
                  enterKeyHint="search"
                  maxLength={200}
                  value={text}
                  aria-label={t("Search every book")}
                  placeholder={t("Search every book")}
                  onChange={(e) => {
                    write(e.target.value);
                    // The cross of the field goes back to the books at once.
                    if (!e.target.value && search) show({ search: "" });
                  }}
                />
              </form>
            }
            filters={
              <select
                aria-label={t("Authority")}
                value={type}
                onChange={(e) => show({ itemType: e.target.value, page: "" })}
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
          {search ? (
            <Found
              {...{ category, search, type, go, scope, t, dates }}
              page={Number(page)}
              turn={(n) => show({ page: String(n) })}
            />
          ) : (
            <>
              <div className="sorBooks">
                {shown.map((b) => (
                  <Book key={b.code} {...{ b, go, scope, t, dates }} />
                ))}
              </div>
              {!shown.length && (
                <p className="noteEmpty">
                  {t("No schedule of this discipline yet")}
                </p>
              )}
              <OfProjects {...{ actor, go, scope, t }} />
            </>
          )}
        </>
      )}
    </section>
  );
}
function Book({ b, go, scope, t, dates }) {
  const force = b.editions.find((e) => e.id === b.inForce),
    main = force ?? b.editions[0],
    open = (id) => go(bookPath, "All", id, scope);
  return (
    <article className="noteCard sorBook" data-book={b.code}>
      <div className="noteWho">
        <RecordLink icon={BookOpenText} onOpen={() => open(main.id)}>
          {b.title || b.code}
        </RecordLink>
      </div>
      <div className="noteBand">
        <div>
          <small>
            {t(b.authority.name)} · {t(b.kind)}
          </small>
          <strong>{main.year}</strong>
        </div>
        <div className="sorYears">
          <PaperState state={main.state} edition t={t} />
          {b.editions
            .filter((e) => e.id !== main.id)
            .map((e) => (
              <button key={e.id} type="button" onClick={() => open(e.id)}>
                {e.year} {stateWord(e.state, t)}
              </button>
            ))}
        </div>
      </div>
      <p className="noteWords">
        {b.code} · {t("{n} items", { n: main.items })}
        {main.slips > 0 && " · " + t("Slips: {n}", { n: main.slips })}
      </p>
      {b.indexes.map((x) => (
        <p className="noteWords" key={x.place}>
          {t("Cost index")} {x.place} {indexText(x.milli)} ·{" "}
          {t("from {day}", { day: dates(x.from) })}
        </p>
      ))}
      {b.note && <p className="noteWords muted">{b.note}</p>}
    </article>
  );
}
// The answer of the search: the item, its rate, and the book it stands in.
function Found({ category, search, type, page, turn, go, scope, t, dates }) {
  const { data, error } = useServerData(
      true,
      "mdm/sor/search",
      "",
      {
        q: search,
        discipline: category,
        page: String(page),
        ...(type && { authority: type }),
      },
      "",
      true,
    ),
    [item, open] = useState(null);
  if (!data) return <Wait error={error} t={t} />;
  return (
    <section className="noteCard">
      <ul className="sorFound">
        {data.rows.map((r) => (
          <li key={r.id} data-code={r.code}>
            <div>
              <button type="button" className="sorCode" onClick={() => open(r)}>
                {r.code}
              </button>
              <b className="num">{per(r.rate, r.unit, t)}</b>
            </div>
            <p>
              <LongWords text={r.words} t={t} />
            </p>
            <button
              type="button"
              className="sorWhere"
              onClick={() =>
                go(bookPath, "All", r.book.id, scope, { search: r.code })
              }
            >
              {r.book.code} {r.book.year}
            </button>
            <small>
              {[
                r.chapterTitle,
                r.book.state === "SUPERSEDED" && t("Superseded"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </li>
        ))}
      </ul>
      {!data.rows.length && (
        <p className="noteEmpty">{t("No item has all these words")}</p>
      )}
      <Pages {...data} turn={turn} t={t} />
      {item && <ItemRate {...{ item, t, dates }} close={() => open(null)} />}
    </section>
  );
}
function ItemRate({ item, close, t, dates }) {
  const { data: book } = useServerData(true, "mdm/sor/books/" + item.book.id);
  return book ? <RateSheet {...{ item, book, close, t, dates }} /> : null;
}
function OfProjects({ actor, go, scope, t }) {
  const { data } = useServerData(actor.userId, "mdm/sor/books", scope);
  if (!data || (!data.rows.length && !data.projects.length)) return null;
  return (
    <section className="noteCard sorProjects">
      <DeskSection
        title={t("Schedules of the projects")}
        icon={FolderOpen}
        count={data.rows.length}
      >
        <ProjectBooks rows={data.rows} go={go} t={t} />
        {data.projects.length > 0 && (
          <div className="sorFoot">
            <button
              type="button"
              onClick={() => go(path, "All", "", scope, { q: "new" })}
            >
              <Plus size={16} aria-hidden="true" />
              {t("New edition")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
