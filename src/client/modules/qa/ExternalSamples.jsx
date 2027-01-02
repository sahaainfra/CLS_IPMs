// Samples at outside laboratories: what is out, what is late, the share that the contract
// asks for, and who of the client was there. A sample opens beside the list; on a phone
// it is a page.
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, FlaskConical, PackageCheck, Percent, UserCheck } from "lucide-react";
import { clientLevels, externalPath, externalStages, externalType, shareWords } from "../../../shared/qaContract";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, rupees, shortDay } from "../site/deskParts";
import { ContractTabs, DecisionForm, lateWords, SampleMark, SampleWord, Wait } from "./contractParts";
import { ArriveForm, FileForm, InviteForm, PackForm, ReportForm, SendForm, WitnessForm } from "./externalForms";
import { QaProtocol } from "./QaProtocol";
import { moment } from "./rfiParts";
import { Paper, planWord } from "./testParts";
import { materialWord } from "./TestPlans";
import { qaText } from "./words";
const counters = [
  ["AWAY", "sent", "Sent"],
  ["OVERDUE", "overdue", "Report overdue"],
  ["REPORTS", "reports", "Reports to check"],
  ["", "short", "Short of the share"],
];
const percent = (bp) => (bp === null ? "—" : (bp / 100).toFixed(2) + " %");
function SampleLine({ x, open, current, t }) {
  return (
    <li>
      <button type="button" className="workRow sitePick deskRow" data-row={x.reference} aria-current={current ? "true" : undefined} onClick={() => open(x.id)}>
        <span>
          <small>{[x.projectId, x.reference, x.ncrNo].filter(Boolean).join(" · ")}</small>
          <b>{x.title}</b>
          <small>
            {[`${x.pieces} ${t(x.pieceUnit)}`, x.laboratory, x.sentAt && t("Sent") + " " + shortDay(x.sentAt), x.expectedOn && t("Expected") + " " + shortDay(x.expectedOn)]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {(x.told.length > 0 || x.alert === "NO_FILE" || x.passed === false) && (
            <small>
              {[x.alert === "NO_FILE" && t("Report without its file"), x.passed === false && t("Failed"), x.told.length > 0 && t("With") + " " + x.told.join(", ")].filter(Boolean).join(" · ")}
            </small>
          )}
        </span>
        <SampleMark x={x} t={t} />
      </button>
    </li>
  );
}
const ruleName = (r, t) =>
  r.material === "CUBES" ? `${t("Cubes")} ${r.test === "ALL" ? t("every age") : r.test + " " + t("days")}` : `${materialWord(r.material, t)} · ${r.test === "ALL" ? t("every test") : r.test}`;
function Share({ rows, t }) {
  if (!rows.length) return null;
  return (
    <section className="siteCard siteTable" data-share>
      <DeskSection title={t("Contract share this month")} icon={Percent} count={rows.length}>
        <table>
          <thead>
            <tr>
              <th>{t("Rule")}</th>
              <th className="num">{t("Required")}</th>
              <th className="num">{t("Sent")}</th>
              <th>{t("Status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.projectId + r.material + r.test} data-rule={r.projectId}>
                <th scope="row">
                  {ruleName(r, t)} · {shareWords(r.shareBp)}
                  <small>
                    {r.projectId}
                    {r.note && " · " + r.note}
                  </small>
                  {r.next.length > 0 && (
                    <small>
                      {t("Next")}: {r.next.map((n) => n.title).join(", ")}
                    </small>
                  )}
                </th>
                <td className="num" data-name={t("Required")}>
                  {r.required}
                </td>
                <td className="num" data-name={t("Sent")}>
                  {r.sent}
                </td>
                <td data-name={t("Status")}>
                  <span className="siteState" data-tone={r.short ? "warn" : r.word === "On plan" ? "good" : undefined}>
                    {t(r.word)}
                    {r.short ? " " + r.short : ""}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DeskSection>
    </section>
  );
}
// Each witness rule with its share of the month, and under it every sample or test.
function Witness({ project, version, refresh, actor, t }) {
  const { data, error } = useServerData(true, "qa/witness-compliance", "", { projectId: project }, String(version), true),
    [doing, act] = useState(null),
    done = () => {
      act(null);
      refresh();
    };
  if (!data) return error ? <Wait error={error} t={t} /> : null;
  if (!data.rows.length) return null;
  return (
    <section className="siteCard" data-witness>
      <DeskSection title={t("Witness of the client this month")} icon={UserCheck} count={data.rows.length}>
        <ul className="contractRules">
          {data.rows.map((r, i) => {
            const next = r.next.find((x) => !x.invited);
            return (
              <li key={r.projectId + r.what + r.by.join() + (r.wbsCode ?? "")} data-rule={r.what}>
                <div className="contractRule">
                  <span>
                    <b>
                      {t(r.whatWord)} · {r.by.map((k) => t(clientLevels[k])).join(" / ")} {shareWords(r.shareBp)}
                    </b>
                    <small>{[r.projectId, r.wbsCode, r.mandatory && t("Nothing is released without this witness"), r.note].filter(Boolean).join(" · ")}</small>
                    <span className="contractSum">
                      {r.seen} {t("of")} {r.total} = {percent(r.seenBp)}
                      {r.noNotice > 0 && ` · ${t("No notice")} ${r.noNotice}`}
                    </span>
                  </span>
                  <span className="siteState" data-tone={r.word === "Met" ? "good" : r.word === "Short" ? "warn" : undefined}>
                    {t(r.word)}
                    {r.short ? " " + r.short : ""}
                  </span>
                </div>
                {r.canInvite && next && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => act({ invite: r, next })}>
                      <UserCheck size={15} aria-hidden="true" />
                      {t("Invite to the next one")}
                    </button>
                  </div>
                )}
                {r.rows.length > 0 && (
                  <details className="qaLine" data-events={i}>
                    <summary>
                      {t("Samples and tests")} <small>{r.rows.length}</small>
                    </summary>
                    <ul className="siteLevels">
                      {r.rows.map((e) => (
                        <li key={e.id}>
                          <span>
                            {e.title}
                            <small>{[shortDay(e.day), t(e.notice), ...e.witnesses.map((w) => `${w.person}, ${t(clientLevels[w.level])}`)].join(" · ")}</small>
                          </span>
                          {e.witnesses
                            .filter((w) => w.state === "TO_CONFIRM")
                            .map((w) =>
                              w.canConfirm ? (
                                <button key={w.id} type="button" onClick={() => act({ confirm: w })}>
                                  {t("Confirm")}
                                </button>
                              ) : (
                                <span key={w.id} className="siteState">
                                  {t("To confirm")}
                                </span>
                              ),
                            )}
                          {!e.witnesses.length && r.canInvite && (
                            <button type="button" onClick={() => act({ page: r, row: e })}>
                              {t("Add signature")}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </DeskSection>
      {doing?.invite && <InviteForm {...{ t, done }} rule={doing.invite} next={doing.next} close={() => act(null)} />}
      {doing?.page && <WitnessForm {...{ t, done, actor }} rule={doing.page} row={doing.row} close={() => act(null)} />}
      {doing?.confirm && (
        <DecisionForm
          {...{ t, done }}
          ok
          yes="Confirm"
          title={t("Signed page of the register")}
          close={() => act(null)}
          note={
            <p>
              <b>{doing.confirm.person}</b> · {t(clientLevels[doing.confirm.level])} · {moment(doing.confirm.at)}
            </p>
          }
          save={({ note }, send) => send(`qa/witnesses/${doing.confirm.id}/confirm`, { ok: true, note })}
        />
      )}
    </section>
  );
}
const Steps = ({ d, t }) => {
  const at = Object.keys(externalStages).indexOf(d.stage);
  return (
    <ol className="contractSteps" aria-label={t("Stage")}>
      {d.steps.map((s, i) => (
        <li key={s.stage} data-done={i <= at && s.at ? "" : undefined} aria-current={i === at ? "step" : undefined}>
          <b>{t(s.word)}</b>
          <small>{i <= at && s.at ? [s.by, moment(s.at), s.more].filter(Boolean).join(" · ") : "—"}</small>
        </li>
      ))}
    </ol>
  );
};
const decisionWords = { RETURN: "Send back", CHECKED: "Check", APPROVED: "Approve", CANCEL: "Open the package again" };
const forms = { send: SendForm, arrive: ArriveForm, report: ReportForm, file: FileForm };
function SampleDetail({ d, actor, phone, refresh, leave, t }) {
  const [doing, act] = useState(null),
    done = (x) => {
      act(null);
      refresh();
      if (!x.id) leave();
    },
    buttons = [
      ["CHECKED", "Check", d.canCheck],
      ["APPROVED", "Approve", d.canApprove],
      ["send", "Send", d.canSend],
      ["report", "Enter the report", d.canReport],
      ["arrive", "Has arrived", d.canArrive],
      ["file", "Upload report", d.canFile],
      ["RETURN", "Send back", d.canReturn],
      ["CANCEL", "Open the package again", d.canCancel],
    ]
      .filter(([, , on]) => on)
      .map(([k, label], i) => (
        <button key={k} type="button" className={i ? undefined : "primary"} onClick={() => act(k)}>
          {t(label)}
        </button>
      )),
    Form = forms[doing];
  return (
    <>
      <div className="siteList siteScroll" data-sample={d.reference}>
        <section className="siteCard">
          <DeskSection title={d.reference} icon={PackageCheck} summary={d.projectId}>
            <div className="siteHead">
              <h3>{d.title}</h3>
              <SampleWord x={d} t={t} />
            </div>
            <Steps d={d} t={t} />
            <div className="contractSeal">
              <Facts
                rows={[
                  [t("Seal number"), d.sealNo],
                  [t("Pieces"), `${d.pieces} ${t(d.pieceUnit)}`],
                  [t("Place"), d.element],
                  ["NCR", d.ncrNo],
                  [t("Laboratory"), d.laboratory],
                  [t("Test"), d.testAsked],
                  [t("Expected"), d.expectedOn && fullDate(d.expectedOn) + (d.lateDays ? " · " + lateWords(d, t) : "")],
                  [t("Order"), d.order && `${d.order.reference} · ${rupees(d.order.amountPaise)}`],
                  [t("With"), (d.with.length ? d.with : d.told).join(", ")],
                ]}
              />
              <QRCodeSVG title={t("QR code of the sample")} value={"qa_external_samples:" + d.id} size={92} marginSize={3} />
            </div>
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
            {d.sentBack && d.stage === "AT_LAB" && (
              <p className="siteWarn" role="note">
                <b>{t("Sent back")}</b> · {t(d.sentBack)}
              </p>
            )}
            {d.missing.length > 0 && (
              <p className="siteWarn" role="note">
                <b>{t("The contract asks for a witness first")}</b> · {d.missing.map((m) => t(m)).join(", ")}
              </p>
            )}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("Report")} icon={FlaskConical} count={d.tests.length || null}>
            <Facts
              rows={[
                [t("Date of the report"), d.reportOn && fullDate(d.reportOn)],
                [t("Result"), d.passed === null ? null : <span data-tone={d.passed ? undefined : "bad"}>{t(d.passed ? "Passed" : "Failed")}</span>],
                [t("Remark"), d.result],
              ]}
            />
            {d.tests.length > 0 && (
              <ul className="siteLevels">
                {d.tests.map((x) => (
                  <li key={x.id}>
                    <span>
                      {x.reference}
                      <small>{x.kind === "cube" ? `${t("Cubes")} ${x.ageDays} ${t("days")}` : planWord(x.title, t)}</small>
                    </span>
                    <span className="siteState" data-tone={x.passed === false ? "bad" : x.stage === "APPROVED" ? "good" : undefined}>
                      {t({ PLANNED: "Planned", SAMPLED: "Sampled", SENT: "Sent", TESTED: "Tested", CHECKED: "Checked", APPROVED: "Approved" }[x.stage] ?? x.stage)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Paper file={d.report} earlier={d.earlierFiles} name="Report of the laboratory" t={t} />
            {!d.report && <p className="siteNote">{t("No report yet")}</p>}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("Witnesses")} icon={UserCheck} count={d.witnesses.length}>
            {d.witnesses.length ? (
              <ul className="siteLevels">
                {d.witnesses.map((w, i) => (
                  <li key={i}>
                    <span>
                      {w.person}
                      <small>
                        {t(clientLevels[w.level])} · {moment(w.at)}
                      </small>
                    </span>
                    <span className="siteState" data-tone={w.state === "CONFIRMED" ? "good" : undefined}>
                      {t(w.state !== "CONFIRMED" ? "To confirm" : w.way === "PORTAL" ? "Signed" : "On paper")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="siteNote">{t("No witness is recorded")}</p>
            )}
            {d.photos.length > 0 && (
              <div className="sitePhotos">
                {d.photos.map((p) => (
                  <a key={p.id} className="qaPhoto" href={p.url} target="_blank" rel="noreferrer">
                    <img src={p.preview} alt={t("Photo of the sealed sample")} />
                  </a>
                ))}
              </div>
            )}
          </DeskSection>
        </section>
        <QaProtocol {...{ actor, t }} docType={externalType} docId={d.id} projectId={d.projectId} />
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {Form && <Form {...{ actor, d, t, done }} close={() => act(null)} />}
      {doing && !Form && (
        <DecisionForm
          {...{ t, done }}
          ok={doing !== "RETURN"}
          yes={decisionWords[doing]}
          title={t(decisionWords[doing])}
          close={() => act(null)}
          note={
            <p>
              <b>{d.reference}</b> · {d.title}
            </p>
          }
          save={({ note }, send) => send(`qa/external-samples/${d.id}/stage`, { to: doing, version: d.version, comment: note })}
        />
      )}
    </>
  );
}
export default function ExternalSamples({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(699),
    project = scope || "all",
    [version, bump] = useState(0),
    [filter, set] = useState({ stage: "", q: "", offset: 0 }),
    [packing, pack] = useState(false),
    change = (more) => set({ ...filter, offset: 0, ...more }),
    refresh = () => bump((n) => n + 1),
    id = /^[\w-]+$/.test(route.id ?? "") ? route.id : "",
    open = (item) => go(externalPath, "All", item, scope),
    { data, error } = useServerData(true, "qa/external-samples", "", { projectId: project, ...filter }, String(version), true),
    one = useServerData(!!id, "qa/external-samples/" + id, "", undefined, String(version), true);
  useEffect(() => {
    if (phone) scrollTo(0, 0);
  }, [id, phone]);
  const detail = id && (one.data ? <SampleDetail key={id} {...{ actor, phone, refresh, t }} leave={() => open("")} d={one.data} /> : <Wait error={one.error} t={t} />),
    lone = phone && id,
    button = data?.canPack.length > 0 && !lone && (
      <button type="button" className="primary" onClick={() => pack(true)}>
        {t("Pack and send")}
      </button>
    );
  return (
    <div className="sitePage qaTests qaContract">
      <PageHeader
        title={lone ? (one.data?.reference ?? t("Sample")) : t("External lab samples")}
        parent={t("Quality")}
        glyph={<PackageCheck />}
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
            <ContractTabs path={externalPath} {...{ go, scope, hasPath, t }} />
            {!data ? (
              <Wait error={error} t={t} />
            ) : (
              <>
                <div className="stats qaCounts" role="group" aria-label={t("Samples")}>
                  {counters.map(([stage, key, label]) => (
                    <button
                      key={key}
                      type="button"
                      data-count={key}
                      data-tone={data.counts[key] && key !== "sent" && key !== "reports" ? "bad" : undefined}
                      aria-pressed={stage ? filter.stage === stage : undefined}
                      onClick={() => (stage ? change({ stage: filter.stage === stage ? "" : stage }) : document.querySelector("[data-share]")?.scrollIntoView({ block: "center" }))}
                    >
                      <span>{t(label)}</span>
                      <strong>{data.counts[key]}</strong>
                    </button>
                  ))}
                </div>
                <Toolbar
                  t={t}
                  active={!!filter.stage}
                  search={<input type="search" placeholder={t("Search samples")} aria-label={t("Search samples")} value={filter.q} onChange={(e) => change({ q: e.target.value })} />}
                  tabs={
                    <DeskTabs label={t("Status")}>
                      {[
                        ["", "All"],
                        ["AWAY", "On the way"],
                        ["REPORTS", "Reports to check"],
                        ["DONE", "Approved"],
                      ].map(([k, label]) => (
                        <button key={k} type="button" aria-pressed={filter.stage === k} onClick={() => change({ stage: k })}>
                          {t(label)}
                        </button>
                      ))}
                    </DeskTabs>
                  }
                />
                <div className={"siteSplit" + (!phone && detail ? "" : " siteLone")}>
                  <div className="siteList">
                    <section className="siteCard">
                      <DeskSection title={t("Samples")} icon={Check} count={data.total}>
                        {data.rows.length ? (
                          <ul className="siteRows">
                            {data.rows.map((x) => (
                              <SampleLine key={x.id} x={x} open={open} current={!phone && x.id === id} t={t} />
                            ))}
                          </ul>
                        ) : (
                          <p className="siteNote" role="status">
                            {t("No samples here")}
                          </p>
                        )}
                      </DeskSection>
                    </section>
                    {(data.offset > 0 || data.total > data.offset + data.limit) && (
                      <div className="siteActs">
                        <button type="button" disabled={!data.offset} onClick={() => set({ ...filter, offset: data.offset - data.limit })}>
                          {t("Previous")}
                        </button>
                        <button type="button" disabled={data.offset + data.limit >= data.total} onClick={() => set({ ...filter, offset: data.offset + data.limit })}>
                          {t("Next")}
                        </button>
                      </div>
                    )}
                    <Share rows={data.share} t={t} />
                    <Witness {...{ project, version, refresh, actor, t }} />
                  </div>
                  {!phone && detail}
                </div>
              </>
            )}
          </div>
          {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
        </>
      )}
      {packing && (
        <PackForm
          {...{ actor, t }}
          projects={data.canPack}
          project={project}
          close={() => pack(false)}
          done={(x) => {
            pack(false);
            refresh();
            open(x.id);
          }}
        />
      )}
    </div>
  );
}
