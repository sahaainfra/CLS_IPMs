import { Fragment, useRef, useState } from "react";
import { todayIST } from "../../../shared/today";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import "./finance.css";
import { changeType, kindLabels } from "../../../shared/finance";
import { masters } from "./masters";
import { Field, readForm } from "./ProposeForm";
// The form that changes one kind of record, and the page it belongs to.
function editOf(kind) {
  const config = Object.values(masters).find((m) => m.kinds.includes(kind));
  return {
    config,
    form: config?.forms.find(
      (f) => f.values && f.items({}, {})[0].kind === kind,
    ),
  };
}
// What the change touches today. Finance reads it before the check.
function Effect({ lines, t }) {
  const many = new Set(lines.map((l) => l.key)).size > 1,
    used = lines.filter((l) => l.count);
  return (
    <section className="finEffect">
      <h3>{t("What the change touches")}</h3>
      {used.length ? (
        <ul>
          {used.map((l) => (
            <li key={l.key + l.label}>
              <span>
                {many && l.key + " · "}
                {t(l.label)}
              </span>
              <span>
                <b>{l.count.toLocaleString("en-IN")}</b> ·{" "}
                {l.names.map(t).join(", ")}
                {l.more > 0 && " +" + l.more}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("Nothing uses it yet")}</p>
      )}
    </section>
  );
}
function Correct({ change, send, busy, cancel, editor, t }) {
  const items = change.items.length <= 10 ? change.items : [],
    first = editOf(change.items[0].kind).config,
    needs = (key) => (first?.refs ?? []).includes(key);
  const { data: list } = useServerData(!!first, first?.api, "", first?.query),
    { data: accounts } = useServerData(needs("accounts"), "fin/accounts"),
    { data: codes } = useServerData(needs("codes"), "fin/cost-codes");
  const forms = useRef([]);
  if (
    first &&
    (!list || (needs("accounts") && !accounts) || (needs("codes") && !codes))
  )
    return <p role="status">{t("Loading")}</p>;
  const refs = { list, accounts, codes, projects: list?.projects ?? [] };
  const editable = items.map((i) => {
    const { config, form } = editOf(i.kind);
    return config === first && form ? form : null;
  });
  function submit(e) {
    e.preventDefault();
    if (forms.current.some((f) => f && !f.reportValidity())) return;
    const own = new FormData(e.currentTarget);
    send("resubmit", {
      reason: String(own.get("reason")).trim(),
      ...(own.has("effectiveFrom") && {
        effectiveFrom: own.get("effectiveFrom"),
      }),
      ...((editor || editable.some(Boolean)) && {
        items: items.map((i, n) => ({
          kind: i.kind,
          key: i.key,
          values: editor
            ? editor.read(own, i)
            : editable[n]
            ? editable[n].items(
                readForm(editable[n].fields, new FormData(forms.current[n])),
                { ...i.values, code: i.key },
              )[0].values
            : {},
        })),
      }),
    });
  }
  return (
    <section className="finCorrect">
      <h3>{t("Correct and send again")}</h3>
      {items.map(
        (i, n) =>
          editable[n] && (
            <form
              key={i.kind + i.key}
              className="fields finForm"
              ref={(node) => {
                forms.current[n] = node;
              }}
              onSubmit={(e) => e.preventDefault()}
            >
              <p className="wide">
                <b>
                  {t(kindLabels[i.kind])} · {i.key}
                </b>
              </p>
              {editable[n].fields.map((f) => (
                <Field
                  key={f.name}
                  field={f}
                  value={i.values[f.name]}
                  options={f.options?.(refs, i.values) ?? []}
                  t={t}
                />
              ))}
            </form>
          ),
      )}
      <form className="fields finForm" onSubmit={submit}>
        {editor && items.map((i) => <Fragment key={i.key}>{editor.fields(i)}</Fragment>)}
        {!editor && !items.some((i) => i.values.effectiveFrom) && (
          <label>
            {t("Starts on")}
            <input
              name="effectiveFrom"
              type="date"
              min={todayIST()}
              defaultValue={change.effectiveFrom ?? ""}
            />
            <small>{t("Empty: the day of the approval")}</small>
          </label>
        )}
        <label className="wide">
          {t("Reason")}
          <textarea
            name="reason"
            required
            maxLength={500}
            rows={2}
            defaultValue={change.reason}
          />
        </label>
        <div className="wide finButtons">
          <button type="button" onClick={cancel}>
            {t("Cancel")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Send for approval")}
          </button>
        </div>
      </form>
    </section>
  );
}
function Withdraw({ send, busy, cancel, t }) {
  return (
    <form
      className="fields finForm"
      onSubmit={(e) => {
        e.preventDefault();
        send("withdraw", {
          reason: String(new FormData(e.currentTarget).get("reason")).trim(),
        });
      }}
    >
      <label className="wide">
        {t("Reason for the withdrawal")}
        <textarea name="reason" required autoFocus maxLength={500} rows={2} />
      </label>
      <div className="wide finButtons">
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Withdraw")}
        </button>
      </div>
    </form>
  );
}
// The approval of one change request, with what it touches and, for its maker,
// the correction and the withdrawal. `editor` holds the fields of a record that
// has no form of its own among the masters.
export function ChangeApproval({ id, t, language, reload, editor = null }) {
  const [mode, open] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const request = useRef(null);
  const { data: change } = useServerData(true, "fin/changes/" + id);
  async function send(action, body) {
    // The same values sent again are the same request.
    const signature = JSON.stringify([action, body]);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    lock(true);
    fail("");
    try {
      await api("fin/changes/" + id + "/" + action, {
        method: "POST",
        body,
        key: request.current.key,
      });
      open("");
      reload();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const forms = { send, busy, t, cancel: () => open("") };
  return (
    <>
      {change && <Effect lines={change.effect} t={t} />}
      {mode === "correct" && change && <Correct change={change} editor={editor} {...forms} />}
      {mode === "withdraw" && <Withdraw {...forms} />}
      {error && <p role="alert">{t(error)}</p>}
      {!mode && (
        <ApprovalProtocol
          docType={changeType}
          docId={id}
          language={language}
          onChange={reload}
          maker={{
            resubmit: () => open("correct"),
            withdraw: () => open("withdraw"),
          }}
        />
      )}
    </>
  );
}
