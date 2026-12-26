import { useState } from "react";
import { api } from "../../platform/api/client";
import { Pending, useMasterData } from "./Pending";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { itemTypes } from "../../../shared/mdmPages";
function Settings({ actor, t }) {
  const [revision, refresh] = useState(0),
    [message, show] = useState("");
  const { data, error, retry } = useMasterData(
    actor.userId,
    "mdm/label-settings",
    "",
    undefined,
    String(revision),
  );
  if (!data) return <Pending {...{ error, retry, t }} />;
  return (
    <details className="mdmHistory">
      <summary>
        {t("QR label")} · {data.width} × {data.height} {t("mm")}
      </summary>
      {data.editable && (
        <form
          className="mdmFields"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            try {
              await api("mdm/label-settings", {
                method: "PUT",
                body: {
                  version: data.version,
                  width: Number(f.get("width")),
                  height: Number(f.get("height")),
                },
              });
              refresh((n) => n + 1);
              show(t("Saved"));
            } catch (err) {
              show(err.message);
            }
          }}
        >
          <label>
            {t("Width (mm)")}
            <input
              type="number"
              name="width"
              required
              defaultValue={data.width}
              min="40"
              max="150"
            />
          </label>
          <label>
            {t("Height (mm)")}
            <input
              type="number"
              name="height"
              required
              defaultValue={data.height}
              min="20"
              max="100"
            />
          </label>
          <button>{t("Save")}</button>
          {message && <span role="status">{message}</span>}
        </form>
      )}
    </details>
  );
}
export function Tree({ actor, scope, open, t, revision, selected }) {
  const { data, error, retry } = useMasterData(
    actor.userId,
    "mdm/item-categories",
    scope,
    { withCounts: "true" },
    String(revision),
  );
  if (!data) return <Pending {...{ error, retry, t }} />;
  const groups = [...new Set(data.rows.map((r) => r.group))].sort();
  return (
    <div className="stack">
      <div className="panel categoryTree">
        {!groups.length && <p className="padBox">{t("No matching records")}</p>}
        {groups.map((group, i) => (
          <details
            key={group}
            className="mdmHistory"
            open={
              i === 0 ||
              data.rows.some((r) => r.id === selected && r.group === group)
            }
          >
            <summary className="groupTitle">
              {t(group)}
              {i === 0 && (
                <small className="taxNote">
                  {t("Confirm with tax adviser")}
                </small>
              )}
            </summary>
            {data.rows
              .filter((r) => r.group === group)
              .map((r) => (
                <WorkRow
                  key={r.id}
                  selected={r.id === selected}
                  onClick={() => open(r.id)}
                  row={{
                    title: (
                      <>
                        <span className="prefix">{r.code}</span> {r.name}
                      </>
                    ),
                    meta:
                      r.projectId + " · " + r.designation + " · " + r.steward,
                    status: "Done",
                    label: t("Approved"),
                    date: r.count.toLocaleString("en-IN") + " " + t("Items"),
                  }}
                />
              ))}
          </details>
        ))}
      </div>
      <div className="panel padBox stack">
        <p>{t("Use a unique prefix of 2 to 6 capital letters.")}</p>
        <p>
          {t(
            "A prefix can't change after the category has items, because their codes would stop matching.",
          )}
        </p>
        <Settings {...{ actor, t }} />
      </div>
    </div>
  );
}
export function CategoryFacts({ actor, row, t }) {
  const { data, error, retry } = useMasterData(
    actor.userId,
    "mdm/item-categories/" + encodeURIComponent(row.id) + "/history",
    row.projectId,
    undefined,
    String(row.version),
  );
  if (!data) return <Pending {...{ error, retry, t }} />;
  return (
    <>
      <div className="stack">
        <h2>
          {t("Last five codes")} · {data.count.toLocaleString("en-IN")}{" "}
          {t("Items")}
        </h2>
        <div className="mdmActions">
          {data.lastCodes.map((c) => (
            <span key={c} className="prefix">
              {c}
            </span>
          ))}
          {!data.count && t("No codes yet")}
        </div>
        {!!data.count && (
          <p>{t("Prefix locked because item codes have been issued.")}</p>
        )}
      </div>
      <details className="mdmHistory">
        <summary>{t("Category history")}</summary>
        {data.rows.map((r, i) => (
          <div className="padBox" key={i}>
            <strong>
              {r.who || r.userId} · {t(r.status)}
            </strong>
            <p>
              {new Date(r.at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              {t("IST")}
            </p>
            {r.changes.map((c) => (
              <p key={c.key}>
                {c.key} · {c.before && c.before + " → "}
                {c.after || "—"}
              </p>
            ))}
          </div>
        ))}
      </details>
      <p>
        {t("Allowed item types")} ·{" "}
        {(row.fields.allowedTypes?.split(",") || itemTypes).map(t).join(", ")}
      </p>
      <p>
        {t("GL mapping")} · {data.gl || t("Not assigned")}{" "}
        <small>{t("Finance sets this on Item Category Mapping.")}</small>
      </p>
    </>
  );
}
