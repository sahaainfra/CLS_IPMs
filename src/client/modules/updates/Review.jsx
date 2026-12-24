import { useState, useEffect, useRef } from "react";
import { workflowRequest } from "../workflow/api";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { displayTime } from "../workflow/labels";
import { words } from "./labels";
import { StaffChange } from "../hr/StaffCard";
import "./updates.css";
export function Review({ p, update, edit, lang }) {
  const r = p.review,
    t = words(lang),
    [error, fail] = useState(""),
    [busy, set] = useState(false),
    [lines, change] = useState({}),
    [conditions, add] = useState([]),
    [note, remark] = useState("");
  const task = "tasks/" + p.taskId + "/";
  const can = p.canAct.length > 0;
  const open = r.queries.find((q) => !q.answer);
  useEffect(() => {
    if (
      can &&
      r.options.seen &&
      !r.seen.some((s) => s.user_id === r.viewer && s.cycle === p.cycle)
    ) {
      let live = true;
      workflowRequest("instances/" + p.instanceId + "/seen", {})
        .then((x) => {
          if (live) update(x);
        })
        .catch(() => {
          if (live) fail(t("Try again"));
        });
      return () => {
        live = false;
      };
    }
  }, [p.taskId, can]);
  useEffect(
    () => edit({ lines: Object.values(lines), conditions, comment: note }),
    [lines, conditions, note],
  );
  function line(id, values) {
    change({
      ...lines,
      [id]: { id, decision: "approve", ...lines[id], ...values },
    });
  }
  async function send(e, path) {
    e.preventDefault();
    set(true);
    fail("");
    try {
      update(
        await workflowRequest(
          path,
          Object.fromEntries(new FormData(e.currentTarget)),
        ),
      );
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  const people = r.people.map((u) => (
    <option key={u.id} value={u.id}>
      {u.name}
    </option>
  ));
  return (
    <div className="updates panel">
      {p.details?.pay && <section className="panel">{p.details.pay.map((v,i)=><div key={i}>{t(v)}</div>)}</section>}
      {p.details?.plant && <section className="panel">{p.details.plant.map((v,i)=><div key={i}>{t(v)}</div>)}</section>}
      {p.details?.mdm && <section className="panel">{p.details.mdm.map((v,i)=><div key={i}>{t(v)}</div>)}</section>}
      {p.details?.ops && <section className="panel">{p.details.ops.map((v,i)=><div key={i}>{t(v)}</div>)}</section>}
      {p.details?.cover && (
        <div>
          <b>
            {t("Leave cover")} · {p.details.cover.name}
          </b>{" "}
          · {p.details.cover.state}
          <p>
            {t("What will move")} · {p.details.cover.moves?.join(", ")}
          </p>
          <p>{Object.values(JSON.parse(p.details.cover.notes)).join(" · ")}</p>
        </div>
      )}
      {p.details?.reasons && (
        <div>
          <b>{t("Open lines")}</b>
          {JSON.parse(p.details.figures).map(([id, x]) =>
            x.lines.map((l, i) => (
              <p key={id + i}>
                {l} — {JSON.parse(p.details.reasons)[id + ":" + i]}
              </p>
            )),
          )}
        </div>
      )}
      {p.details?.old_figures && (
        <p>
          {p.details.record} · {p.details.old_figures} → {p.details.new_figures}{" "}
          · {p.details.reason}
        </p>
      )}
      {open && <strong className="warn">{t("Waiting for an answer")}</strong>}
      {r.queries.map((q) => (
        <div className="entry" key={q.id}>
          <b>{q.question}</b>
          <small>
            {q.created_by} · {displayTime(q.created_at, lang)}
          </small>
          {q.answer ? (
            <p>
              {q.answer} · {displayTime(q.answered_at, lang)}
            </p>
          ) : (
            q.recipient === r.viewer && (
              <form onSubmit={(e) => send(e, "queries/" + q.id + "/answer")}>
                <input
                  aria-label={t("Answer")}
                  name="answer"
                  required
                  maxLength={200}
                />
                <button disabled={busy}>{t("Answer")}</button>
              </form>
            )
          )}
        </div>
      ))}
      {can && r.options.clarify && (
        <details>
          <summary>{t("Ask a question")}</summary>
          <form onSubmit={(e) => send(e, task + "query")}>
            <select
              name="recipient"
              aria-label={t("Team member")}
              defaultValue={p.generatedBy.userId}
            >
              {people}
            </select>
            <input
              name="question"
              aria-label={t("Ask a question")}
              required
              maxLength={200}
            />
            <button className="primary" disabled={busy}>
              {t("Submit")}
            </button>
          </form>
        </details>
      )}
      {r.checklist.length > 0 && (
        <details>
          <summary>
            {t("Checklist")} · {r.checklist.length}
          </summary>
          {r.checklist.map((x) => (
            <div key={x.item}>✓ {x.item}</div>
          ))}
        </details>
      )}
      {p.cycle > 1 && r.options.cycle_diff && (
        <details>
          <summary>
            {t("What changed")} · {r.diff.length}
          </summary>
          {r.diff.map((x) => x.path.startsWith("staff.") ? <StaffChange key={x.path} change={x} language={lang} /> : (
            <p key={x.path}>
              {x.path} · <del>{JSON.stringify(x.before)}</del> →{" "}
              <mark>{JSON.stringify(x.after)}</mark>
            </p>
          ))}
          {p.history
            .filter((h) => h.action === "return")
            .map((h) => (
              <p key={h.cycle}>{h.remark}</p>
            ))}
        </details>
      )}
      {r.lines.length > 0 && (
        <div>
          <b>{t("Line decisions")}</b>
          {r.lines.map((l) => (
            <div key={l.id} className="entry">
              {l.title || l.id}
              {(Array.isArray(r.rules) ? r.rules : Object.keys(r.rules)).map(
                (k) => (
                  <span key={k}>
                    {k} · {l[k]}
                  </span>
                ),
              )}
              {can && (
                <>
                  <select
                    aria-label={t("Line decisions")}
                    onChange={(e) =>
                      line(l.id, { decision: e.target.value, fields: {} })
                    }
                  >
                    {["Approve", "Hold", "Reduce"].map((k) => (
                      <option key={k} value={k.toLowerCase()}>
                        {t(k)}
                      </option>
                    ))}
                  </select>
                  {lines[l.id]?.decision === "reduce" &&
                    (Array.isArray(r.rules)
                      ? r.rules
                      : Object.keys(r.rules)
                    ).map((k) => (
                      <label key={k}>
                        {k}
                        <input
                          type="number"
                          min="0"
                          max={l[k] - 1}
                          onChange={(e) =>
                            line(l.id, {
                              fields: {
                                ...lines[l.id].fields,
                                [k]: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  {lines[l.id] && (
                    <input
                      placeholder={t("Reason")}
                      onChange={(e) => line(l.id, { reason: e.target.value })}
                    />
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {r.decisions.map((x) => (
        <p key={x.id}>
          {x.line_id} · {x.decision} · {x.reason}
        </p>
      ))}
      {r.drafts
        .filter((x) => x.maker === r.viewer)
        .map((x) => (
          <details key={x.id}>
            <summary>
              {t("Held lines")} · {x.cycle}
            </summary>
            {JSON.parse(x.lines).map((line) => (
              <p key={line.id}>
                {line.title || line.id} ·{" "}
                {Object.entries(line)
                  .filter(([, v]) => typeof v === "number")
                  .map(([k, v]) => k + " " + v)
                  .join(", ")}
              </p>
            ))}
          </details>
        ))}
      {r.conditions.map((x) => (
        <p key={x.id}>
          {x.body} · {x.owner_id} · {x.due}
        </p>
      ))}
      {can && r.options.line_approval && (
        <details>
          <summary>
            {t("Conditions")} · {conditions.length}
          </summary>
          {conditions.map((v, i) => (
            <div className="stack entry" key={i}>
              {["text", "due", "owner"].map((k) => {
                const props = {
                  value: v[k] || "",
                  onChange: (e) =>
                    add(
                      conditions.map((x, j) =>
                        j === i ? { ...x, [k]: e.target.value } : x,
                      ),
                    ),
                };
                return (
                  <label key={k}>
                    {t(
                      k === "text"
                        ? "Conditions"
                        : k === "due"
                          ? "Due"
                          : "Owner",
                    )}
                    {k === "owner" ? (
                      <select {...props}>
                        <option value="">—</option>
                        {people}
                      </select>
                    ) : (
                      <input type={k === "due" ? "date" : "text"} {...props} />
                    )}
                  </label>
                );
              })}
              <button onClick={() => add(conditions.filter((x, j) => i !== j))}>
                {t("Remove")}
              </button>
            </div>
          ))}
          <button onClick={() => add([...conditions, {}])}>
            {t("Add condition")}
          </button>
        </details>
      )}
      {can && (
        <details>
          <summary>{t("Remark")}</summary>
          <input
            value={note}
            maxLength={200}
            aria-label={t("Remark")}
            onChange={(e) => remark(e.target.value)}
          />
        </details>
      )}
      {r.options.rich_remarks &&
        r.actor?.permissions.includes("core.file.view") && (
          <details>
            <summary>
              {t("Attachments")} · {t("Voice note")}
            </summary>
            <RecordFiles
              actor={r.actor}
              projectId={r.project}
              entityId={p.instanceId}
              entityType="wf_instance"
              language={lang}
              canAttach={can || open?.recipient === r.viewer || p.canResubmit}
            />
          </details>
        )}
      {r.options.seen &&
        r.seen.map((s) => (
          <small key={s.id}>
            {t("Seen")} · {s.name} · {displayTime(s.created_at, lang)}
          </small>
        ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Factor({ task, lang, close, approve }) {
  const t = words(lang),
    ref = useRef(null),
    [error, set] = useState("");
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <div className="updates">
      <dialog ref={ref} onCancel={close}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const data = await workflowRequest(
                "tasks/" + task + "/factor",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              if (data.passed) {
                close();
                approve();
              } else set(t("Try again"));
            } catch (e) {
              set(e.message);
            }
          }}
        >
          <b>{t("Verify approval")}</b>
          <label>
            {t("Authenticator code")}
            <input
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
            />
          </label>
          <button className="primary">{t("Approve")}</button>
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </dialog>
    </div>
  );
}
