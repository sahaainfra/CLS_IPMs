// The laboratory: its machines with their calibration, and the tests that were
// ordered outside against the quality budget.
import { useState } from "react";
import { Gauge, IndianRupee, Plus } from "lucide-react";
import { equipmentKinds } from "../../../shared/qaTests";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { rupees } from "../site/deskParts";
import { EntryForm } from "./testParts";
const Calibration = ({ t, m = null }) => (
  <>
    <div className="sitePair">
      <label>
        {t("Calibrated on")}
        <input name="calibratedOn" type="date" required defaultValue="" />
      </label>
      <label>
        {t("Valid until")}
        <input name="validTo" type="date" required defaultValue="" />
      </label>
    </div>
    <label>
      {t("Certificate number")}
      <input name="certificateNo" maxLength={60} defaultValue={m?.certificateNo ?? ""} />
    </label>
  </>
);
const dates = (v) => ({
  calibratedOn: v.calibratedOn,
  validTo: v.validTo,
  certificateNo: v.certificateNo || null,
});
function MachineForm({ projects, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("Add machine")}
      save={(v, send) =>
        send("qa/lab-equipment", {
          projectId: v.projectId,
          reference: v.reference,
          kind: v.kind,
          make: v.make || null,
          serialNo: v.serialNo || null,
          ...dates(v),
        })
      }
    >
      <label>
        {t("Project")}
        <select name="projectId" required>
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Kind")}
        <select name="kind" required defaultValue="COMPRESSION">
          {Object.entries(equipmentKinds).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Number of the machine")}
        <input name="reference" required maxLength={30} />
      </label>
      <div className="sitePair">
        <label>
          {t("Make")}
          <input name="make" maxLength={80} />
        </label>
        <label>
          {t("Serial number")}
          <input name="serialNo" maxLength={60} />
        </label>
      </div>
      <Calibration t={t} />
    </EntryForm>
  );
}
export function Laboratory({ project, version, refresh, t }) {
  const [doing, act] = useState(null),
    { data, error } = useServerData(true, "qa/lab-equipment", "", { projectId: project }, String(version), true);
  if (!data) return error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
  const close = () => act(null),
    done = () => {
      close();
      refresh();
    };
  return (
    <div className="siteList">
      <section className="siteCard siteTable" data-machines>
        <DeskSection title={t("Machines and calibration")} icon={Gauge} count={data.rows.length}>
          {data.canEdit.length > 0 && (
            <div className="siteButtons">
              <button type="button" onClick={() => act({ add: true })}>
                <Plus size={15} aria-hidden="true" />
                {t("Add machine")}
              </button>
            </div>
          )}
          {data.rows.length ? (
            <table>
              <thead>
                <tr>
                  <th>{t("Machine")}</th>
                  <th>{t("Calibrated on")}</th>
                  <th>{t("Valid until")}</th>
                  <th>{t("Status")}</th>
                  {data.canEdit.length > 0 && <th>{t("Change")}</th>}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((m) => (
                  <tr key={m.id} data-machine={m.reference}>
                    <th scope="row">
                      {m.reference} · {t(equipmentKinds[m.kind])}
                      <small>{[m.projectId, m.make, m.certificateNo].filter(Boolean).join(" · ")}</small>
                    </th>
                    <td data-name={t("Calibrated on")}>{fullDate(m.calibratedOn)}</td>
                    <td data-name={t("Valid until")}>{fullDate(m.validTo)}</td>
                    <td data-name={t("Status")}>
                      <span
                        className="siteState"
                        data-tone={m.word === "Calibrated" ? "good" : m.word === "Calibration due" ? undefined : "bad"}
                      >
                        {t(m.word)}
                      </span>
                    </td>
                    {data.canEdit.length > 0 && (
                      <td className="siteButtons">
                        {m.canEdit && (
                          <button type="button" aria-label={t("New calibration") + " " + m.reference} onClick={() => act({ m })}>
                            {t("New calibration")}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="siteNote" role="status">
              {t("No machines yet")}
            </p>
          )}
        </DeskSection>
      </section>
      {data.costs.map((c) => (
        <section key={c.projectId} className="siteCard" data-costs={c.projectId}>
          <DeskSection title={t("Laboratory orders") + " · " + c.projectId} icon={IndianRupee} count={c.orders.length}>
            <ul className="siteLevels">
              {c.budget.map((h) => (
                <li key={h.head}>
                  <span>
                    {t(h.name)}
                    <small>
                      {t("Budget")} {rupees(h.budgetPaise)} · {t("Ordered")} {rupees(h.committedPaise)} · {t("Balance")}{" "}
                      {rupees(h.balancePaise)}
                    </small>
                  </span>
                  <span className="siteState" data-tone={h.word === "Over budget" ? "bad" : undefined}>
                    {t(h.word)}
                  </span>
                </li>
              ))}
              {c.orders.map((o) => (
                <li key={o.id} data-order={o.reference}>
                  <span>
                    {o.reference} · {o.title}
                    <small>
                      {[o.laboratory, t("Due by") + " " + fullDate(o.dueOn), t({ ORDERED: "Ordered", DONE: "Done", CANCELLED: "Cancelled" }[o.state])]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <b>{rupees(o.amountPaise)}</b>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      ))}
      {doing?.add && <MachineForm {...{ t, close, done }} projects={data.canEdit} />}
      {doing?.m && (
        <EntryForm
          {...{ t, close, done }}
          title={t("New calibration")}
          save={(v, send) => send("qa/lab-equipment/" + doing.m.id, { version: doing.m.version, ...dates(v) }, { method: "PUT" })}
        >
          <p>
            <b>{doing.m.reference}</b> · {t(equipmentKinds[doing.m.kind])}
          </p>
          <Calibration t={t} />
        </EntryForm>
      )}
    </div>
  );
}
