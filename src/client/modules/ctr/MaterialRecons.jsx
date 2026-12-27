import { useState } from "react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { PhotoRow, usePhotos } from "../inv/Documents";
import { money, stateText } from "./OrderList";
import { Account } from "./MaterialAccount";
const root = "ctr/material-recons",
  path = "/" + root;
function Create({ d, t, post, close, busy }) {
  const orders = d.orders.filter((o) => o.items.length && o.state !== "CLOSED");
  const [id, choose] = useState(orders[0]?.id);
  const o = orders.find((x) => x.id === id);
  return (
    <form
      className="panel padBox jmsStack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        post(root, {
          workOrderId: id,
          itemIds: f.getAll("items"),
          from: f.get("from"),
          to: f.get("to"),
          final: f.has("final"),
        });
      }}
    >
      <h2>{t("Create reconciliation")}</h2>
      <label>
        {t("Work order")}
        <select
          required
          value={id || ""}
          onChange={(e) => choose(e.target.value)}
        >
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.reference} · {o.firm}
            </option>
          ))}
        </select>
      </label>
      <div className="jmsFields">
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input required type="date" name={k} />
          </label>
        ))}
      </div>
      <fieldset key={id}>
        <legend>{t("Free issue")}</legend>
        {o?.items.map((l) => (
          <label key={l.id}>
            <input type="checkbox" name="items" value={l.id} defaultChecked />
            {l.name}
          </label>
        ))}
      </fieldset>
      <label>
        <input type="checkbox" name="final" />
        {t("Final reconciliation")}
      </label>
      <div className="jmsActions">
        <button type="button" onClick={close}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={!o || busy}>
          {t("Create")}
        </button>
      </div>
    </form>
  );
}
function Count({ l, d, actor, t, post, busy }) {
  const taken = usePhotos(),
    [error, fail] = useState("");
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const photo = (await taken.send()).at(-1);
      if (!photo) return fail("Attach the in-hand photo");
      post(
        root + "/" + d.id,
        {
          version: d.version,
          remark: f.get("remark"),
          rows: [
            {
              freeId: l.freeId,
              inHand: Math.round(Number(f.get("qty")) * 1000),
              photoId: photo.fileId,
              moveReturnId: f.get("move") || null,
            },
          ],
        },
        "PATCH",
      );
    } catch (err) {
      fail(err.message);
    }
  }
  return (
    <form className="panel padBox jmsStack" onSubmit={save}>
      <b>{l.name}</b>
      <label>
        {t("In hand")} · {l.unit}
        <input
          required
          type="number"
          min="0"
          step="0.001"
          name="qty"
          defaultValue={l.inHand / 1000}
        />
      </label>
      {d.issues
        .filter((x) => x.pending && !x.returnable && x.itemId === l.itemId)
        .map((x) => (
          <label key={x.id}>
            <input name="move" type="radio" value={x.id} />
            {t("Move to in hand")} · {x.reference}
          </label>
        ))}
      <label>
        {t("Remarks")}
        <input name="remark" defaultValue={d.remark} />
      </label>
      <div className="smrCamera">
        <PhotoRow
          actor={actor}
          project={d.projectId}
          purposes={[["IN_HAND", "In-hand photo"]]}
          taken={taken}
          t={t}
        />
        <button className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
    </form>
  );
}
function Document({ d, t, actor, post, busy, reload, dates }) {
  const [printing, print] = useState(false),
    [id, select] = useState(""),
    l =
      d.rows.find((r) => r.freeId === id) ||
      d.rows.find((r) => r.excess) ||
      d.rows[0];
  const url = root + "/" + d.id;
  return (
    <>
      <div className="jmsSplit">
        <b>
          {dates(d.from)} – {dates(d.to)} · {t(stateText(d.state))}
        </b>
        <div className="jmsActions">
          <button onClick={() => print(true)}>{t("Print")}</button>
          <a href={"/api/v1/" + url + "/print?format=xlsx"}>{t("Excel")}</a>
        </div>
      </div>
      <div className="smrLayout">
        <Account
          {...{ d, t, language: actor.language, selected: l?.freeId, select }}
        />
        <aside className="jmsStack">
          {d.canSee && l && (
            <Count
              key={l.freeId + d.version}
              {...{ l, d, actor, t, post, busy }}
            />
          )}
          {d.canEdit ? (
            <form
              className="jmsFields"
              onSubmit={(e) => {
                e.preventDefault();
                post(
                  url,
                  {
                    version: d.version,
                    remark: new FormData(e.currentTarget).get("remark"),
                  },
                  "PATCH",
                );
              }}
            >
              <label>
                {t("Remarks")}
                <input name="remark" defaultValue={d.remark} />
              </label>
              <button disabled={busy}>{t("Save")}</button>
            </form>
          ) : (
            d.remark && <p>{d.remark}</p>
          )}
          {d.protocol && (
            <section className="panel padBox">
              <h2>{t("Protocol")}</h2>
              <ApprovalProtocol
                docType="CTR_MAT_RECON"
                docId={d.id}
                language={actor.language}
                onChange={reload}
                summary={d.reference + " · " + money(d.amount)}
              />
            </section>
          )}
        </aside>
      </div>
      {d.canEdit && (
        <PhoneActionBar t={t}>
          <button
            disabled={busy}
            onClick={() => post(url + "/refresh", { version: d.version })}
          >
            {t("Refresh")}
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={() => post(url + "/submit", { version: d.version })}
          >
            {t("Submit")}
          </button>
        </PhoneActionBar>
      )}
      {printing && (
        <PrintSheet
          path={url + "/print"}
          extra={{ format: "pdf" }}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </>
  );
}
export default function MaterialRecons({ actor, scope, route, go }) {
  const [rev, bump] = useState(0),
    [offset, page] = useState(0),
    [form, open] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const t = (k) => say(actor.language, k),
    dates = (x) => day(x, actor.language),
    id = route.id;
  const { data: d, error: load } = useServerData(
    true,
    id ? root + "/" + id : root,
    id ? "" : scope || "all",
    id ? undefined : { offset },
    String(rev),
  );
  const reload = () => bump((v) => v + 1);
  async function post(url, body, method = "POST") {
    if (busy) return;
    lock(true);
    fail("");
    try {
      const result = await api(url, { body, method });
      reload();
      if (url === root) {
        open(false);
        go(path, "All", result.id, d.project);
      }
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="jmsPage jmsStack smrPage">
      <PageHeader
        title={id && d ? d.reference : t("Material reconciliations")}
        t={t}
        back={() => go(id ? path : "/ctr/sub", "All", "", scope)}
      />
      {error && <div role="alert">{t(error)}</div>}
      {!d ? (
        <p role="status">{t(load?.message || "Loading…")}</p>
      ) : id ? (
        <Document key={d.id} {...{ d, t, post, busy, actor, reload, dates }} />
      ) : (
        <>
          <div className="jmsActions">
            {(!scope || scope === "all") && (
              <select
                aria-label={t("Project")}
                value={d.project}
                onChange={(e) => {
                  page(0);
                  open(false);
                  go(path, "All", "", e.target.value);
                }}
              >
                {d.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {d.canCreate && !form && (
              <button className="primary" onClick={() => open(true)}>
                {t("Create reconciliation")}
              </button>
            )}
          </div>
          {form && (
            <Create {...{ d, t, post, busy, close: () => open(false) }} />
          )}
          <section className="panel padBox jmsStack">
            {d.rows.length ? (
              d.rows.map((b) => (
                <button
                  key={b.id}
                  className="jmsSplit workRow"
                  onClick={() => go(path, "All", b.id, d.project)}
                >
                  <b>
                    {b.reference} · {b.order?.firm}
                  </b>
                  <span>
                    {b.order?.reference} · {dates(b.to)}
                  </span>
                  <span>
                    {t(stateText(b.state))} · {money(b.amount)}
                  </span>
                </button>
              ))
            ) : (
              <small>{t("No records")}</small>
            )}
            {(d.total > 50 || offset > 0) && (
              <div className="jmsActions">
                <button
                  disabled={!offset}
                  onClick={() => page(Math.max(0, offset - 50))}
                >
                  {t("Previous")}
                </button>
                <button
                  disabled={offset + 50 >= d.total}
                  onClick={() => page(offset + 50)}
                >
                  {t("Next")}
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
