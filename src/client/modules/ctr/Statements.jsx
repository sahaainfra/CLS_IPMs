import { useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Printer,
  Ruler,
  ScrollText,
  Send,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { say as word } from "../../../shared/words/say";
import { cash } from "../../../shared/rupees";
import { fullDate } from "../../../shared/longDate";
import {
  confirmationsPath,
  statementKinds,
} from "../../../shared/subStatements";
import { subHomePath } from "../../../shared/subcontracts";
import { api } from "../../platform/api/client";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Failed } from "./closingParts";
import { percent, Row, Word } from "./labourParts";
import { StatementTable } from "./StatementTable";
import "./measurements.css";
import "./debitNotes.css";
import "./subLabour.css";
import "./closing.css";
import "./statements.css";
const words = {
  WITHIN: "Within budget",
  CLOSE: "Close to budget",
  OVER: "Over budget",
  MISSING: "Not in the approved budget",
};
// The money that is kept back, on the last day of the statement.
function Held({ d, t }) {
  const h = d.held;
  return (
    <DeskSection title={t("Money held")} icon={Wallet}>
      <div className="noteBand">
        <div>
          <small>{t("Payable")}</small>
          <strong>{cash(d.closing)}</strong>
        </div>
        {d.hold && (
          <div>
            <Word t={t} text="On hold" bad />
          </div>
        )}
      </div>
      {d.hold && <p className="noteWords muted">{d.hold}</p>}
      <Row label={t("Retention")}>{cash(h.retention)}</Row>
      {h.security > 0 && (
        <Row label={t("Security deposit")}>{cash(h.security)}</Row>
      )}
      <Row label={t("Advance left")}>{cash(h.advance)}</Row>
      {h.guaranteeTo && (
        <Row label={t("Guarantee to")}>{fullDate(h.guaranteeTo)}</Row>
      )}
      <Row label={t("Debit notes in the period")}>{cash(h.notes)}</Row>
    </DeskSection>
  );
}
const Budget = ({ d, t }) =>
  d.budget.map((b) => {
    const now = b.waiting ?? b.total;
    return (
      <DeskSection
        key={b.project}
        title={t("Budget") + (d.budget.length > 1 ? " · " + b.project : "")}
        icon={Ruler}
      >
        {b.lines.map((l) => (
          <Row key={l.id} label={l.wbs + " · " + l.name}>
            {l.budget == null ? "—" : cash(l.budget)}
          </Row>
        ))}
        {d.waiting.map((w) => (
          <Row
            key={w.order + w.revision}
            label={t("{order} Rev {n}, waiting for approval", {
              order: w.order,
              n: w.revision,
            })}
          >
            {w.paise > 0 && "+"}
            {cash(w.paise)}
          </Row>
        ))}
        <Row label={t(b.waiting ? "Left with this change" : "Budget left")}>
          {cash(now.left)}
        </Row>
        <Row label={t("Used")}>
          <Word
            t={t}
            text={
              t(words[now.word]) +
              (now.usedBp == null ? "" : " · " + percent(now.usedBp))
            }
            plain
            bad={["OVER", "MISSING"].includes(now.word)}
            good={now.word === "WITHIN"}
          />
        </Row>
      </DeskSection>
    );
  });
