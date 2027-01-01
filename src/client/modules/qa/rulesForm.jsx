// The form of the contract rules: a template fills it, and every figure can be changed
// with the note of its clause.
import { useState } from "react";
import { Plus } from "lucide-react";
import { accreditations, clientLevels, emptyRules, witnessWhat } from "../../../shared/qaContract";
import { examplePlans } from "../../../shared/qaTests";
import { EntryForm, whole } from "./testParts";
import { materialWord } from "./TestPlans";
const plansOf = { CUBES: [["7", "7"], ["28", "28"]], ...Object.fromEntries(examplePlans.map((p) => [p.material, p.lines.map((l) => [l.key, l.title])])) };
const text = (v) => (String(v ?? "").trim() ? String(v).trim() : null);
const Note = ({ value, change, t }) => (
  <label>
    {t("Clause and its words")}
    <input value={value ?? ""} maxLength={500} onChange={(e) => change(e.target.value)} />
  </label>
);
const Tick = ({ on, change, children }) => (
  <label className="qaCheck">
    <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
    {children}
  </label>
);
const Pick = ({ label, value, change, list, t, none = null, needed = true }) => (
  <label>
    {t(label)}
    <select required={needed} value={value ?? ""} onChange={(e) => change(e.target.value || null)}>
      <option value="">{t(none ?? "Choose")}</option>
      {list.map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  </label>
);
// The share as per cent in the field, in hundredths of it in the rules.
const Share = ({ value, change, t }) => (
  <label>
    {t("Share, per cent")}
    <input type="number" inputMode="decimal" min="0.01" max="100" step="0.01" required value={value} onChange={(e) => change(e.target.value)} />
  </label>
);
const bp = (v) => Math.round(Number(v) * 100);
const shown = (r) => ({
  ...emptyRules,
  ...r,
  witness: (r.witness ?? []).map((x) => ({ ...x, share: x.shareBp / 100 })),
  outside: (r.outside ?? []).map((x) => ({ ...x, share: x.shareBp / 100 })),
});
function Rows({ kind, rows, change, fresh, add, t, children }) {
  return (
    <details className="qaLine" open={rows.length > 0}>
      <summary>
        {t(kind)} <small>{rows.length}</small>
      </summary>
      <div className="qaLineBody">
        {rows.map((x, i) => (
          <fieldset key={i} className="contractPart">
            <legend>{i + 1}</legend>
            {children(x, (more) => change(rows.map((r, n) => (n === i ? { ...r, ...more } : r))))}
            <button type="button" onClick={() => change(rows.filter((_, n) => n !== i))}>
              {t("Remove")}
            </button>
          </fieldset>
        ))}
        <button type="button" className="contractAdd" onClick={() => change([...rows, fresh])}>
          <Plus size={15} aria-hidden="true" />
          {t(add)}
        </button>
      </div>
    </details>
  );
}
export function RulesForm({ row, templates, ...props }) {
  const { t } = props,
    base = row.change ?? row.rules,
    [template, load] = useState(base?.template ?? ""),
    [r, set] = useState(shown(base ?? {})),
    put = (more) => set({ ...r, ...more }),
    part = (name) => (more) => put({ [name]: { ...r[name], ...more } }),
    levels = Object.entries(clientLevels).map(([k, v]) => [k, t(v)]),
    { laboratories, people, wbs } = row.choices;
  return (
    <EntryForm
      {...props}
      wide
      title={t("Contract quality rules") + " · " + row.projectId}
      press="Send for approval"
      save={(v, send) =>
        send(
          "qa/contract-rules",
          {
            projectId: row.projectId,
            template: template || null,
            version: base?.version,
            reason: v.reason,
            rules: {
              ...r,
              witness: r.witness.map(({ share, ...x }) => ({ ...x, by: x.by.filter(Boolean), shareBp: bp(share), note: text(x.note) })),
              outside: r.outside.map(({ share, ...x }) => ({ ...x, shareBp: bp(share), note: text(x.note) })),
              notice: { ...r.notice, hours: whole(r.notice.hours), time: r.notice.time || null },
              labs: r.labs.map((l) => ({
                partnerId: l.partnerId,
                accreditation: l.accreditation,
                certificateNo: text(l.certificateNo),
                validTo: l.validTo || null,
                days: whole(l.days),
                note: text(l.note),
              })),
              people: r.people.map(({ userId, level }) => ({ userId, level })),
              registers: { ...r.registers, every: Number(r.registers.every) },
            },
          },
          { method: "PUT" },
        )
      }
    >
      <label>
        {t("Start from a template")}
        <select
          value={template}
          onChange={(e) => {
            const next = templates.find((x) => x.key === e.target.value);
            load(e.target.value);
            // The laboratories and the people are of this project, so they stay.
            if (next) set(shown({ ...next.rules, labs: r.labs, people: r.people }));
          }}
        >
          <option value="">{t("No template")}</option>
          {templates.map((x) => (
            <option key={x.key} value={x.key}>
              {x.key} · {x.title}
            </option>
          ))}
        </select>
      </label>
      <Rows
        kind="Witness of the client"
        rows={r.witness}
        change={(witness) => put({ witness })}
        fresh={{ what: "SAMPLE", by: [null], share: "", mandatory: false, wbsCode: null, note: "" }}
        add="Add a witness rule"
        t={t}
      >
        {(x, edit) => (
          <>
            <Pick label="What is witnessed" value={x.what} change={(what) => edit({ what })} list={Object.entries(witnessWhat).map(([k, v]) => [k, t(v)])} t={t} />
            <div className="sitePair">
              <Pick label="By" value={x.by[0]} change={(k) => edit({ by: [k, x.by[1]] })} list={levels} t={t} />
              <Pick label="Or by" value={x.by[1]} change={(k) => edit({ by: [x.by[0], k] })} list={levels.filter(([k]) => k !== x.by[0])} t={t} none="Nobody else" needed={false} />
            </div>
            <div className="sitePair">
              <Share value={x.share} change={(share) => edit({ share, ...(Number(share) < 100 && { mandatory: false }) })} t={t} />
              <Pick label="Part of the work" value={x.wbsCode} change={(wbsCode) => edit({ wbsCode })} list={wbs.map((w) => [w.code, w.code + " · " + w.name])} t={t} none="Whole project" needed={false} />
            </div>
            {Number(x.share) === 100 && (
              <Tick on={x.mandatory} change={(mandatory) => edit({ mandatory })}>
                {t("Nothing is released without this witness")}
              </Tick>
            )}
            <Note value={x.note} change={(note) => edit({ note })} t={t} />
          </>
        )}
      </Rows>
      <details className="qaLine">
        <summary>{t("Notice before a test")}</summary>
        <div className="qaLineBody">
          <div className="sitePair">
            <label>
              {t("Hours of notice")}
              <input type="number" inputMode="numeric" min="0" max="720" value={r.notice.hours ?? ""} onChange={(e) => part("notice")({ hours: e.target.value })} />
            </label>
            <label>
              {t("Usual time of the tests")}
              <input type="time" value={r.notice.time ?? ""} onChange={(e) => part("notice")({ time: e.target.value })} />
            </label>
          </div>
          <p className="siteNote">{t("With both, the server tells the client by itself.")}</p>
          <Note value={r.notice.note} change={(note) => part("notice")({ note })} t={t} />
        </div>
      </details>
      <Rows kind="People of the client" rows={r.people} change={(list) => put({ people: list })} fresh={{ userId: null, level: null }} add="Add a person" t={t}>
        {(x, edit) => (
          <div className="sitePair">
            <Pick label="Person" value={x.userId} change={(userId) => edit({ userId })} list={people.map((p) => [p.id, p.name])} t={t} />
            <Pick label="Designation" value={x.level} change={(level) => edit({ level })} list={levels} t={t} />
          </div>
        )}
      </Rows>
      <Rows kind="Approved laboratories" rows={r.labs} change={(labs) => put({ labs })} fresh={{ partnerId: null, accreditation: "NABL", certificateNo: "", validTo: "", days: "", note: "" }} add="Add a laboratory" t={t}>
        {(x, edit) => (
          <>
            <Pick label="Laboratory" value={x.partnerId} change={(partnerId) => edit({ partnerId })} list={laboratories.map((l) => [l.id, l.name])} t={t} />
            <div className="sitePair">
              <Pick label="Accreditation" value={x.accreditation} change={(accreditation) => edit({ accreditation })} list={Object.entries(accreditations).map(([k, v]) => [k, t(v)])} t={t} />
              <label>
                {t("Certificate number")}
                <input maxLength={80} value={x.certificateNo ?? ""} onChange={(e) => edit({ certificateNo: e.target.value })} />
              </label>
            </div>
            <div className="sitePair">
              <label>
                {t("Valid until")}
                <input type="date" value={x.validTo ?? ""} onChange={(e) => edit({ validTo: e.target.value })} />
              </label>
              <label>
                {t("Days to a report")}
                <input type="number" inputMode="numeric" min="0" max="120" value={x.days ?? ""} onChange={(e) => edit({ days: e.target.value })} />
              </label>
            </div>
            <Note value={x.note} change={(note) => edit({ note })} t={t} />
          </>
        )}
      </Rows>
      <Rows kind="Samples to outside laboratories" rows={r.outside} change={(outside) => put({ outside })} fresh={{ material: "CUBES", test: "28", share: "", note: "" }} add="Add a share" t={t}>
        {(x, edit) => (
          <>
            <div className="sitePair">
              <Pick label="Material" value={x.material} change={(material) => edit({ material, test: "ALL" })} list={Object.keys(plansOf).map((m) => [m, materialWord(m, t)])} t={t} />
              <Pick label="Test" value={x.test} change={(test) => edit({ test })} list={[["ALL", t("every test")], ...(plansOf[x.material] ?? []).map(([k, v]) => [k, x.material === "CUBES" ? v + " " + t("days") : t(v)])]} t={t} />
            </div>
            <Share value={x.share} change={(share) => edit({ share })} t={t} />
            <Note value={x.note} change={(note) => edit({ note })} t={t} />
          </>
        )}
      </Rows>
      <details className="qaLine">
        <summary>{t("Third-party quality (TPQA)")}</summary>
        <div className="qaLineBody">
          <Tick on={r.tpqa.engaged} change={(engaged) => part("tpqa")({ engaged })}>
            {t("The client has an agency on this work")}
          </Tick>
          <label>
            {t("Agency")}
            <input maxLength={200} value={r.tpqa.agency ?? ""} onChange={(e) => part("tpqa")({ agency: e.target.value })} />
          </label>
          <Note value={r.tpqa.note} change={(note) => part("tpqa")({ note })} t={t} />
        </div>
      </details>
      <details className="qaLine">
        <summary>{t("Before the work")}</summary>
        <div className="qaLineBody">
          <Tick on={r.methods.needed} change={(needed) => part("methods")({ needed })}>
            {t("No RFI without an approved method statement")}
          </Tick>
          <Tick on={r.methods.client} change={(client) => part("methods")({ client })}>
            {t("The EIC approves it too")}
          </Tick>
          <Note value={r.methods.note} change={(note) => part("methods")({ note })} t={t} />
          <Tick on={r.preActivity.needed} change={(needed) => part("preActivity")({ needed })}>
            {t("The client signs every hold point")}
          </Tick>
          <Note value={r.preActivity.note} change={(note) => part("preActivity")({ note })} t={t} />
          <Tick on={r.covering.needed} change={(needed) => part("covering")({ needed })}>
            {t("Hidden services are tested before they are covered")}
          </Tick>
          <Note value={r.covering.note} change={(note) => part("covering")({ note })} t={t} />
        </div>
      </details>
      <details className="qaLine">
        <summary>{t("Registers to the client")}</summary>
        <div className="qaLineBody">
          <label>
            {t("Copies with the running bills")}
            <select value={r.registers.every} onChange={(e) => part("registers")({ every: Number(e.target.value) })}>
              <option value={0}>{t("Not asked")}</option>
              <option value={1}>{t("Every bill")}</option>
              <option value={2}>{t("Each alternate bill")}</option>
              <option value={3}>{t("Every third bill")}</option>
            </select>
          </label>
          <Tick on={r.registers.quarterly} change={(quarterly) => part("registers")({ quarterly })}>
            {t("Scanned copies every quarter")}
          </Tick>
          <Note value={r.registers.note} change={(note) => part("registers")({ note })} t={t} />
        </div>
      </details>
      <label>
        {t("Reason")}
        <textarea name="reason" rows={2} required minLength={10} maxLength={500} defaultValue={row.change?.reason ?? ""} />
      </label>
    </EntryForm>
  );
}
