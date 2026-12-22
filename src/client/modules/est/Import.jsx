import { useState } from "react";
import { StepBar } from "../../platform/workdesk/StepBar";
import { excelRows } from "./excel";
import { useWrite, rupees, num } from "./common";
export function Import({ r, t, go }) {
  const [text, set] = useState(""),
    [fileError, fail] = useState(""),
    [preview, check] = useState(null),
    [added, finish] = useState(null);
  const { save, busy, error } = useWrite(t);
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
      edit((await excelRows(file)).map((row) => row.join("\t")).join("\n"));
    } catch {
      fail("Check the Excel file");
    }
  }
  function validate() {
    const fields = text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) =>
        line.split(line.includes("\t") ? "\t" : ",").map((v) => v.trim()),
      );
    if (/^code$/i.test(fields[0]?.[0])) fields.shift();
    if (
      !fields.length ||
      fields.some(
        (row) =>
          row.length < 4 ||
          row.length > 5 ||
          !/^\d+(\.\d{1,3})?$/.test(row[3]) ||
          (row[4] && !/^\d+(\.\d{1,2})?$/.test(row[4])),
      )
    )
      return fail("Check the column order and decimal places");
    const rows = fields.map(([code, title, unit, qty, rate]) => ({
      code,
      title,
      unit,
      quantity: Math.round(Number(qty) * 1000),
      rate: rate ? Math.round(Number(rate) * 100) : null,
    }));
    save("import", { ...base, action: "check", rows }, (res) =>
      check({ ...res, rows }),
    );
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
              disabled={busy}
              onClick={() =>
                save(
                  "import",
                  { ...base, action: "add", rows: preview.rows },
                  finish,
                )
              }
            >
              {t("Add")}
            </button>
          </div>
          {preview.rows.map((l) => (
            <p key={l.code}>
              {l.code} · {l.title} · {num(l.quantity / 1000)} {l.unit} ·{" "}
              {l.rate ? rupees(l.rate) : t("Not priced")}
            </p>
          ))}
        </>
      ) : (
        <>
          <label>
            {t("Paste BOQ")}
            <small>
              {t("Code, description, unit, quantity, rate (optional)")}
            </small>
            <textarea
              rows={6}
              value={text}
              onChange={(e) => edit(e.target.value)}
              placeholder={"01\tConcrete\tm³\t125.5\t6500"}
            />
          </label>
          <label>
            Excel (.xlsx)
            <input type="file" accept=".xlsx" onChange={load} />
          </label>
          <small>{t("Supplied rates become draft item rates")}</small>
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
