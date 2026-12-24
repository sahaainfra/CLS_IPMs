import { useState } from "react";
import { day } from "./home/homeConfig";
// Parse quoted CSV cells, including escaped double quotes and embedded commas.
function csv(text) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += c;
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(cell.trim());
      cell = "";
      if (c === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) throw Error("Unclosed quoted field");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (
    rows.length < 2 ||
    rows.length > 501 ||
    rows.some((r) => r.length !== rows[0].length)
  )
    throw Error("Use a header and 1 to 500 matching rows");
  return rows;
}
const fields = ["code", "title", "wbs", "start", "finish", "predecessor"];
export function ProgrammeForm({ path, g, go, run, busy, t }) {
  const [file, load] = useState([]),
    [preview, show] = useState(null),
    [error, fail] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (preview) {
      const d = await run(path, preview.body);
      if (d) go("/plan/schedules", "All", "", g.project);
      return;
    }
    const f = new FormData(e.currentTarget);
    const body = { title: f.get("scheduleName") };
    Object.assign(body, {
      lines: file
        .slice(1)
        .map((r) =>
          Object.fromEntries(fields.map((k) => [k, r[String(f.get(k))] || ""])),
        ),
    });
    const result = await run(path + "/preview", body);
    if (result) show({ body, ...result });
  }
  return (
    <form
      className="panel padBox fields"
      onChange={() => show(null)}
      onSubmit={submit}
    >
      <label>
        {t("Schedule name")}
        <input required name="scheduleName" maxLength={160} />
      </label>
      <strong className="wide">{t("1 · File")}</strong>
      <label>
        {t("CSV with dates in YYYY-MM-DD format")}
        <input
          type="file"
          required
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files[0];
            fail("");
            load([]);
            if (!f) return;
            try {
              if (f.size > 200000) throw Error("Maximum file size 200 KB");
              load(csv(await f.text()));
            } catch (err) {
              fail(err.message);
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="wide">
          {t(error)}
        </p>
      )}
      <p className="wide">
        {t("Columns ·")} {fields.map(t).join(", ")}{" "}
        {t("(predecessor optional)")}
      </p>
      {file.length > 0 && (
        <>
          <strong className="wide">{t("2 · Map columns")}</strong>
          {fields.map((k) => (
            <label key={k}>
              {t(k)}
              <select
                name={k}
                required={k !== "predecessor"}
                defaultValue={
                  file[0].findIndex((x) => x.toLowerCase() === k) < 0
                    ? ""
                    : file[0].findIndex((x) => x.toLowerCase() === k)
                }
              >
                <option value="">{t("Choose column")}</option>
                {file[0].map((c, i) => (
                  <option key={i} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </>
      )}
      {preview && (
        <div className="wide">
          <h3>
            {t("Preview ·")} {preview.rows.length} {t("activities ·")}{" "}
            {preview.links} {t("links")}
          </h3>
          <div className="programmeTable">
            {preview.rows.map((r) => (
              <p key={r.code}>
                {r.code} · {r.title} · {day(r.starts)} – {day(r.finish)}
              </p>
            ))}
          </div>
        </div>
      )}
      <button className="primary" disabled={busy || !file.length}>
        {t(preview ? "4 · Import" : "3 · Check")}
      </button>
    </form>
  );
}
