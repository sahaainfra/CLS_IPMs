// The method statements of a project: the list with the state of each, one statement with
// its parts and checklists, and the steps of its approval, ours and the client's.
import { useEffect, useState } from "react";
import { BookOpenCheck, ListChecks, ScrollText, ShieldCheck } from "lucide-react";
import { methodLists, methodParts, methodsPath, methodType } from "../../../shared/qaContract";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts } from "../site/deskParts";
import { MethodSafety, SafetyFields, safetyBody } from "./methodSafety";
import { ContractTabs, DecisionForm, isoOf, Levels, localNow, ProjectPick, Wait } from "./contractParts";
import { QaProtocol } from "./QaProtocol";
import { EntryForm, FilePick, Paper, uploadAll } from "./testParts";
import { qaText } from "./words";
const State = ({ m, t }) => (
  <span className="siteState" data-tone={m.state === "APPROVED" ? "good" : m.sentBack && m.state === "DRAFT" ? "bad" : undefined}>
    {t(m.sentBack && m.state === "DRAFT" ? "Sent back" : m.stateWord)}
  </span>
);
// The parts of a statement; the portal of the client shows them too.
export const MethodBody = ({ body, t }) => (
  <>
    <Facts rows={Object.entries(methodParts).map(([k, label]) => [t(label), body[k]])} />
    {Object.entries(methodLists).map(
      ([k, label]) =>
        body.lists[k].length > 0 && (
          <div key={k} className="contractList">
            <h3 className="qaHeading">{t(label)}</h3>
            {body.lists[k].map((c) => (
              <details key={c.reference} className="qaLine">
                <summary>
                  {c.reference} · {t(c.title)} <small>{c.lines.length}</small>
                </summary>
                <ul>
                  {c.lines.map((l) => (
                    <li key={l}>{t(l)}</li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        ),
    )}
  </>
);
function MethodForm({ projects, project, old = null, revises = false, ...props }) {
  const { t } = props,
    [code, pick] = useState(old?.projectId ?? (projects.some((p) => p.code === project) ? project : projects[0].code)),
    own = projects.find((p) => p.code === code),
    [hira, name] = useState((old?.safety?.hira ?? []).map((h) => own.safety?.hira.find((x) => x.reference === h.reference)?.id).filter(Boolean)),
    chosen = (k) => (old?.body.lists[k] ?? []).map((c) => c.reference);
  return (
    <EntryForm
      {...props}
      wide
      title={t(old ? (revises ? "New revision" : "Change the draft") : "New method statement")}
      press="Save the draft"
      save={(v, send) => {
        const body = {
          projectId: code,
          title: v.title,
          itpReference: v.itpReference,
          body: {
            ...Object.fromEntries(Object.keys(methodParts).map((k) => [k, v[k] || null])),
            lists: Object.fromEntries(Object.keys(methodLists).map((k) => [k, own.checklists.map((c) => c.reference).filter((r) => v[k + "|" + r])])),
          },
          ...(own.safety && { safety: safetyBody(v, hira) }),
        };
        return old && !revises
          ? send("qa/method-statements/" + old.id, { ...body, version: old.version, wbsCode: old.wbsCode }, { method: "PUT" })
          : send("qa/method-statements", { ...body, ...(revises && { revisionOfId: old.id, wbsCode: old.wbsCode }) });
      }}
    >
      {!old && projects.length > 1 && <ProjectPick {...{ projects, t }} value={code} change={pick} />}
      <label>
        {t("Activity")}
        <input name="title" required maxLength={120} defaultValue={old?.title ?? ""} />
      </label>
      <label>
        {t("Inspection and test plan")}
        <select name="itpReference" required key={code} defaultValue={old?.itpReference ?? ""}>
          <option value="">{t("Choose")}</option>
          {own.itps.map((x) => (
            <option key={x.reference} value={x.reference}>
              {x.reference} · {x.title}
            </option>
          ))}
        </select>
      </label>
      {Object.entries(methodParts).map(([k, label]) => (
        <label key={k}>
          {t(label)}
          <textarea name={k} rows={k === "steps" ? 5 : 2} maxLength={5000} defaultValue={old?.body[k] ?? ""} />
        </label>
      ))}
      {own.safety && <SafetyFields key={"safety" + code} form={own.safety} asked={own.safetyAsked} old={old?.safety} picked={hira} pick={name} t={t} />}
      {Object.entries(methodLists).map(([k, label]) => (
        <fieldset key={k + code} className="contractPick">
          <legend>{t(label)}</legend>
          {own.checklists.map((c) => (
            <label key={c.reference} className="qaCheck">
              <input type="checkbox" name={k + "|" + c.reference} value="1" defaultChecked={chosen(k).includes(c.reference)} />
              {c.reference} · {t(c.title)}
            </label>
          ))}
        </fieldset>
      ))}
    </EntryForm>
  );
}
function ClientForm({ m, ...props }) {
  const { t, actor } = props,
    [files, setFiles] = useState([]),
    [ok, say] = useState("yes");
  return (
    <EntryForm
      {...props}
      title={t("Answer of the client on paper")}
      save={async (v, send) => {
        if (!files.length) throw Error("Add the signed page");
        const [fileId] = await uploadAll(actor, files);
        return send(`qa/method-statements/${m.id}/client`, {
          version: m.version,
          ok: ok === "yes",
          person: v.person,
          level: v.level,
          at: isoOf(v.at),
          note: v.note || undefined,
          fileId,
        });
      }}
    >
      <p>
        <b>{m.reference}</b> · {m.title}
      </p>
      <label>
        {t("Answer")}
        <select value={ok} onChange={(e) => say(e.target.value)}>
          <option value="yes">{t("Approved")}</option>
          <option value="no">{t("Sent back")}</option>
        </select>
      </label>
      <label>
        {t("Name")}
        <input name="person" required maxLength={100} />
      </label>
      <Levels t={t} />
      <label>
        {t("Date and time")}
        <input name="at" type="datetime-local" required max={localNow()} defaultValue={localNow()} />
      </label>
      <label>
        {t(ok === "yes" ? "Remark" : "What has to change")}
        <textarea name="note" rows={2} required={ok === "no"} minLength={ok === "no" ? 10 : undefined} maxLength={500} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={m.projectId} change={setFiles} label="Scan of the signed page" many={false} />
    </EntryForm>
  );
}
function Statement({ m, actor, phone, act, t }) {
  const buttons = [
    ["Approve", m.canDecide, { decide: m, ok: true }],
    ["Send back", m.canDecide, { decide: m, ok: false }],
    ["Send for approval", m.canEdit, { send: m }],
    ["Change the draft", m.canEdit, { edit: m }],
    ["Answer of the client on paper", m.canRecordClient, { client: m }],
    ["New revision", m.canRevise, { revise: m }],
  ]
    .filter(([, on]) => on)
    .map(([label, , next], i) => (
      <button key={label} type="button" className={i ? undefined : "primary"} onClick={() => act(next)}>
        {t(label)}
      </button>
    ));
  return (
    <>
      <div className="siteList siteScroll" data-method={m.reference + "-" + m.revision}>
        <section className="siteCard">
          <DeskSection title={`${m.reference} Rev ${m.revision}`} icon={ScrollText} summary={m.projectId}>
            <div className="siteHead">
              <h3>{m.title}</h3>
              <State m={m} t={t} />
            </div>
            <Facts
              rows={[
                [t("Inspection and test plan"), m.itpReference],
                [t("WBS code"), m.wbsCode],
                [t("Written by"), m.by],
                [t("With"), m.waitingWith.join(", ")],
                [t("Approved by"), m.approvedBy && `${m.approvedBy} · ${fullDate(m.approvedAt.slice(0, 10))}`],
                [
                  t("Client"),
                  m.client &&
                    [m.client.person, m.client.level && t(m.client.level), t(m.client.approved ? "Approved" : "Sent back"), fullDate(m.client.at.slice(0, 10)), m.client.note]
                      .filter(Boolean)
                      .join(" · "),
                ],
              ]}
            />
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
            {m.sentBack && m.state === "DRAFT" && (
              <p className="siteWarn" role="note">
                <b>{t("Sent back")}</b> · {m.sentBack}
              </p>
            )}
            <Paper file={m.clientPage} earlier={m.earlierFiles} name="Signed page of the client" t={t} />
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("How the work is done")} icon={ListChecks}>
            <MethodBody body={m.body} t={t} />
          </DeskSection>
        </section>
        {m.safety && (
          <section className="siteCard" data-safety={m.safety.permits.join(" ")}>
            <DeskSection title={t("Safety aspects")} icon={ShieldCheck}>
              <MethodSafety safety={m.safety} t={t} />
            </DeskSection>
          </section>
        )}
        {m.state !== "DRAFT" && <QaProtocol {...{ actor, t }} docType={methodType} docId={m.id} projectId={m.projectId} />}
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </>
  );
}
export default function MethodStatements({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(699),
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    project = scope || "all",
    id = /^[\w-]+$/.test(route.id ?? "") ? route.id : "",
    open = (item) => go(methodsPath, "All", item, scope),
    { data, error } = useServerData(true, "qa/method-statements", "", { projectId: project }, String(version), true),
    one = useServerData(!!id, "qa/method-statements/" + id, "", undefined, String(version), true),
    makers = data?.projects.filter((p) => p.canMake && p.itps.length) ?? [],
    shared = {
      t,
      actor,
      close: () => act(null),
      done: (x) => {
        act(null);
        bump((n) => n + 1);
        if (x?.id && x.id !== id) open(x.id);
      },
    };
  useEffect(() => {
    if (phone) scrollTo(0, 0);
  }, [id, phone]);
  const detail = id && (one.data ? <Statement key={id + one.data.version} m={one.data} {...{ actor, phone, act, t }} /> : <Wait error={one.error} t={t} />),
    lone = phone && id,
    button = makers.length > 0 && !lone && (
      <button type="button" className="primary" onClick={() => act({ make: true })}>
        {t("New method statement")}
      </button>
    );
  return (
    <div className="sitePage qaTests qaContract">
      <PageHeader
        title={lone ? (one.data?.reference ?? t("Method statement")) : t("Method statements")}
        parent={t("Quality")}
        glyph={<BookOpenCheck />}
        primary={button || null}
        phoneAction
        t={t}
        back={() => (lone ? open("") : go("/home", "All", "", scope))}
      />
      {lone ? (
        detail
      ) : (
        <>
          <div className="siteScroll siteList">
            <ContractTabs path={methodsPath} {...{ go, scope, hasPath, t }} />
            {!data ? (
              <Wait error={error} t={t} />
            ) : (
              <div className={"siteSplit" + (!phone && detail ? "" : " siteLone")}>
                <div className="siteList">
                  <section className="siteCard">
                    <DeskSection title={t("Method statements")} icon={BookOpenCheck} count={data.rows.length}>
                      {data.projects
                        .filter((p) => p.rule.needed)
                        .map((p) => (
                          <p key={p.code} className="siteNote">
                            {p.code}: {t(p.rule.client ? "No RFI before the EIC has approved the method statement" : "No RFI before the Quality Manager has approved the method statement")}
                            {p.rule.note && " · " + p.rule.note}
                          </p>
                        ))}
                      {data.rows.length ? (
                        <ul className="siteRows">
                          {data.rows.map((m) => (
                            <li key={m.id}>
                              <button
                                type="button"
                                className="workRow sitePick deskRow"
                                data-row={`${m.reference}-${m.revision}`}
                                aria-current={!phone && m.id === id ? "true" : undefined}
                                onClick={() => open(m.id)}
                              >
                                <span>
                                  <small>{`${m.projectId} · ${m.reference} Rev ${m.revision}`}</small>
                                  <b>{m.title}</b>
                                  <small>{[m.itpReference, m.waitingWith.length > 0 && t("With") + " " + m.waitingWith.join(", "), m.client?.person].filter(Boolean).join(" · ")}</small>
                                </span>
                                <State m={m} t={t} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="siteNote" role="status">
                          {t("No method statements yet")}
                        </p>
                      )}
                    </DeskSection>
                  </section>
                </div>
                {!phone && detail}
              </div>
            )}
          </div>
          {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
        </>
      )}
      {doing?.make && <MethodForm {...shared} projects={makers} project={project} />}
      {doing?.edit && <MethodForm {...shared} projects={makers} project={project} old={doing.edit} />}
      {doing?.revise && <MethodForm {...shared} projects={makers} project={project} old={doing.revise} revises />}
      {doing?.client && <ClientForm {...shared} m={doing.client} />}
      {doing?.send && (
        <EntryForm {...shared} title={t("Send for approval")} press="Send" save={(_, send) => send(`qa/method-statements/${doing.send.id}/send`, {})}>
          <p>
            <b>{doing.send.reference}</b> · {doing.send.title}
          </p>
        </EntryForm>
      )}
      {doing?.decide && (
        <DecisionForm
          {...shared}
          ok={doing.ok}
          title={doing.decide.reference + " · " + doing.decide.title}
          save={({ ok, note }, send) => send(`qa/method-statements/${doing.decide.id}/decide`, { version: doing.decide.version, action: ok ? "approve" : "return", comment: note })}
        />
      )}
    </div>
  );
}
