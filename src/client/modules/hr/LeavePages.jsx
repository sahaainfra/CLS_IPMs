import { useState } from "react";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { Status, WorkRow } from "../../platform/workdesk/WorkList";
import { hr } from "./index";
import { number } from "./StaffPages";

function status(r, t) {
  const label =
    r.state === "SUBMITTED" && r.reviewer
      ? r.reviewer === "PM"
        ? "Manager review"
        : "HR review"
      : r.state[0] + r.state.slice(1).toLowerCase();
  return {
    label: t(label),
    status:
      r.state === "APPROVED"
        ? "Done"
        : r.state === "REJECTED"
          ? "Late"
          : "Waiting",
  };
}
function Days({ values, t }) {
  return (
    <dl className="facts">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{number(value / 1000)}</dd>
        </div>
      ))}
    </dl>
  );
}
function RuleForm({ data, rule, t, save, refresh, busy, cancel }) {
  const projects = data.projects.filter((p) => p.editable);
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = {
      projectId: rule?.project || form.get("project"),
      name: form.get("name"),
      year: Number(form.get("year")),
      entitlementMilli: Math.round(Number(form.get("days")) * 1000),
      capMilli: Math.round(Number(form.get("cap")) * 1000),
      countOffDays: form.get("off") === "on",
      version: rule?.version,
    };
    save(
      "leave/types" + (rule ? "/" + rule.id : ""),
      rule ? "PUT" : "POST",
      body,
      refresh,
    );
  }
  return (
    <form className="panel padBox fields leaveRule" onSubmit={submit}>
      <label>
        {t("Project")}
        <select name="project" disabled={!!rule} defaultValue={rule?.project}>
          {projects.map((p) => (
            <option key={p.code}>{p.code}</option>
          ))}
        </select>
      </label>
      <label>
        {t("Leave type")}
        <input name="name" required maxLength={60} defaultValue={rule?.name} />
      </label>
      <label>
        {t("Effective year")}
        <input
          type="number"
          name="year"
          min="1000"
          max="9999"
          required
          defaultValue={rule?.year || data.year}
        />
      </label>
      <label>
        {t("Days per year")}
        <input
          type="number"
          name="days"
          min="0.001"
          step="0.001"
          max="366"
          required
          defaultValue={rule ? rule.entitlementMilli / 1000 : ""}
        />
      </label>
      <label>
        {t("Carry-forward cap")}
        <input
          type="number"
          name="cap"
          min="0"
          step="0.001"
          max="366"
          required
          defaultValue={rule ? rule.capMilli / 1000 : 0}
        />
      </label>
      <label className="leaveOff">
        <input
          type="checkbox"
          name="off"
          defaultChecked={!!rule?.countOffDays}
        />
        {t("Count weekly offs and company holidays inside a leave")}
      </label>
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function YearEnd({ row: r, t, save, busy, refresh, language, go }) {
  const [confirm, set] = useState(false);
  return (
    <article className="panel padBox">
      <div className="chips">
        <strong>
          {r.project} · {r.year}
        </strong>
        <Status row={status(r, t)} />
      </div>
      <h2>{r.name}</h2>
      <dl className="facts">
        {[
          ["Employees", r.employees],
          ["Carry-forward days", r.total / 1000],
          ["Pending requests", r.pending],
          ["Unmatched types", r.unmatched],
        ].map(([key, n]) => (
          <div key={key}>
            <dt>{t(key)}</dt>
            <dd>{number(n)}</dd>
          </div>
        ))}
      </dl>
      {r.later || r.reviewing ? (
        <p>{t("Check other year-end reviews")}</p>
      ) : !r.employees ? (
        <p>{t("No approved leave rules")}</p>
      ) : (
        !!(r.pending || r.unmatched) && (
          <p>{t("Resolve pending requests and unmatched types first.")}</p>
        )
      )}
      <div className="chips">
        <button
          onClick={() =>
            go(hr[34].path, "All", "", r.project, { year: r.year })
          }
        >
          {t("Review balances")}
        </button>
        {r.editable && r.canSubmit && !confirm && (
          <button className="primary" onClick={() => set(true)}>
            {t("Submit for approval")}
          </button>
        )}
      </div>
      {confirm && (
        <>
          <p>
            {t("Freeze this year for review?")} · {r.project} · {r.year}
          </p>
          <div className="chips">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                save(
                  "leave/year-end",
                  "POST",
                  { projectId: r.project, year: r.year },
                  refresh,
                )
              }
            >
              {t("Confirm")}
            </button>
            <button onClick={() => set(false)}>{t("Cancel")}</button>
          </div>
        </>
      )}
      {r.instanceId && (
        <ApprovalProtocol
          docType="HR_LEAVE_CLOSE"
          docId={r.id}
          language={language}
          onChange={refresh}
        />
      )}
    </article>
  );
}
export function LeavePages(props) {
  const { data, page, t, go, save, refresh, busy, change, route, language } =
    props;
  const [selected, select] = useState(route.id ? data.rows[0]?.id : "");
  const [edit, set] = useState(null);
  const item = data.rows.find((r) => r.id === selected);
  const rule = page === 35;
  const year = page === 34 || page === 36;
  if (edit)
    return (
      <RuleForm
        {...props}
        rule={edit === "new" ? null : edit}
        cancel={() => set(null)}
      />
    );
  return (
    <section className="leaveDesk">
      <div className="chips">
        {page === 31 && (
          <button className="primary" onClick={() => go(hr[30].path)}>
            {t("Apply Leave")}
          </button>
        )}
        {year && (
          <form
            className="chips leaveYear"
            onSubmit={(e) => {
              e.preventDefault();
              change({ year: new FormData(e.currentTarget).get("year") });
            }}
          >
            <label>
              {t("Year")}{" "}
              <input
                type="number"
                min="1000"
                max="9999"
                required
                name="year"
                defaultValue={data.year}
              />
            </label>
            <button>{t("Show")}</button>
          </form>
        )}
        {rule && data.projects.some((p) => p.editable) && (
          <button className="primary" onClick={() => set("new")}>
            {t("New leave type")}
          </button>
        )}
        {route.id && (
          <button onClick={() => go(hr[page].path)}>
            {t("Back to register")}
          </button>
        )}
        <strong>
          {number(data.total)} {t("records")}
        </strong>
      </div>
      {!data.total && <p>{t("No matching records")}</p>}
      {item && (
        <section className="panel padBox leaveDetail">
          <div className="chips">
            <strong>
              {item.project} · {item.number || item.year}
            </strong>
            <Status row={status(item, t)} />
          </div>
          <h2>{item.name}</h2>
          {rule ? (
            <Days
              t={t}
              values={[
                ["Days per year", item.entitlementMilli],
                ["Carry-forward cap", item.capMilli],
              ]}
            />
          ) : (
            <>
              <p>
                {item.leaveType} · {item.start} – {item.end}
              </p>
              <p>{item.reason}</p>
            </>
          )}
          {rule && item.editable && (
            <label className="leaveOff">
              <input
                type="checkbox"
                checked={!!item.countOffDays}
                disabled={busy}
                onChange={(e) =>
                  save(
                    "leave/types/" + item.id + "/off-days",
                    "POST",
                    {
                      projectId: item.project,
                      version: item.version,
                      countOffDays: e.target.checked,
                    },
                    refresh,
                  )
                }
              />
              {t("Count weekly offs and company holidays inside a leave")}
            </label>
          )}
          <div className="chips">
            {!item.instanceId &&
              item.editable &&
              (rule ? (
                <>
                  <button onClick={() => set(item)}>{t("Edit")}</button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      save(
                        "leave/types/" + item.id + "/submit",
                        "POST",
                        { projectId: item.project, version: item.version },
                        refresh,
                      )
                    }
                  >
                    {t("Submit for approval")}
                  </button>
                </>
              ) : (
                <button
                  onClick={() => go(hr[30].path, "All", item.id, item.project)}
                >
                  {t("Open draft")}
                </button>
              ))}
            <button onClick={() => (route.id ? go(hr[page].path) : select(""))}>
              {t("Close")}
            </button>
          </div>
          {item.instanceId && (
            <ApprovalProtocol
              key={item.id}
              docType={rule ? "HR_LEAVE_RULE" : "HR_WORK"}
              docId={rule ? item.id : item.docId}
              language={language}
              onChange={refresh}
            />
          )}
        </section>
      )}
      {!route.id && (
        <div className="peopleGrid recruitList requestRows">
          {data.rows.map((r) => {
            if (page === 36)
              return <YearEnd key={r.project} row={r} {...props} />;
            if (page === 34)
              return (
                <article
                  className="panel padBox"
                  key={r.project + r.person + r.ruleId}
                >
                  <details className="balanceRecord">
                    <summary className="workRow">
                      <span>
                        <b>
                          {r.name} · {r.person}
                        </b>
                        <small>
                          {r.project} · {r.leaveType}
                        </small>
                      </span>
                      <span className="status">
                        {t("Days left")} · {number(r.remainingMilli / 1000)} ▾
                      </span>
                    </summary>
                    <Days
                      t={t}
                      values={[
                        ["Entitled", r.entitlementMilli],
                        ["Brought forward", r.openingMilli],
                        ["Used", r.usedMilli],
                        ["Days left", r.remainingMilli],
                        ["Carry forward", r.carryMilli],
                      ]}
                    />
                  </details>
                </article>
              );
            if (page === 33)
              return (
                <article key={r.id} className="panel padBox">
                  <div className="chips">
                    <strong>
                      {r.start} – {r.end}
                    </strong>
                    <Status row={status(r, t)} />
                  </div>
                  <b>
                    {r.name} · {r.project}
                  </b>
                  <p>
                    {r.leaveType} · {number(r.days)} {t("days")}
                  </p>
                </article>
              );
            const row = {
              ...status(r, t),
              title: page === 31 ? r.leaveType : r.name,
              permission: r.project + " · " + (r.number || r.year),
              date: rule
                ? t("Effective year") + " " + r.year
                : number(r.days) + " " + t("days"),
              meta: rule
                ? number(r.entitlementMilli / 1000) +
                  " " +
                  t("days") +
                  " · " +
                  t("Carry-forward cap") +
                  " " +
                  number(r.capMilli / 1000)
                : (page === 31 ? "" : r.leaveType + " · ") +
                  r.start +
                  " – " +
                  r.end,
            };
            return (
              <article key={r.id} className="panel">
                <WorkRow
                  row={row}
                  selected={selected === r.id}
                  expanded={selected === r.id}
                  onClick={() => {
                    select(selected === r.id ? "" : r.id);
                    document
                      .querySelector(".leaveDesk")
                      ?.scrollIntoView({ block: "start" });
                  }}
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
