// The billing type of the parts of one contract, as its own page and the billing terms show
// it (ERP-146).
import { useState } from "react";
import { FileClock, Layers } from "lucide-react";
import { changeStates, changeTones, masterKinds, typeChangeType } from "../../../shared/billTypes";
import { fullDate } from "../../../shared/longDate";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { EntryForm, FilePick, useSend } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money } from "./bookParts";
import { uploadPaper } from "./raParts";
import "./types.css";
const paidFrom = (m, t) => {
  const kind = t(masterKinds[m.kind]);
  return (m.name?.startsWith(kind) ? m.name : [kind, m.name].filter(Boolean).join(" ")) + " · " + m.count;
};
/** @param {any} props */
export const PartRows = ({ d, t }) => (
  <ul className="bookDays typeParts">
    {d.parts.map((p) => (
      <li key={p.id} data-part={p.name} data-type={p.type ?? ""}>
        <span>
          <b>{p.name}</b>
          <small>{money(p.valuePaise)}</small>
          {p.master && <small>{paidFrom(p.master, t)}</small>}
          {p.planStages > 0 && (
            <small>
              {t("Stages that only plan the progress")}: {p.planStages}
            </small>
          )}
          {p.billedAs && (
            <small data-tone="bad">
              {t("The bills so far")}: {t(p.billedAs)}
            </small>
          )}
        </span>
        <span className="siteState">{t(p.label)}</span>
      </li>
    ))}
  </ul>
);
// A change with its papers. What waits is decided here, through the protocol.
function Change({ c, actor, asked, done, t }) {
  const { busy, run, error } = useSend(t),
    open = ["SUBMITTED", "RETURNED"].includes(c.state);
  return (
    <section className="siteCard" data-change={c.reference} data-state={c.state}>
      <DeskSection title={c.reference} icon={FileClock} summary={t(changeStates[c.state])} initial={open || asked}>
        <Facts
          rows={[
            ...c.parts.map((p) => [p.name, t(p.before) + " → " + t(p.after)]),
            [t("Reason"), c.reason],
            [t("Asked by"), [c.by, fullDate(c.at.slice(0, 10))].filter(Boolean).join(" · ")],
            [t("Sent back"), c.sentBack],
            [t("In force from"), c.inForceFrom && fullDate(c.inForceFrom.slice(0, 10))],
            [
              t("Agreement of the client"),
              c.file && (
                <a className="siteView" href={c.file.url} target="_blank" rel="noreferrer">
                  {t("Open the file")}
                </a>
              ),
            ],
          ]}
        />
        {(open || asked) && (
          <ApprovalProtocol docType={typeChangeType} docId={c.id} language={actor.language} onChange={done} summary={c.reference} />
        )}
        {error}
        {c.state === "RETURNED" && c.mine && (
          <div className="siteActs typeActs">
            <button type="button" disabled={busy} onClick={() => run((send) => send(`bill/part-type-changes/${c.id}/withdraw`, {}), done)}>
              {t("Drop this change")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
function ChangeForm({ d, types, actor, close, done, t }) {
  const [files, change] = useState([]),
    free = d.parts.filter((p) => !p.billed),
    kept = d.parts.filter((p) => p.billed);
  return (
    <EntryForm
      title={t("Change type") + " · " + d.project}
      press="Send for approval"
      {...{ close, done, t }}
      save={async (v, send) => {
        if (!files.length) throw Error("Attach the client's agreement");
        return send(
          `bill/contracts/${d.id}/part-types`,
          {
            changes: free.filter((p) => v[p.id] !== (p.type ?? "")).map((p) => ({ partId: p.id, type: v[p.id] })),
            reason: v.reason,
            fileId: await uploadPaper(actor, files, d.projectId),
          },
          { method: "PUT" },
        );
      }}
    >
      {free.map((p) => (
        <label key={p.id}>
          {p.name}
          <select name={p.id} defaultValue={p.type ?? ""}>
            {!p.type && <option value="">{t(p.label)}</option>}
            {types
              .filter((x) => x.on)
              .map((x) => (
                <option key={x.key} value={x.key}>
                  {t(x.label)}
                </option>
              ))}
          </select>
        </label>
      ))}
      {kept.length > 0 && (
        <p className="siteNote" role="note">
          {kept.map((p) => p.name).join(", ")}: {t("Bills exist on this part; start a new part from the next period")}
        </p>
      )}
      <label>
        {t("Reason")}
        <textarea name="reason" rows={2} maxLength={300} required />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={d.projectId} label="Agreement of the client" many={false} />
      <p className="siteNote">{t("The Project Manager and the Project Director approve it. Then it counts.")}</p>
    </EntryForm>
  );
}
/** One contract: its word, its parts, the change, and the changes before.
 * @param {any} props */
export function ContractCard({ d, types, actor, phone, asked = "", done, t }) {
  const [form, open] = useState(false);
  return (
    <div className="typeContract" data-contract={d.projectId} data-word={d.word}>
      <section className="siteCard">
        <DeskSection title={d.project} icon={Layers}>
          <p className="siteNote typeHead">
            <span>{[d.client, d.contractNo].filter(Boolean).join(" · ")}</span>
            <b data-contract-word>{t(d.word)}</b>
          </p>
          <PartRows {...{ d, t }} />
          {d.can.change &&
            (phone ? (
              <p className="siteNote">{t("The type is changed on a computer or a tablet.")}</p>
            ) : (
              <div className="siteActs typeActs">
                <button type="button" onClick={() => open(true)}>
                  {t("Change type")}
                </button>
              </div>
            ))}
        </DeskSection>
      </section>
      {d.changes.map((c) => (
        <Change key={c.id} {...{ c, actor, done, t }} asked={asked === c.id} />
      ))}
      {form && (
        <ChangeForm
          {...{ d, types, actor, t }}
          close={() => open(false)}
          done={() => {
            open(false);
            done();
          }}
        />
      )}
    </div>
  );
}
