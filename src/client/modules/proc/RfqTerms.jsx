import { FileText, Plus } from "lucide-react";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import "./terms.css";
const orderType = { MATERIAL: "PO", HIRE: "HIRE", SERVICE: "SERVICE" };
// The template that the order will have. Without a choice the items decide it.
export function TemplateChoice({ templates, kind, t }) {
  const fit = templates.filter((x) => x.orderType === orderType[kind]);
  if (!fit.length) return null;
  return (
    <label>
      {t("Terms of the order")}
      <select name="templateId">
        <option value="">{t("By the item group")}</option>
        {fit.map((x) => (
          <option key={x.id} value={x.id}>
            {t(x.name)} · {x.clauses.length}
          </option>
        ))}
      </select>
    </label>
  );
}
const exceptionLines = (list) =>
  list.map((x) => (
    <small key={x.code}>
      <b>
        {x.no} {x.title}:
      </b>{" "}
      {x.words}
    </small>
  ));
export function Exceptions({ rows, t }) {
  return (
    <section className="termsPage">
      <div className="termsCard">
        <h2>{t("Terms exceptions")}</h2>
        {rows.map((v) => (
          <div className="termsPair termsExceptions" key={v.vendorId}>
            <span>{v.vendor}</span>
            <div>
              {v.exceptions.length ? exceptionLines(v.exceptions) : t("None")}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
export function AskedTerms({ data, t }) {
  const x = data.orderTerms,
    phone = usePhone();
  return (
    <div className="termsPage">
      <p className="termsBand">
        <span>
          <b>{t(x.template)}</b> · {x.count} {t("clauses")} ·{" "}
          {t("Library version")} {x.libraryNo}
        </span>
      </p>
      {data.quoteRows.length > 0 && <Exceptions rows={data.quoteRows} t={t} />}
      <div className="termsCard">
        {x.groups.map((g) => (
          <DeskSection
            key={g.no}
            icon={FileText}
            title={g.no + ". " + t(g.title)}
            count={g.clauses.length}
            initial={!phone}
          >
            <ul className="termsList">
              {g.clauses.map((c) => (
                <li className="termsClause" key={c.no}>
                  <span className="termsNo">{c.no}</span>
                  <div className="termsText">
                    <b>{c.title}</b>
                    <p>{c.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </DeskSection>
        ))}
      </div>
    </div>
  );
}
// What the vendor writes against the terms of the request.
export function ExceptionFields({ terms, rows, set, t }) {
  const clauses = terms.groups.flatMap((g) => g.clauses),
    free = clauses.find((c) => !rows.some((r) => r.code === c.code)),
    put = (i, fields) =>
      set(rows.map((r, n) => (n === i ? { ...r, ...fields } : r)));
  return (
    <fieldset className="wide termsAsked">
      <legend>{t("Terms exceptions")}</legend>
      {!rows.length && <p>{t("The vendor accepts the terms as they are.")}</p>}
      {rows.map((r, i) => (
        <div key={i}>
          <label>
            {t("Clause")}
            <select
              value={r.code}
              onChange={(e) => put(i, { code: e.target.value })}
            >
              {clauses
                .filter(
                  (c) =>
                    c.code === r.code || !rows.some((x) => x.code === c.code),
                )
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.no} {c.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("What the vendor says")}
            <input
              required
              minLength={5}
              maxLength={1000}
              value={r.words}
              onChange={(e) => put(i, { words: e.target.value })}
            />
          </label>
          <button
            type="button"
            onClick={() => set(rows.filter((_, n) => n !== i))}
          >
            {t("Remove")}
          </button>
        </div>
      ))}
      {free && (
        <button
          type="button"
          onClick={() => set([...rows, { code: free.code, words: "" }])}
        >
          <Plus size={15} aria-hidden="true" /> {t("Add an exception")}
        </button>
      )}
    </fieldset>
  );
}
