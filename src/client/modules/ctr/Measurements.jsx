import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { Calculator as SectionCalculator } from "lucide-react";
import { Review } from "./Review";
import { PhoneDrafts } from "./PhoneDrafts";
import { useState } from "react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { position } from "../../platform/device/camera";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { measurementType } from "../../../shared/subcontracts";
import { SubProtocol } from "./SubProtocol";
import { LineDrawings } from "./LineDrawings";
import { money, pct } from "./OrderList";
import {
  MeasurementEntry,
  qty,
  fields,
  queueMeasurement,
} from "./MeasurementEntry";
import "./measurements.css";
const path = "/ctr/measurements",
  bookPath = "/ctr/measurement-books",
  root = path.slice(1);
const states = {
  DRAFT: "Draft",
  TO_SIGN: "Waiting for signature",
  NOT_AGREED: "Not agreed",
  TO_CHECK: "To check",
  CHECKED: "Checked",
  APPROVED: "Approved",
  BILLED: "Billed",
};
const pages = (m) =>
  m.book_no +
  " · " +
  m.book_page +
  (m.page_end > m.book_page ? "–" + m.page_end : "");
function Register({ d, t, go, books, dates }) {
  const [filter, set] = useState("");
  return (
    <div className="jmsStack">
      <div className="jmsActions">
        <select
          aria-label={t("Project")}
          value={d.project}
          onChange={(e) =>
            go(books ? bookPath : path, "All", "", e.target.value)
          }
        >
          {d.projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          onClick={() => go(books ? path : bookPath, "All", "", d.project)}
        >
          {t(books ? "Measurements" : "Measurement books")}
        </button>
        {d.allowed && (
          <button
            className="primary"
            onClick={() => go(path + "/new", "All", "", d.project)}
          >
            {t("New measurement")}
          </button>
        )}
      </div>
      {books ? (
        d.books.map((b) => (
          <section className="panel padBox jmsCard" key={b.id}>
            <h2>
              {b.book_no} · {b.order_no}
            </h2>
            <span>
              {t("Pages used")} · {b.pages_used}
            </span>
            <button onClick={() => go(path, "All", b.last_entry, d.project)}>
              {t("Last entry")} · {b.last_entry}
            </button>
          </section>
        ))
      ) : (
        <>
          <DeskTabs label={t("Show")}>
            {Object.entries({ "": "All", ...states }).map(([k, label]) => (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => set(k)}
              >
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          {d.rows
            .filter((m) => !filter || m.state === filter)
            .map((m) => (
              <button
                className="workRow jmsRecord"
                key={m.id}
                onClick={() => go(path, "All", m.id, d.project)}
              >
                <span>
                  <strong>{m.reference}</strong> · {pages(m)}
                  <small>
                    {m.order_no} · {m.name}
                  </small>
                </span>
                <span>
                  {m.location}
                  <small>
                    {dates(m.measured_from)} – {dates(m.measured_to)}
                  </small>
                </span>
                <span>
                  <strong>{money(m.amount_paise)}</strong>
                  <small>{t(states[m.state] || m.state)}</small>
                </span>
              </button>
            ))}
        </>
      )}
      {!(books
        ? d.books.length
        : d.rows.some((m) => !filter || m.state === filter)) && (
        <p>{t("No records")}</p>
      )}
    </div>
  );
}
function Working({ l, t, phone, open, actor }) {
  if (l.correction_of)
    l = {
      ...l,
      quantity_milli: -l.quantity_milli,
      amount_paise: -l.amount_paise,
      site_milli: l.site_milli == null ? null : -l.site_milli,
    };
  const rows = l.working.rows || [],
    cols = fields(l.working.kind, l.unit),
    shown = figureColumns(rows.map((r) => cols.map(([k]) => r[k]))),
    figures = (key) => shown[cols.findIndex(([k]) => k === key)];
  return (
    <section className="panel padBox jmsCard">
      <div className="jmsSplit">
        <h2>{l.description}</h2>
        <b>{money(l.amount_paise)}</b>
      </div>
      <small>
        {l.working.code} → {l.wbs_code} → {l.activity} · {l.location}
      </small>
      <div>
        {t("Previous")} {qty(l.previous_milli, l.unit)} · {t("This quantity")}{" "}
        <strong>{qty(l.quantity_milli, l.unit)}</strong>
      </div>
      <div>
        {t("Cumulative")} {qty(l.previous_milli + l.quantity_milli, l.unit)} /{" "}
        {qty(l.limit_milli, l.unit)}
      </div>
      <progress
        max={l.limit_milli}
        value={l.previous_milli + l.quantity_milli}
      />
      {l.holds?.map((n) => (
        <strong key={n.id} className="jmsWarning">
          {t("Held: open NCR")} {n.reference} · {n.severity}
        </strong>
      ))}
      {l.correction_of && (
        <strong>
          {t("Correction")} · {l.working.reason}
        </strong>
      )}
      {l.site_milli != null && (
        <div>
          {t("Site Engineer")} {qty(l.site_milli, l.unit)} · {t("Difference")}{" "}
          {qty(l.quantity_milli - l.site_milli, l.unit)}
        </div>
      )}
      {l.warning != null && (
        <strong className="jmsWarning">
          {t("Close to the order")} · {pct(l.warning)}
        </strong>
      )}
      {l.part_bp < 10000 && (
        <div>
          {t("Part rate")} · {pct(l.part_bp / 100)} · {l.working.reason}
        </div>
      )}
      {l.balance_of && <b>{t("Balance payment")}</b>}
      {l.claim_milli != null && (
        <div>
          {t("Claim")} {qty(l.claim_milli, l.unit)} · {t("Difference")}{" "}
          {qty(l.claimDifferenceMilli, l.unit)}
        </div>
      )}
      <LineDrawings {...{ l, open, actor }} />
      <div>
        {t("Daily")} · {t(l.daily.status)}
        {l.daily.rows.length > 0 &&
          " · " +
            qty(l.daily.total, l.unit) +
            " · " +
            t("Difference") +
            " " +
            qty(l.daily.diff, l.unit)}
      </div>
      {l.progress && (
        <div>
          {t("Plan")} · {qty(l.plan, l.unit)} · {t(l.progress)} ·{" "}
          {qty(l.quantity_milli - l.plan, l.unit)}
        </div>
      )}
      <DeskSection
        title={t("Show working")}
        icon={SectionCalculator}
        initial={!phone}
      >
        {l.working.kind === "steel" && rows.length > 0 && (
          <a
            className="jmsDownload"
            href={
              "/api/v1/ctr/measurements/" +
              l.measurement_id +
              "/schedules/" +
              l.id
            }
            download="BBS.xlsx"
          >
            {t("Bar bending schedule")}
          </a>
        )}
        <table>
          <thead>
            <tr>
              {cols.map(([k, label]) => (
                <th key={k} className={num(figures(k))}>
                  {t(label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, n) => (
              <tr key={n}>
                {cols.map(([k, label], i) => (
                  <td key={k} data-label={t(label)} className={num(figures(k))}>
                    {i === 0 && r.deduct ? "− " : ""}
                    {Array.isArray(r[k])
                      ? r[k].join(", ")
                      : r[k] === true
                        ? t("Achieved")
                        : r[k]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {l.proofs.length
          ? l.proofs.map((r) => (
              <div key={r.id}>
                {r.day} · {qty(r.quantity_milli, l.unit)} · {r.note} ·{" "}
                {r.files.length} {t("Photos")}
              </div>
            ))
          : l.daily.rows.map((r) => (
              <div key={r.id}>
                {r.day} · {qty(r.quantity_milli, l.unit)} · {r.proof_note} ·{" "}
                {JSON.parse(r.proof_files).length} {t("Photos")}
              </div>
            ))}
      </DeskSection>
    </section>
  );
}
function Sheet({ initial: m, t, actor, edit, dates, refresh, go }) {
  const [printing, print] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [remark, note] = useState(""),
    [code, enter] = useState(""),
    phone = usePhone();
  const url = root + "/" + m.id,
    open = m.mine && ["DRAFT", "NOT_AGREED"].includes(m.state),
    ask = m.mine && ["DRAFT", "TO_SIGN"].includes(m.state);
  async function act(action) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      if (action === "ask") {
        const sent = await queueMeasurement(actor, {
          body: { id: m.id },
          photos: [],
          ask: true,
        });
        if (sent.queued) {
          fail("Draft queued on this device");
          return;
        }
      } else {
        const gps = action === "sign" ? await position() : null;
        const body =
          action === "submitReview"
            ? { submitForReview: true }
            : action === "sign"
              ? { code, lat: gps.lat / 1e6, lng: gps.lng / 1e6 }
              : action === "return"
                ? { notAgreed: true, remark }
                : {};
        const result = await api(
          url + (action === "fill" ? "/fill-from-daily" : "/sign"),
          { method: "POST", body },
        );
        if (result.message) {
          fail("Daily site measurement comes in a later step");
          return;
        }
      }
      enter("");
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (m.blind) return <Review {...{ m, t, actor, refresh }} />;
  const photos = m.files.filter((f) => f.photo),
    lat = photos.map((f) => f.lat),
    lng = photos.map((f) => f.lng);
  const scale = (v, all) =>
    Math.max(...all) === Math.min(...all)
      ? 50
      : 15 +
        (70 * (v - Math.min(...all))) / (Math.max(...all) - Math.min(...all));
  const pins = [];
  photos.forEach((f, i) => {
    const x = scale(f.lng, lng),
      y = scale(f.lat, lat);
    const near = pins.find(
      (p) => Math.abs(p.x - x) < 22 && Math.abs(p.y - y) < 30,
    );
    if (near) near.labels.push(i + 1);
    else pins.push({ x, y, labels: [i + 1] });
  });
  return (
    <div className="jmsColumns">
      <div className="jmsStack">
        <div className="jmsSplit">
          <span>
            {m.order_no} · {m.name} · {m.maker}
          </span>
          <b>
            {money(
              m.lines.reduce(
                (n, l) => n + (l.correction_of ? -1 : 1) * l.amount_paise,
                0,
              ),
            )}
          </b>
        </div>
        {m.lines.map((l) => (
          <Working
            key={l.id}
            {...{ l, t, phone, actor }}
            open={m.drawingsOpen}
          />
        ))}
        <div className="jmsActions">
          {open && (
            <>
              <button onClick={edit}>{t("Edit")}</button>
              <button disabled={busy} onClick={() => act("fill")}>
                {t("Fill from daily")}
              </button>
            </>
          )}
          {m.review?.recordProgress &&
            actor.roles?.some(
              (x) =>
                x.code === "PLAN" &&
                (!x.projectId || x.projectId === m.project_id),
            ) && (
              <button
                onClick={() => go("/plan/schedule", "All", "", m.project_id)}
              >
                {t("Record progress")}
              </button>
            )}
          {m.canSubmitReview && (
            <button disabled={busy} onClick={() => act("submitReview")}>
              {t("Submit for review")}
            </button>
          )}
          <button onClick={() => print(true)}>{t("Print")}</button>
        </div>
        {open && !m.lines.some((l) => l.daily.rows.length) && (
          <small>{t("Daily site measurement comes in a later step")}</small>
        )}
      </div>
      <aside className="jmsStack">
        {(m.step || m.review) && (
          <Review key={m.taskId || m.state} {...{ m, t, actor, refresh }} />
        )}
        <SubProtocol
          key={"approval-" + (m.taskId || m.state)}
          docType={measurementType}
          docId={m.id}
          language={actor.language}
          quiet
        />
        <section className="panel padBox jmsCard">
          <h2>{t("Book and place")}</h2>
          <strong>{pages(m)}</strong>
          <span>{m.location}</span>
          <span>
            {dates(m.measured_from)} – {dates(m.measured_to)}
          </span>
          <span>
            {t("Drawing")} · {m.drawingText || "—"}
          </span>
          {m.diary_day && (
            <span>
              {t("Site diary day")} · {dates(m.diary_day)}
            </span>
          )}
          <div>
            {t("Photos")} · {photos.length}
          </div>
          {!!photos.length && (
            <>
              <div className="jmsMap" aria-label={t("Location")}>
                {pins.map((p) => (
                  <span
                    key={p.labels[0]}
                    style={{ left: p.x + "%", bottom: p.y + "%" }}
                  >
                    {p.labels.length === 1
                      ? p.labels[0]
                      : p.labels.length + " ×"}
                  </span>
                ))}
              </div>
              <div className="jmsPhotos">
                {photos.map((f) => (
                  <a
                    key={f.id}
                    href={f.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img src={f.previewUrl} alt={f.name} />
                    <small>
                      {f.away ? t("Taken away from site") : t("On site")} ·{" "}
                      {dates(f.taken_at)}
                    </small>
                  </a>
                ))}
              </div>
            </>
          )}
        </section>
        <section className="panel padBox jmsCard">
          <h2>{t("Subcontractor signature")}</h2>
          <div>
            {m.signed_by || m.representative || m.name} {m.masked_mobile}
          </div>
          {m.signed_at && (
            <>
              <strong>
                {t("Signed")} · {dates(m.signed_at)} ·{" "}
                {new Date(m.signed_at).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}
              </strong>
              <span>{Object.values(JSON.parse(m.sign_place)).join(", ")}</span>
            </>
          )}
          {m.remark && <span>{m.remark}</span>}
          {ask && (
            <button
              disabled={busy}
              className="primary"
              onClick={() => act("ask")}
            >
              {t("Ask for signature")}
            </button>
          )}
          {ask && m.state === "TO_SIGN" && (
            <>
              {m.sent_at && (
                <>
                  <div className="jmsCode">
                    {Array.from({ length: 6 }, (_, n) => (
                      <input
                        key={n}
                        aria-label={t("Digit") + " " + (n + 1)}
                        type="password"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={1}
                        value={code[n] || ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (!/^\d?$/.test(v)) return;
                          enter(
                            code.slice(0, n) + v + (v ? code.slice(n + 1) : ""),
                          );
                          if (
                            v &&
                            e.target.nextElementSibling instanceof
                              HTMLInputElement
                          )
                            e.target.nextElementSibling.focus();
                        }}
                      />
                    ))}
                  </div>
                  <button
                    className="primary"
                    disabled={busy || code.length !== 6}
                    onClick={() => act("sign")}
                  >
                    {t("Sign with code")}
                  </button>
                </>
              )}
              <label>
                {t("Remark")}
                <input value={remark} onChange={(e) => note(e.target.value)} />
              </label>
              <button
                disabled={busy || !remark.trim()}
                onClick={() => act("return")}
              >
                {t("Not agreed")}
              </button>
            </>
          )}
          {error && <p role="alert">{t(error)}</p>}
        </section>
      </aside>
      {printing && (
        <PrintSheet
          path={url + "/print"}
          fileName={m.reference + ".pdf"}
          language={actor.language}
          t={t}
          close={() => print(false)}
        />
      )}
    </div>
  );
}
export default function Measurements({ actor, scope, route, go }) {
  const [rev, set] = useState(0),
    [editing, edit] = useState(""),
    t = (k) => say(actor.language, k),
    dates = (x) => (x ? day(x, actor.language) : "—");
  const books = route.path === bookPath,
    id = route.id,
    entry = route.path === path + "/new" || (!!id && editing === id);
  const doc = useServerData(
    !!id,
    root + "/" + id,
    "",
    undefined,
    String(rev),
    true,
  );
  const list = useServerData(
    !id || entry,
    books ? bookPath.slice(1) : root,
    scope || "all",
    entry ? { entry: "1" } : {},
    String(rev),
  );
  const m = doc.data,
    d = list.data,
    project = m?.project_id || d?.project || scope;
  const back = () =>
    editing
      ? edit("")
      : go(id || entry ? path : "/ctr/sub", "All", "", project);
  return (
    <div className="jmsPage jmsStack">
      <PageHeader
        title={
          entry
            ? t(id ? "Edit measurement" : "New measurement")
            : m?.reference || t(books ? "Measurement books" : "Measurements")
        }
        t={t}
        back={back}
        status={m ? t(states[m.state] || m.state) : null}
      />
      {!entry && !books && (
        <PhoneDrafts
          {...{ actor, root, project, t, dates }}
          refresh={() => set((v) => v + 1)}
        />
      )}
      {entry && d ? (
        <MeasurementEntry
          key={id || project}
          {...{ actor, t, m, data: d }}
          done={(next) => {
            edit("");
            set((v) => v + 1);
            go(path, "All", next, project);
          }}
        />
      ) : m ? (
        <Sheet
          key={m.id}
          {...{ actor, t, initial: m, dates, go }}
          edit={() => edit(id)}
          refresh={() => set((v) => v + 1)}
        />
      ) : d ? (
        <Register {...{ d, t, go, books, dates }} />
      ) : (
        <p role="status">
          {t((doc.error || list.error)?.message || "Loading…")}
        </p>
      )}
    </div>
  );
}
