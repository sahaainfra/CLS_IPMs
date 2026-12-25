import { useState, useRef, useEffect } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { ApiState } from "../../platform/workdesk/ApiState";
import { pageSetup, titles } from "../../platform/print/printStandard";
import { labels } from "../../platform/print/signOff";
import { sample } from "../../platform/print/reportDocument";
import { PaperFormats } from "./PaperFormats";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { ReportPhoneView } from "../../platform/print/ReportPhoneView";
import { useLetterhead, logoUrl } from "../../platform/print/useLetterhead";
import "./printSettings.css";

function Box({ box, settings, t, index }) {
  const initial = Array.isArray(box.role) ? box.role.join(",") : box.role;
  const [role, select] = useState(initial);
  const people = settings.people.filter(
    (p, i, all) => all.findIndex((u) => u.id === p.id) === i,
  );
  const person = (p) => (
    <option value={p.id} key={p.id}>
      {p.name}
    </option>
  );
  return (
    <fieldset>
      <legend>{t(labels[index])}</legend>
      <label>
        {t("Role")}
        <select
          name={"role" + index}
          value={role}
          onChange={(e) => select(e.target.value)}
        >
          {initial.includes(",") && (
            <option value={initial}>{box.designation}</option>
          )}
          {settings.roles.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Named person")}
        <select
          name={"person" + index}
          key={role}
          defaultValue={role === initial ? box.personId || "" : ""}
        >
          <option value="">{t("By role")}</option>
          {settings.people
            .filter((p) => role.split(",").includes(p.role))
            .map(person)}
        </select>
      </label>
      <label>
        {t("Deputy")}
        <select name={"deputy" + index} defaultValue={box.deputyId || ""}>
          <option value="">{t("None")}</option>
          {people.map(person)}
        </select>
      </label>
    </fieldset>
  );
}
function Editor({ reportKey, chain, settings, t, reload }) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(null);
  const request = useRef(null);
  async function submit(e) {
    e.preventDefault();
    const input = new FormData(e.currentTarget);
    const boxes = labels.map((_, i) => {
      const role = String(input.get("role" + i)).split(",");
      return {
        role: role.length === 1 ? role[0] : role,
        personId: input.get("person" + i) || null,
        deputyId: input.get("deputy" + i) || null,
      };
    });
    const body = {
      boxes,
      effectiveFrom: input.get("date"),
      limitPaise: Math.round(Number(input.get("limit")) * 100),
      version: chain.version ?? 0,
    };
    const signature = JSON.stringify(body);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    fail(null);
    try {
      await api("core/signoff-chains/" + reportKey, {
        method: "PUT",
        body,
        key: request.current.key,
      });
      reload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="chainEditor">
      <summary>{t("Edit chain")}</summary>
      <form onSubmit={submit}>
        {chain.roles.map((role, i) => (
          <Box
            key={i}
            index={i}
            box={
              chain.boxes?.[i] ?? { role, designation: chain.designations[i] }
            }
            settings={settings}
            t={t}
          />
        ))}
        <label>
          {t("Amount limit (₹)")}
          <input
            type="number"
            required
            min="0"
            step="0.01"
            name="limit"
            defaultValue={(chain.limitPaise ?? 0) / 100}
          />
        </label>
        <label>
          {t("Effective from")}
          <input
            type="date"
            name="date"
            required
            defaultValue={settings.today}
          />
        </label>
        <p>{t("Company Settings owner → Director")}</p>
        {error && (
          <div role="alert">
            <ApiState error={error} t={t} />
            {error.status === 409 && (
              <button type="button" onClick={reload}>
                {t("Reload")}
              </button>
            )}
          </div>
        )}
        <button className="primary" disabled={busy}>
          {t(error ? "Try again" : "Submit for approval")}
        </button>
      </form>
    </details>
  );
}
function ReportHeader({ header, settings, t }) {
  const [image, setImage] = useState(null);
  const id = settings.logoFileId ?? header.logoFileId;
  useEffect(() => {
    let live = true;
    if (id)
      logoUrl(id)
        .then((url) => {
          if (live) setImage(url);
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <section className="panel padBox">
      <h2>{t("Company details on every report")}</h2>
      <p>{t("Taken from the Company tab. Change them there.")}</p>
      <div className="letter" style={{ borderColor: settings.headerColour }}>
        {image ? (
          <img width="40" height="40" src={image} alt="" />
        ) : (
          <b>{header.logo}</b>
        )}
        <div>
          <strong>{header.name}</strong>
          <p>{header.address}</p>
          <p>
            {["GSTIN", "PAN", "CIN"]
              .filter((k) => settings["show" + k[0] + k.slice(1).toLowerCase()])
              .map((k) => k + " " + (header[k.toLowerCase()] || "—"))
              .join(" · ")}
          </p>
        </div>
        <aside>
          <strong>{t("Report name")}</strong>
          <p>{t("Period · Project · Filters")}</p>
        </aside>
      </div>
    </section>
  );
}
export function PrintSettings({
  person,
  project,
  company,
  projects,
  t,
  language,
}) {
  const header = useLetterhead(true, company.name);
  const [attempt, refresh] = useState(0);
  const reload = () => refresh((n) => n + 1);
  const options = useServerData(
    true,
    "core/print-settings",
    "",
    undefined,
    String(attempt),
  );
  const rules = useServerData(
    true,
    "core/signoff-chains",
    "",
    undefined,
    String(attempt),
  );
  const settings = options.data,
    chains = rules.data;
  if (options.error || rules.error)
    return (
      <div>
        <ApiState t={t} error={options.error || rules.error} />
        <button onClick={reload}>{t("Try again")}</button>
      </div>
    );
  if (!settings || !chains)
    return (
      <div className="setupSkeleton" aria-busy="true">
        <div />
        <div />
        <div />
      </div>
    );
  const live = header.version ? header : company;
  const report = {
    ...sample(live, person, projects, project, chains.projects?.designations),
    key: "sample",
    t,
    printSettings: settings,
  };
  return (
    <div className="printColumns">
      <PaperFormats {...{ settings, t, language }} />
      <div>
        <ReportHeader header={live} settings={settings} t={t} />
        <section className="panel padBox">
          <h2>{t("Page set-up")}</h2>
          <p>{t("Each report picks portrait or landscape.")}</p>
          {Object.entries(pageSetup(settings)).map(([k, v]) => (
            <dl key={k}>
              <dt>{t(k)}</dt>
              <dd>{t(v)}</dd>
            </dl>
          ))}
        </section>
      </div>
      <div>
        <section className="panel padBox">
          <h2>{t("Sign-off chain for each report type")}</h2>
          <div className="chainHead">
            {["Report type", ...labels].map((l) => (
              <b key={l}>{t(l)}</b>
            ))}
          </div>
          <div className="chainGrid">
            {Object.entries(titles).map(([type, title]) => {
              const chain = chains[type];
              if (!chain) return null;
              return (
                <div key={type}>
                  <b>{t(title)}</b>
                  {chain.designations.map((name, i) => (
                    <span key={i}>
                      <small>{t(labels[i])}</small>
                      <strong>{t(name)}</strong>
                      {chain.boxes?.[i]?.person && (
                        <em>{chain.boxes[i].person}</em>
                      )}
                      {chain.boxes?.[i]?.deputy && (
                        <em>
                          {t("Deputy")} · {chain.boxes[i].deputy}
                        </em>
                      )}
                    </span>
                  ))}
                  {chain.limitPaise != null && (
                    <p>
                      {t("Amount limit (₹)")} ·{" "}
                      {(chain.limitPaise / 100).toLocaleString("en-IN")}
                    </p>
                  )}
                  {chain.scheduled && (
                    <p>
                      {t("Effective from")} · {chain.scheduled}
                    </p>
                  )}
                  {chain.pending ? (
                    <details className="chainEditor">
                      <summary>
                        {t(
                          chain.pending.status === "RETURNED"
                            ? "Returned"
                            : "Needs approval",
                        )}
                      </summary>
                      <ApprovalProtocol
                        docType="CORE_SIGNOFF"
                        docId={chain.pending.id}
                        language={language}
                        onChange={reload}
                      />
                    </details>
                  ) : (
                    settings.canManage && (
                      <Editor
                        reportKey={type}
                        {...{ chain, settings, t, reload }}
                      />
                    )
                  )}
                </div>
              );
            })}
          </div>
          {!settings.canManage && (
            <p>{t("Names, deputies and amount limits come in Step 24.")}</p>
          )}
        </section>
        <section className="panel padBox">
          <h2>{t("How the names are filled")}</h2>
          <ul>
            {[
              "The person who downloads or prints, with date and time.",
              "The approver on the record, for example the payroll run.",
              "The final approver on the record, or a blank to sign.",
              "From the staff record, else the role.",
            ].map((line, i) => (
              <li key={line}>
                <b>{t(labels[i] ?? "Designation")}</b> · {t(line)}
              </li>
            ))}
          </ul>
          <DownloadButtons report={report} t={t} both />
          <details>
            <summary>{t("Preview sample report")}</summary>
            <ReportPhoneView report={report} />
          </details>
        </section>
      </div>
    </div>
  );
}
