import { parsePasted } from "./api";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useState } from "react";
import { StepBar } from "../../platform/workdesk/StepBar";
import { excelRows } from "./excel";
import { useWrite, rupees, num } from "./common";
const fields = [
  "Section",
  "Section name",
  "Item number",
  "Description",
  "Unit",
  "Quantity",
  "Client rate",
  "Work code",
];
export function Import({ r, t, go, actor }) {
  const [text, set] = useState(""),
    [fileError, fail] = useState(""),
    [preview, check] = useState(null),
    [added, finish] = useState(null);
  const { save, busy, error } = useWrite(t);
  const [sheet, setSheet] = useState(null);
  function mapSheet(rows, columns, skip) {
    setSheet({ rows, columns, skip });
    edit(
      rows
        .slice(skip ? 1 : 0)
        .map((row) =>
          columns
            .map((n) => String(row[n] ?? "").replace(/[\t\r\n]+/g, " "))
            .join("\t"),
        )
        .join("\n"),
    );
  }
  const [replace, toggle] = useState(false),
    [photo, show] = useState(false),
    url = "estimates/" + r.id + "/boq";
  const base = { id: r.id, projectId: r.project, version: r.version };
  const edit = (value) => {
    set(value);
    check(null);
    fail("");
  };
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    edit("");
    try {
      const rows = await excelRows(file);
      const compact = rows.every((row) => row.length <= 5);
      mapSheet(
        rows,
        compact ? [-1, -1, 0, 1, 2, 3, 4, -1] : fields.map((_, i) => i),
        /^(code|section|item number)$/i.test(rows[0][0]),
      );
    } catch {
      fail("Check the Excel file");
    }
  }
  function validate() {
    const rows = parsePasted(text);
    save(url, { ...base, commit: false, replace, rows }, (res) => check(res));
  }
  return (
    <section className="panel padBox stack">
      <StepBar
        steps={["Paste or file", "Check", "Add"].map(t)}
        current={added ? 2 : preview ? 1 : 0}
      />
      {added ? (
        <>
          <b>
            {t("Items added")} · {preview.count}
          </b>
          <button onClick={() => go("/est/estimate", "All", r.id, r.project)}>
            {t("Open")}
          </button>
        </>
      ) : !["DRAFT", "RETURNED"].includes(r.state) ? (
        <>
          <p>{t("Select an editable draft")}</p>
          <button onClick={() => go("/est/estimate/new", "All", "", r.project)}>
            {t("New estimate")}
          </button>
        </>
      ) : preview ? (
        <>
          <b>
            {num(preview.count)} {t("Items")} · {rupees(preview.subtotal)}
          </b>
          <div className="chips">
            <button onClick={() => check(null)}>{t("Edit")}</button>
            <button
              className="primary"
              disabled={busy || !preview.count}
              onClick={() =>
                (!replace ||
                  window.confirm(
                    t("Replace the BOQ already in this version?"),
                  )) &&
                save(
                  url,
                  {
                    ...base,
                    commit: true,
                    replace,
                    rows: preview.rows
                      .filter((r) => !r.errors.length)
                      .map(
                        ({
                          section,
                          sectionName,
                          code,
                          title,
                          unit,
                          quantity,
                          rate,
                          workItemId,
                        }) => ({
                          section,
                          sectionName,
                          code,
                          title,
                          unit,
                          quantity,
                          rate,
                          workItemId,
                        }),
                      ),
                  },
                  finish,
                )
              }
            >
              {t("Add")}
            </button>
          </div>
          <p>
            {preview.sections} {t("Sections")} · {preview.problems}{" "}
            {t("Problem rows")}
          </p>
          {preview.rows.map((l) => (
            <div key={l.row}>
              <b>
                {l.row} ·{" "}
                {l.errors.length
                  ? l.errors.map(t).join(", ")
                  : l.wbs_code + " " + l.word}
              </b>
              {preview.masters.length > 0 && (
                <select
                  aria-label={t("Work item") + " " + l.row}
                  value={l.workItemId || ""}
                  onChange={(e) =>
                    check({
                      ...preview,
                      rows: preview.rows.map((x) =>
                        x === l
                          ? { ...l, workItemId: e.target.value || null }
                          : x,
                      ),
                    })
                  }
                >
                  <option value="">{t("Work item")}</option>
                  {preview.masters.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.code} · {x.name}
                    </option>
                  ))}
                </select>
              )}
              <p>
                {l.code} · {l.title} · {num(l.quantity / 1000)} {l.unit} ·{" "}
                {l.rate ? rupees(l.rate) : t("Not priced")}
              </p>
            </div>
          ))}
        </>
      ) : (
        <>
          <label>
            {t("Paste BOQ")}
            <small>
              {t(
                "Section, section name, item number, description, unit, quantity, client rate, work code (optional)",
              )}
            </small>
            <textarea
              rows={6}
              value={text}
              onChange={(e) => edit(e.target.value)}
              placeholder={"03\tRCC\t03.04\t" + t("Concrete") + "\tm³\t125.5\t6500"}
            />
          </label>
          <label>
            {t("Excel")} {t("(.xlsx)")}
            <input type="file" accept=".xlsx" onChange={load} />
          </label>
          {sheet && (
            <details>
              <summary>{t("Map Excel columns")}</summary>
              <label className="estCheck">
                <input
                  type="checkbox"
                  checked={sheet.skip}
                  onChange={(e) =>
                    mapSheet(sheet.rows, sheet.columns, e.target.checked)
                  }
                />
                {t("First row contains headings")}
              </label>
              <div className="priceFields">
                {fields.map((label, k) => (
                  <label key={label}>
                    {t(label)}
                    <select
                      value={sheet.columns[k]}
                      onChange={(e) =>
                        mapSheet(
                          sheet.rows,
                          sheet.columns.map((c, i) =>
                            i === k ? Number(e.target.value) : c,
                          ),
                          sheet.skip,
                        )
                      }
                    >
                      <option value={-1}>—</option>
                      {Array.from(
                        {
                          length: Math.max(
                            8,
                            ...sheet.rows.map((x) => x.length),
                          ),
                        },
                        (_, i) => (
                          <option value={i} key={i}>
                            {String.fromCharCode(65 + i)} · {sheet.rows[0][i]}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
          <label className="estCheck">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => toggle(e.target.checked)}
            />
            {t("Replace the BOQ already in this version")}
          </label>
          {actor.permissions.includes("core.file.attach") && (
            <button onClick={() => show(!photo)}>
              {t("Take a photo of a BOQ page")}
            </button>
          )}
          {photo && (
            <RecordFiles
              actor={actor}
              projectId={r.project}
              entityType="est_document"
              entityId={r.id}
              language={actor.language}
              canAttach
            />
          )}
          <button
            className="primary"
            onClick={validate}
            disabled={busy || !text.trim()}
          >
            {t("Check")}
          </button>
        </>
      )}
      {fileError && <p role="alert">{t(fileError)}</p>}
      {error}
    </section>
  );
}
