// Workers and training: every worker of the site with the induction, the word of the
// medical check, the certificates with their end and the answer of the gate today.
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Award, CalendarClock, HardHat, Plus, ScanLine, ShieldAlert } from "lucide-react";
import { certificateKinds, fitness, permitCodes } from "../../../shared/hse";
import { gatePath, gateResults, workerLists, workerStates, workersPath } from "../../../shared/hseWorkers";
import { fullDate } from "../../../shared/longDate";
import { todayIST } from "../../../shared/today";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, Paper, uploadAll } from "../qa/testParts";
import { Facts, shortDay } from "../site/deskParts";
import { CertificateChips, hour, medicalWords, Pages, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
export default function Workers({ actor, go, route, scope, hasPath }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    [version, bump] = useState(0),
    [adding, add] = useState(""),
    refresh = () => bump((n) => n + 1),
    one = useServerData(!!route.id, "hse/workers/" + route.id, "", undefined, String(version), true),
    [sites, know] = useState([]),
    mine = sites.filter((p) => p.canEdit),
    done = (id) => {
      add("");
      refresh();
      if (id && route.id !== id) go(workersPath, "All", id, project);
    },
    certificate = mine.length > 0 && !route.id && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => add("certificate")}>
        <Plus size={16} aria-hidden="true" />
        {t("Add certificate")}
      </button>
    ),
    worker = mine.length > 0 && !route.id && (
      <button type="button" className={phone ? "" : "siteView"} onClick={() => add("worker")}>
        {t("Add worker")}
      </button>
    );
  useTop(route.id);
  return (
    <div className="sitePage hseWorkers">
      <PageHeader
        title={route.id ? (one.data?.code ?? t("Worker")) : t("Workers and training")}
        parent={t(route.id ? "Workers and training" : "Safety")}
        glyph={<HardHat />}
        t={t}
        back={() => (route.id ? go(workersPath, "All", "", project) : go("/home", "All", "", scope))}
        primary={phone ? null : certificate || null}
        secondary={phone ? null : worker || null}
      />
      {route.id ? (
        one.data ? (
          <Worker key={one.data.id} {...{ actor, refresh, t }} d={one.data} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <List {...{ project, go, phone, version, know, hasPath, t }} asked={route.q} />
      )}
      {phone && (certificate || worker) && (
        <PhoneActionBar t={t}>
          {certificate}
          {worker}
        </PhoneActionBar>
      )}
      {adding === "certificate" && (
        <CertificateForm {...{ actor, t, done }} close={() => add("")} sites={mine} />
      )}
      {adding === "worker" && <WorkerForm {...{ t, done }} close={() => add("")} sites={mine} />}
    </div>
  );
}
// ---------- the list ----------
function List({ project, go, phone, version, know, hasPath, asked, t }) {
  const [list, pick] = useState(Object.hasOwn(workerLists, asked ?? "") ? asked : "all"),
    [search, find] = useState(""),
    [party, narrow] = useState(""),
    [page, turn] = useState(1),
    { data, error } = useServerData(
      true,
      "hse/workers",
      "",
      {
        projectId: project,
        list,
        ...(search && { q: search }),
        ...(party && { subcontractorId: party }),
        ...(page > 1 && { page }),
      },
      String(version),
      true,
    ),
    open = (w) => go(workersPath, "All", w.id, w.projectId);
  useEffect(() => {
    if (data) know(data.projects);
  }, [data]);
  const both = data?.projects.length > 1,
    // Six columns stand at a desk only; a tablet reads the same rows as a phone.
    rowsOnly = usePhone(1023);
  return (
    <div className="siteScroll hseStack">
      <Toolbar
        t={t}
        filterSheet
        active={!!party}
        search={
          <input
            type="search"
            placeholder={t("Search workers")}
            aria-label={t("Search workers")}
            value={search}
            onChange={(e) => {
              turn(1);
              find(e.target.value);
            }}
          />
        }
        filters={
          <div className="siteForm">
            <label>
              {t("Subcontractor")}
              <select
                value={party}
                onChange={(e) => {
                  turn(1);
                  narrow(e.target.value);
                }}
              >
                <option value="">{t("All")}</option>
                <option value="OWN">{t("Our own workers")}</option>
                {(data?.parties ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => narrow("")}>
              {t("Clear")}
            </button>
          </div>
        }
        tabs={
          <DeskTabs label={t("Filters")}>
            {Object.entries(workerLists).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={list === k}
                data-list={k}
                onClick={() => {
                  turn(1);
                  pick(k);
                }}
              >
                {t(label)} {data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && <ApiState error={error} t={t} />}
      {!data ? (
        !error && <p role="status">{t("Loading")}</p>
      ) : (
        <section className="siteCard" data-total={data.total}>
          {!data.rows.length ? (
            <p className="siteNote" role="status">
              {t("No worker here")}
            </p>
          ) : rowsOnly ? (
            <ul className="siteRows">
              {data.rows.map((w) => (
                <li key={w.id}>
                  <button type="button" className="workRow sitePick deskRow" data-worker={w.code} onClick={() => open(w)}>
                    <span>
                      <small>{[both && w.projectId, w.code, w.party ?? t("Our own worker")].filter(Boolean).join(" · ")}</small>
                      <b>{[w.name, t(w.trade)].filter(Boolean).join(" · ")}</b>
                      <small>
                        {[
                          w.inductedTo ? t("Induction to") + " " + shortDay(w.inductedTo) : t("No safety induction"),
                          medicalWords(w.medical, t),
                          ...w.certificates
                            .filter((c) => c.alert)
                            .map((c) => `${t(certificateKinds[c.kind])} ${t(c.over ? "ended" : "ends")} ${shortDay(c.validTo)}`),
                        ].join(" · ")}
                      </small>
                    </span>
                    <Today w={w} t={t} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Table {...{ data, open, both, t }} />
          )}
          <Pages {...{ data, page, turn, t }} />
        </section>
      )}
      {!phone && hasPath(gatePath) && (
        <div className="siteButtons">
          <button type="button" onClick={() => go(gatePath, "All", "", project)}>
            <ScanLine size={16} aria-hidden="true" />
            {t("Worker gate")}
          </button>
        </div>
      )}
    </div>
  );
}
const Today = ({ w, t }) => (
  <span
    className="siteState"
    data-tone={w.state !== "ACTIVE" || w.today === "REFUSED" ? "bad" : w.today ? "good" : undefined}
  >
    {t(w.state !== "ACTIVE" ? workerStates[w.state] : w.today ? gateResults[w.today] : "Not at the gate today")}
  </span>
);
const Table = ({ data, open, both, t }) => (
  <div className="hseTable">
    <table>
      <thead>
        <tr>
          {["Worker", "Subcontractor", "Induction to", "Medical", "Certificates", "Gate today"].map((h) => (
            <th key={h}>{t(h)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((w) => (
          <tr key={w.id} data-worker={w.code}>
            <th scope="row">
              <button type="button" className="hseOpen" onClick={() => open(w)}>
                {w.code}
              </button>
              <small>{[both && w.projectId, w.name, t(w.trade)].filter(Boolean).join(" · ")}</small>
            </th>
            <td>{w.party ?? t("Our own worker")}</td>
            <td>{w.inductedTo ? fullDate(w.inductedTo) : t("No safety induction")}</td>
            <td>
              {medicalWords(w.medical, t)}
              {w.medical && <small>{t("to")} {fullDate(w.medical.validTo)}</small>}
            </td>
            <td>{w.certificates.length ? <CertificateChips list={w.certificates} t={t} /> : "—"}</td>
            <td>
              <Today w={w} t={t} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
// ---------- one worker ----------
function Worker({ actor, d, refresh, t }) {
  const [doing, act] = useState(""),
    close = () => act(""),
    done = () => {
      close();
      refresh();
    },
    booking = doing.startsWith("refresher.") && d.certificates.find((c) => doing.endsWith(c.id));
  return (
    <div className="siteList hseTwo">
      <section className="siteCard" data-detail={d.code}>
        <DeskSection title={t("Worker")} icon={HardHat}>
          {d.faults.length > 0 && (
            <p className="siteWarn" role="note">
              {d.faults.map((f) => t(f.words)).join(" · ")}
            </p>
          )}
          <Facts
            rows={[
              [t("Name"), d.name],
              [t("Trade"), t(d.trade)],
              [t("Subcontractor"), d.party ?? t("Our own worker")],
              [t("Status"), t(workerStates[d.state])],
              [t("Reason"), d.state === "REMOVED" ? d.removedReason : null],
              [t("Induction to"), d.inductedTo ? fullDate(d.inductedTo) : t("No safety induction")],
              [
                t("Medical"),
                medicalWords(d.medical, t) + (d.medical ? " · " + t("to") + " " + fullDate(d.medical.validTo) : ""),
              ],
              // Only for the right to see it; the server sends nothing else to others.
              [t("Not allowed"), d.medical?.notTypes?.map((k) => t(permitCodes[k])).join(", ")],
            ]}
          />
          <div className="hseCode">
            <QRCodeSVG value={d.code} size={96} marginSize={2} title={d.code} />
            <small>{t("The code on the card. The gate and the talks read it.")}</small>
          </div>
          {d.can.edit && (
            <div className="siteButtons">
              {d.can.medical && (
                <button type="button" onClick={() => act("medical")}>
                  {t("New medical check")}
                </button>
              )}
              {d.state === "ACTIVE" ? (
                <button type="button" onClick={() => act("remove")}>
                  {t("Put on the removal list")}
                </button>
              ) : (
                (d.state === "LEFT" || d.can.lift) && (
                  <button type="button" onClick={() => act("back")}>
                    {t("Let work here again")}
                  </button>
                )
              )}
            </div>
          )}
        </DeskSection>
      </section>
      <section className="siteCard" data-certificates={d.certificates.length}>
        <DeskSection title={t("Certificates")} icon={Award} count={d.certificates.length}>
          {d.can.edit && (
            <div className="siteButtons">
              <button type="button" onClick={() => act("certificate")}>
                <Plus size={15} aria-hidden="true" />
                {t("Add certificate")}
              </button>
            </div>
          )}
          {!d.certificates.length && <p className="siteNote">{t("No certificate yet")}</p>}
          <ul className="siteRows">
            {d.certificates.map((c) => (
              <li key={c.id} className="hsePaper" data-certificate={c.kind}>
                <div className="siteHead">
                  <h3>
                    {t(certificateKinds[c.kind])}
                    <small>{[c.number, c.issuedBy].filter(Boolean).join(" · ") || t("Number not entered")}</small>
                  </h3>
                  <span className="siteState" data-tone={c.over || c.alert === "7" ? "bad" : c.alert ? undefined : "good"}>
                    {t(c.over ? "Expired" : c.alert ? "Ends soon" : "Valid")}
                  </span>
                </div>
                <Facts
                  rows={[
                    [t("Valid"), fullDate(c.issuedOn) + " – " + fullDate(c.validTo)],
                    [t("Refresher"), c.refresherOn && fullDate(c.refresherOn)],
                  ]}
                />
                <Paper file={c.file} name="Certificate" t={t} />
                {!c.file && <p className="siteNote">{t("Its photo is not in the ERP")}</p>}
                {d.can.edit && c.alert && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => act("refresher." + c.id)}>
                      <CalendarClock size={15} aria-hidden="true" />
                      {t(c.refresherOn ? "Change the refresher" : "Plan a refresher")}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("At the gate")} icon={ShieldAlert} count={d.scans.length}>
          {d.scans.length ? (
            <ul className="siteRows">
              {d.scans.map((x) => (
                <li key={x.at} className="hseRow">
                  <span>{fullDate(x.at) + ", " + hour(x.at)}</span>
                  <span className="siteState" data-tone={x.result === "ALLOWED" ? "good" : "bad"}>
                    {t(gateResults[x.result])}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="siteNote">{t("No card was read yet")}</p>
          )}
        </DeskSection>
      </section>
      {doing === "certificate" && <CertificateForm {...{ actor, t, close, done }} worker={d} />}
      {booking && (
        <EntryForm
          title={t("Refresher") + " · " + t(certificateKinds[booking.kind])}
          {...{ close, done, t }}
          save={(v, send) => send(`hse/worker-certs/${booking.id}/refresher`, { version: booking.version, on: v.on })}
        >
          <label>
            {t("Day of the refresher")}
            <input name="on" type="date" required min={todayIST()} defaultValue={booking.refresherOn ?? ""} />
          </label>
        </EntryForm>
      )}
      {["remove", "back"].includes(doing) && (
        <EntryForm
          title={t(doing === "remove" ? "Put on the removal list" : "Let work here again")}
          {...{ close, done, t }}
          save={(v, send) =>
            send(`hse/workers/${d.id}/state`, {
              version: d.version,
              state: doing === "remove" ? "REMOVED" : "ACTIVE",
              reason: v.reason,
            })
          }
        >
          <p>
            {t(
              doing === "remove"
                ? "The gate refuses this worker and no permit takes them until the Safety Manager lifts it."
                : "The gate lets this worker in again when the papers are valid.",
            )}
          </p>
          <label>
            {t("Reason")}
            <textarea name="reason" maxLength={300} required={doing === "remove"} />
          </label>
        </EntryForm>
      )}
      {doing === "medical" && <MedicalForm {...{ d, close, done, t }} />}
    </div>
  );
}
const Period = ({ t, from = "Issued on" }) => (
  <div className="sitePair">
    <label>
      {t(from)}
      <input name="from" type="date" required max={todayIST()} />
    </label>
    <label>
      {t("Valid until")}
      <input name="validTo" type="date" required />
    </label>
  </div>
);
function MedicalForm({ d, close, done, t }) {
  const [result, choose] = useState("FIT");
  return (
    <EntryForm
      title={t("New medical check")}
      {...{ close, done, t }}
      save={(v, send) =>
        send(`hse/workers/${d.id}/medical`, {
          result,
          from: v.from,
          validTo: v.validTo,
          notTypes: Object.keys(permitCodes).filter((k) => v["not-" + k]),
        })
      }
    >
      <p>{t("Only the result and its date. What the doctor found stays with the doctor.")}</p>
      <label>
        {t("Result")}
        <select value={result} onChange={(e) => choose(e.target.value)}>
          {Object.entries(fitness).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {result === "RESTRICTED" && (
        <fieldset className="optPicks">
          <legend>{t("Not allowed")}</legend>
          {Object.entries(permitCodes).map(([k, label]) => (
            <label key={k}>
              <input type="checkbox" name={"not-" + k} /> {t(label)}
            </label>
          ))}
        </fieldset>
      )}
      <Period t={t} from="Checked on" />
    </EntryForm>
  );
}
const SiteField = ({ sites, t, choose = undefined }) =>
  sites.length > 1 && (
    <label>
      {t("Project")}
      <select name="projectId" required onChange={(e) => choose?.(e.target.value)}>
        {sites.map((p) => (
          <option key={p.code} value={p.code}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
// From the page of a worker, or from the list with the code on the card.
function CertificateForm({ actor, worker = null, sites = [], close, done, t }) {
  const [files, change] = useState([]);
  async function save(v, send) {
    const projectId = worker?.projectId ?? v.projectId ?? sites[0].code;
    let id = worker?.id;
    if (!id) {
      const code = v.code.trim().toUpperCase(),
        found = await api("hse/workers", { query: { projectId, q: code, size: 100 } });
      id = found.rows.find((w) => w.code === code)?.id;
      if (!id) throw Error("This card is not known at this site");
    }
    if (!files.length) throw Error("Add the photo of the certificate");
    const [fileId] = await uploadAll(
      actor,
      files.map((f) => ({ ...f, photo: { ...f.photo, facts: { ...f.photo.facts, projectId, purpose: "OTHER" } } })),
    );
    return send("hse/worker-certs", {
      workerId: id,
      kind: v.kind,
      number: v.number,
      issuedBy: v.issuedBy,
      from: v.from,
      validTo: v.validTo,
      fileId,
    });
  }
  return (
    <EntryForm title={t("Add certificate")} {...{ close, save, t }} done={(w) => done(w.id)}>
      {!worker && (
        <>
          <SiteField sites={sites} t={t} />
          <label>
            {t("Code on the card")}
            <input name="code" required maxLength={30} autoCapitalize="characters" autoComplete="off" />
          </label>
        </>
      )}
      <label>
        {t("Certificate")}
        <select name="kind" required defaultValue="">
          <option value="" disabled>
            {t("Choose")}
          </option>
          {Object.entries(certificateKinds).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <div className="sitePair">
        <label>
          {t("Number")}
          <input name="number" required maxLength={60} />
        </label>
        <label>
          {t("Issued by")}
          <input name="issuedBy" required maxLength={200} />
        </label>
      </div>
      <Period t={t} />
      <FilePick {...{ actor, files, change, t }} projectId={worker?.projectId ?? sites[0]?.code} label="Certificate" many={false} />
    </EntryForm>
  );
}
function WorkerForm({ sites, close, done, t }) {
  const [project, choose] = useState(sites[0].code);
  return (
    <EntryForm
      title={t("Add worker")}
      {...{ close, t }}
      done={(w) => done(w.id)}
      save={(v, send) =>
        send("hse/workers", {
          projectId: project,
          code: v.code.trim().toUpperCase(),
          name: v.name,
          trade: v.trade,
          ...(v.firm && { subcontractorId: v.firm }),
        })
      }
    >
      <p>{t("A worker whom HR knows comes by the first card at the gate. Add here only who is not there.")}</p>
      <SiteField {...{ sites, choose, t }} />
      <label>
        {t("Subcontractor")}
        <select name="firm" key={project}>
          <option value="">{t("Our own worker")}</option>
          {sites
            .find((p) => p.code === project)
            .firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
        </select>
      </label>
      <div className="sitePair">
        <label>
          {t("Code on the card")}
          <input name="code" required maxLength={30} autoCapitalize="characters" autoComplete="off" />
        </label>
        <label>
          {t("Trade")}
          <input name="trade" required maxLength={60} />
        </label>
      </div>
      <label>
        {t("Name")}
        <input name="name" maxLength={200} />
      </label>
    </EntryForm>
  );
}
