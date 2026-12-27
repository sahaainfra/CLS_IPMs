import { DeskTabs } from "../../platform/workdesk/DeskParts";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { Plus } from "lucide-react";
import { useState } from "react";
import { machineTypes } from "../../../shared/machineTypes";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import {
  enqueue,
  ownerKey,
  syncItem,
  discard,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import Equipment360 from "./Equipment360";
import { PlanList } from "./Plans";

export function Master({ props, t, asset, pending, create }) {
  const { scope, actor, go, hasPath, route } = props;
  const phone = usePhone();
  const [filter, set] = useState("All"),
    [type, pick] = useState(""),
    [q, search] = useState("");
  const [attempt, retry] = useState(0);
  const { data, error } = useServerData(
    actor.userId,
    "plant/equipment",
    scope,
    undefined,
    String(attempt),
  );
  const access = hasPath("/plant/equipment/new");
  const list = () => go("/plant/equipment", "All", "", scope);
  if (error)
    return (
      <section className="plantRegister stack">
        <PageHeader
          title={t(create ? "New machine" : "Machine Master")}
          t={t}
          parent={t("Machinery")}
          back={() => go("/plant/home", "All", "", scope)}
        />
        <ApiState error={error} t={t} />
        <button onClick={() => retry(attempt + 1)}>{t("Try again")}</button>
      </section>
    );
  if (!data)
    return (
      <div className="plantRegister setupLoading" role="status">
        <div className="panel" />
      </div>
    );
  const { rows } = data;
  const subset = rows.filter(
    (m) =>
      (!type || m.machineType === type) &&
      (filter === "All" ||
        (filter === "Papers due"
          ? m.papersDue
          : m.hired === (filter === "Hired"))) &&
      [m.title, m.className, m.code, m.project, m.tag]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  if (create)
    return (
      <section className="plantRegister plantOps stack">
        <PageHeader
          t={t}
          title={t("New machine")}
          parent={t("Machine Master")}
          back={list}
        />
        <NewMachine {...{ actor, t, data, list }} />
      </section>
    );
  const newMachine = access && (
    <button
      className="primary"
      aria-label={t("New machine")}
      onClick={() => go("/plant/equipment/new", "All", "", scope)}
    >
      {phone ? <Plus size={18} /> : t("New machine")}
    </button>
  );
  const open = (m) => go("/plant/equipment", "All", m.id, m.projectId);
  return (
    <div className={asset ? "machineSplit" : ""}>
      <section className="plantRegister plantOps stack masterList">
        {asset ? (
          <div className="heading">
            <h2>{t("Machine Master")}</h2>
            {newMachine}
          </div>
        ) : (
          <PageHeader
            t={t}
            back={() => go("/plant/home")}
            title={t("Machine Master")}
            parent={t("Machinery")}
            icon={phone ? newMachine : null}
            primary={phone ? null : newMachine}
          />
        )}
        <Toolbar
          t={t}
          search={
            <input
              type="search"
              aria-label={t("Search machines")}
              placeholder={t("Search machines")}
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          }
          active={filter !== "All" || !!type}
          filterSheet
          filters={
            <>
              <DeskTabs>
                {["All", "Own", "Hired", "Papers due"].map((k) => (
                  <button
                    key={k}
                    aria-pressed={filter === k}
                    onClick={() => {
                      set(k);
                      if (k === "All") pick("");
                    }}
                  >
                    {t(k)}
                  </button>
                ))}
              </DeskTabs>

              <div className="typeStrip">
                {Object.entries(machineTypes).map(([machineType, name]) => (
                  <button
                    key={machineType}
                    title={t(name)}
                    aria-pressed={type === machineType}
                    onClick={() =>
                      pick(type === machineType ? "" : machineType)
                    }
                  >
                    <MachineBadge size={20} machine={{ machineType }} />
                    <span>
                      <b>
                        {machineType} ·{" "}
                        {
                          rows.filter((r) => r.machineType === machineType)
                            .length
                        }
                      </b>
                      <span className="typeName"> {t(name)}</span>
                    </span>
                  </button>
                ))}
              </div>
              {access && <ImportList {...{ data, t }} />}
            </>
          }
        />{" "}
        <div className="plantRows panel worklist">
          {!subset.length && (
            <p className="padBox">{t("No matching records")}</p>
          )}
          {subset.map((m) => (
            <WorkRow
              key={m.id}
              selected={route.id === m.id}
              row={{
                title: (
                  <>
                    <MachineBadge machine={m} />
                    {m.code} · {m.tag}
                  </>
                ),
                meta: (
                  <>
                    {m.className || m.name} · {t(m.hired ? "Hired" : "Own")} ·{" "}
                    {m.project}
                  </>
                ),
                label: t(m.paperWord),
                status: m.papersDue ? "Late" : "Done",
                date: (
                  <span className={m.overdue ? "error" : ""}>
                    {t("Next service")} · {t(m.service || "No plan")}
                  </span>
                ),
              }}
              onClick={() => open(m)}
            />
          ))}
        </div>
        {pending.length > 0 && (
          <>
            <h2>{t("In review")}</h2>
            {pending.map((r) => (
              <WorkRow
                key={r.id}
                row={{
                  title: r.title,
                  meta: r.meta,
                  label: t(r.state),
                  status: "Waiting",
                  date: r.day,
                }}
                onClick={() => open(r)}
              />
            ))}
          </>
        )}
      </section>
      {asset && <Equipment360 {...props} t={t} machine={asset} />}
    </div>
  );
}
function ImportList({ data, t }) {
  const [report, show] = useState(""),
    [busy, wait] = useState(false);
  async function load(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget).get("csv");
    wait(true);
    const results = [];
    try {
      if (!(f instanceof File)) throw Error("Choose a CSV file");
      const rows = (await f.text()).trim().split(/\r?\n/);
      if (
        rows.shift()?.trim() !== "project,classCode,fleetNo,ownership,owner" ||
        !rows.length ||
        rows.length > 100
      )
        throw Error("Check the CSV heading and limit of 100 rows");
      for (const row of rows) {
        const [projectId, code, fleetNo, ownership, owner, ...rest] = row
          .split(",")
          .map((x) => x.trim());
        try {
          const item = data.classes.find(
            (i) => i.projectId === projectId && i.code === code,
          );
          if (!item || rest.length || !fleetNo || !ownership)
            throw Error("Check row");
          const r = await api("plant/equipment", {
            method: "POST",
            body: { classId: item.id, projectId, fleetNo, ownership, owner },
          });
          results.push(fleetNo + " · " + r.assetCode + " · " + t(r.state));
        } catch (err) {
          results.push(row + " · " + t(err.message));
        }
      }
      show(results.join("\n"));
    } catch (err) {
      show(t(err.message));
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>{t("Import list")}</summary>
      <form onSubmit={load} className="stack panel padBox">
        <label>
          {t("CSV · project,classCode,fleetNo,ownership,owner")}
          <input name="csv" type="file" accept=".csv" required />
        </label>
        <small>{t("LVR-A,ITM-03501,TC-9,Owned,CLS Infra")}</small>
        <button disabled={busy}>{t("Submit for approval")}</button>
        <output style={{ whiteSpace: "pre-wrap" }}>{report}</output>
      </form>
    </details>
  );
}
function NewMachine({ actor, t, data, list }) {
  const [classId, pick] = useState(""),
    [ownership, own] = useState("Owned"),
    [photo, setPhoto] = useState(null),
    [papers, set] = useState({}),
    [error, fail] = useState(""),
    [saved, done] = useState(null),
    [busy, wait] = useState(false);
  const item = data.classes.find((r) => r.id === classId),
    projectId = item?.projectId,
    type = item?.machineType;
  const series = "equipment:" + type;
  const preview = useServerData(
    item && actor.userId,
    "core/numbering/preview",
    projectId,
    { series },
  );
  const rules = data.rules.filter(
    (r) =>
      r.machineType === type &&
      !(r.type === "PURCHASE_INVOICE" && ownership === "Hired") &&
      !(r.type === "HIRE_AGREEMENT" && ownership === "Owned"),
  );
  const inherited = data.plans.filter(
    (p, i, arr) =>
      p.classId === classId && arr.findIndex((x) => x.id === p.id) === i,
  );
  async function save(e) {
    e.preventDefault();
    fail("");
    wait(true);
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const selected = rules.filter((r) => Object.hasOwn(papers, r.type));
    try {
      if (selected.some((r) => !papers[r.type]))
        throw Error("Choose a photo or PDF");
      const docs = selected.map(({ type }) => ({
        type,
        number: fields[type + "Number"],
        issuer: fields[type + "Issuer"],
        issued: fields[type + "From"],
        validTo: fields[type + "To"] || "9999-12-31",
        attachment: papers[type],
      }));
      const request = {
        owner: ownerKey(actor),
        key: crypto.randomUUID(),
        master: {
          body: {
            ...fields,
            projectId,
            classId,
            road: fields.road === "on",
            lifting: fields.lifting === "on",
            assetCode: preview.data.next,
          },
          series,
          docs,
          photo,
        },
      };
      await enqueue(request);
      try {
        const r = await syncItem(request, sendFile);
        done(
          r.queued
            ? t("Queued for sync")
            : r.result.assetCode + " · " + t("Submitted for approval"),
        );
      } catch (err) {
        await discard(request);
        throw err;
      }
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  const field = (name, label, kind = "text", required = false) => (
    <label key={name}>
      {t(label)}
      <input
        name={name}
        type={kind}
        required={required}
        step={kind === "number" ? "0.001" : undefined}
        min={kind === "number" ? 0 : undefined}
        maxLength={200}
      />
    </label>
  );
  const capture = (receive) =>
    [false, true].map((gallery) => (
      <PhotoPicker
        key={String(gallery)}
        receive={receive}
        context={{ projectId, purpose: "OTHER" }}
        gallery={gallery}
        language={actor.language}
        label={t(gallery ? "From gallery" : "Take photo")}
      />
    ));
  if (saved)
    return (
      <div className="stack panel padBox">
        <strong role="status">{saved}</strong>
        <PlanList rows={inherited} t={t} />
        <button onClick={list}>{t("Machine Master")}</button>
      </div>
    );
  return (
    <form onSubmit={save} className="stack masterForm">
      <div className="panel padBox stack">
        <h2>1 · {t("What is it")}</h2>
        <label>
          {t("Equipment class")}
          <select
            required
            name="classId"
            value={classId}
            onChange={(e) => {
              pick(e.target.value);
              setPhoto(null);
              set({});
            }}
          >
            <option value="">{t("Choose")}</option>
            {data.projects.map((p) => (
              <optgroup label={p.name} key={p.code}>
                {data.classes
                  .filter((c) => c.projectId === p.code)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        {item && (
          <div className="codeCard">
            <MachineBadge machine={item} />
            <small>{item.code}</small>
            <b>
              {t("Code will be")} {preview.data?.next || type + "-•••••"}
            </b>
            <small>{t("The code is checked when you save")}</small>
          </div>
        )}
        {preview.error && <p role="alert">{t(preview.error.message)}</p>}
      </div>
      {item && (
        <div key={classId} className="stack">
          <div className="panel padBox stack">
            <h2>2 · {t("Details")}</h2>
            <div className="plantFields fields">
              {field("fleetNo", "Fleet number", "text", true)}
              {[
                "Make",
                "Model",
                "Year",
                "Serial",
                "Chassis",
                "Engine",
                "Registration",
                "Capacity",
              ].map((k) => field(k.toLowerCase(), k))}
              <label>
                {t("Ownership")}
                <select
                  name="ownership"
                  value={ownership}
                  onChange={(e) => own(e.target.value)}
                >
                  <option value="Owned">{t("Own")}</option>
                  <option value="Hired">{t("Hired")}</option>
                </select>
              </label>
              {field("owner", "Owner", "text", ownership === "Hired")}
              <label>
                {t("Meter")}
                <select name="meter">
                  <option value="HOUR">{t("Hours")}</option>
                  <option value="KM">{t("km")}</option>
                </select>
              </label>
              {field("opening", "Opening meter", "number")}
              {field("limit", "Diesel limit", "number")}
              <label className="masterCheck">
                <input
                  type="checkbox"
                  name="road"
                  defaultChecked={
                    !!rules.find((x) => x.type === "RC")?.required
                  }
                />
                {t("Road vehicle")}
              </label>
              <label className="masterCheck">
                <input
                  type="checkbox"
                  name="lifting"
                  defaultChecked={
                    !!rules.find((x) => x.type === "LOAD_TEST")?.required
                  }
                />
                {t("Lifting machine")}
              </label>
            </div>
          </div>
          <div className="panel padBox stack">
            <h2>3 · {t("Papers")}</h2>
            {rules.map(({ type: k, label, required }) => (
              <div key={k} className="stack">
                <div className="heading">
                  <b>
                    {t(label)}
                    {!required ? " · " + t("If applicable") : ""}
                  </b>
                  <DeskTabs>
                    <button
                      type="button"
                      aria-pressed={Object.hasOwn(papers, k)}
                      onClick={() => set({ ...papers, [k]: papers[k] || null })}
                    >
                      {t("Add now")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!Object.hasOwn(papers, k)}
                      onClick={() => {
                        const copy = { ...papers };
                        delete copy[k];
                        set(copy);
                      }}
                    >
                      {t("Later")}
                    </button>
                  </DeskTabs>
                </div>
                {Object.hasOwn(papers, k) && (
                  <div className="plantFields fields">
                    {capture((f) => set({ ...papers, [k]: f }))}
                    <small>{papers[k]?.file.name}</small>
                    {field(k + "Number", "Document number", "text", true)}
                    {field(k + "Issuer", "Issuer", "text", true)}
                    {field(k + "From", "Issued", "date", true)}
                    {k !== "PURCHASE_INVOICE" &&
                      field(k + "To", "Valid to", "date", true)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="panel padBox stack">
            <h2>4 · {t("Photo and save")}</h2>
            <div className="plantLinks">{capture(setPhoto)}</div>
            <small>{photo?.file.name}</small>
            <strong>{t("Use the plans of its class")}</strong>
            <PlanList rows={inherited} t={t} />
            {error && <p role="alert">{t(error)}</p>}
            <button disabled={busy || !preview.data} className="primary">
              {t("Save")}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
