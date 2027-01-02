import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { ServicePlans } from "./Plans";
import { MachineCost } from "./ServiceBills";
import { MachineAsset } from "./MachineAsset";
import { MachineVisits, StartVisit } from "./ServiceVisits";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { equipmentApi, savePaper } from "./api";
import { ApiState, FieldError } from "../../platform/workdesk/ApiState";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { discard, pendingFiles } from "../../platform/device/syncQueue";
const labels = {
  details: "Details",
  documents: "Papers",
  deployment: "Deployment",
  logs: "Shift logs",
  diesel: "Diesel",
  maintenance: "Service",
  cost: "Cost and rate",
  history: "History",
};
function Facts({ fields, t }) {
  return (
    <dl className="facts">
      {Object.entries(fields).map(([k, v]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v ?? t("Not recorded")}</dd>
        </div>
      ))}
    </dl>
  );
}
function PaperForm({ actor, machine, types, prior, t, close, refresh }) {
  const [attachments, pick] = useState([]),
    [type, selectType] = useState(prior?.type || types[0].id),
    [error, fail] = useState(null),
    [busy, wait] = useState(false);
  const { projectId, id } = machine;
  async function submit(e) {
    e.preventDefault();
    if (!attachments.length) return fail(Error("Choose a photo or PDF"));
    const body = {
      ...Object.fromEntries(new FormData(e.currentTarget)),
      projectId,
      priorId: prior?.id,
      type,
      ...(type === "PURCHASE_INVOICE" ? { validTo: "9999-12-31" } : {}),
      ...(prior?.id ? { type: prior.type } : {}),
    };
    wait(true);
    try {
      const outcome = await savePaper(
        actor,
        id,
        body,
        attachments[0],
        attachments.slice(1),
      );
      close();
      if (!outcome.queued) refresh();
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  const actions = (
    <>
      <button type="button" onClick={close}>
        {t("Cancel")}
      </button>
      <button disabled={busy} className="primary">
        {t("Submit")}
      </button>
    </>
  );
  return (
    <form className="panel padBox stack" onSubmit={submit}>
      <h2>{t("Add or renew")}</h2>
      <div className="plantFields fields">
        <DeskTabs>
          {types
            .filter((o) => !prior?.id || o.id === type)
            .map((o) => (
              <button
                type="button"
                key={o.id}
                aria-pressed={o.id === type}
                onClick={() => selectType(o.id)}
              >
                {t(o.label)}
              </button>
            ))}
        </DeskTabs>
        <label>
          {t("Document number")}
          <input
            required
            name="number"
            maxLength={200}
            defaultValue={prior?.number}
          />
        </label>
        <label>
          {t("Issuer")}
          <input
            required
            name="issuer"
            maxLength={200}
            defaultValue={prior?.issuer}
          />
        </label>
        <label>
          {t("Issued")}
          <input required type="date" name="issued" />
        </label>
        {type !== "PURCHASE_INVOICE" && (
          <label>
            {t("Valid to")}
            <input required type="date" name="validTo" />
            <FieldError error={error} name="validTo" t={t} />
          </label>
        )}
      </div>
      <div className="plantLinks">
        {[false, true].map((gallery) => (
          <PhotoPicker
            key={String(gallery)}
            gallery={gallery}
            language={actor.language}
            context={{ projectId, purpose: "OTHER" }}
            label={t(gallery ? "From gallery" : "Take photo")}
            receive={(f) => pick([...attachments, f])}
          />
        ))}
      </div>
      {attachments.map((f, i) => (
        <button
          type="button"
          key={i}
          onClick={() => pick(attachments.filter((_, j) => i !== j))}
        >
          {t("Remove")} · {f.file.name}
        </button>
      ))}
      {error && !error.fields?.validTo && (
        <p role="alert">{t(error.message)}</p>
      )}
      <div className="nonphone plantSave">{actions}</div>
      <PhoneActionBar>{actions}</PhoneActionBar>
    </form>
  );
}
function Papers({ actor, machine, t, data, refresh, adding }) {
  const [prior, edit] = useState(adding && data.canAdd ? {} : null),
    [pending, set] = useState([]);
  useEffect(() => {
    const load = () =>
      pendingFiles(actor)
        .then((items) => set(items.filter((i) => i.paper?.id === machine.id)))
        .catch(() => {});
    load();
    window.addEventListener("cls-file-queue", load);
    window.addEventListener("cls-files-synced", refresh);
    return () => {
      window.removeEventListener("cls-file-queue", load);
      window.removeEventListener("cls-files-synced", refresh);
    };
  }, [actor.userId, machine.id]);
  if (prior)
    return (
      <PaperForm
        {...{ actor, machine, t, prior, refresh }}
        types={data.types}
        close={() => edit(null)}
      />
    );
  return (
    <>
      {data.canAdd && (
        <nav className="plantLinks">
          <button className="primary" onClick={() => edit({})}>
            {t("Add or renew")}
          </button>
        </nav>
      )}
      <div className="panel padBox stack detail">
        {data.checklist.map((r) => (
          <div key={r.type} className="heading">
            <b>{t(r.label)}</b>
            <span className={r.action ? "error" : ""}>{t(r.status)}</span>
          </div>
        ))}
        <b>{t("Service and repair bills")}</b>
        {!data.bills.length && <small>{t("No matching records")}</small>}
        {[...data.bills, ...data.photos].map((f) => (
          <a key={f.id} href={f.downloadUrl} download>
            {f.name}
          </a>
        ))}
      </div>
      {pending.map((item) => (
        <div className="panel padBox" role="status" key={item.key}>
          {item.paper.body.number} ·{" "}
          {t(item.blocked ? "Check queued entry" : "Queued for sync")}{" "}
          <button onClick={() => discard(item)}>{t("Discard")}</button>
        </div>
      ))}
      {!data.rows.length && <p>{t("No matching records")}</p>}
      {data.rows.map((r) => (
        <article key={r.id} className="panel padBox stack detail">
          <div className="heading">
            <h2>{t(r.title)}</h2>
            <strong>{t(r.state)}</strong>
          </div>
          <Facts
            t={t}
            fields={{
              "Document number": r.number,
              Issuer: r.issuer,
              Issued: r.issued,
              "Valid to": r.validTo,
            }}
          />
          <div className="plantLinks">
            <a href={r.download} download>
              {t("Download file")}
            </a>
            {r.pages.map((f) => (
              <a key={f.id} href={f.downloadUrl} download>
                {f.name}
              </a>
            ))}
            {r.current && data.canAdd && (
              <button onClick={() => edit(r)}>{t("Renew")}</button>
            )}
          </div>
          {["SUBMITTED", "RETURNED"].includes(r.state) && (
            <ApprovalProtocol
              docType="PLANT_PAPER"
              docId={r.id}
              language={actor.language}
              onChange={refresh}
            />
          )}
        </article>
      ))}
    </>
  );
}
function Panel({
  actor,
  scope,
  machine,
  tab,
  t,
  refresh,
  attempt,
  go,
  adding,
}) {
  const query = { equipmentId: machine.id };
  const path = equipmentApi(machine.id, tab);
  const { data, error } = useServerData(
    tab !== "details" && actor.userId,
    path,
    scope,
    query,
    attempt,
  );
  const issues = useServerData(
    tab === "diesel" && actor.userId,
    equipmentApi(machine.id, "issues"),
    scope,
    query,
    attempt,
  );
  if (tab === "details")
    return (
      <div className="equipmentFacts">
        {machine.tabs.includes("maintenance") && (
          <ServicePlans {...{ actor, machine, t, go }} />
        )}
        <MachineAsset {...{ actor, machine, go }} />
        {Object.entries(machine.groups).map(([name, fields]) => (
          <article className="panel padBox detail" key={name}>
            <h2>{t(name)}</h2>
            <Facts t={t} fields={fields} />
          </article>
        ))}
      </div>
    );
  if (error || issues.error)
    return (
      <>
        <ApiState error={error || issues.error} t={t} />
        <button onClick={refresh}>{t("Try again")}</button>
      </>
    );
  if (!data || (tab === "diesel" && !issues.data)) return <Loading t={t} />;
  if (tab === "documents")
    return (
      <Papers
        key={String(adding)}
        {...{ actor, machine, t, data, refresh, adding }}
      />
    );
  if (tab === "maintenance")
    return (
      <>
        <ServicePlans {...{ actor, machine, t, go }} />
        <MachineCost {...{ actor, go }} machine={machine} />
        <MachineVisits {...{ actor, go }} machine={machine} />
        {data.rows.map((r, i) => (
          <article key={i} className="panel padBox">
            {r.title} · {t(r.state)}
          </article>
        ))}
      </>
    );
  const rows = [...data.rows, ...(issues.data?.rows || [])];
  if (!rows.length) return <p>{t("No matching records")}</p>;
  return (
    <div className="equipmentFacts">
      {rows.map((r, i) => (
        <article className="panel padBox stack detail" key={i}>
          <div className="heading">
            <h2>{r.title}</h2>
            <strong>{t(r.state)}</strong>
          </div>
          <p>{r.meta}</p>
          {r.facts && <Facts fields={r.facts} t={t} />}
        </article>
      ))}
    </div>
  );
}
function Loading({ t }) {
  return (
    <div className="setupLoading" role="status" aria-label={t("Loading")}>
      <div className="panel" />
    </div>
  );
}
export default function Equipment360({ actor, route, go, t, machine: asset }) {
  const [attempt, retry] = useState(0),
    refresh = () => retry((n) => n + 1);
  const base = equipmentApi(asset.id),
    scope = asset.projectId;
  const { data: machine, error } = useServerData(
    actor.userId,
    base,
    scope,
    undefined,
    String(attempt),
  );
  const tag = useServerData(
    actor.userId,
    base + "/tag",
    scope,
    undefined,
    String(attempt),
  );
  const adding = route.tab === "paper";
  const tab =
    adding && machine?.tabs.includes("documents")
      ? "documents"
      : machine?.tabs.includes(route.tab)
        ? route.tab
        : "details";
  const select = (k) => go(route.path, "All", asset.id, scope, { tab: k });
  useEffect(() => {
    document
      .querySelector(".equipmentTabs [aria-pressed=true]")
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [tab, machine?.id]);
  return (
    <section className="plantRegister plantOps stack">
      <PageHeader
        t={t}
        title={t("Equipment 360")}
        parent={t("Machine Master")}
        back={() => go(route.path, "All", "", scope)}
        primary={
          machine &&
          StartVisit({ actor, go, project: scope, machine: asset.id })
        }
      />
      {error || tag.error ? (
        <>
          <ApiState error={error || tag.error} t={t} />
          <button onClick={refresh}>{t("Try again")}</button>
        </>
      ) : !machine || !tag.data ? (
        <Loading t={t} />
      ) : (
        <>
          <header className="heading panel padBox">
            <div>
              <h2>
                <MachineBadge machine={machine} size={52} />
                {machine.code} · {machine.title}
              </h2>
              <small>
                {scope} · {t(machine.state)}
              </small>
            </div>
            <QRCodeSVG
              title={t("Machine QR")}
              value={tag.data.code}
              size={76}
              marginSize={3}
            />
          </header>
          <DeskTabs navigation className="equipmentTabs">
            {machine.tabs.map((k) => (
              <button
                key={k}
                aria-pressed={tab === k}
                onClick={() => select(k)}
              >
                {t(labels[k])}
              </button>
            ))}
          </DeskTabs>
          {machine.alerts.map((r) => (
            <div role="alert" key={r.id} className="plantWarning">
              {t(r.state)} · {r.reference}, {t("renew before it goes to site")}.{" "}
              {machine.tabs.includes("documents") && tab !== "documents" && (
                <button onClick={() => select("documents")}>
                  {t("Add or renew")}
                </button>
              )}
            </div>
          ))}
          <Panel
            {...{ actor, scope, machine, tab, t, refresh, go, adding }}
            attempt={String(attempt)}
          />
        </>
      )}
    </section>
  );
}