// What stands beside the table of some statements.
const Beside = ({ d, t }) => (
  <>
    {d.guarantees?.length > 0 && (
      <DeskSection title={t("Guarantees")} icon={FileText}>
        {d.guarantees.map((g) => (
          <Row key={g.number} label={g.bank + " " + g.number}>
            {cash(g.amount)}
            <small>{fullDate(g.validTo)}</small>
          </Row>
        ))}
      </DeskSection>
    )}
    {d.byKind?.length > 0 && (
      <DeskSection title={t("By kind")} icon={FileText}>
        {d.byKind.map((k) => (
          <Row key={k.name} label={t(k.name)}>
            {cash(k.paise)}
          </Row>
        ))}
      </DeskSection>
    )}
    {d.quarters?.length > 0 && (
      <DeskSection title={t("By quarter")} icon={FileText}>
        {d.quarters.map((q) => (
          <Row key={q.name} label={q.name}>
            {cash(q.paise)}
          </Row>
        ))}
      </DeskSection>
    )}
    {d.recovered?.length > 0 && (
      <DeskSection title={t("Recovered on bills")} icon={FileText}>
        {d.recovered.map((r) => (
          <Row key={r.name} label={r.name}>
            {cash(r.paise)}
          </Row>
        ))}
      </DeskSection>
    )}
  </>
);
const asked = (key) =>
  new URLSearchParams(location.hash.split("?")[1]).get(key) ?? "";
