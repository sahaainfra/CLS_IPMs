import {AssignIssue} from "./AssignIssue";
import { useState } from "react";
import {
  approvalsPath,
  issuesPath,
  issueType,
  requisitionsPath,
  returnConditions,
  returnsPath,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fullDate } from "../fin/words";
import { milli, Shell, useSend } from "../proc/parts";
import { PaperProtocol } from "./PaperProtocol";
import { Documents, PhotoRow, usePhotos } from "./Documents";
import { Fields, Sheet } from "./Receipt";
import { quantity } from "./words";
const clock = (at) =>
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const how = {
  APP: "Confirmed on the phone",
  CODE: "By code",
  PAPER: "On paper",
};
export function Facts({ rows, t }) {
  return (
    <dl className="panel padBox finDimensions">
      {rows
        .filter(([, v]) => v)
        .map(([label, v]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
// Who confirmed the receipt, or how long it waits.
export function Receipt({ said, waits, t }) {
  if (!said.at)
    return (
      waits && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          <b>{t(waits)}</b>
        </p>
      )
    );
  return (
    <p className="panel padBox storesBand" data-tone="Done">
      <span>
        {t("Acknowledged by")} <b>{said.name}</b> · {fullDate(said.at)},{" "}
        {clock(said.at)}
      </span>
      {said.how !== "APP" && (
        <small>
          {[t(how[said.how]), said.mobile, said.by].filter(Boolean).join(" · ")}
        </small>
      )}
    </p>
  );
}
export function Issue({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { busy, send, error: refused } = useSend("inv/issues/" + route.id, t);
  const { data, error } = useServerData(
    true,
    "inv/issues/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const title = t("Issues"),
    back = () => go(issuesPath, route.chip || "All", "", scope);
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const again = () => {
      show("");
      refresh((n) => n + 1);
    },
    open = (name, label, primary) => (
      <button
        key={name}
        type="button"
        className={primary ? "primary" : ""}
        disabled={busy}
        onClick={() => show(name)}
      >
        {t(label)}
      </button>
    );
  const buttons = [
    data.canAcknowledge && (
      <button
        key="mine"
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => send("/acknowledge", "POST", {}, again)}
      >
        {t("I received this")}
      </button>
    ),
    data.canHandOver && open("hand", "Hand over", true),
    data.canSign && data.byCode && open("code", "Enter the code", true),
    data.canSign && open("paper", "Signed slip"),
    data.canReturn && open("return", "Return"),
  ].filter(Boolean);
  const requisition = data.requisition && (
    <button
      type="button"
      className="finLink"
      onClick={() =>
        go(requisitionsPath, "All", data.requisition.id, data.project)
      }
    >
      {data.requisition.reference}
    </button>
  );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={title}
        back={back}
        status={t(
          /^Waiting for ack/.test(data.label) ? "Not signed yet" : data.label,
        )}
        primary={buttons.length > 0 && <>{buttons}</>}
        phoneAction
      />
      {data.assignment&&<AssignIssue {...{data,t,reload:again}}/>}
      {data.waitingWith && (
        <p className="panel padBox storesBand" data-tone="Waiting">
          {t("Waiting with")} {data.waitingWith.names.join(", ")}
          <small>{t("The Project Manager approves.")}</small>
        </p>
      )}
      {data.state === "POSTED" && (
        <Receipt said={data.acknowledgement} waits={data.label} t={t} />
      )}
      {refused}
      <Facts
        t={t}
        rows={[
          ["Kind", t(data.kindLabel)],
          ["To", data.to.name],
          ["Receiver", data.to.who],
          ["Store", data.store.name],
          [
            "Issued",
            [fullDate(data.issuedOn), data.issuedBy]
              .filter(Boolean)
              .join(" · "),
          ],
          ["Requisition", requisition],
          [
            "Meter reading",
            data.machine && quantity(data.machine.meterMilli, "").trim(),
          ],
          ["Operator", data.machine?.operator],
          ["Value", data.amountPaise !== null && cash(data.amountPaise)],
          ["Recovery", data.recoveryWords && t(data.recoveryWords)],
          ["Note", data.note],
        ]}
      />
      <ul className="panel procCards storesLines">
        {data.lines.map((l) => (
          <Line key={l.id} {...{ l, data, go, t }} />
        ))}
      </ul>
      <Documents
        path={"inv/issues/" + data.id}
        id={data.id}
        project={data.project}
        language={actor.language}
        {...{ version, go, hasPath, t }}
      />
      {(data.sent || hasPath(approvalsPath)) && (
        <PaperProtocol
          key={version}
          docType={issueType}
          docId={data.id}
          language={actor.language}
          onChange={again}
        />
      )}
      {phone && buttons.length > 0 && (
        <PhoneActionBar t={t}>{buttons}</PhoneActionBar>
      )}
      {sheet === "return" && (
        <Return
          {...{ data, actor, t }}
          close={() => show("")}
          done={(r) => go(returnsPath, "All", r.id, data.project)}
        />
      )}
      {sheet === "hand" && (
        <HandOver {...{ data, actor, t }} close={() => show("")} done={again} />
      )}
      {["code", "paper"].includes(sheet) && (
        <Sign
          path={"inv/issues/" + data.id}
          name={data.to.who}
          paper={sheet === "paper"}
          sent={data.codeSent}
          project={data.project}
          {...{ actor, t }}
          close={() => show("")}
          done={again}
        />
      )}
    </div>
  );
}
function Line({ l, data, go, t }) {
  const q = (v) => quantity(v, t(l.unit));
  return (
    <li>
      <div>
        <b>{l.item}</b>
        <span>{q(l.quantityMilli)}</span>
      </div>
      <small>
        {[l.itemCode, l.wbsCode, l.costCode, l.store]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {l.valuePaise !== undefined && data.state === "POSTED" && (
        <small>
          {t("Average rate")} {cash(l.ratePaise)} · {cash(l.valuePaise)}
          {l.recoveryPaise !== undefined &&
            l.recoveryPaise !== null &&
            " · " + t("Recovery rate") + " " + cash(l.recoveryPaise)}
        </small>
      )}
      {(l.lots.length > 0 || l.words.length > 0) && (
        <small>
          {[
            ...l.lots.map(
              (x) =>
                t("Lot of week") + " " + x.week + ": " + q(x.quantityMilli),
            ),
            ...l.words.map(t),
          ].join(" · ")}
        </small>
      )}
      {l.dueWords && (
        <small className={l.dueWords.startsWith("Overdue") ? "procLate" : ""}>
          {t("Returnable")} · {fullDate(l.dueOn)} · {t(l.dueWords)}
        </small>
      )}
      {l.returns.map((r) => (
        <small key={r.id}>
          <button
            type="button"
            className="finLink"
            onClick={() => go(returnsPath, "All", r.id, data.project)}
          >
            {r.reference}
          </button>{" "}
          {t("Came back")} {q(r.quantityMilli)} · {t(r.condition)} ·{" "}
          {t(r.label)}
        </small>
      ))}
    </li>
  );
}
// The code of the receiver, or a photo of the signed paper.
export function Sign({
  path,
  name,
  paper,
  sent,
  project,
  actor,
  close,
  done,
  t,
}) {
  const { busy, send, error } = useSend(path, t),
    photos = usePhotos(),
    [failed, fail] = useState(""),
    [asking, ask] = useState(!sent),
    [told, tell] = useState("");
  async function submit(f) {
    fail("");
    if (asking && !paper)
      return send("/code", "POST", { mobile: f.mobile }, () => {
        ask(false);
        tell(t("The code is sent"));
      });
    /** @type {{ code?: string, fileId?: string }} */
    let body = { code: f.code };
    try {
      if (paper) body = { fileId: (await photos.send()).at(-1).fileId };
    } catch (e) {
      return fail(t(e.message));
    }
    send("/acknowledge", "POST", body, (r) =>
      r.wrongCode
        ? fail(t("Wrong code") + ". " + t("Tries left") + ": " + r.triesLeft)
        : done(),
    );
  }
  return (
    <Sheet
      label={t(paper ? "Signed slip" : "Enter the code")}
      {...{ close, t }}
    >
      <Fields
        {...{ busy, submit, t }}
        label={paper ? "Save" : asking ? "Send the code" : "Confirm"}
        disabled={paper && !photos.photos.length}
        error={error || (failed && <p role="alert">{failed}</p>)}
      >
        <p>{name}</p>
        {paper ? (
          <PhotoRow
            {...{ actor, project, t }}
            taken={photos}
            purposes={[["SIGNED_SLIP", "Signed slip"]]}
          />
        ) : asking ? (
          <label key="mobile">
            {t("Mobile for the code")}
            <input
              name="mobile"
              type="tel"
              inputMode="numeric"
              pattern="[0-9]{10}"
              maxLength={10}
              required
            />
          </label>
        ) : (
          <>
            {told && <p role="status">{told}</p>}
            <label key="code">
              {t("Code of the receiver")}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
              />
            </label>
            <button type="button" onClick={() => ask(true)}>
              {t("Send a new code")}
            </button>
          </>
        )}
      </Fields>
    </Sheet>
  );
}
function HandOver({ data, actor, close, done, t }) {
  const { busy, send, error } = useSend("inv/issues/" + data.id, t),
    photos = usePhotos(),
    [failed, fail] = useState("");
  async function submit(f) {
    fail("");
    try {
      const body = {
        mobile: f.mobile || undefined,
        photos: await photos.send(),
      };
      await send("/hand-over", "POST", body, done);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <Sheet label={t("Hand over")} {...{ close, t }}>
      <Fields
        {...{ busy, submit, t }}
        label="Hand over"
        disabled={
          !photos.photos.length &&
          !data.photos.some((p) => p.purpose === "HANDOVER")
        }
        error={error || (failed && <p role="alert">{t(failed)}</p>)}
      >
        <p>
          {data.to.name} · {data.to.who}
        </p>
        <PhotoRow
          {...{ actor, t }}
          project={data.project}
          taken={photos}
          purposes={[["HANDOVER", "Handover photo"]]}
        />
        <label>
          {t("Mobile for the code")}
          <input
            name="mobile"
            type="tel"
            inputMode="numeric"
            pattern="[0-9]{10}"
            maxLength={10}
          />
        </label>
      </Fields>
    </Sheet>
  );
}
function Return({ data, actor, close, done, t }) {
  const { busy, send, error } = useSend("inv/returns", t),
    photos = usePhotos(),
    [failed, fail] = useState(""),
    open = data.lines.filter((l) => l.canReturnMilli > 0),
    [id, choose] = useState(open[0].id),
    line = open.find((l) => l.id === id),
    subcon = data.kind === "SUBCON" || !!data.assignment?.firm;
  async function submit(f) {
    fail("");
    try {
      const body = {
        issueLineId: id,
        quantityMilli: milli(f.quantity),
        condition: f.condition,
        reason: f.reason,
        photos: await photos.send(),
        ...(subcon && {
          returnedBy: { name: f.name, mobile: f.mobile || undefined },
        }),
      };
      await send("", "POST", body, done);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <Sheet label={t("Return to store")} {...{ close, t }}>
      <Fields
        {...{ busy, submit, t }}
        label="Return to store"
        disabled={subcon && !photos.photos.length}
        error={error || (failed && <p role="alert">{t(failed)}</p>)}
      >
        {open.length > 1 ? (
          <label>
            {t("Item")}
            <select value={id} onChange={(e) => choose(e.target.value)}>
              {open.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.item}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>{line.item}</p>
        )}
        <label>
          {t("Quantity")} ({t(line.unit)}) · {t("At most")}{" "}
          {quantity(line.canReturnMilli, t(line.unit))}
          <input
            key={id}
            name="quantity"
            type="number"
            inputMode="decimal"
            required
            min="0.001"
            step="0.001"
            max={line.canReturnMilli / 1000}
          />
        </label>
        <label>
          {t("Condition")}
          <select name="condition">
            {Object.entries(returnConditions).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Reason")}
          <input name="reason" required minLength={3} maxLength={300} />
        </label>
        {subcon && (
          <>
            <label>
              {t("Handed back by")}
              <input
                name="name"
                required
                minLength={3}
                maxLength={80}
                defaultValue={data.to.who}
              />
            </label>
            <label>
              {t("Mobile for the code")}
              <input
                name="mobile"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{10}"
                maxLength={10}
              />
            </label>
          </>
        )}
        <PhotoRow
          {...{ actor, t }}
          project={data.project}
          taken={photos}
          purposes={[["RETURNED", "Photo of the return"]]}
        />
      </Fields>
    </Sheet>
  );
}
