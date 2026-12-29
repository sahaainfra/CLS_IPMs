import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { schedulePath } from "./ratePaths";
import { api } from "../../platform/api/client";
import { Actions, fmtDate, rupees } from "../est/common";
import { Status } from "../../platform/workdesk/WorkList";
const states = {
  DRAFT: "Draft",
  SUBMITTED: "In approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RETURNED: "Returned",
  WITHDRAWN: "Withdrawn",
};
function Badge({ book, t }) {
  return (
    <Status
      row={{
        status: book.state === "APPROVED" ? "Done" : "Waiting",
        label: t(states[book.state] || book.state),
      }}
    />
  );
}
function Edition({ data, go, t, close, rateBar }) {
  const book = data.book;
  const [items, update] = useState(
      book ? data.rows : [{ key: crypto.randomUUID(), level: 1 }],
    ),
    [error, fail] = useState(""),
    [busy, set] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const field = (name, label, value = "", type = "text", required = true) => (
    <label>
      {t(label)}
      <input
        required={required}
        type={type}
        maxLength={name === "year_label" || name === "code" ? 40 : 200}
        name={name}
        defaultValue={value}
      />
    </label>
  );
  const choice = (name, label, options) => (
    <label>
      {t(label)}
      <select name={name} defaultValue={book?.[name]}>
        {options.map((v) => (
          <option key={v.code} value={v.code}>
            {t(v.name)}
          </option>
        ))}
      </select>
    </label>
  );
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      ...Object.fromEntries(
        [
          "projectId",
          "authority_id",
          "code",
          "book_kind",
          "discipline",
          "region_label",
          "state_code",
          "year_label",
          "effective_from",
          "effective_to",
        ].map((key) => [key, f.get(key)]),
      ),
      items: items.map((row, index) => ({
        code: f.get("code" + index),
        unit: f.get("unit" + index),
        chapter_id: f.get("chapter" + index),
        level: row.level,
        full_description: f.get("description" + index),
        rate_paise: Math.round(Number(f.get("rate" + index)) * 100),
      })),
    };
    set(true);
    fail("");
    try {
      const saved = await api("mdm/sor/books", { method: "POST", body, key });
      go(schedulePath, "All", saved.id, String(f.get("projectId")));
    } catch (err) {
      fail(
        err.status === 422 || err.status === 409 ? err.message : t("Try again"),
      );
    } finally {
      set(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <PageHeader
        t={t}
        title={t("New edition")}
        detail={rateBar}
        parent={t("Cancel")}
        back={close}
      />{" "}
      <div className="panel padBox estForm fields">
        <label>
          {t("Project")}
          <select name="projectId" defaultValue={book?.project_id}>
            {data.projects.map((p) => (
              <option value={p.code} key={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {choice("book_kind", "Schedule type", data.kinds)}
        {choice(
          "authority_id",
          "Authority",
          data.authorities.map((a) => ({ code: a.id, name: a.name })),
        )}
        {choice("discipline", "Discipline", data.disciplines)}
        {field("code", "Code", book?.code)}
        {field("year_label", "Edition")}
        {field("region_label", "Region", book?.region_label)}
        {field("state_code", "State code", book?.state_code, "text", false)}
        {field("effective_from", "Effective from", "", "date")}
        {field("effective_to", "Effective to", "", "date", false)}
      </div>
      <h2>
        {t("Items")} · {items.length}
      </h2>
      {items.map((line, i) => (
        <div
          className="panel padBox estForm fields"
          key={line.key || line.code}
        >
          {field("chapter" + i, "Chapter", line.chapter_id, "text", false)}
          {field("code" + i, "Item code", line.code)}
          <label>
            {t("Description")}
            <textarea
              required
              maxLength={4000}
              name={"description" + i}
              defaultValue={line.full_description}
            />
          </label>
          {field("unit" + i, "Unit", line.unit)}
          <label>
            {t("Rate")} (₹)
            <input
              type="number"
              min="0.01"
              max="10000000"
              required
              step="0.01"
              name={"rate" + i}
              defaultValue={
                line.rate_paise ? (line.rate_paise / 100).toFixed(2) : ""
              }
            />
          </label>
          <button
            type="button"
            onClick={() => update(items.filter((x) => x !== line))}
          >
            {t("Remove")}
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <Actions>
        <button
          type="button"
          disabled={busy || items.length >= 500}
          onClick={() =>
            update([...items, { key: crypto.randomUUID(), level: 1 }])
          }
        >
          {t("Add item")}
        </button>
        <button className="primary" disabled={busy || !items.length}>
          {t("Submit for approval")}
        </button>
      </Actions>
    </form>
  );
}
export function Schedules(props) {
  const { data, t, go, route, scope, rateBar } = props;
  const [q, search] = useState("");
  const { book, rows } = data;
  const edit = (newEdition) =>
    go(schedulePath, "All", route.id, scope, { q: newEdition ? "new" : "" });
  const allowed = data.projects.some(
    (p) => !book || p.code === book.project_id,
  );
  if (allowed && route.q === "new")
    return <Edition {...props} close={() => edit(false)} />;
  const selected = book
    ? rows.filter((i) =>
        [i.code, i.full_description, i.chapter_id]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      )
    : rows;
  return (
    <>
      <PageHeader
        title={t("Schedule of rates")}
        detail={rateBar}
        t={t}
        back={() => go("/mdm/home")}
        icon={
          allowed && (
            <button className="primary" onClick={() => edit(true)}>
              {t("New edition")}
            </button>
          )
        }
      />
      {book ? (
        <>
          <Toolbar
            t={t}
            search={
              <input
                type="search"
                placeholder={t("Search items")}
                aria-label={t("Search items")}
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            }
            filters={
              <button onClick={() => go(schedulePath, "All", "", scope)}>
                {t("All editions")}
              </button>
            }
          />
          <div className="panel priceTable rateTable scheduleItems">
            <table data-no-cards="" aria-label={book.code}>
              <thead>
                <tr>
                  <th>{t("Items")}</th>
                  <th>{t("Work item")}</th>
                  <th className="num">{t("Rates")}</th>
                </tr>
              </thead>
              <tbody>
                {selected.map((r) => (
                  <tr key={r.code}>
                    <th className="priceItem">{r.code}</th>
                    <td className="priceSource">{r.full_description}</td>
                    <td className="num priceValue">
                      <b>
                        {rupees(r.rate_paise)} / {r.unit}
                      </b>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={2}>
                    {book.code} · {book.year_label}
                  </th>
                  <td>
                    {selected.length} {t("Items")}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <section className="panel padBox stack">
            <div className="heading">
              <h2>
                {book.code} · {book.year_label}
              </h2>
              <Badge book={book} t={t} />
            </div>
            <span>
              {t(book.authorityName)} · {t(book.disciplineName)} ·{" "}
              {book.region_label}
            </span>
            <small>
              {fmtDate(book.effective_from)}{" "}
              {book.effective_to && " – " + fmtDate(book.effective_to)}
            </small>
            <div className="chips">
              {book.hasApproval && (
                <button
                  onClick={() =>
                    go("/work/approvals", "All", book.id, book.project_id, {
                      q: "MDM_SOR",
                    })
                  }
                >
                  {t("Open approval")}
                </button>
              )}
            </div>
          </section>
        </>
      ) : (
        <div className="raBooks">
          {rows.map((b) => (
            <button
              key={b.id}
              className="panel padBox stack"
              onClick={() => go(schedulePath, "All", b.id, b.project_id)}
            >
              <span className="heading">
                <b>
                  {b.code} · {b.year_label}
                </b>
                <Badge book={b} t={t} />
              </span>
              <span>
                {t(b.authorityName)} · {t(b.kindName)}
              </span>
              <span>
                {t(b.disciplineName)} · {b.project_id}
              </span>
              <small>
                {b.itemCount} {t("Items")} · {fmtDate(b.effective_from)}
              </small>
            </button>
          ))}
        </div>
      )}
      {!selected.length && <p>{t("No matching records")}</p>}
    </>
  );
}