// What was ordered, billed, taken back, held and owed: nine statements from
// the same papers.
export default function Statements({ actor, go, scope, hasPath }) {
  const t = (key, values = {}) => word(actor.language, key, values),
    phone = usePhone(),
    [kind, pick] = useState(() => asked("kind") || "account"),
    [q, set] = useState(() => ({
      projectId: scope || "all",
      subcontractorId: asked("id"),
      workOrderId: "",
      from: "",
      to: "",
    })),
    [print, show] = useState(false),
    [busy, lock] = useState(false),
    [failed, fail] = useState("");
  const query = Object.fromEntries(Object.entries(q).filter(([, v]) => v)),
    { data: d, error } = useServerData(
      true,
      "ctr/statements/" + kind,
      "",
      query,
      "",
      true,
    );
  const change = (more) => {
      fail("");
      set((x) => ({ ...x, ...more }));
    },
    field = (key) => (e) => change({ [key]: e.target.value });
  const exact = d && {
    ...query,
    from: d.from,
    to: d.to,
    ...(d.subcontractor && { subcontractorId: d.subcontractor.id }),
  };
  async function run(work) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await work();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const excel = () =>
    run(async () => {
      const { blob } = await paperFile("ctr/statements/" + kind, {
        ...exact,
        format: "xlsx",
      });
      saveBlob(blob, "statement-" + kind + "-" + d.to + ".xlsx");
    });
  // The letter carries this account. Finance sends it from its own page.
  const project =
      q.projectId === "all" && d?.projects.length === 1
        ? d.projects[0].code
        : q.projectId,
    confirm =
      d?.canSend && d.subcontractor && project !== "all"
        ? () =>
            run(async () => {
              const letter = await api("ctr/balance-confirmations", {
                method: "POST",
                body: {
                  projectId: project,
                  subcontractorId: d.subcontractor.id,
                  from: d.from,
                  asOf: d.to,
                },
              });
              go(confirmationsPath, "All", letter.id, project);
            })
        : null;
  const beside =
    phone ||
    d?.held ||
    [d?.budget, d?.guarantees, d?.byKind, d?.quarters, d?.recovered].some(
      (list) => list?.length,
    );
  const title = t("Subcontractor statements"),
    pdf = (
      <button
        type="button"
        className="deskAction"
        disabled={!d?.columns.length}
        onClick={() => show(true)}
      >
        <Printer size={16} aria-hidden="true" />
        {t("PDF")}
      </button>
    );
  return (
    <div className="jmsPage jmsStack notePage stmPage">
      <PageHeader
        title={title}
        t={t}
        glyph={<ScrollText />}
        back={() =>
          hasPath(subHomePath) ? go(subHomePath, "All", "", scope) : go("/home")
        }
        primary={phone ? null : pdf}
        secondary={
          phone ? null : (
            <button
              type="button"
              className="deskAction"
              disabled={busy || !d?.columns.length}
              onClick={excel}
            >
              <FileSpreadsheet size={16} aria-hidden="true" />
              {t("Excel")}
            </button>
          )
        }
      />
      <div className="stmBody">
        <DeskTabs label={title}>
          {statementKinds.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={kind === key}
              onClick={() => {
                fail("");
                pick(key);
              }}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        {d && (
          <section className="noteCard">
            <DeskSection
              key={phone ? "phone" : "wide"}
              title={
                d.subcontractor?.name ??
                t(d.parties.length ? "All subcontractors" : "Subcontractor")
              }
              icon={SlidersHorizontal}
              initial={!phone}
              summary={phone ? null : fullDate(d.from) + " – " + fullDate(d.to)}
            >
              <div className="stmAsk">
                {(!scope || scope === "all") && d.projects.length > 1 && (
                  <label>
                    {t("Project")}
                    <select
                      value={q.projectId}
                      onChange={(e) =>
                        change({ projectId: e.target.value, workOrderId: "" })
                      }
                    >
                      <option value="all">{t("All projects")}</option>
                      {d.projects.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {t("Subcontractor")}
                  <select
                    name="firm"
                    value={d.subcontractor?.id ?? ""}
                    onChange={(e) =>
                      change({
                        subcontractorId: e.target.value,
                        workOrderId: "",
                      })
                    }
                  >
                    {["billwise", "recoveries", "tds", "gst"].includes(
                      kind,
                    ) && <option value="">{t("All subcontractors")}</option>}
                    {d.parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Work order")}
                  <select value={d.workOrderId} onChange={field("workOrderId")}>
                    <option value="">{t("All work orders")}</option>
                    {d.orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("From")}
                  <input
                    type="date"
                    value={q.from || d.from}
                    max={q.to || d.to}
                    onChange={field("from")}
                  />
                </label>
                <label>
                  {t("To")}
                  <input
                    type="date"
                    value={q.to || d.to}
                    min={q.from || d.from}
                    onChange={field("to")}
                  />
                </label>
              </div>
            </DeskSection>
          </section>
        )}
        <Failed t={t} words={failed || error?.message} />
        {!d ? (
          !error && <p role="status">{t("Loading…")}</p>
        ) : (
          <div className={d.held ? "stmColumns" : "jmsStack"}>
            {phone && d.held && (
              <section className="noteCard">
                <Held d={d} t={t} />
              </section>
            )}
            <section className="noteCard" data-kind={d.kind}>
              <DeskSection
                title={t(d.title)}
                icon={FileText}
                count={phone ? null : d.rows.length}
              >
                {phone && (
                  <p className="noteWords muted">
                    {fullDate(d.from)} – {fullDate(d.to)}
                  </p>
                )}
                {d.adviser && (
                  <p className="noteWords muted">
                    {t("Settings to be confirmed by the tax adviser")}
                  </p>
                )}
                <StatementTable d={d} t={t} phone={phone} />
              </DeskSection>
            </section>
            {beside && (
              <section className="noteCard">
                {!phone && d.held && <Held d={d} t={t} />}
                {d.budget?.length > 0 && <Budget d={d} t={t} />}
                <Beside d={d} t={t} />
                {!phone && confirm && (
                  <div className="noteActs closingAnswers">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={confirm}
                    >
                      <Send size={16} aria-hidden="true" />
                      {t("Send balance confirmation")}
                    </button>
                  </div>
                )}
                {phone && (
                  <div className="noteActs closingAnswers">
                    <button
                      type="button"
                      disabled={busy || !d.columns.length}
                      onClick={excel}
                    >
                      <FileSpreadsheet size={16} aria-hidden="true" />
                      {t("Excel")}
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>
      {phone && d && (
        <PhoneActionBar t={t}>
          {pdf}
          {confirm && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={confirm}
            >
              <Send size={16} aria-hidden="true" />
              {t("Send confirmation")}
            </button>
          )}
        </PhoneActionBar>
      )}
      {print && (
        <PrintSheet
          path={"ctr/statements/" + kind}
          extra={{ ...exact, format: "pdf" }}
          fileName={"statement-" + kind + "-" + d.to + ".pdf"}
          language={actor.language}
          close={() => show(false)}
          t={t}
          plain
        />
      )}
    </div>
  );
}
