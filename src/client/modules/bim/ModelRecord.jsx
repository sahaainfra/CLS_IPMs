import {
  Box,
  Download,
  FileCheck2,
  History,
  Info,
  Link2,
  Pencil,
  Plus,
  ScanLine,
  Send,
} from "lucide-react";
import { useEffect, useState } from "react";
import { disciplines, modelsPath, releaseType, sizeText } from "../../../shared/bim.js";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { AddVersion, OfficeOnly } from "./AddModel";
import { EditModel, revisionOf } from "./ModelForm";
import { Failed, indianDay, Row, State, useSend, useWords, Waiting } from "./parts";
import { BeingRead, ReportTab } from "./Report";
import { Requirements } from "./Requirements";
import { UploadCard } from "./UploadCard";
import { forget, isRunning, useUploads } from "./uploadManager";
const at = (dates, time) =>
  dates(indianDay(time)) +
  (time ? ", " + indianDay(time).slice(11, 16) : "");
function Version({ v, model, first, t, dates, choose, chosen, phone, refresh, report }) {
  const { busy, error, send } = useSend();
  return (
    <section className="enggCard" data-version={v.no}>
      <DeskSection
        title={t("Version {n}", { n: v.no })}
        icon={Box}
        initial={first}
        summary={phone ? null : dates(indianDay(v.at))}
      >
        <div className="bimHead">
          <State state={v.state} sent={v.sent} t={t} />
          {v.id === model.releasedId && <small>{t("The site works with this version")}</small>}
          {v.state === "SUPERSEDED" && <small>{t("For reading only. A newer version is released")}</small>}
        </div>
        {v.note && <p className="enggWords">{v.note}</p>}
        {v.reason && <p className="enggWords">{t(v.reason)}</p>}
        {v.job && <BeingRead t={t} />}
        {v.sentBack && (
          <p className="enggWords">
            <b>{t("Sent back")}:</b> {v.sentBack}
          </p>
        )}
        {!model.reads && !v.read && ["CHECK", "UPLOADED"].includes(v.state) && (
          <p className="enggWords bimSoft">
            {t("The ERP has not read the elements and quantities of this file yet. A person checks the model before it is released.")}
          </p>
        )}
        <Row label={t("File")}>{v.file}</Row>
        <Row label={t("Size")}>{sizeText(v.size)}</Row>
        <Row label={t("Format")}>{v.schema}</Row>
        <Row label={t("Made with")}>{v.software ?? t("Not stated in the file")}</Row>
        <Row label={t("Sent by")}>
          {v.by} · {at(dates, v.at)}
        </Row>
        {v.releasedAt && (
          <Row label={t("Released by")}>
            {v.releasedBy} · {at(dates, v.releasedAt)}
          </Row>
        )}
        {v.supersededAt && <Row label={t("Replaced on")}>{at(dates, v.supersededAt)}</Row>}
        <div className="bimActions">
          <a className="bimFile" href={v.url} download={v.file}>
            <Download size={16} aria-hidden="true" />
            {t("Download the file")}
          </a>
          {v.approval && !chosen && (
            <button type="button" onClick={() => choose(v.id)}>
              {t("Show the approval")}
            </button>
          )}
          {v.read && (
            <button type="button" onClick={() => report(v.id)}>
              {t("Open the report")}
            </button>
          )}
          {v.canRead && !phone && (
            <button
              type="button"
              disabled={busy}
              onClick={() => send((key) => api(`bim/versions/${v.id}/convert`, { method: "POST", key, body: {} }), refresh)}
            >
              <ScanLine size={16} aria-hidden="true" />
              {t(v.read ? "Read the file again" : "Read the file")}
            </button>
          )}
          <Failed words={error} t={t} />
        </div>
      </DeskSection>
    </section>
  );
}
const Linked = ({ d, t, go }) => {
  const links = d.versions.flatMap((v) => v.drawings.map((x) => ({ ...x, no: v.no })));
  return (
    <>
      <section className="enggCard">
        <DeskSection title={t("Drawings")} count={links.length} icon={Link2}>
          {!links.length && (
            <p className="enggWords">{t("No drawing is linked to this model")}</p>
          )}
          {links.map((x) => (
            <Row key={x.no + x.id} label={t("Version {n}", { n: x.no })}>
              {revisionOf(x)}
              <small>
                {x.title}
                {x.superseded && " · " + t("Superseded")}
              </small>
            </Row>
          ))}
        </DeskSection>
      </section>
      <section className="enggCard">
        <DeskSection title={t("Other models of this building")} count={d.others.length} icon={Box}>
          {!d.others.length && <p className="enggWords">{t("No models here")}</p>}
          {d.others.map((m) => (
            <button
              key={m.id}
              type="button"
              className="workRow bimItem bimOther"
              onClick={() => go(modelsPath, "All", m.id, d.projectId)}
            >
              <span>
                <b>{m.title}</b>
                <small>
                  {t(disciplines[m.discipline])} ·{" "}
                  {m.releasedNo ? t("Version {n} is released", { n: m.releasedNo }) : t("No version is released")}
                </small>
              </span>
            </button>
          ))}
        </DeskSection>
      </section>
    </>
  );
};
const Events = ({ d, t, dates }) => (
  <section className="enggCard">
    <DeskSection title={t("History")} count={d.history.length} icon={History}>
      {d.history.map((h, i) => (
        <div key={i} className="bimEvent">
          <b>
            {t(h.what)}
            {h.no && " · " + t("Version {n}", { n: h.no })}
          </b>
          <small>
            {[h.by, at(dates, h.at)].filter(Boolean).join(" · ")}
          </small>
          {h.words && <span>{h.words}</span>}
        </div>
      ))}
    </DeskSection>
  </section>
);
// The approval of one version, beside the tabs. The newest one that is on its
// way comes first.
function Release({ d, v, t, actor, refresh, phone }) {
  const { busy, error, send } = useSend();
  return (
    <section className="enggCard">
      <DeskSection
        title={t("Approval")}
        icon={FileCheck2}
        summary={v ? t("Version {n}", { n: v.no }) : null}
      >
        {!v ? (
          <p className="enggWords">{t("No version is sent for release")}</p>
        ) : v.approval ? (
          <ApprovalProtocol
            key={v.id + v.state + v.sent}
            docType={releaseType}
            docId={v.id}
            language={actor.language}
            onChange={refresh}
            approveLabel={t("Release")}
            summary={t("Version {n}", { n: v.no }) + " · " + d.title}
          />
        ) : (
          <p className="enggWords">{t("This version is not sent for release yet")}</p>
        )}
        {v?.canSend && !phone && (
          <div className="bimSend">
            <Failed words={error} t={t} />
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() =>
                send(
                  (key) => api(`bim/versions/${v.id}/submit`, { method: "POST", key, body: {} }),
                  refresh,
                )
              }
            >
              <Send size={16} aria-hidden="true" />
              {t("Send for release")}
            </button>
            <small>{t("The Project Manager releases it. Then the site sees this version.")}</small>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
const tabs = ["Versions", "Report", "Requirements", "Linked", "History"];
export function ModelRecord({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    phone = usePhone(),
    [rev, bump] = useState(0),
    [tab, open] = useState("Versions"),
    [form, show] = useState(""),
    [asked, choose] = useState(""),
    [told, tell] = useState(""),
    u = useUploads()[route.id],
    refresh = () => bump((n) => n + 1),
    { data: d, error } = useServerData(true, "bim/models/" + route.id, "", undefined, String(rev), true);
  // The version that an upload made is in the next answer of the server.
  const made = u?.versionId;
  useEffect(() => {
    if (made) refresh();
  }, [made]);
  useEffect(() => {
    if (made && d?.versions.some((v) => v.id === made)) forget(route.id);
  }, [made, d]);
  // While a file is read the page asks again, and nobody has to wait on it.
  const reads = !!d?.versions.some((v) => v.job);
  useEffect(() => {
    if (!reads) return;
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 4000);
    return () => clearInterval(timer);
  }, [reads]);
  const header = (more) => (
    <PageHeader
      title={t("BIM model")}
      t={t}
      glyph={<Box />}
      parent={t("BIM models")}
      back={() => go(modelsPath, "All", "", d?.projectId ?? scope)}
      {...more}
    />
  );
  if (!d)
    return (
      <div className="enggPage bimPage">
        {header()}
        <Waiting error={error} t={t} />
      </div>
    );
  const first =
      d.versions.find((v) => v.id === asked) ??
      d.versions.find((v) => v.sent) ??
      d.versions.find((v) => v.canSend) ??
      d.versions.find((v) => v.approval),
    released = d.versions.find((v) => v.id === d.releasedId),
    mayAdd = d.canAddVersion && !phone && !isRunning(u);
  return (
    <div className="enggPage bimPage">
      {header({
        primary: mayAdd ? (
          <button type="button" className="deskAction" onClick={() => show("version")}>
            <Plus size={16} aria-hidden="true" />
            {t("Add a version")}
          </button>
        ) : null,
        secondary:
          d.canManage && !phone ? (
            <button type="button" className="deskAction" onClick={() => show("edit")}>
              <Pencil size={16} aria-hidden="true" />
              {t("Edit")}
            </button>
          ) : null,
      })}
      <section className="enggCard bimBand">
        <div>
          <strong>{d.title}</strong>
          <small>
            {[d.building, d.site, t(disciplines[d.discipline]), d.project].filter(Boolean).join(" · ")}
          </small>
        </div>
        <span className="enggState" data-tone={released ? "good" : undefined}>
          {d.state === "RETIRED"
            ? t("Retired")
            : released
              ? t("Version {n} is released", { n: released.no })
              : t("No version is released")}
        </span>
      </section>
      <DeskTabs label={d.title}>
        {tabs
          .filter((k) => k !== "Requirements" || d.sheet)
          .map((k) => (
            <button key={k} type="button" aria-pressed={k === tab} onClick={() => open(k)}>
              {t(k)}
            </button>
          ))}
      </DeskTabs>
      {phone && d.canManage && <OfficeOnly t={t} />}
      <div className="bimColumns">
        <div className="bimMain">
          {tab === "Versions" && (
            <>
              {d.canManage && !phone && (
                <UploadCard modelId={d.id} u={u} stored={d.uploads[0]} t={t} />
              )}
              {!d.versions.length && !u && !d.uploads.length && (
                <p className="enggNote" role="status">
                  {t("No version yet. Add the model file (.ifc).")}
                </p>
              )}
              {d.versions.map((v, i) => (
                <Version
                  key={v.id}
                  {...{ v, t, dates, phone, choose, refresh }}
                  report={(id) => {
                    tell(id);
                    open("Report");
                  }}
                  model={d}
                  first={i === 0 || v.id === d.releasedId}
                  chosen={first?.id === v.id}
                />
              ))}
            </>
          )}
          {tab === "Report" && (
            <ReportTab
              {...{ t, dates, actor, phone }}
              model={d}
              v={d.versions.find((v) => v.id === told) ?? d.versions.find((v) => v.read || v.job) ?? d.versions[0]}
              choose={tell}
            />
          )}
          {tab === "Requirements" && <Requirements {...{ actor, phone, t, dates }} projectId={d.projectId} />}
          {tab === "Linked" && <Linked {...{ d, t, go }} />}
          {tab === "History" && <Events {...{ d, t, dates }} />}
        </div>
        <div className="bimRail">
          {d.versions.some((v) => !["RELEASED", "SUPERSEDED"].includes(v.state) || v.approval) && (
            <Release {...{ d, t, actor, refresh, phone }} v={first} />
          )}
          <section className="enggCard">
            <DeskSection title={t("Details")} icon={Info} initial={!phone}>
              <Row label={t("Author firm")}>{d.author ?? "—"}</Row>
              <Row label={t("Building or area")}>{d.building}</Row>
              <Row label={t("Location")}>{d.site ?? "—"}</Row>
              <Row label={t("Level of detail that the contract asks for")}>{d.lod ?? "—"}</Row>
              <p className="enggWords bimSoft">
                {t("The ERP shows and links the model. The designer changes it in the design software. Nothing is approved, measured, billed or paid because of a model.")}
              </p>
            </DeskSection>
          </section>
        </div>
      </div>
      {form === "version" && <AddVersion model={d} close={() => show("")} t={t} />}
      {form === "edit" && (
        <EditModel
          model={d}
          t={t}
          close={() => show("")}
          done={() => {
            show("");
            refresh();
          }}
        />
      )}
    </div>
  );
}
