import { useState } from "react";
import {
  BadgePercent,
  BookOpenText,
  Calculator,
  Landmark,
  Pencil,
  Plus,
} from "lucide-react";
import { ohpProfilePath } from "../../../shared/ohp";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { BookYearForm, NormForm } from "./OhpSheets";
import {
  nearly,
  Problem,
  RateBar,
  State,
  Suggestion,
  tenders,
  typed,
  useWords,
} from "./ohpParts";
// Overheads and contractor's profit: the profiles that every analysis and tender
// reads, with the figures of the books and of the last year beside them.
export default function OhpProfiles({ actor, route, go, scope, hasPath }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, open] = useState(null),
    older = route.q === "older",
    page = Number(route.listParams.page) || 1,
    read = (path, q = undefined) =>
      useServerData(true, path, "", q, String(version), true),
    { data, error } = read("bd/ohp/profiles", {
      ...(older && { older: "1" }),
      page,
    }),
    norms = read("bd/ohp/norms").data,
    books = read("bd/ohp/ho-suggestion").data;
  const show = (id, q = "") =>
      go(ohpProfilePath, "All", id, scope, q ? { q } : {}),
    list = (q, at = 1) =>
      go(route.path, "All", "", scope, {
        ...(q && { q: "older" }),
        ...(at > 1 && { page: at }),
      }),
    done = () => {
      open(null);
      refresh((n) => n + 1);
    },
    add = data?.canEdit && (
      <button
        type="button"
        className="primary"
        aria-label={t("New profile")}
        onClick={() => show("new")}
      >
        <Plus size={16} aria-hidden="true" />
        {!phone && t("New profile")}
      </button>
    );
  return (
    <div className="jmsPage jmsStack notePage ohpPage">
      <PageHeader
        t={t}
        title={t("Overheads and profit")}
        glyph={<BadgePercent />}
        parent={t("Tenders")}
        back={() => go("/tenders", "All", "", scope)}
        icon={phone ? add : null}
        primary={phone ? null : add}
        detail={<RateBar {...{ go, scope, hasPath, t }} />}
      />
      <DeskTabs label={t("Versions")}>
        {[
          [false, "Now in use"],
          [true, "All versions"],
        ].map(([all, label]) => (
          <button
            key={String(label)}
            type="button"
            aria-pressed={older === all}
            onClick={() => list(all)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {!data ? (
        error ? (
          <Problem words={error.message} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : (
        <>
          <section className="noteCard ohpList" data-card="profiles">
            {!data.rows.length && (
              <p className="noteEmpty">{t("No profile yet")}</p>
            )}
            <Profiles {...{ rows: data.rows, show, t, dates }} />
            {data.total > data.size && (
              <div className="ohpTurn">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => list(older, page - 1)}
                >
                  {t("Previous")}
                </button>
                <span>
                  {page} / {Math.ceil(data.total / data.size)}
                </span>
                <button
                  type="button"
                  disabled={page * data.size >= data.total}
                  onClick={() => list(older, page + 1)}
                >
                  {t("Next")}
                </button>
              </div>
            )}
          </section>
          <div className="noteColumns">
            <Norms {...{ d: norms, open, t }} />
            <BookYear {...{ d: books, open, t }} />
          </div>
        </>
      )}
      {sheet?.year && (
        <BookYearForm d={books} close={() => open(null)} {...{ t, done }} />
      )}
      {sheet?.norm && (
        <NormForm
          d={norms}
          row={sheet.norm}
          close={() => open(null)}
          {...{ t, done }}
        />
      )}
    </div>
  );
}
function Profiles({ rows, show, t, dates }) {
  // A table where its columns have room, and rows of two sides where not.
  const narrow = usePhone(1079);
  if (!rows.length) return null;
  const share = (r) => (
    <>
      {nearly(r.onDirectMilli)}
      {r.worked && <small>{t("and site overheads of each tender")}</small>}
    </>
  );
  if (narrow)
    return rows.map((r) => (
      <button
        type="button"
        className="workRow closingItem"
        key={r.id}
        data-profile={r.code + " v" + r.revision}
        onClick={() => show(r.id)}
      >
        <span>
          <b>
            {r.code} · {r.name}
          </b>
          <small>{tenders(r.appliesTo, t)}</small>
          <small>
            {t("v")}
            {r.revision} · {t("From {day}", { day: dates(r.effectiveFrom) })}
          </small>
        </span>
        <span className="closingState">
          <b>{share(r)}</b>
          <small>{t("On direct cost")}</small>
          <State status={r.status} t={t} />
        </span>
      </button>
    ));
  return (
    <table className="ohpTable">
      <thead>
        <tr>
          <th scope="col">{t("Code")}</th>
          <th scope="col">{t("Name")}</th>
          <th scope="col">{t("For which tenders")}</th>
          <th scope="col">{t("Version")}</th>
          <th scope="col">{t("Starts on")}</th>
          <th scope="col" className="num">
            {t("On direct cost")}
          </th>
          <th scope="col">{t("Status")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.id}
            data-profile={r.code + " v" + r.revision}
            onClick={() => show(r.id)}
          >
            <td>
              <button type="button" className="noteOpen">
                {r.code}
              </button>
            </td>
            <td>
              <b>{r.name}</b>
              <small>{r.usedFor}</small>
            </td>
            <td>{tenders(r.appliesTo, t)}</td>
            <td>
              {t("v")}
              {r.revision}
            </td>
            <td>{dates(r.effectiveFrom)}</td>
            <td className="num">{share(r)}</td>
            <td>
              <State status={r.status} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Norms({ d, open, t }) {
  return (
    <section className="noteCard" data-card="norms">
      <DeskSection
        title={t("What the books use")}
        icon={BookOpenText}
        count={d?.rows.length ?? null}
      >
        <p className="noteWords muted">
          {t("For comparison only. No tender uses these by itself.")}
        </p>
        {d && !d.rows.length && (
          <p className="noteEmpty">{t("No figure from a book yet")}</p>
        )}
        {d?.rows.map((n) => (
          <div className="closingItem" key={n.id}>
            <span>
              <b>{t(n.name)}</b>
              <small>
                {[n.book, t("Page {page}", { page: n.page }), n.note]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <span className="closingState ohpEdit">
              <b>{typed(n.pctMilli)}</b>
              {d.canEdit && (
                <button
                  type="button"
                  aria-label={t("Edit") + ": " + n.book + ", " + t(n.name)}
                  onClick={() => open({ norm: n })}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
              )}
            </span>
          </div>
        ))}
        {d?.canEdit && (
          <div className="ohpFoot">
            <button type="button" onClick={() => open({ norm: {} })}>
              <Plus size={16} aria-hidden="true" />
              {t("Add a figure")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function BookYear({ d, open, t }) {
  if (!d?.on) return null;
  return (
    <section className="noteCard" data-card="books">
      <DeskSection title={t("Head office from the books")} icon={Landmark}>
        <Suggestion d={d} t={t} />
        {d.canEdit && (
          <div className="ohpFoot">
            <button type="button" onClick={() => open({ year: true })}>
              <Calculator size={16} aria-hidden="true" />
              {t(d.figures ? "Correct the figures" : "Enter the figures")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
