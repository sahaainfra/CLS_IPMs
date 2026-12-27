import {say} from "../../../shared/words/say.js";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { excelRows } from "../est/excel";
import { calendarText } from "./labels";
import {
  hashQuery,
  Loading,
  Message,
  nameOf,
  shortDay,
  useBoard,
} from "./shared";
import "./calendar.css";

const kinds = [
  ["NATIONAL", "National"],
  ["GENERAL", "General"],
  ["OPTIONAL", "Optional"],
  ["CENTRAL", "Central list"],
];
const base = "core/state-holidays";
// An Excel date is a serial number. A date typed as words stays as text.
export function excelDate(value) {
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return text;
  if (/^\d{5}(\.\d+)?$/.test(text))
    return new Date(
      Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000,
    )
      .toISOString()
      .slice(0, 10);
  const [, d, m, y] = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text) ?? [];
  return y ? [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-") : text;
}
/** Columns: date, English, Telugu, Hindi, kind, moon-dependent, source. */
export function holidayRows(sheet) {
  return sheet
    .slice(1)
    .map((r) => [0, 1, 2, 3, 4, 5, 6].map((c) => String(r[c] ?? "").trim()))
    .filter((r) => r.some(Boolean))
    .map(([date, en, te, hi, kind, moon, source]) => ({
      date: excelDate(date),
      en,
      te: te || null,
      hi: hi || null,
      kind: kind.toUpperCase(),
      moon: /^(yes|y|1|true)$/i.test(moon) || ["te", "hi"].some(lang=>moon===say(lang,"Yes")),
      source: source || null,
    }));
}
/** The pincode directory is a CSV file: its first line names the columns. */
export function pinRows(text) {
  const cells = (line) =>
    [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) =>
      m[1].replace(/^"|"$/g, "").replaceAll('""', '"').trim(),
    );
  const lines = text.split(/\r?\n/).filter(Boolean),
    head = cells(lines[0] ?? "").map((h) =>
      h.toLowerCase().replace(/[^a-z]/g, ""),
    );
  const at = (...names) => head.findIndex((h) => names.includes(h));
  const pin = at("pincode", "pin"),
    district = at("district", "districtname"),
    state = at("statename", "state", "circlestate");
  if (pin < 0 || district < 0 || state < 0)
    throw Error("The file needs PIN, district and state");
  const rows = new Map();
  for (const line of lines.slice(1)) {
    const c = cells(line),
      row = [c[pin], c[district], c[state]];
    rows.set(row.join("|").toLowerCase(), row);
  }
  // All rows of a PIN travel together, because a PIN is replaced as a whole.
  return [...rows.values()].sort((a, b) =>
    String(a[0]).localeCompare(String(b[0])),
  );
}
export function pinParts(rows, size = 8000) {
  const parts = [];
  let part = [];
  for (const [i, row] of rows.entries()) {
    if (part.length >= size && row[0] !== rows[i - 1][0]) {
      parts.push(part);
      part = [];
    }
    part.push(row);
  }
  if (part.length) parts.push(part);
  return parts;
}
function Editor({ row, state, year, send, busy, close, t }) {
  const ref = useRef(null);
  useEffect(() => ref.current.showModal(), []);
  return (
    <dialog ref={ref} className="calSheet" onClose={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const v = new FormData(e.currentTarget);
          const saved = await send(base, {
            ...(row.id ? { id: row.id, version: row.version } : { state }),
            date: v.get("date"),
            en: v.get("en"),
            te: v.get("te") || null,
            hi: v.get("hi") || null,
            kind: v.get("kind"),
            moon: v.get("moon") === "on",
            source: v.get("source") || null,
          });
          if (saved) close();
        }}
      >
        <h2>{t(row.id ? "Edit holiday" : "Add a holiday")}</h2>
        <div className="fields">
          <label>
            {t("Date")}
            <input
              type="date"
              name="date"
              min={year + "-01-01"}
              max={year + "-12-31"}
              defaultValue={row.date}
              required
            />
          </label>
          <label>
            {t("Kind")}
            <select
              name="kind"
              defaultValue={row.kind ?? (state ? "GENERAL" : "CENTRAL")}
            >
              {kinds.map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          {[
            ["en", "Name in English"],
            ["te", "Name in Telugu"],
            ["hi", "Name in Hindi"],
            ["source", "Source"],
          ].map(([k, label]) => (
            <label key={k}>
              {t(label)}
              <input
                name={k}
                maxLength={k === "source" ? 500 : 200}
                defaultValue={row[k] ?? ""}
                required={k === "en"}
              />
            </label>
          ))}
          <label className="calCheck">
            <input type="checkbox" name="moon" defaultChecked={!!row.moon} />
            {t("Depends on the moon")}
          </label>
        </div>
        <div className="band">
          <button type="button" onClick={() => ref.current.close()}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
function Row({ row, edit, send, busy, open, toggle, canEdit, language, t }) {
  const act = (action, more = {}) =>
    send(base, { id: row.id, version: row.version, action, ...more });
  return (
    <li>
      <button
        type="button"
        className="panel calRow"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="calDate">{shortDay(row.date, language)}</span>
        <span>
          <b>{nameOf(row, language)}</b>
          <small className="calMetadata">
            {[
              language !== "en" && nameOf(row, language) !== row.en && row.en,
              t(kinds.find(([k]) => k === row.kind)[1]),
              row.moon && t("Depends on the moon"),
              row.edited && t("Changed by hand"),
            ]
              .filter(Boolean)
              .map((field, index) => <span key={index}>{field}</span>)}
          </small>
        </span>
        <span className="status" data-warn={!!row.proposed}>
          {t(
            row.proposed
              ? "Other date"
              : row.verifiedAt
                ? "Verified"
                : row.origin === "SERVICE"
                  ? "Automatic, not checked"
                  : "Not checked",
          )}
        </span>
      </button>
      {open && (
        <div className="calDetail stack">
          <small>
            {t("Source")}: {row.source}
            {row.ref ? " · " + row.ref : ""}
            {row.note ? " · " + row.note : ""}
          </small>
          {row.verifiedAt && (
            <small>
              {t("Verified by")} {row.verifiedBy} ·{" "}
              {shortDay(row.verifiedAt.slice(0, 10), language)}
            </small>
          )}
          {row.proposed && (
            <p className="calWarn">
              {row.proposedBy}: {shortDay(row.proposed, language)}
            </p>
          )}
          {canEdit && (
            <div className="calActions">
              {row.proposed && (
                <>
                  <button disabled={busy} onClick={() => act("accept")}>
                    {t("Take the new date")}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => act("accept", { use: false })}
                  >
                    {t("Keep this date")}
                  </button>
                </>
              )}
              <button
                disabled={busy}
                aria-pressed={!!row.verifiedAt}
                onClick={() => act("verify", { verified: !row.verifiedAt })}
              >
                {t("Verified")}
              </button>
              <button disabled={busy} onClick={() => edit(row)}>
                {t("Edit")}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  confirm(t("Remove this holiday from the list?")) &&
                  act("remove")
                }
              >
                {t("Remove")}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
const colour = {
  new: "New",
  changed: "Changed",
  repeated: "Repeated",
  wrong: "Wrong",
};
function Preview({ preview, save, close, busy, language, t }) {
  return (
    <section className="panel padBox stack" aria-live="polite">
      <h2>{t("Check before saving")}</h2>
      <p>
        {Object.entries(preview.result.counts)
          .map(([k, n]) => t(colour[k]) + ": " + n)
          .join(" · ")}
      </p>
      <ul className="calList calScroll">
        {preview.result.rows
          .filter((r) => r.result !== "repeated")
          .map((r) => (
            <li key={r.line} className="calPlain">
              <span>
                <b>{r.en || "—"}</b>
                <small>
                  {r.message
                    ? t(r.message)
                    : (r.from && r.from !== r.date
                        ? shortDay(r.from, language) + " → "
                        : "") + shortDay(r.date, language)}
                </small>
              </span>
              <span className="status" data-warn={r.result === "wrong"}>
                {t(colour[r.result])}
              </span>
            </li>
          ))}
      </ul>
      <div className="band">
        <button type="button" onClick={close}>
          {t("Close")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            preview.result.counts.wrong > 0 ||
            !(preview.result.counts.new + preview.result.counts.changed)
          }
          onClick={save}
        >
          {t("Save the list")}
        </button>
      </div>
    </section>
  );
}
const sourceNames = {
  SERVICE: "Holiday service",
  OFFICIAL_PAGE: "Official page",
};
function Sources({ data, send, busy, language, t }) {
  const { state, canEdit } = data;
  const projects = data.states.find((s) => s.code === state)?.projects ?? [];
  return (
    <section className="panel padBox stack">
      <h2>{t("Sources")}</h2>
      <small>
        {t("Connected projects")}:{" "}
        {projects.map((p) => p.name).join(", ") || t("None")}
      </small>
      {data.sources.map((x) => (
        <form
          key={state + x.kind + x.address + x.enabled}
          className="calSource stack"
          onSubmit={(e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget);
            send("core/holiday-sources", {
              state,
              kind: x.kind,
              enabled: v.get("enabled") === "on",
              address: v.get("address") || null,
            });
          }}
        >
          <label className="calCheck">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={x.enabled}
              disabled={!canEdit}
            />
            <b>{t(sourceNames[x.kind])}</b>
          </label>
          {x.kind === "SERVICE" && !data.serviceKey && (
            <small className="calWarn">
              {t(
                "Off: the server has no key for the holiday service. Lists come from Excel until then.",
              )}
            </small>
          )}
          {x.kind === "OFFICIAL_PAGE" && (
            <label>
              {t("Address of the page")}
              <input
                type="url"
                name="address"
                placeholder={t("https://")}
                maxLength={500}
                defaultValue={x.address}
                disabled={!canEdit}
              />
            </label>
          )}
          <small>
            {t("Last checked")}:{" "}
            {x.checkedAt
              ? shortDay(x.checkedAt.slice(0, 10), language)
              : t("Never")}
            {x.result ? " · " + x.result : ""}
          </small>
          {canEdit && (
            <div className="calActions">
              <button disabled={busy}>{t("Save")}</button>
              <button
                type="button"
                disabled={
                  busy ||
                  !x.enabled ||
                  (x.kind === "SERVICE" ? !data.serviceKey : !x.address)
                }
                onClick={() =>
                  send(
                    "core/holiday-sources/check",
                    { state, kind: x.kind },
                    "Checked",
                  )
                }
              >
                {t("Check now")}
              </button>
            </div>
          )}
        </form>
      ))}
    </section>
  );
}
function Places({ data, send, busy, t }) {
  const [all, showAll] = useState(false);
  const rows = all ? data.places : data.toSet;
  return (
    <section className="panel padBox stack">
      <h2>
        {t("State to be set")} · {data.toSet.length}
      </h2>
      {!data.pins && (
        <small className="calWarn">
          {t(
            "The PIN code directory is not loaded, so a PIN cannot name the state yet. Choose the state by hand.",
          )}
        </small>
      )}
      <ul className="calList">
        {rows.map((p) => (
          <li key={p.kind + p.id + p.version}>
            <form
              className="calPlace"
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                send("core/calendar-places", {
                  kind: p.kind,
                  id: p.id,
                  version: p.version,
                  pin: v.get("pin"),
                  state: v.get("state") || null,
                });
              }}
            >
              <span className="calWho">
                <b>{p.name}</b>
                <small>
                  {[
                    p.kind === "SITE" && t("Site of") + " " + p.project,
                    p.source === "HAND" && t("State chosen by hand"),
                    p.source === "PIN" && t("State from the PIN"),
                    !p.state && t("Uses Madhya Pradesh until it is set"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <input
                name="pin"
                aria-label={t("PIN code") + " " + p.name}
                placeholder={t("PIN code")}
                inputMode="numeric"
                pattern="[1-9][0-9]{5}"
                maxLength={6}
                defaultValue={p.pin ?? ""}
                disabled={!data.canEdit}
              />
              <select
                name="state"
                aria-label={t("State") + " " + p.name}
                defaultValue={p.state ?? ""}
                disabled={!data.canEdit}
              >
                <option value="">{t("From the PIN")}</option>
                {data.states.map((s) => (
                  <option key={s.code} value={s.code}>
                    {t(s.name)}
                  </option>
                ))}
              </select>
              {data.canEdit && <button disabled={busy}>{t("Save")}</button>}
            </form>
          </li>
        ))}
      </ul>
      <button type="button" aria-expanded={all} onClick={() => showAll(!all)}>
        {t(all ? "Show only those to be set" : "Show all projects and sites")}
      </button>
    </section>
  );
}
export default function StateListsPage({ actor, go }) {
  const { language } = actor,
    t = calendarText(language);
  const [query, setQuery] = useState(() => {
    const { year, state } = hashQuery();
    return {
      state: state ?? "MP",
      year:
        year ??
        String(new Date().getFullYear() + (new Date().getMonth() > 8 ? 1 : 0)),
    };
  });
  const { data, error, busy, send, message, tell, refresh } = useBoard(
    base,
    query,
    t,
  );
  const [open, show] = useState(""),
    [row, edit] = useState(null),
    [preview, setPreview] = useState(null),
    [loading, setLoading] = useState("");
  const excel = useRef(null);
  const change = (patch) => {
    setQuery({ ...query, ...patch });
    setPreview(null);
    show("");
  };
  const list = { state: query.state, year: Number(query.year) };
  async function importFile(file) {
    if (!file) return;
    try {
      const rows = holidayRows(await excelRows(file));
      const result = await send(base + "/import", { ...list, rows }, "");
      if (result) setPreview({ rows, result });
    } catch (e) {
      tell({ text: t(e.message), bad: true });
    }
  }
  async function pinFile(file) {
    if (!file) return;
    try {
      const parts = pinParts(pinRows(await file.text())),
        unknown = new Set();
      let pins = 0;
      for (const [i, rows] of parts.entries()) {
        setLoading(i + 1 + " / " + parts.length);
        const r = await send("core/pincodes", { rows }, "");
        if (!r) return;
        pins += r.pins;
        r.unknown.forEach((x) => unknown.add(x));
      }
      tell({
        text:
          pins.toLocaleString("en-IN") +
          " " +
          t("PIN codes loaded") +
          (unknown.size
            ? " · " +
              t("State names not known") +
              ": " +
              [...unknown].join(", ")
            : ""),
        bad: unknown.size > 0,
      });
    } catch (e) {
      tell({ text: t(e.message), bad: true });
    } finally {
      setLoading("");
    }
  }
  const add = data?.canEdit && (
    <button type="button" className="primary" onClick={() => edit({})}>
      {t("Add a holiday")}
    </button>
  );
  return (
    <section className="calendarPage stack">
      <PageHeader
        title={t("State holiday lists")}
        parent={t("Administration")}
        back={() => go("/home")}
        primary={add || null}
        secondary={
          data?.canEdit && (
            <button type="button" onClick={() => excel.current.click()}>
              {t("Load from Excel")}
            </button>
          )
        }
        phoneAction
        t={t}
      />
      <input
        ref={excel}
        type="file"
        accept=".xlsx"
        hidden
        aria-label={t("Load from Excel")}
        onChange={(e) => {
          importFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <Message {...{ message, t }} close={() => tell(null)} />
      {!data ? (
        <Loading {...{ error, refresh, t }} />
      ) : (
        <>
          <div className="calBar">
            <select
              aria-label={t("State")}
              value={query.state}
              onChange={(e) => change({ state: e.target.value })}
            >
              {data.states.map((s) => (
                <option key={s.code} value={s.code}>
                  {t(s.name)}
                  {s.projects.length ? " (" + s.projects.length + ")" : ""}
                </option>
              ))}
              <option value="">{t("Central government")}</option>
            </select>
            <select
              aria-label={t("Year")}
              value={query.year}
              onChange={(e) => change({ year: e.target.value })}
            >
              {[-1, 0, 1, 2].map((n) => {
                const y = Number(data.today.slice(0, 4)) + n;
                return <option key={y}>{y}</option>;
              })}
            </select>
          </div>
          {preview && (
            <Preview
              {...{ preview, busy, language, t }}
              close={() => setPreview(null)}
              save={async () => {
                if (
                  await send(base + "/import", {
                    ...list,
                    rows: preview.rows,
                    apply: true,
                  })
                )
                  setPreview(null);
              }}
            />
          )}
          <div className="calSplit">
            <section className="panel calBlock">
              <h2>
                {data.rows.length} {t("holidays")} ·{" "}
                {data.rows.filter((r) => r.verifiedAt).length} {t("verified")}
              </h2>
              {data.rows.some((r) => !r.verifiedAt) && (
                <p className="calWarn calNotice">
                  {t("Not checked against the government order yet.")}
                </p>
              )}
              {data.rows.length ? (
                <ul className="calList">
                  {data.rows.map((r) => (
                    <Row
                      key={r.id}
                      row={r}
                      open={open === r.id}
                      toggle={() => show(open === r.id ? "" : r.id)}
                      canEdit={data.canEdit}
                      {...{ edit, send, busy, language, t }}
                    />
                  ))}
                </ul>
              ) : (
                <p className="padBox">
                  {t(
                    "No list for this state and year. Load it from Excel with the columns: date, English, Telugu, Hindi, kind, moon, source.",
                  )}
                </p>
              )}
              {data.rows.length > 0 && (
                <small className="calFacts padBox">
                  {t("A list gives no day off by itself.")}
                </small>
              )}
            </section>
            <div className="stack">
              {query.state && (
                <Sources {...{ data, send, busy, language, t }} />
              )}
              <Places {...{ data, send, busy, t }} />
              <section className="panel padBox stack">
                <h2>{t("Settings")}</h2>
                <label>
                  {t("State of the office")}
                  <select
                    value={data.office}
                    disabled={!data.canEdit || busy}
                    onChange={(e) =>
                      send(base + "/settings", { office: e.target.value })
                    }
                  >
                    {data.states.map((s) => (
                      <option key={s.code} value={s.code}>
                        {t(s.name)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="calCheck">
                  <input
                    type="checkbox"
                    checked={data.autoUpdate}
                    disabled={!data.canEdit || busy}
                    onChange={(e) =>
                      send(base + "/settings", { autoUpdate: e.target.checked })
                    }
                  />
                  {t("Update the lists automatically")}
                </label>
                <small>
                  {t("PIN codes in the directory")}:{" "}
                  {data.pins.toLocaleString("en-IN")}
                </small>
                {data.canEdit && (
                  <label className="calFile">
                    {loading || t("Load the PIN code directory (CSV)")}
                    <input
                      type="file"
                      accept=".csv"
                      disabled={!!loading}
                      onChange={(e) => {
                        pinFile(e.target.files[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </section>
            </div>
          </div>
          {add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
        </>
      )}
      {row && (
        <Editor
          key={row.id ?? "new"}
          {...{ row, send, busy, t }}
          state={query.state}
          year={query.year}
          close={() => edit(null)}
        />
      )}
    </section>
  );
}
