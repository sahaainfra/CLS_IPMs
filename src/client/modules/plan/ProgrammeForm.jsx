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
  const importing = path === "import";
  async function submit(e) {
    e.preventDefault();
    if (preview) {
      const d = await run(path, preview.body);
      if (d) go("/plan/schedules", "All", "", g.project);
      return;
    }
    const f = new FormData(e.currentTarget);
    const body = { title: f.get("scheduleName") };
    if (importing)
      Object.assign(body, {
        lines: file
          .slice(1)
          .map((r) =>
            Object.fromEntries(
              fields.map((k) => [k, r[String(f.get(k))] || ""]),
            ),
          ),
      });
    else
      Object.assign(body, {
        start: f.get("start"),
        duration: Number(f.get("duration")),
        wbs: f.get("wbs"),
      });
    const result = await run(path + "/preview", body);
    if (result) show({ body, ...result });
  }
  return (
    <form
      className="panel padBox stack"
      onChange={() => show(null)}
      onSubmit={submit}
    >
      <label>
        Schedule name
        <input required name="scheduleName" maxLength={160} />
      </label>
      {importing ? (
        <>
          <strong>1 · File</strong>
          <label>
            CSV with dates in YYYY-MM-DD format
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
          {error && <p role="alert">{error}</p>}
          <p>Columns · {fields.join(", ")} (predecessor optional)</p>
          {file.length > 0 && (
            <>
              <strong>2 · Map columns</strong>
              {fields.map((k) => (
                <label key={k}>
                  {k}
                  <select
                    name={k}
                    required={k !== "predecessor"}
                    defaultValue={
                      file[0].findIndex((x) => x.toLowerCase() === k) < 0
                        ? ""
                        : file[0].findIndex((x) => x.toLowerCase() === k)
                    }
                  >
                    <option value="">Choose column</option>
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
        </>
      ) : (
        <>
          <label>
            WBS template
            <select name="wbs">
              <option value="">All WBS nodes</option>
              {g.rows.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Start date
            <input type="date" name="start" required />
          </label>
          <label>
            Duration per activity in days
            <input
              type="number"
              min="1"
              max="365"
              defaultValue="1"
              name="duration"
              required
            />
          </label>
        </>
      )}
      {preview && (
        <>
          <h3>
            Preview · {preview.rows.length} activities · {preview.links} links
          </h3>
          <div className="programmeTable">
            {preview.rows.map((r) => (
              <p key={r.code}>
                {r.code} · {r.title} · {day(r.starts)} – {day(r.finish)}
              </p>
            ))}
          </div>
        </>
      )}
      <button
        className="primary"
        disabled={busy || (importing && !file.length)}
      >
        {t(
          preview
            ? importing
              ? "4 · Import"
              : "Generate activities"
            : importing
              ? "3 · Check"
              : "Preview",
        )}
      </button>
    </form>
  );
}
