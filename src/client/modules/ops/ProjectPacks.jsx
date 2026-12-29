import { Fragment, useEffect, useRef, useState } from "react";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
const day = (value) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
// The year is shown only when it is not this one.
const near = (value) => {
  const text = day(value),
    year = " " + new Date().getFullYear();
  return text.endsWith(year) ? text.slice(0, -year.length) : text;
};
const clock = (value) =>
  new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const size = (bytes) =>
  bytes === null || bytes === undefined
    ? "—"
    : bytes < 1073741824
      ? (bytes / 1048576).toFixed(1) + " MB"
      : (bytes / 1073741824).toFixed(1) + " GB";
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const base = "ops/project-backups";
function State({ value, t }) {
  return (
    <span
      className={
        "packState" + (["Failed", "Incomplete"].includes(value) ? " warn" : "")
      }
    >
      {t(value)}
    </span>
  );
}
function Last({ pack, t }) {
  return pack ? (
    <>
      {near(pack.at)} · <State value={pack.state} t={t} />
    </>
  ) : (
    t("Not yet")
  );
}
function DownloadSheet({ target, approvers, close, ask, busy, t }) {
  const ref = useRef(null);
  useEffect(() => ref.current.showModal(), []);
  return (
    <dialog ref={ref} className="packSheet" onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <b>
          {t("Download")} · {target.name}
        </b>
        <small>
          {t("Backup of")} {day(target.at)} · {size(target.size)}
        </small>
        {[
          [
            "sealed",
            "Sealed file",
            "For safe keeping. Only the ERP with the company key opens it.",
          ],
          [
            "readable",
            "Readable copy",
            "Excel registers, drawings, photos and documents. Opens without the ERP.",
          ],
        ].map(([key, name, use]) => (
          <label key={key} className="packChoice">
            <input
              type="radio"
              name="copy"
              value={key}
              defaultChecked={key === "sealed"}
            />
            <span>
              <b>{t(name)}</b>
              <small>{t(use)}</small>
              {key === "readable" && (
                <small className="warn">
                  {t("This copy is not locked. Keep it in a safe place.")}
                </small>
              )}
              <small>
                {t("Approved by")}: {approvers[key].map(t).join(" → ")}
              </small>
            </span>
          </label>
        ))}
        <label>
          {t("Reason")}
          <input name="reason" maxLength={200} required />
        </label>
        <small>{t("One download within 24 hours of approval.")}</small>
        <div className="band">
          <button type="button" onClick={() => ref.current.close()}>
            {t("Close")}
          </button>
          <button type="submit" className="primary" disabled={busy}>
            {t("Ask for approval")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
function Schedule({ data, time, may, send, busy, t }) {
  const s = data.schedule,
    waiting = data.changes[0];
  return (
    <section className="stack">
      <b>
        {t("Schedule")} · {time} {t("IST")}
      </b>
      <small>
        {t("monthly")}: {s.monthly ? t("Day") + " " + s.monthly_day : t("Off")}{" "}
        · {t("weekly")}: {s.weekly ? t(weekdays[s.weekly_day]) : t("Off")} ·{" "}
        {t("Keep")} {s.monthly_keep} / {s.weekly_keep} / {s.manual_keep}
      </small>
      {waiting && <small>{t("A change is waiting for approval")}</small>}
      {may && !waiting && (
        <details>
          <summary>{t("Request change")}</summary>
          <form
            className="packPlan"
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget),
                n = (k) => Number(v.get(k));
              send(base + "/" + data.code + "/schedule", {
                monthly: v.get("monthly") === "1",
                weekly: v.get("weekly") === "1",
                monthly_day: n("monthly_day"),
                weekly_day: n("weekly_day"),
                monthly_keep: n("monthly_keep"),
                weekly_keep: n("weekly_keep"),
                manual_keep: n("manual_keep"),
              });
            }}
          >
            {["monthly", "weekly"].map((k) => (
              <Fragment key={k}>
                <label>
                  {t(k)}
                  <select name={k} defaultValue={s[k]}>
                    <option value="1">{t("On")}</option>
                    <option value="0">{t("Off")}</option>
                  </select>
                </label>
                <label>
                  {t("Day")}
                  {k === "monthly" ? (
                    <input
                      type="number"
                      name="monthly_day"
                      min="1"
                      max="28"
                      required
                      defaultValue={s.monthly_day}
                    />
                  ) : (
                    <select name="weekly_day" defaultValue={s.weekly_day}>
                      {weekdays.map((d, i) => (
                        <option key={d} value={i}>
                          {t(d)}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              </Fragment>
            ))}
            {["monthly", "weekly", "manual"].map((k) => (
              <label key={k}>
                {t("Keep")} · {t(k)}
                <input
                  type="number"
                  name={k + "_keep"}
                  min="1"
                  max="999"
                  required
                  defaultValue={s[k + "_keep"]}
                />
              </label>
            ))}
            <button disabled={busy}>{t("Ask for approval")}</button>
          </form>
        </details>
      )}
    </section>
  );
}
function Detail({ code, revision, page, actions, t }) {
  const { data, error } = useServerData(
    true,
    base + "/" + encodeURIComponent(code),
    "",
    undefined,
    revision,
    true,
  );
  if (error) return <p role="alert">{t(error.message)}</p>;
  if (!data) return <p>{t("Loading")}</p>;
  const { can } = page,
    { send, busy, ask, take } = actions;
  return (
    <div className="packDetail stack">
      <b>
        {t("History")} · {data.name}
      </b>
      {!data.history.length && <small>{t("No backup yet")}</small>}
      {data.history.map((r, i) => {
        const open = data.full && !r.removed && r.size && r.state !== "Running",
          request =
            open &&
            data.requests.find(
              (q) =>
                q.mine &&
                q.backup_id === r.id &&
                !q.used_at &&
                !q.expired &&
                ["SUBMITTED", "APPROVED"].includes(q.state),
            );
        return (
          <div className="entry" key={r.id || i}>
            <span>
              {day(r.at)} {clock(r.at)} · {t(r.kind)}
              {r.size ? " · " + size(r.size) : ""} ·{" "}
              <State value={r.removed ? "Removed" : r.state} t={t} />
              {r.keep && " · " + t("Kept for ever")}
            </span>
            {r.failure && (
              <small>{r.failure.split("; ").map(t).join("; ")}</small>
            )}
            {open && (can.run || can.download) && (
              <div className="packActions">
                {can.run && (
                  <>
                    <button
                      disabled={busy}
                      aria-pressed={r.keep}
                      onClick={() =>
                        send(base + "/packs/" + r.id + "/keep", {
                          keep: !r.keep,
                        })
                      }
                    >
                      {t("Keep for ever")}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        send(base + "/packs/" + r.id + "/verify", {})
                      }
                    >
                      {t("Check again")}
                    </button>
                  </>
                )}
                {can.download &&
                  r.state === "Verified" &&
                  (request?.state === "SUBMITTED" ? (
                    <small>{t("Waiting for approval")}</small>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() =>
                        request
                          ? take({
                              ...request,
                              pack: r.id,
                              copy: request.copy_kind,
                            })
                          : ask({
                              id: r.id,
                              at: r.at,
                              size: r.size,
                              name: data.name,
                            })
                      }
                    >
                      {t("Download")}
                    </button>
                  ))}
              </div>
            )}
          </div>
        );
      })}
      {data.full && (
        <Schedule {...{ data, time: page.time, may: can.run, send, busy, t }} />
      )}
    </div>
  );
}
export function ProjectPacks({ actor, t, tabs }) {
  const [count, reload] = useState(0),
    [busy, lock] = useState(false),
    [message, show] = useState(""),
    [picked, pick] = useState(""),
    [target, ask] = useState(null);
  const phone = usePhone();
  const { data, error } = useServerData(
    actor.userId,
    base,
    "",
    undefined,
    String(count),
    true,
  );
  const running = data?.projects.some((p) => p.latest?.state === "Running");
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => reload((n) => n + 1), 3000);
    return () => clearInterval(timer);
  }, [running]);
  async function send(path, body) {
    if (busy) return false;
    lock(true);
    show("");
    try {
      const r = await api(path, { method: "POST", body });
      show(
        t(
          r.state === "Running"
            ? "Running"
            : r.taskId
              ? "Sent for approval"
              : "Saved",
        ),
      );
      reload((n) => n + 1);
      return true;
    } catch (e) {
      show(t(e.message));
      return false;
    } finally {
      lock(false);
    }
  }
  async function take({ id, pack, copy }) {
    if (busy) return;
    if (
      copy === "readable" &&
      !confirm(t("This copy is not locked. Keep it in a safe place."))
    )
      return;
    lock(true);
    show(t("Preparing the file"));
    try {
      const res = await fetch(
        "/api/v1/" + base + "/packs/" + pack + "/download",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ requestId: id }),
        },
      );
      if (!res.ok) throw Error((await res.json()).error.message);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download =
        /filename="?([^";]+)/.exec(
          res.headers.get("content-disposition"),
        )?.[1] || "project-backup";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      show(t("Downloaded"));
      reload((n) => n + 1);
    } catch (e) {
      show(t(e.message));
    } finally {
      lock(false);
    }
  }
  if (error)
    return (
      <div className="updates ops" role="alert">
        {t(error.message)}{" "}
        <button onClick={() => reload((n) => n + 1)}>{t("Try again")}</button>
      </div>
    );
  if (!data) return <p>{t("Loading")}</p>;
  const { can, space } = data,
    actions = { send, busy, ask, take },
    detail = (code) => (
      <Detail
        key={code}
        {...{ code, page: data, actions, t }}
        revision={String(count)}
      />
    );
  const buttons = (p) => (
    <>
      {can.run && p.next && (
        <button
          disabled={busy || p.latest?.state === "Running"}
          onClick={() =>
            send(base + "/" + encodeURIComponent(p.code) + "/run", {})
          }
        >
          {t(p.latest?.state === "Running" ? "Running" : "Back up now")}
        </button>
      )}
      {can.download &&
        (p.request?.state === "SUBMITTED" ? (
          <small>{t("Waiting for approval")}</small>
        ) : (
          <button
            disabled={busy || (!p.request && !p.ready)}
            onClick={() =>
              p.request ? take(p.request) : ask({ ...p.ready, name: p.name })
            }
          >
            {t("Download")}
          </button>
        ))}
    </>
  );
  const open = picked || (phone ? "" : data.projects[0]?.code || "");
  const all = can.run && (
    <button
      type="button"
      className="primary"
      disabled={busy || running}
      onClick={() => send(base + "/run-all", {})}
    >
      {t("Back up all now")}
    </button>
  );
  return (
    <div className="updates ops packs" aria-busy={busy}>
      <PageHeader
        t={t}
        title={t("Backups")}
        back={() => {
          location.hash = "/home";
        }}
      />
      {tabs}
      {message && (
        <div className="panel resultNote" role="status">
          {message}
          <button onClick={() => show("")}>{t("Close")}</button>
        </div>
      )}
      {(all || space) && (
        <div className="packTop">
          {all}
          {space && (
            <small className={space.low ? "warn" : ""}>
              {t("Used")} {size(space.used)} · {t("Next run needs")}{" "}
              {space.estimate ? t("up to") + " " : ""}
              {size(space.need)} · {t("Free at the second location")}{" "}
              {space.free === null ? t("Not set up") : size(space.free)}
              {space.low && " · " + t("Not enough space")}
            </small>
          )}
        </div>
      )}
      {phone ? (
        <div className="stack">
          {data.projects.map((p) => (
            <article className="panel packCard" key={p.code}>
              <button
                type="button"
                className="packName"
                aria-expanded={open === p.code}
                onClick={() => pick(open === p.code ? "" : p.code)}
              >
                <b>{p.name}</b>
                {data.full && <span>{size(p.size)}</span>}
              </button>
              <small className="packLast">
                <span>
                  {t("weekly")}: <Last pack={p.weekly} t={t} />
                </span>
                <span>
                  {t("monthly")}: <Last pack={p.monthly} t={t} />
                </span>
                {p.missing?.late && p.latest?.state !== "Running" && (
                  <span className="warn">{t("Monthly backup missing")}</span>
                )}
              </small>
              {data.full && <div className="packActions">{buttons(p)}</div>}
              {open === p.code && detail(p.code)}
            </article>
          ))}
        </div>
      ) : (
        <div className="packSplit">
          <section className="panel packTable">
            <table data-no-cards="">
              <thead>
                <tr>
                  <th>{t("Project")}</th>
                  <th>{t("Last weekly")}</th>
                  <th>{t("Last monthly")}</th>
                  {data.full && <th className="num">{t("Size")}</th>}
                  <th>{t("Next run")}</th>
                  {data.full && <th aria-label={t("Actions")} />}
                </tr>
              </thead>
              <tbody>
                {data.projects.map((p) => (
                  <tr key={p.code} data-open={open === p.code}>
                    <td>
                      <button
                        type="button"
                        className="opsLink"
                        aria-expanded={open === p.code}
                        onClick={() => pick(p.code)}
                      >
                        {p.name}
                      </button>
                    </td>
                    <td>
                      <Last pack={p.weekly} t={t} />
                    </td>
                    <td>
                      <Last pack={p.monthly} t={t} />
                      {p.missing?.late && p.latest?.state !== "Running" && (
                        <div className="warn">
                          {t("Monthly backup missing")}
                        </div>
                      )}
                    </td>
                    {data.full && <td className="num">{size(p.size)}</td>}
                    <td>{p.next ? near(p.next) : "—"}</td>
                    {data.full && (
                      <td>
                        <div className="packActions">{buttons(p)}</div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {open && <section className="panel">{detail(open)}</section>}
        </div>
      )}
      <small>
        {t(
          "One project cannot be put back alone into the live ERP. Lost records are read from the pack and entered again in their own module.",
        )}
      </small>
      {target && (
        <DownloadSheet
          {...{ target, busy, t }}
          approvers={data.approvers}
          close={() => ask(null)}
          ask={async (body) => {
            if (
              await send(
                base + "/packs/" + target.id + "/download-request",
                body,
              )
            )
              ask(null);
          }}
        />
      )}
    </div>
  );
}
