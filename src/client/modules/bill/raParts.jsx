// What the pages of the bill share (ERP-134): the parts with their lines, what is held,
// the deductions, the lines of the checklist and the small forms.
import { useState } from "react";
import { Ban, Layers, Lock, Percent } from "lucide-react";
import { billStates, clientSteps, deductionKinds, holdSources } from "../../../shared/bill";
import { rateRules } from "../../../shared/billDeviation";
import { billPapers, checkTones, checkWords, lineKinds } from "../../../shared/billRa";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { LinkButton } from "../qa/rfiParts";
import { EntryForm, FilePick, uploadAll } from "../qa/testParts";
import { money, much } from "./bookParts";
import "../qa/requests.css";
import "./book.css";
import "./ra.css";
export const percent = (bp) => (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %";
export const revisionOf = (b) => b.reference + (b.revision ? " Rev " + b.revision : "");
const billTones = { APPROVED: "good", CERTIFIED: "good" };
export const BillState = ({ b, t }) => (
  <span className="siteState" data-state={b.state} data-tone={billTones[b.state]}>
    {t(b.state === "SUBMITTED" ? clientSteps[b.clientState] : billStates[b.state])}
  </span>
);
export const Tiles = ({ list }) => (
  <dl className="cbTiles">
    {list.map(([label, value, tone]) => (
      <div key={label} data-tone={tone}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
const figures = (l) =>
  l.kind === "STAGE"
    ? [percent(l.previousBp), percent(l.claimedBp), percent(l.previousBp + l.claimedBp)]
    : l.unit
      ? [l.previousMilli, l.thisMilli, l.cumulativeMilli].map((n) => much(n, l.unit))
      : ["—", "—", "—"];
const nameOf = (l) => [l.code, l.description].filter(Boolean).join(" · ");
// The lines of one part: a table where there is room, rows on a phone. `tool` gives the
// button of a line, where the page has one.
function Lines({ lines, tool = undefined, t }) {
  const phone = usePhone();
  if (phone)
    return (
      <ul className="bookDays cbLines">
        {lines.map((l, i) => {
          const [before, now, all] = figures(l);
          return (
            <li key={l.id ?? i} data-line={l.code}>
              <span>
                <b>{nameOf(l)}</b>
                {l.rateRule && <small data-rule={l.rateRule}>{[t(rateRules[l.rateRule]), money(l.ratePaise) + " / " + l.unit].join(" · ")}</small>}
                <small>
                  {t("Previous")} {before} · {t("This bill")} {now} · {t("Cumulative")} {all}
                </small>
                {l.photos > 0 && (
                  <small>
                    {t("Photos")} {l.photos}
                  </small>
                )}
                {tool?.(l)}
              </span>
              <span className="bookFigure">
                <b>{money(l.amountPaise)}</b>
                <small>
                  {t("Previous")} {money(l.previousPaise)}
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    );
  return (
    <div className="rfiTable cbTable">
      <table>
        <thead>
          <tr>
            <th>{t("Item")}</th>
            <th className="bookNumber">{t("Previous")}</th>
            <th className="bookNumber">{t("This bill")}</th>
            <th className="bookNumber">{t("Cumulative")}</th>
            <th className="bookNumber">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const [before, now, all] = figures(l);
            return (
              <tr key={l.id ?? i} data-line={l.code}>
                <th scope="row">
                  {nameOf(l)}
                  <small>
                    {[l.rateRule && t(rateRules[l.rateRule]), l.ratePaise && money(l.ratePaise) + " / " + l.unit, l.photos > 0 && t("Photos") + " " + l.photos]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  {tool?.(l)}
                </th>
                <td className="bookNumber">
                  {before}
                  <small>{money(l.previousPaise)}</small>
                </td>
                <td className="bookNumber">{now}</td>
                <td className="bookNumber">
                  {all}
                  <small>{money(l.cumulativePaise)}</small>
                </td>
                <td className="bookNumber">
                  <b>{money(l.amountPaise)}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
// Each part of the contract with its lines and its subtotal.
export const Parts = ({ view, tool = undefined, t }) => (
  <>
    {view.parts.map((p) => (
      <section className="siteCard" key={p.partId ?? "none"} data-part={p.name ?? ""} data-sum={p.amountPaise}>
        <DeskSection
          title={t(p.name ?? "Without a part")}
          icon={Layers}
          count={p.count}
          initial={p.count < 40}
        >
          <p className="siteNote">{p.kinds.map((k) => t(lineKinds[k])).join(", ")}</p>
          <Lines {...{ tool, t }} lines={view.lines.filter((l) => !l.held && l.partId === p.partId)} />
        </DeskSection>
        <p className="bookSum">
          <span>
            {t("Previous")} {money(p.previousPaise)} · {t("Cumulative")} {money(p.cumulativePaise)}
          </span>
          <span>{money(p.amountPaise)}</span>
        </p>
      </section>
    ))}
  </>
);
// What a gate keeps out of the bill, with the record that holds it.
export const Held = ({ lines, tool = undefined, t }) =>
  lines.length > 0 && (
    <section className="siteCard cbHeld" data-held-lines={lines.length}>
      <DeskSection title={t("Held, not in this bill")} icon={Ban} count={lines.length}>
        <ul className="bookDays">
          {lines.map((l, i) => (
            <li key={l.id ?? i} data-held-line={l.code}>
              <span>
                <b>{nameOf(l)}</b>
                <small>{l.kind === "STAGE" ? percent(l.claimedBp) : l.unit && much(l.thisMilli, l.unit)}</small>
                <span className="gateHeld">
                  {[t(holdSources[l.held.source]), l.held.no, t(l.held.reason)].filter(Boolean).join(" · ")}
                </span>
                {l.held.link && (
                  <LinkButton
                    onClick={() => {
                      location.hash = "#" + l.held.link;
                    }}
                  >
                    {l.held.no}
                  </LinkButton>
                )}
                {tool?.(l)}
              </span>
              <span className="bookFigure">
                <b>{money(l.amountPaise)}</b>
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
const sources = {
  TERMS: "Contract terms",
  STORES: "Materials at site",
  EARLIER_BILLS: "Earlier bills",
  ADVANCES: "Advance ledger",
  MILESTONE: "Milestone",
};
// Nobody types an amount here: the server fills each line in from its source.
export const Deductions = ({ view, t }) => (
  <section className="siteCard" data-deductions={view.deductions.length}>
    <DeskSection title={t("Deductions and net")} icon={Percent} count={view.deductions.length}>
      <ul className="bookDays">
        <li>
          <span>
            <b>{t("Gross of this bill")}</b>
          </span>
          <span className="bookFigure">
            <b>{money(view.grossPaise)}</b>
          </span>
        </li>
        {view.deductions.map((d, i) => (
          <li key={i} data-deduction={d.kind}>
            <span>
              <b>{t(deductionKinds[d.kind])}</b>
              <small>{[d.bp && percent(d.bp), t(sources[d.source] ?? ""), d.sourceNo].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="bookFigure">
              <span>
                {d.sign < 0 ? "− " : "+ "}
                {money(d.amountPaise)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="bookSum" data-net={view.netPaise ?? ""}>
        <span>{t("Net of this bill")}</span>
        <span>{money(view.netPaise)}</span>
      </p>
    </DeskSection>
  </section>
);
// ---------- the checklist ----------
export const CheckWord = ({ l, t }) => (
  <span className="siteState" data-word={l.word} data-tone={checkTones[l.word]}>
    {t(checkWords[l.word])}
  </span>
);
const evidenceOf = (l, t) =>
  [
    l.minimumPaise && `${money(l.minimumPaise)} · ${t(l.word === "MISSING" ? "not met" : "met")} (${money(l.amountPaise)})`,
    l.no,
    ...(l.evidence ?? []).map(([label, value]) => [label && t(label), value].filter((x) => x !== null && x !== "").join(" ")),
    l.missing?.every((k) => billPapers[k]) && l.missing.map((k) => t(billPapers[k])).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
// Every line with its word, the person who answers for it and its proof.
export const CheckRows = ({ lines, tool = (_) => null, brief = false, t }) => (
  <ul className="cbCheck">
    {lines.map((l) => (
      <li key={l.key} data-check-line={l.key} data-word={l.word}>
        <span className="cbCheckName">
          <b>
            {t(l.label)}
            {(l.locked || l.never) && <Lock size={13} role="img" aria-label={t("Locked")} />}
          </b>
          {l.reason && (l.word !== "DONE" || !brief) && <small data-tone={l.word === "MISSING" ? "bad" : undefined}>{t(l.reason)}</small>}
          {l.by && (
            <small>
              {t("Released by")} {l.by}
            </small>
          )}
        </span>
        {!brief && <span className="cbOwner">{l.ownerNames?.join(", ")}</span>}
        <span className="cbEvidence">{evidenceOf(l, t)}</span>
        <CheckWord l={l} t={t} />
        {tool(l)}
      </li>
    ))}
  </ul>
);
// Why the bill cannot leave yet, in words.
export const MissingLines = ({ lines, t }) => {
  const missing = lines.filter((l) => l.word === "MISSING");
  return (
    missing.length > 0 && (
      <p className="siteWarn" role="note" data-missing={missing.length}>
        {t("The bill cannot leave yet")}: {missing.map((l) => t(l.label)).join("; ")}
      </p>
    )
  );
};
// ---------- forms ----------
export const uploadPaper = async (actor, files, projectId) =>
  files.length
    ? (
        await uploadAll(
          actor,
          files.map((f) => ({ ...f, photo: { ...f.photo, facts: { ...f.photo.facts, projectId, purpose: "OTHER" } } })),
        )
      )[0]
    : undefined;
export function PaperForm({ actor, bill, kinds, line = null, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t(line ? "Confirm the line" : "Attach a paper") + " · " + bill.reference}
      {...{ close, done, t }}
      save={async (v, send) =>
        send(`bill/client-bills/${bill.id}/papers`, {
          kind: line ? "LINE" : v.kind,
          lineKey: line?.key,
          number: v.number || undefined,
          note: v.note || undefined,
          fileId: await uploadPaper(actor, files, bill.projectId),
        })
      }
    >
      {line ? (
        <>
          <p className="siteNote">{t(line.label)}</p>
          <label>
            {t("What proves it")}
            <textarea name="note" rows={2} maxLength={300} required={!files.length} />
          </label>
        </>
      ) : (
        <>
          <label>
            {t("Paper")}
            <select name="kind">
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(billPapers[k])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Number")}
            <input name="number" maxLength={80} />
          </label>
        </>
      )}
      <FilePick {...{ actor, files, change, t }} projectId={bill.projectId} label="Document" many={false} />
    </EntryForm>
  );
}
// Asks the Project Director. The reason stays in the log of the bill.
export const ReleaseForm = ({ title, path, body = {}, close, done, t }) => (
  <EntryForm
    title={t("Ask for a release")}
    press="Ask the Project Director"
    {...{ close, done, t }}
    save={(v, send) => send(path, { ...body, reason: v.reason })}
  >
    <p className="siteNote">{title}</p>
    <label>
      {t("Reason, at least 20 characters")}
      <textarea name="reason" rows={3} required minLength={20} maxLength={300} />
    </label>
    <p className="siteNote">{t("The release stands in the log of the bill and only on our own copy.")}</p>
  </EntryForm>
);
export const Papers = ({ papers, t }) => (
  <ul className="bookDays">
    {papers.map((p) => (
      <li key={p.id} data-paper={p.kind}>
        <span>
          <b>{t(billPapers[p.kind])}</b>
          <small>{[p.number, p.note, p.by].filter(Boolean).join(" · ")}</small>
        </span>
        {p.file && (
          <a className="siteView" href={p.file.url} target="_blank" rel="noreferrer">
            {t("Open the file")}
          </a>
        )}
      </li>
    ))}
  </ul>
);
