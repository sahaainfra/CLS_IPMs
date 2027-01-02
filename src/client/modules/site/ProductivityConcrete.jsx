// Concrete by place: what is approved, what came, what went back and what is still
// to come. The requests and the loads are those of the batching plant.
import { useState } from "react";
import { Truck } from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { ItemWait } from "./DeskItem";
import { amount, quantity, shortDay } from "./deskParts";
import { Period } from "./productivityParts";
const notes = (r, t) =>
  [
    !r.approved && t("Not approved") + " " + amount(r.askedMilli),
    r.notTakenMilli > 0 && t("Closed with less") + " " + amount(r.notTakenMilli),
    r.overMilli > 0 && t("More than asked") + " " + amount(r.overMilli),
  ].filter(Boolean);
export function ConcreteSupply({ t, project, tell }) {
  const [period, span] = useState({ kind: "", from: "", to: "" }),
    [place, pick] = useState(""),
    narrow = usePhone(899),
    asked = {
      ...(period.from && { from: period.from }),
      ...(period.to && { to: period.to }),
      ...(place && { place }),
    },
    { data, error } = useServerData(
      true,
      "site/productivity/concrete",
      "",
      { projectId: project, ...asked },
      "",
      true,
    );
  return (
    <>
      <Period
        {...{ t, period, data }}
        future
        // Another period has other places: the choice of before would hide its rows.
        choose={(next) => {
          span(next);
          pick("");
          tell({ from: next.from, to: next.to });
        }}
      />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <section className="siteCard" data-concrete>
          <DeskSection title={t("Concrete supply")} icon={Truck} count={data.rows.length}>
            <div className="siteForm outputPlace">
              <label>
                {t("Place")}
                <select
                  aria-label={t("Place")}
                  value={place}
                  onChange={(e) => {
                    pick(e.target.value);
                    tell({ ...asked, place: e.target.value });
                  }}
                >
                  <option value="">{t("All places")}</option>
                  {data.places.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <dl className="measureFigures outputTotals">
              {[
                ["Approved", data.total.demandMilli],
                ["Received", data.total.receivedMilli],
                ["On the way", data.total.onWayMilli],
                ["To come", data.total.toComeMilli],
                ["Sent back", data.total.backMilli],
                ["Not approved", data.total.notApprovedMilli],
              ].map(([label, milli]) => (
                <div key={label} data-total={label}>
                  <dt>{t(label)}</dt>
                  <dd>{quantity(milli, "m³")}</dd>
                </div>
              ))}
            </dl>
            {!data.rows.length ? (
              <p className="siteNote" role="status">
                {t("No concrete request in this time")}
              </p>
            ) : narrow ? (
              <ul className="siteRows">
                {data.rows.map((r) => (
                  <li key={r.id} data-request={r.number}>
                    <div className="workRow deskRow">
                      <span>
                        <small>
                          {shortDay(r.day)} · {r.number} · {r.grade}
                        </small>
                        <b>{r.place}</b>
                        {r.approved && (
                          <small>
                            {t("Received")} {amount(r.receivedMilli)} · {t("On the way")}{" "}
                            {amount(r.onWayMilli)}
                          </small>
                        )}
                        {r.backMilli > 0 && (
                          <small>
                            {t("Sent back")} {amount(r.backMilli)}
                          </small>
                        )}
                        {notes(r, t).map((n) => (
                          <small key={n}>{n}</small>
                        ))}
                      </span>
                      <span className="measureEnd">
                        {r.approved && (
                          <>
                            <small>{t("To come")}</small>
                            <b>{quantity(r.toComeMilli, r.unit)}</b>
                            <small>/ {amount(r.demandMilli)}</small>
                          </>
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <table className="siteSums">
                <thead>
                  <tr>
                    <th>{t("Place")}</th>
                    <th>{t("Day")}</th>
                    <th className="num">{t("Approved m³")}</th>
                    <th className="num">{t("Received m³")}</th>
                    <th className="num">{t("On the way m³")}</th>
                    <th className="num">{t("To come m³")}</th>
                    <th className="num">{t("Sent back m³")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id} data-request={r.number}>
                      <th scope="row">
                        {r.place}
                        <small>
                          {[r.number, r.grade, r.elements.join(", "), ...notes(r, t)]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </th>
                      <td>{fullDate(r.day)}</td>
                      <td className="num">{r.approved ? amount(r.demandMilli) : "—"}</td>
                      <td className="num">{amount(r.receivedMilli)}</td>
                      <td className="num">{amount(r.onWayMilli)}</td>
                      <td className="num">{r.approved ? amount(r.toComeMilli) : "—"}</td>
                      <td className="num">{amount(r.backMilli)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </DeskSection>
        </section>
      )}
    </>
  );
}
