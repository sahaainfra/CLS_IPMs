import { useState } from "react";
import { homePath, storeKinds, storesPath } from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { Shell, useSend } from "../proc/parts";
import { Fields, Sheet } from "./Receipt";
import { storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const wordOf = (r) => (r.state === "CLOSED" ? "Closed" : "Active"),
  toneOf = (r) => (r.state === "CLOSED" ? "Late" : "Done");
// The stores of a project and their bins. The Storekeeper sets them up here,
// everybody else reads them.
export default function Stores({ actor, route, go, scope }) {
  const t = storesText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    { data, error } = useServerData(
      true,
      "inv/stores",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    );
  const title = t("Stores and bins"),
    back = () => go(homePath, "All", "", scope),
    show = (id = "", q = "") =>
      go(storesPath, "All", id, scope, q ? { q } : {});
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const several = data.projects.length > 1 && (!scope || scope === "all"),
    name = (code) => data.projects.find((p) => p.code === code)?.name ?? code,
    chosen = route.id && data.rows.find((r) => r.id === route.id),
    adding = route.q === "new" && data.editable.length > 0;
  const add = data.editable.length > 0 && (
    <button className="primary" onClick={() => show("", "new")}>
      {t("Add a store")}
    </button>
  );
  const done = () => {
    show();
    refresh((n) => n + 1);
  };
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={add}
        phoneAction
      />
      {data.rows.length ? (
        <TreeTable
          columns={["Store", "Code", "Kind", "Storekeeper", "Bins", "Status"]
            .concat(several ? "Project" : [])
            .map(t)}
          selected=""
          select={(id) => show(id)}
          groups={[
            {
              id: "stores",
              label: "",
              flat: true,
              items: data.rows.map((r) => ({
                id: r.id,
                title: r.name,
                detail: [
                  r.code,
                  t(r.kindLabel),
                  r.storekeeper,
                  r.bins.length > 0 &&
                    t("Bins") + " " + r.bins.map((b) => b.code).join(", "),
                  several && name(r.project),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: t(wordOf(r)),
                tone: toneOf(r),
                cells: [
                  r.code,
                  t(r.kindLabel),
                  r.storekeeper ?? "—",
                  r.bins.map((b) => b.code).join(", ") || "—",
                  <span key="status" className={"status " + toneOf(r)}>
                    {t(wordOf(r))}
                  </span>,
                  ...(several ? [name(r.project)] : []),
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">
          {t("No store in this project yet")}
          {!add && (
            <>
              <br />
              <small>
                {t("Who can add one")}:{" "}
                {data.setUpBy.join(", ") || t("the Storekeeper of the project")}
              </small>
            </>
          )}
        </p>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {adding && (
        <Sheet label={t("Add a store")} close={() => show()} t={t}>
          <StoreForm {...{ data, name, done, t }} />
        </Sheet>
      )}
      {chosen && (
        <Sheet key={chosen.id} label={chosen.name} close={() => show()} t={t}>
          <Store
            {...{ data, name, done, t }}
            row={chosen}
            again={() => refresh((n) => n + 1)}
          />
        </Sheet>
      )}
    </div>
  );
}
function Store({ row, data, name, done, again, t }) {
  const may = data.editable.some((x) => x.project === row.project),
    { busy, send, error } = useSend("inv/stores/" + row.id, t),
    closed = row.state === "CLOSED";
  if (!may)
    return (
      <div className="sheetContents procEnd">
        <dl className="finDimensions">
          {[
            ["Code", row.code],
            ["Kind", t(row.kindLabel)],
            ["Storekeeper", row.storekeeper ?? "—"],
            ["Status", t(wordOf(row))],
          ].map(([label, v]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <Bins {...{ row, again, t }} may={false} />
      </div>
    );
  return (
    <>
      <StoreForm key={row.version} {...{ data, name, row, done, t }} />
      <div className="sheetContents procEnd">
        <Bins {...{ row, again, t }} may={!closed} />
        {error}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            send(
              "",
              "PATCH",
              { version: row.version, state: closed ? "ACTIVE" : "CLOSED" },
              done,
            )
          }
        >
          {t(closed ? "Open the store again" : "Close the store")}
        </button>
      </div>
    </>
  );
}
function StoreForm({ row = null, data, name, done, t }) {
  const [project, choose] = useState(row?.project ?? data.editable[0].project),
    [kind, set] = useState(row?.kind ?? "MAIN"),
    { busy, send, error } = useSend("inv/stores", t),
    place = data.editable.find((x) => x.project === project),
    fixed = !!row?.used,
    keepers =
      row?.storekeeperId &&
      !place.keepers.some((p) => p.id === row.storekeeperId)
        ? [{ id: row.storekeeperId, name: row.storekeeper }, ...place.keepers]
        : place.keepers;
  return (
    <Fields
      label="Save"
      {...{ busy, error, t }}
      submit={(f) =>
        send(
          row ? "/" + row.id : "",
          row ? "PATCH" : "POST",
          {
            ...f,
            ...(row ? { version: row.version } : { projectId: project }),
            ...(!fixed && { tankId: f.tankId || null }),
            storekeeperId: f.storekeeperId || null,
          },
          done,
        )
      }
    >
      {!row && data.editable.length > 1 && (
        <label>
          {t("Project")}
          <select value={project} onChange={(e) => choose(e.target.value)}>
            {data.editable.map((x) => (
              <option key={x.project} value={x.project}>
                {name(x.project)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("Name")}
        <input name="name" required maxLength={80} defaultValue={row?.name} />
      </label>
      <label>
        {t("Code")}
        <input
          name="code"
          required
          maxLength={20}
          disabled={fixed}
          defaultValue={row?.code}
        />
      </label>
      <label>
        {t("Kind")}
        <select
          name="kind"
          value={kind}
          disabled={fixed}
          onChange={(e) => set(e.target.value)}
        >
          {Object.entries(storeKinds).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {kind === "FUEL" && (
        <label>
          {t("Tank of the project")}
          <select
            name="tankId"
            required
            disabled={fixed}
            defaultValue={row?.tank ?? ""}
          >
            <option value="">{t("Choose")}</option>
            {place.tanks.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {fixed && (
        <small>{t("In use: the code, the kind and the tank stay")}</small>
      )}
      <label>
        {t("Storekeeper")}
        <select name="storekeeperId" defaultValue={row?.storekeeperId ?? ""}>
          <option value="">{t("Not chosen")}</option>
          {keepers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
    </Fields>
  );
}
// Adding, renaming and removing a bin leaves the sheet open.
function Bins({ row, may, again, t }) {
  const [editing, edit] = useState(""),
    { busy, send, error } = useSend("inv/", t);
  const saved = () => {
    edit("");
    again();
  };
  return (
    <section className="storesBins">
      <h3>{t("Bins")}</h3>
      {row.bins.length > 0 ? (
        <ul className="procCards">
          {row.bins.map((b) => (
            <li key={b.id}>
              {editing === b.id ? (
                <form
                  className="procEnd"
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(
                      "bins/" + b.id,
                      "PATCH",
                      {
                        version: b.version,
                        name: new FormData(e.currentTarget).get("name"),
                      },
                      saved,
                    );
                  }}
                >
                  <label>
                    {t("Name")} · {b.code}
                    <input
                      name="name"
                      required
                      maxLength={80}
                      defaultValue={b.name}
                    />
                  </label>
                  <div className="finButtons">
                    <button type="button" onClick={() => edit("")}>
                      {t("Cancel")}
                    </button>
                    <button className="primary" disabled={busy}>
                      {t("Save")}
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <span>
                    <b>{b.code}</b>
                    <small>{b.name}</small>
                  </span>
                  {may && (
                    <span className="finButtons">
                      <button
                        type="button"
                        aria-label={t("Rename") + " " + b.code}
                        onClick={() => edit(b.id)}
                      >
                        {t("Rename")}
                      </button>
                      <button
                        type="button"
                        aria-label={t("Remove") + " " + b.code}
                        disabled={busy}
                        onClick={() =>
                          send(
                            "bins/" + b.id,
                            "PATCH",
                            { version: b.version, remove: true },
                            saved,
                          )
                        }
                      >
                        {t("Remove")}
                      </button>
                    </span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("No bin yet")}</p>
      )}
      {may && (
        <form
          key={row.bins.length}
          className="storesAddBin"
          onSubmit={(e) => {
            e.preventDefault();
            send(
              "stores/" + row.id + "/bins",
              "POST",
              Object.fromEntries(new FormData(e.currentTarget)),
              saved,
            );
          }}
        >
          <label>
            {t("Bin code")}
            <input name="code" required maxLength={20} />
          </label>
          <label>
            {t("Name of the bin")}
            <input name="name" required maxLength={80} />
          </label>
          <button disabled={busy}>{t("Add a bin")}</button>
        </form>
      )}
      {error}
    </section>
  );
}
