import { useState } from "react";
import {
  CheckCircle2,
  FileText,
  GitCompareArrows,
  History,
  Pencil,
  Percent,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  TriangleAlert,
  Undo2,
  UserRoundCheck,
} from "lucide-react";
import { clauseTones, percent } from "../../../shared/orderTerms";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { say } from "../../../shared/words/say";
import { useSend } from "./parts";
import {
  AddClause,
  ChangeValues,
  Compare,
  EditText,
  OwnClause,
  SwitchOff,
  withLabels,
} from "./TermSheets";
import "./terms.css";
export const Word = ({ word, t }) => (
  <span className={"status termsWord " + (clauseTones[word] ?? "")}>
    {t(word)}
  </span>
);
// "17 Dec 2026, 6:42 pm", in the time of India.
export const moment = (at, language) =>
  day(at, language) +
  ", " +
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
// "Project Director (Mahesh R)" of the approval matrix.
const people = (needs, t) =>
  needs
    .map((n) => t(n.label) + (n.names.length ? " (" + n.names.join(", ") + ")" : ""))
    .join(", ");
function Band({ data, t, language }) {
  const n = data.deviations.length,
    Icon = n || data.missing.length ? TriangleAlert : ShieldCheck;
  return (
    <div
      className="termsBand"
      data-tone={n || data.missing.length ? "warn" : "good"}
      role="status"
    >
      <Icon size={18} aria-hidden="true" />
      <div>
        <b>
          {!n
            ? t(data.changes.length ? "The changes keep to the library" : "All terms standard")
            : data.needs.length
              ? say(language, "Terms deviation: {count} changes need {who}", {
                  count: n,
                  who: people(data.needs, t),
                })
              : t("Terms deviation")}
        </b>
        {data.missing.map((m) => (
          <span key={m.id}>
            {m.no} {m.title}: {t("Needs a value")} ·{" "}
            {m.blanks.map((x) => t(x)).join(", ")}
          </span>
        ))}
      </div>
    </div>
  );
}
function Clause({ c, edit, ask, busy, save, t }) {
  return (
    <li className="termsClause" data-off={!c.included || undefined}>
      <span className="termsNo">{c.no ?? "—"}</span>
      <div className="termsText">
        <b>{c.title}</b>
        <p>{c.included ? c.printed : t("Switched off")}</p>
        {(c.source === "OWN" || c.edited || !c.included) && c.reason && (
          <small>
            {t("Reason")}: {c.reason}
          </small>
        )}
      </div>
      <div className="termsState">
        <Word word={c.word} t={t} />
        {edit && (
          <button
            type="button"
            role="switch"
            className="termsSwitch"
            aria-checked={c.included}
            aria-label={c.title}
            disabled={busy || c.mandatory}
            title={c.mandatory ? t("Mandatory") : undefined}
            onClick={() =>
              c.included
                ? ask("off", c)
                : save({
                    action: "switch",
                    id: c.id,
                    version: c.version,
                    included: true,
                  })
            }
          >
            <i aria-hidden="true" />
          </button>
        )}
      </div>
      {edit && c.included && (
        <div className="termsMore">
          <button type="button" onClick={() => ask("edit", c)}>
            <Pencil size={14} aria-hidden="true" />
            {t("Edit text")}
          </button>
          {c.edited && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                save({ action: "restore", id: c.id, version: c.version })
              }
            >
              <Undo2 size={14} aria-hidden="true" />
              {t("Standard text")}
            </button>
          )}
          {c.source !== "TEMPLATE" && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                save({ action: "remove", id: c.id, version: c.version })
              }
            >
              {t("Remove")}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
const Pair = ({ label, children, note = null }) => (
  <div className="termsPair">
    <span>{label}</span>
    <b>
      {children}
      {note && <small>{note}</small>}
    </b>
  </div>
);
function Values({ data, ask, t }) {
  const v = data.values,
    of = (n, unit) => (n === null ? "—" : n + " " + unit),
    less = (a, b, unit) =>
      a !== null && b !== null && a < b
        ? t("Standard") + " " + b + " " + unit
        : null;
  return (
    <>
      <Pair label={t("Payment term")}>{v.paymentTerm ?? "—"}</Pair>
      <Pair
        label={t("Days of credit")}
        note={less(v.creditDays, v.standard.creditDays, t("days"))}
      >
        {of(v.creditDays, t("days"))}
      </Pair>
      <Pair
        label={t("Late delivery, % a week")}
        note={less(v.ldWeekBp / 100, v.standard.ldWeekBp / 100, "%")}
      >
        {of(percent(v.ldWeekBp), "%")}
      </Pair>
      <Pair
        label={t("Late delivery, highest %")}
        note={less(v.ldCapBp / 100, v.standard.ldCapBp / 100, "%")}
      >
        {of(percent(v.ldCapBp), "%")}
      </Pair>
      <Pair
        label={t("Warranty")}
        note={less(v.warrantyMonths, v.standard.warrantyMonths, t("months"))}
      >
        {of(v.warrantyMonths, t("months"))}
      </Pair>
      {data.canEdit && (
        <div className="termsPadded">
          <button type="button" onClick={() => ask("values")}>
            {t("Change the values")}
          </button>
        </div>
      )}
    </>
  );
}
function Acceptance({ data, language, reload, t }) {
  const a = data.acceptance,
    { busy, send, error } = useSend("proc/orders/" + data.id, t),
    [told, tell] = useState("");
  const when = (at) => moment(at, language);
  return (
    <>
      <div className="termsPadded">
        <span
          className={
            "status " +
            { ACCEPTED: "Done", WAITING: "Waiting", NOT_ACCEPTED: "Late" }[
              a.state
            ]
          }
        >
          {t(a.word)}
        </span>
      </div>
      {a.at ? (
        <>
          <Pair label={t("Accepted by")}>{a.name}</Pair>
          <Pair label={t("Time")}>{when(a.at)}</Pair>
          {a.ip && <Pair label={t("Internet address")}>{a.ip}</Pair>}
          <Pair label={t("Order acknowledged")}>
            {a.acknowledgedAt ? when(a.acknowledgedAt) : t("Not yet")}
          </Pair>
        </>
      ) : (
        <>
          <Pair label={t("Accept until")}>{day(a.due, language)}</Pair>
          <Pair label={t("Page sent")}>
            {a.sentAt ? when(a.sentAt) + " · " + a.sentTo : t("Not yet")}
          </Pair>
          {a.openedAt && (
            <Pair label={t("Opened by the vendor")}>{when(a.openedAt)}</Pair>
          )}
          <p className="termsNote">
            {t("Only the vendor accepts, on the page sent to the vendor's telephone.")}
            {a.again && " " + t("The terms changed, so the vendor accepts again.")}
          </p>
          {told && (
            <p role="status" className="termsNote">
              {t("Sent to")} {told}
            </p>
          )}
          {error}
          {data.canSend && (
            <div className="termsPadded">
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() =>
                  send("/vendor-link", "POST", {}, (r) => {
                    tell(r.sentTo);
                    reload();
                  })
                }
              >
                <Send size={15} aria-hidden="true" />
                {t(a.sentAt ? "Send the page again" : "Send to the vendor")}
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
const Log = ({ rows, language, t }) => (
  <ul className="termsLog">
    {rows.map((h, i) => (
      <li key={h.at + i}>
        <b>
          {t(h.words)} · {h.clause}
        </b>
        <small>
          {h.by ?? "—"} · {moment(h.at, language)}
          {h.amendmentNo > 0 && " · " + t("Rev") + " " + h.amendmentNo}
        </small>
        {h.reason && (
          <small>
            {t("Reason")}: {h.reason}
          </small>
        )}
        {h.before && (
          <Compare
            standard={withLabels(h.before, t)}
            text={withLabels(h.after, t)}
            labels={["Before", "After"]}
            t={t}
          />
        )}
      </li>
    ))}
  </ul>
);
// An order made before the library, or whose items have no group yet.
function NoClauses({ data, busy, save, error, t }) {
  const [chosen, choose] = useState("");
  return (
    <section className="panel padBox termsStart">
      <p>
        {t(
          data.templates.length
            ? "No template fits the items of this order by itself. Choose one."
            : "This order was made with its own text.",
        )}
      </p>
      {data.templates.length > 0 && (
        <form
          className="termsFind"
          onSubmit={(e) => {
            e.preventDefault();
            save({ action: "template", templateId: chosen });
          }}
        >
          <label>
            {t("Template")}
            <select
              required
              value={chosen}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">{t("Choose")}</option>
              {data.templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {t(x.name)}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={busy || !chosen}>
            {t("Take the clauses")}
          </button>
        </form>
      )}
      {error}
      {data.oldText && <p className="termsOld">{data.oldText}</p>}
    </section>
  );
}
export function TermsTab({ id, version, language, changed, t }) {
  const phone = usePhone(),
    [own, bump] = useState(0),
    [sheet, open] = useState(null),
    [printing, print] = useState(""),
    [busy, lock] = useState(false),
    [refused, refuse] = useState("");
  const { data, error } = useServerData(
    true,
    "proc/orders/" + id + "/terms",
    "",
    undefined,
    version + ":" + own,
    true,
  );
  if (!data)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status" className="panel padBox">
        {t("Loading")}
      </p>
    );
  const reload = () => {
    bump((n) => n + 1);
    changed();
  };
  async function save(body) {
    lock(true);
    refuse("");
    try {
      await api("proc/orders/" + id + "/terms", {
        method: "PUT",
        body,
        key: crypto.randomUUID(),
      });
      open(null);
      reload();
    } catch (e) {
      refuse(e.message);
    } finally {
      lock(false);
    }
  }
  const ask = (kind, clause = null) => {
      refuse("");
      open({ kind, clause });
    },
    message = refused && <p role="alert">{t(refused)}</p>,
    common = {
      busy,
      error: message,
      save,
      close: () => open(null),
      t,
    };
  if (!data.hasTerms)
    return <NoClauses {...{ data, busy, save, t }} error={message} />;
  const { counts } = data;
  return (
    <div className="termsPage">
      <Band {...{ data, t, language }} />
      <div className="termsHead">
        <p>
          <b>{t(data.template?.name ?? "")}</b>
          <small>
            {t("Library version")} {data.libraryNo} · {counts.library}{" "}
            {t("clauses")}
            {counts.own > 0 && " + " + counts.own + " " + t("own")}
            {counts.off > 0 && " · " + counts.off + " " + t("switched off")}
          </small>
        </p>
        <div className="termsActs">
          <button type="button" onClick={() => print("vendor")}>
            <Printer size={16} aria-hidden="true" />
            {t("Preview annexure")}
          </button>
          {data.canEdit && (
            <>
              <button type="button" onClick={() => ask("own")}>
                <FileText size={16} aria-hidden="true" />
                {t("Add own clause")}
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => ask("add")}
              >
                <Plus size={16} aria-hidden="true" />
                {t("Add clause")}
              </button>
            </>
          )}
        </div>
      </div>
      {!sheet && message}
      <div className="termsColumns">
        <div>
          {data.deviations.length > 0 && (
            <div className="termsCard">
              <DeskSection
                icon={TriangleAlert}
                title={t("Changes to approve")}
                count={data.deviations.length}
              >
                {data.deviations.map((d) => (
                  <div className="termsItem" key={d.id}>
                    <p>
                      <b>
                        {d.no} {d.title}
                      </b>
                      <Word word={d.word} t={t} />
                    </p>
                    <Compare {...d} t={t} />
                  </div>
                ))}
              </DeskSection>
            </div>
          )}
          {data.changes.length > 0 && (
            <div className="termsCard">
              <DeskSection
                icon={GitCompareArrows}
                title={t(data.amendment.title) + " · " + t("Before and after")}
                count={data.changes.length}
              >
                {data.changes.map((c) => (
                  <div className="termsItem" key={c.code}>
                    <p>
                      <b>
                        {c.no} {c.title}
                      </b>
                      <span className="status Waiting">{t(c.kind)}</span>
                    </p>
                    <Compare
                      standard={c.before ?? t("Not on the order")}
                      text={c.after}
                      reason={c.reason}
                      labels={["Before", "After"]}
                      t={t}
                    />
                  </div>
                ))}
              </DeskSection>
            </div>
          )}
          <div className="termsCard">
            {data.groups.map((g) => {
              const words = [
                ...new Set(
                  g.clauses.map((c) => c.word).filter((w) => w !== "Standard"),
                ),
              ];
              return (
                <DeskSection
                  key={g.category}
                  icon={FileText}
                  title={(g.no ? g.no + ". " : "") + t(g.title)}
                  count={g.clauses.filter((c) => c.included).length}
                  summary={words[0] || !phone ? t(words[0] ?? "Standard") : null}
                  initial={!phone || words.length > 0}
                >
                  <ul className="termsList">
                    {g.clauses.map((c) => (
                      <Clause
                        key={c.id}
                        {...{ c, ask, busy, save, t }}
                        edit={data.canEdit}
                      />
                    ))}
                  </ul>
                </DeskSection>
              );
            })}
          </div>
        </div>
        <div>
          {data.acceptance && (
            <div className="termsCard">
              <DeskSection icon={UserRoundCheck} title={t("Vendor")}>
                <Acceptance {...{ data, language, reload, t }} />
              </DeskSection>
            </div>
          )}
          <div className="termsCard">
            <DeskSection icon={Percent} title={t("Values of the clauses")}>
              <Values {...{ data, ask, t }} />
            </DeskSection>
          </div>
          <div className="termsCard">
            <DeskSection
              icon={History}
              title={t("History")}
              count={data.history.length}
              initial={!phone && data.history.length > 0}
            >
              {data.history.length ? (
                <Log rows={data.history} {...{ language, t }} />
              ) : (
                <p className="termsNote">
                  <CheckCircle2 size={15} aria-hidden="true" />{" "}
                  {t("The clauses are as the template gave them.")}
                </p>
              )}
            </DeskSection>
          </div>
        </div>
      </div>
      {sheet?.kind === "add" && (
        <AddClause
          {...common}
          order={data}
          have={
            new Set(data.groups.flatMap((g) => g.clauses.map((c) => c.code)))
          }
        />
      )}
      {sheet?.kind === "own" && <OwnClause {...common} />}
      {sheet?.kind === "values" && <ChangeValues {...common} data={data} />}
      {sheet?.kind === "edit" && <EditText {...common} clause={sheet.clause} />}
      {sheet?.kind === "off" && <SwitchOff {...common} clause={sheet.clause} />}
      {printing && (
        <PrintSheet
          key={printing}
          path={"proc/orders/" + data.id + "/pdf"}
          extra={{
            ...(data.amendment && { revision: data.amendment.revNo }),
            ...(printing === "office" && { copy: "office" }),
          }}
          fileName={data.reference + ".pdf"}
          language={language}
          close={() => print("")}
          t={t}
        />
      )}
      <div className="termsFoot">
        <button type="button" onClick={() => print("office")}>
          <Printer size={15} aria-hidden="true" />
          {t("Office copy")}
        </button>
        <small>
          {t("Our copy marks own and edited clauses. The vendor's copy does not.")}
        </small>
      </div>
    </div>
  );
}
