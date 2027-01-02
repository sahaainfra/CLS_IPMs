// What the three pages of deviations, extra items and client instructions share (ERP-137):
// the tabs, the word of a state, the way of a paper to the client and back.
import { useState } from "react";
import { deviationsPath, extrasPath, instructionsPath, itemStates, itemTones } from "../../../shared/billDeviation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { EntryForm, FilePick } from "../qa/testParts";
import { Facts, shortDay } from "../site/deskParts";
import { uploadPaper } from "./raParts";
import "./deviations.css";
export const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
const tabs = [
  [instructionsPath, "Instructions"],
  [extrasPath, "Extra items"],
  [deviationsPath, "Deviations"],
];
export const VariationTabs = ({ path, go, scope, hasPath, t }) => (
  <DeskTabs label={t("Deviations and extra items")}>
    {tabs
      .filter(([p]) => p === path || hasPath(p))
      .map(([p, label]) => (
        <button key={p} type="button" aria-pressed={p === path} onClick={() => go(p, "All", "", scope)}>
          {t(label)}
        </button>
      ))}
  </DeskTabs>
);
// "Pending with Spectrum Consultants" where the firm is known.
export const ItemWord = ({ x, t }) => (
  <span className="siteState" data-state={x.state} data-tone={itemTones[x.state]}>
    {x.withName ? t("Pending with") + " " + x.withName : t(itemStates[x.state])}
  </span>
);
// A paper that was approved here shows its approval, and it is decided here.
export const PaperFlow = ({ x, actor, refresh, t }) =>
  x.sent || x.answer ? (
    <ApprovalProtocol key={x.docType + x.state} docType={x.docType} docId={x.id} language={actor.language} onChange={refresh} summary={x.reference} />
  ) : null;
// The facts that are known: a line without an answer is left out.
export const Known = ({ rows }) => <Facts rows={rows.map(([label, value]) => [label, value || null])} />;
export const FileLink = ({ file, t }) =>
  file ? (
    <a className="siteView" href={file.url} target="_blank" rel="noreferrer">
      {t("Open the file")}
    </a>
  ) : null;
export const SendForm = ({ x, path, today, close, done, t }) => (
  <EntryForm
    title={t("Send to the client") + " · " + x.reference}
    press="Send to the client"
    {...{ close, done, t }}
    save={(v, send) => send(path + "/" + x.id + "/send", { on: v.on, sentRef: v.ref || undefined })}
  >
    <p className="siteNote">{t("You send the paper yourself. Here only the day is kept, and the days of the client start.")}</p>
    <div className="sitePair">
      <label>
        {t("Sent on")}
        <input name="on" type="date" required max={today} defaultValue={today} />
      </label>
      <label>
        {t("Inward number of the client")}
        <input name="ref" maxLength={80} />
      </label>
    </div>
  </EntryForm>
);
// The answer of the client with its document. `read` makes the body of what was typed.
/** @param {any} props */
export function AnswerForm({ x, actor, path, today, read, close, done, children, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      wide
      title={t("Answer of the client") + " · " + x.reference}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) => {
        if (!files.length) throw Error("Attach the client's document");
        const body = read(v);
        return send(path + "/" + x.id + "/answer", {
          ...body,
          on: v.on,
          ref: v.ref || undefined,
          fileId: await uploadPaper(actor, files, x.projectId),
        });
      }}
    >
      {children}
      <div className="sitePair">
        <label>
          {t("Answered on")}
          <input name="on" type="date" required max={today} min={x.sentOn ?? undefined} defaultValue={today} />
        </label>
        <label>
          {t("Number of the letter")}
          <input name="ref" maxLength={80} />
        </label>
      </div>
      <FilePick {...{ actor, files, change, t }} projectId={x.projectId} label="Document of the client" many={false} />
      <p className="siteNote">{t("The answer counts after our own approval of it.")}</p>
    </EntryForm>
  );
}
export const Pages = ({ data, page, turn, t }) =>
  data.total > data.size ? (
    <div className="siteActs">
      <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
        {t("Previous")}
      </button>
      <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
        {t("Next")}
      </button>
    </div>
  ) : null;
export const saidOn = (x, t) => [x.sentOn && t("Sent on") + " " + shortDay(x.sentOn), x.sentRef].filter(Boolean).join(" · ");
