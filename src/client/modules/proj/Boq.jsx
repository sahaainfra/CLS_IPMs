import { ImportSource, MappingFix } from "./Wbs";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Report } from "../updates/Dashboard";
import { excelRows } from "../est/excel";
import { money, stateLabel } from "./labels";

const amount = (n) => (n / 1000).toLocaleString("en-IN");
function failure(e) {
  return e.status === 409
    ? "Check latest version"
    : e.status === 422
      ? e.message
      : "Try again";
}
function ImportForm({ project: p, t, open }) {
  const [text, setText] = useState(""),
    [preview, check] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const [key, renew] = useState(() => crypto.randomUUID());
  const update = (value) => {
    setText(value);
    check(null);
    fail("");
    renew(crypto.randomUUID());
  };
  const fields = ["WBS item", "Unit", "Quantity", "Rate (₹)", "Location"];
  const ready = preview?.every((r) => !r.problem);
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    lock(true);
    update("");
    try {
      const rows = await excelRows(file);
      if (
        rows.some(
          (cells) =>
            cells.slice(5).some(Boolean) ||
            cells.some((c) => /[\t\r\n]/.test(c)),
        )
      )
        throw Error();
      update(rows.map((r) => r.slice(0, 5).join("\t")).join("\n"));
    } catch {
      fail("Check the first worksheet");
    } finally {
      lock(false);
      e.target.value = "";
    }
  }
  async function submit(e) {
    e.preventDefault();
    const cells = text
      .split(/\r?\n/)
      .filter((r) => r.trim())
      .map((r) => r.split(r.includes("\t") ? "\t" : ","));
    if (/^wbs( item| code)?$/i.test(cells[0]?.[0]?.trim())) cells.shift();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    fail("");
    lock(true);
    try {
      const result = await api("proj/boq-import", {
        method: "POST",
        key: key + (ready ? "-save" : "-check"),
        body: { ...data, cells, projectId: p.projectId, preview: !ready },
      });
      if (ready) open(result.id, p.projectId);
      else check(result.preview);
    } catch (err) {
      fail(failure(err));
    } finally {
      lock(false);
    }
  }
  return (
    <form
      className="panel padBox stack projEditor"
      onSubmit={submit}
      onChange={() => renew(crypto.randomUUID())}
    >
      <StepBar
        steps={["Import BOQ", "Review", "Save draft"].map(t)}
        current={ready ? 2 : preview ? 1 : 0}
      />
      <div className="projFields">
        <label>
          {t("Title")}
          <input name="title" required maxLength={200} />
        </label>
        <label>
          {t("Due")}
          <input name="due" type="date" defaultValue={p.end} required />
        </label>
        <label>
          {t("Description")}
          <input name="description" required maxLength={200} />
        </label>
        <label>
          {t("First worksheet")} (.xlsx)
          <input type="file" accept=".xlsx" onChange={load} disabled={busy} />
        </label>
      </div>
      <label>
        {t("Paste rows")}
        <small>{fields.map(t).join(" · ")}</small>
        <textarea
          rows={4}
          required
          disabled={busy}
          value={text}
          onChange={(e) => update(e.target.value)}
          placeholder={[
            p.wbs[0]?.reference,
            "m³",
            "10.5",
            "4200",
            p.sites[0]?.reference,
          ].join(", ")}
        />
      </label>
      <small>
        {t("One line per WBS. Use tabs or commas. Location is optional.")}
      </small>
      {preview?.map((r) => (
        <div key={r.line} className="compareLine">
          <b>
            {r.line} · {r.title}
          </b>
          {r.problem ? (
            <p role="alert">{t(r.problem)}</p>
          ) : (
            <p>
              {amount(r.quantityMilli)} {r.unit} × {money(r.ratePaise)} ·{" "}
              {money(r.amountPaise)}
            </p>
          )}
        </div>
      ))}
      {error && <p role="alert">{t(error)}</p>}
      <button disabled={busy} className="primary">
        {t(ready ? "Save draft" : "Check rows")}
      </button>
    </form>
  );
}
function Mapping({ r, p, t, open }) {
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [key, renew] = useState(() => crypto.randomUUID());
  const [picked, select] = useState(r.lines.map((l) => l.wbsId));
  async function submit(e) {
    e.preventDefault();
    lock(true);
    fail("");
    const form = new FormData(e.currentTarget);
    const mapping = r.lines.map((l, i) => ({
      lineId: l.id,
      wbsId: picked[i],
      siteId: form.get("site" + i),
    }));
    try {
      await api("proj/boq-mapping", {
        method: "POST",
        key,
        body: { id: r.id, projectId: p.projectId, version: r.version, mapping },
      });
      open(r.id, r.projectId);
    } catch (err) {
      fail(failure(err));
      lock(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="panel padBox stack projEditor"
      onChange={() => renew(crypto.randomUUID())}
    >
      <h2>
        {r.reference} · {r.title}
      </h2>
      <strong>
        {money(r.amountPaise)} · {t(stateLabel(r.state))}
      </strong>
      {r.lines.map((l, i) => (
        <section className="compareLine" key={l.id}>
          <b>
            {l.title} · {amount(l.quantityMilli)} {l.unit}
          </b>
          <div className="projFields">
            <label>
              {t("WBS item")}
              <select
                disabled={!r.editable}
                value={picked[i]}
                onChange={(e) =>
                  select(picked.map((v, j) => (j === i ? e.target.value : v)))
                }
              >
                {p.wbs.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.reference} · {w.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Location")}
              <select
                required
                disabled={!r.editable}
                name={"site" + i}
                defaultValue={l.siteId ?? ""}
              >
                <option value="">{t("Unmapped")}</option>
                {p.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <small>
            {t("Drawing")} ·{" "}
            {p.wbs.find((w) => w.id === picked[i])?.drawing || "—"}
          </small>
        </section>
      ))}
      {error && <p role="alert">{t(error)}</p>}
      {r.editable ? (
        <button disabled={busy} className="primary">
          {t("Save mapping")}
        </button>
      ) : (
        <p>{t("Read only")}</p>
      )}
    </form>
  );
}
function Reports({ r, data, t, lang }) {
  const summary = data.summaries.find((s) => s.id === r.id);
  const [view, choose] = useState("WBS item");
  const breakdown =
    view === "Location"
      ? summary.groups.map((g) => [
          g.site || t("Unmapped"),
          money(g.amountPaise),
        ])
      : r.lines.map((l) => [
          [l.itemCode, l.wbsCode, l.title].filter(Boolean).join(" · "),
          [
            amount(l.quantityMilli) + " " + l.unit,
            money(l.ratePaise),
            money(l.amountPaise),
            l.drawing,
          ]
            .filter(Boolean)
            .join(" · "),
        ]);
  return (
    <article className="stack panel padBox">
      <div className="heading">
        <small>
          {r.projectId} · {r.reference}
        </small>
        <b>{t(stateLabel(r.state))}</b>
      </div>
      <h2>{r.title}</h2>
      <div className="heading">
        <strong>{money(summary.amountPaise)}</strong>
        <small>
          {t("Mapped lines")} · {summary.mapped} / {r.lines.length}
        </small>
      </div>
      <div className="chips">
        {["WBS item", "Location"].map((k) => (
          <button key={k} aria-pressed={view === k} onClick={() => choose(k)}>
            {t(k)}
          </button>
        ))}
      </div>
      {breakdown.map(([label, v]) => (
        <div className="compareLine" key={label}>
          <b>{label}</b>
          <p>{v}</p>
        </div>
      ))}
      <Report
        lang={lang}
        title={t("BOQ Reports")}
        reportKey="proj-boq"
        project={r.projectId}
        at={data.asOf}
        rows={[...breakdown, [t("Total"), money(r.amountPaise)]]}
        filters={[r.reference, t(stateLabel(r.state)), t(view)].join(" · ")}
      />
    </article>
  );
}
export function Boq({ page, data, t, go, lang, route }) {
  const importing = page === "boq-import",
    mapping = page === "boq-mapping";
  const options = data.projects;
  const [project, choose] = useState(options[0].projectId);
  const p = options.find((x) => x.projectId === project);
  const rows = data.rows.filter((r) => r.projectId === project);
  const [id, pick] = useState("");
  const r =
    rows.find((row) => row.id === id) ??
    (mapping ? rows.find((row) => row.editable) : undefined) ??
    rows[0];
  const open = (id, projectId) => go("/proj/version", "All", id, projectId);
  return (
    <>
      <div className="projFields">
        <label>
          {t("Project")}
          <select
            value={project}
            onChange={(e) => {
              choose(e.target.value);
              pick("");
            }}
          >
            {options.map((o) => (
              <option key={o.projectId} value={o.projectId}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        {!importing && r && (
          <label>
            {t("BOQ Versions")}
            <select value={r.id} onChange={(e) => pick(e.target.value)}>
              {rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.reference} · {t(stateLabel(row.state))}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {importing ? (
        <>
          {p.canImport ? (
            <ImportSource key={project} project={p} {...{ t, go, open }}>
              {p.write ? (
                <ImportForm key={project} project={p} t={t} open={open} />
              ) : (
                <p>{t("Read only")}</p>
              )}
            </ImportSource>
          ) : (
            <p>{t("Read only")}</p>
          )}
          <h2>{t("BOQ Versions")}</h2>
          {!rows.length && <p>{t("No matching records")}</p>}
          {rows.map((v) => (
            <button
              key={v.id}
              className="panel padBox projCard"
              onClick={() => open(v.id, project)}
            >
              {v.reference} · {v.title} · {money(v.amountPaise)}
            </button>
          ))}
        </>
      ) : !r ? (
        <p>{t("No matching records")}</p>
      ) : (
        <>
          {mapping ? (
            r.lines.some((l) => l.itemCode) ? (
              <MappingFix key={r.id} {...{ r, p, t, open }} />
            ) : (
              <Mapping key={r.id} {...{ r, p, t, open }} />
            )
          ) : (
            <Reports key={r.id} {...{ r, data, t, lang }} />
          )}
          <div className="chips">
            <button onClick={() => open(r.id, project)}>
              {t("Open")} · {r.reference}
            </button>
          </div>
        </>
      )}
    </>
  );
}
