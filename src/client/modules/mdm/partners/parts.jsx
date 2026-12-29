import { useRef, useState } from "react";
import { Eye, EyeOff, FileText, Paperclip } from "lucide-react";
import {
  bankChecks,
  changesPath,
  partnerView,
  statutoryPath,
} from "../../../../shared/partners";
import { cash } from "../../../../shared/rupees";
import { say, texts } from "../../../../shared/words/say";
import { day } from "../../../../shared/words/format";
import { api } from "../../../platform/api/client";
import { ownerKey } from "../../../platform/device/syncQueue";
import { sendFile } from "../../../platform/files/upload";
import { PhotoField } from "../../../platform/forms/capture";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { percent, Word } from "../../ctr/labourParts";
import "../../ctr/measurements.css";
import "../../ctr/debitNotes.css";
import "../../ctr/subLabour.css";
import "../../ctr/closing.css";
import "./partners.css";
export const partnerPath = "/admin/partners/partner",
  listPath = "/admin/partners";
// What the partner pages say, and the dates of the reader.
export const useWords = (actor) => ({
  t: (key, values = {}) => say(actor.language, key, values),
  dates: (x) => (x ? day(x.slice(0, 10), actor.language) : "—"),
});
// A sentence of the server is translated when the list has it.
// Three of them name something: another partner, or what waits already.
const named = [
  /^(?<what>.+) already used by (?<name>.+)$/,
  /^(?<key>A change of this partner waits already|The registration of this subcontractor is being changed): (?<name>.+)$/,
];
export function spoken(t, words) {
  if (texts.has(words)) return t(words);
  const found = named.map((r) => r.exec(words)?.groups).find(Boolean);
  if (!found) return words;
  const { what, key, name } = found;
  return key
    ? t(key + ": {name}", { name })
    : t("{what} already used by {name}", {
        what: texts.has(what) ? t(what) : what,
        name,
      });
}
// "GSTIN · Telangana": the first part has a word, the state is a name.
export const labelOf = (t, label) => {
  const [first, ...rest] = label.split(" · ");
  return [t(first), ...rest].join(" · ");
};
export function shown(row, side, t, dates) {
  const v = row[side];
  if (v === "" || v == null) return "—";
  return row.type === "day"
    ? dates(v)
    : row.type === "money"
      ? cash(v)
      : row.type === "rate"
        ? percent(v)
        : row.type === "word"
          ? t(v)
          : v;
}
export const badgeWords = {
  CHECKED: "Checked",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  MISSING: "Missing",
  DIFFERS: "PAN and GSTIN differ",
};
export const Badge = ({ state, t }) =>
  state ? (
    <Word
      t={t}
      text={badgeWords[state]}
      good={state === "CHECKED"}
      bad={["MISSING", "EXPIRED", "DIFFERS"].includes(state)}
    />
  ) : null;
export const CheckState = ({ state, t }) => (
  <Word
    t={t}
    text={bankChecks[state]}
    good={state === "NAME_MATCHES"}
    bad={["NAME_DIFFERS", "FAILED"].includes(state)}
  />
);
// The pages of one partner. The first belongs to the master pages.
export function PartnerTabs({ code, tab, go, project, actor, t }) {
  if (!actor.permissions.includes(partnerView)) return null;
  const open = (path, id, more = undefined) =>
    go(path, "All", id, project, more);
  return (
    <DeskTabs label={t("Partner")}>
      {[
        ["details", "Details", partnerPath, code.id],
        ["statutory", "Statutory", statutoryPath, code.code],
        ["bank", "Bank", statutoryPath, code.code, { tab: "bank" }],
        ["changes", "Changes", statutoryPath, code.code, { tab: "changes" }],
      ].map(([key, label, path, id, more]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === tab}
          onClick={() => open(path, id, more)}
        >
          {t(label)}
        </button>
      ))}
    </DeskTabs>
  );
}
export const openChange = (go, change, project) =>
  go(changesPath, "All", change.id, project ?? change.project);
// Old and new side by side. The words of the head stay on a phone too.
export const Compare = ({ rows, t, dates }) => (
  <table className="partnerCompare">
    <thead>
      <tr>
        <th scope="col">{t("Field")}</th>
        <th scope="col">{t("Now|value")}</th>
        <th scope="col">{t("New|value")}</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((r) => (
        <tr key={r.label} data-changed={r.old !== r.new}>
          <th scope="row">{labelOf(t, r.label)}</th>
          <td>{shown(r, "old", t, dates)}</td>
          <td>{shown(r, "new", t, dates)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
export const Paper = ({ row, t }) => (
  <div className="noteRow">
    <span>{t(row.label)}</span>
    <b>
      {row.url ? (
        <a
          className="partnerFile"
          href={row.url}
          target="_blank"
          rel="noreferrer"
        >
          <FileText size={16} aria-hidden="true" />
          {t("Open|button")}
        </a>
      ) : row.name ? (
        t("Attached")
      ) : (
        t("Missing")
      )}
    </b>
  </div>
);
// The whole number, for the Finance Head. It leaves the screen with a press.
export function FullNumber({ path, t }) {
  const [number, set] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function toggle() {
    if (number) return set("");
    lock(true);
    fail("");
    try {
      set((await api(path)).number);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const Icon = number ? EyeOff : Eye;
  return (
    <div className="partnerNumber">
      <button type="button" disabled={busy} onClick={toggle}>
        <Icon size={16} aria-hidden="true" />
        {t(number ? "Hide the number" : "Show the full number")}
      </button>
      {number && <strong>{number.replace(/(\d{4})(?=\d)/g, "$1 ")}</strong>}
      <small>{t("Every reading of the full number is written down.")}</small>
      <Failed t={t} words={error} />
    </div>
  );
}
export const Failed = ({ t, words }) =>
  words ? (
    <p role="alert" className="noteError">
      {spoken(t, words)}
    </p>
  ) : null;
// The papers go to the server with the form, never to the queue of the device:
// a cheque does not stay on a phone.
export async function sendPapers(actor, projectId, picked) {
  const sent = {};
  for (const [key, { file, facts }] of Object.entries(picked))
    sent[key] = {
      fileId: (
        await sendFile({
          file,
          facts: { ...facts, projectId, purpose: "OTHER" },
          key: crypto.randomUUID(),
          owner: ownerKey(actor),
        })
      ).id,
    };
  return sent;
}
export function PickPaper({ label, has, picked, pick, projectId, actor, t }) {
  const context = { projectId, purpose: "OTHER" };
  return (
    <div className="partnerPick">
      <span>
        <b>{t(label)}</b>
        <small>
          {picked ? (
            <>
              <Paperclip size={13} aria-hidden="true" /> {picked.file.name}
            </>
          ) : (
            t(has ? "Attached" : "Not attached")
          )}
        </small>
      </span>
      <PhotoField
        label={t("Camera")}
        language={actor.language}
        context={context}
        receive={pick}
      />
      <PhotoField
        gallery
        label={t("Photo or PDF")}
        language={actor.language}
        context={context}
        receive={pick}
      />
    </div>
  );
}
// One request at a time, and the same key when the same form is sent again.
export function useSend(done) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    key = useRef("");
  return {
    busy,
    error,
    fail,
    async send(run) {
      if (busy) return;
      key.current ||= crypto.randomUUID();
      lock(true);
      fail("");
      try {
        const answer = await run(key.current);
        // The next press on the same page is another request.
        key.current = "";
        lock(false);
        done(answer);
      } catch (e) {
        // What the server refused is corrected and becomes another request.
        if (e.status && e.status < 500) key.current = "";
        fail(e.message);
        lock(false);
      }
    },
  };
}
