import { useState } from "react";
import { api } from "../../platform/api/client";
import { PhotoField } from "../../platform/forms/capture";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { LineDrawings } from "./LineDrawings";
import { qty } from "./MeasurementEntry";
import { pct } from "./OrderList";

export function Tests({ tests, t }) {
  return tests?.map((x, n) => (
    <div key={n} className="jmsStack">
      <strong>{x.description}</strong>
      <span>
        {t("Measured")} {qty(x.measured, x.unit)} · {t("Test quantity")}{" "}
        {qty(x.test, x.unit)}
      </span>
      <b className={x.outside ? "jmsWarning" : ""}>
        {x.diffBp == null ? "—" : pct(x.diffBp / 100)} ·{" "}
        {t(x.outside ? "Outside tolerance" : "Within tolerance")}
      </b>
    </div>
  ));
}
export function Review({ m, t, actor, refresh }) {
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [photos, set] = useState({});
  const r = m.review,
    qs = m.step === "QS",
    pm = m.step === "PM",
    url = "ctr/measurements/" + m.id;
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    lock(true);
    fail("");
    const form = new FormData(e.currentTarget),
      action = e.nativeEvent.submitter.value;
    try {
      if (qs || m.blind) {
        const lines = [];
        for (const l of m.lines) {
          const quantityMilli = Math.round(Number(form.get(l.id)) * 1000),
            reason = form.get(l.id + "-reason"),
            returned = form.has(l.id + "-return");
          if (qs) lines.push({ id: l.id, quantityMilli, reason, returned });
          else {
            const photo = photos[l.id];
            if (!photo) throw Error("Add photos with time and GPS");
            const f = await sendFile({
              ...photo,
              key: photo.key,
              owner: ownerKey(actor),
            });
            lines.push({ id: l.id, quantityMilli, fileId: f.id });
          }
        }
        await api(url + (qs ? "/check" : "/test-check"), {
          method: "POST",
          body: { lines, action },
        });
      } else {
        const body =
          action === "return"
            ? { action, comment: form.get("comment"), returnTo: 1 }
            : { action, comment: "Site verified" };
        await api("workflow/tasks/" + m.taskId + "/act", {
          method: "POST",
          body,
        });
      }
      refresh();
    } catch (x) {
      fail(x.message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="jmsStack panel padBox">
      <h2>
        {t(
          qs
            ? "Quantity surveyor check"
            : pm
              ? "Project manager test-check"
              : "Check and approval",
        )}
      </h2>
      {r?.qs && (
        <strong>
          {r.qs} · {r.pm || r.approvedBy}
        </strong>
      )}
      {r?.rows
        ?.filter((x) => x.reason)
        .map((x) => (
          <div key={x.id}>
            {x.description} · {x.reason} · {t("Difference")}{" "}
            {qty(x.diff, x.unit)}
          </div>
        ))}
      <Tests tests={r?.tests} t={t} />
      {m.remark && <div className="jmsWarning">{m.remark}</div>}
      {(qs || pm) && (
        <form onSubmit={submit} className="jmsStack">
          {(qs || m.blind) &&
            m.lines.map((l, i) => (
              <fieldset className="jmsStack" key={l.id}>
                <legend>{i + 1}</legend>
                <strong>{l.description}</strong>
                <small>
                  {l.location}
                  {!l.drawingRefs?.length &&
                    m.drawingText &&
                    " · " + m.drawingText}
                </small>
                <LineDrawings {...{ l, actor }} open={m.drawingsOpen} />
                {qs && (
                  <>
                    <span>
                      {t("Site Engineer")} · {qty(l.quantity_milli, l.unit)} ·{" "}
                      {t("Daily")} · {t(l.daily.status)}
                    </span>
                    {m.files
                      .filter((f) => !f.photo)
                      .map((f) => (
                        <a
                          key={f.id}
                          className="jmsDownload"
                          href={f.downloadUrl}
                        >
                          {f.name}
                        </a>
                      ))}
                    {l.correction_of && (
                      <b>
                        {t("Correction")} · −{qty(l.quantity_milli, l.unit)} ·{" "}
                        {l.working.reason}
                      </b>
                    )}
                    {l.working.kind === "steel" &&
                      l.working.rows?.length > 0 && (
                        <a
                          className="jmsDownload"
                          href={"/api/v1/" + url + "/schedules/" + l.id}
                        >
                          {t("Bar bending schedule")}
                        </a>
                      )}
                  </>
                )}
                <label>
                  {t(qs ? "Checked quantity" : "Test quantity")} ({l.unit})
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    inputMode="decimal"
                    required
                    name={l.id}
                    defaultValue={
                      qs ? (l.quantity_milli / 1000).toFixed(3) : ""
                    }
                  />
                </label>
                {qs ? (
                  <>
                    <label>
                      {t("Reason")}
                      <input
                        name={l.id + "-reason"}
                        required={l.daily.status === "Differs"}
                      />
                    </label>
                    <label className="jmsCheck">
                      <input type="checkbox" name={l.id + "-return"} />
                      {t("Re-measure")}
                    </label>
                  </>
                ) : (
                  <>
                    <PhotoField
                      label={t("Add photo")}
                      language={actor.language}
                      context={{ projectId: m.project_id, purpose: "OTHER" }}
                      receive={(photo) =>
                        set((current) => ({
                          ...current,
                          [l.id]: { ...photo, key: crypto.randomUUID() },
                        }))
                      }
                    />
                    {photos[l.id] && <b>{t("Photo added")}</b>}
                  </>
                )}
              </fieldset>
            ))}
          {pm && !m.blind && (
            <>
              <label>
                {t("Reason")}
                <input name="comment" />
              </label>
              {!!m.pm_required && (
                <strong>{t("Above the order within tolerance")}</strong>
              )}
            </>
          )}
          {error && <p role="alert">{t(error)}</p>}
          <div className="jmsActions">
            <button
              type="submit"
              value="approve"
              className="primary"
              disabled={busy}
            >
              {t(qs ? "Confirm" : m.blind ? "Check difference" : "Approve")}
            </button>
            {!m.blind && (
              <button type="submit" value="return" disabled={busy}>
                {t(qs ? "Return for re-measure" : "Send back")}
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
