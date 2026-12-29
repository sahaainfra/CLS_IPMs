// One lot of material: the certificate first, then its tests with their stages,
// where the material went, and the decision of the Quality Manager.
import { useState } from "react";
import { Boxes, FileText, FlaskConical, Truck } from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import { lotStates } from "../../../shared/qaTests";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, quantity } from "../site/deskParts";
import {
  AcceptForm,
  CertificateForm,
  MaterialForm,
  RejectForm,
  SampleForm,
} from "./testForms";
import { Paper, planWord, StageMark } from "./testParts";
const lotTone = (state) =>
  ({ ACCEPTED: "good", REJECTED: "bad" })[state];
export const LotWord = ({ state, t }) => (
  <span className="siteState" data-tone={lotTone(state)} data-lot={state}>
    {t(lotStates[state])}
  </span>
);
export function LotDetail({ actor, d, phone, refresh, openTest, hasPath, t }) {
  const [doing, act] = useState(null),
    live = d.tests.filter((x) => x.stage !== "CANCELLED" && !x.optional),
    done = live.filter((x) => x.stage === "APPROVED").length,
    sample = d.tests.find((x) => x.canSample),
    result = d.tests.find((x) => x.canEnter),
    buttons = [
      d.canDecide && !d.acceptStop && ["accept", "Accept lot"],
      sample && ["sample", "Take sample", sample],
      result && ["result", "Enter results", result],
      d.canDecide && ["reject", "Reject lot"],
      d.canCertificate && ["certificate", d.certificate ? "Change certificate" : "Add certificate"],
    ]
      .filter(Boolean)
      .map(([k, label, x], i) => (
        <button key={k} type="button" className={i ? undefined : "primary"} onClick={() => act({ k, x })}>
          {t(label)}
        </button>
      )),
    // The forms of a test read its project, the day and the lists of the laboratory.
    test = { ...d, kind: "material", lot: d, tests: [] },
    props = {
      actor,
      t,
      close: () => act(null),
      done: () => {
        act(null);
        refresh();
      },
    };
  return (
    <>
      <div className="siteList siteScroll" data-lotref={d.reference}>
        <section className="siteCard">
          <DeskSection title={d.reference} icon={Boxes} summary={quantity(d.quantityMilli, d.unit)}>
            <div className="siteHead">
              <h3>{d.item}</h3>
              <LotWord state={d.state} t={t} />
            </div>
            <Paper file={d.certificate} earlier={d.earlierFiles} name={d.certificateName ?? "Certificate"} t={t} />
            <Facts
              rows={[
                [t("Supplier"), d.supplier],
                [t("Received"), fullDate(d.receivedOn)],
                [t("GRN"), d.grnNo],
                [t("Brand or mill"), d.brand],
                [t("Heat or batch number"), d.batchNo],
                [t("Certificate number"), d.certificateNo],
                [t("Left in the store"), quantity(d.leftMilli, d.unit)],
                [t("Test plan"), t(d.plan.title) + " · " + t("Revision") + " " + d.plan.revision],
                [
                  t(d.state === "REJECTED" ? "Rejected by" : "Accepted by"),
                  d.decidedBy && d.decidedBy + " · " + fullDate(d.decidedAt),
                ],
                [t("Reason"), d.reason],
                [
                  t("What follows"),
                  d.nextStep && (d.nextStep === "NCR" ? t("Return and NCR") + " · " + (d.ncrNo ?? "") : t("Return only")),
                ],
              ].map(([k, v]) => [k, v || null])}
            />
            {!d.certificate && d.certificateName && (
              <p className="siteWarn" role="note">
                {t(d.certificateName)}: {t("not uploaded yet")}
              </p>
            )}
            {d.canDecide && d.acceptStop && <p className="siteNote">{t(d.acceptStop)}</p>}
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
            {d.grnPath && hasPath("/inv/grn") && (
              <div className="siteButtons">
                <button
                  type="button"
                  onClick={() => {
                    location.hash = "#" + d.grnPath;
                  }}
                >
                  <FileText size={15} aria-hidden="true" />
                  {t("Open receipt")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("Tests")} icon={FlaskConical} summary={`${done}/${live.length} ${t("approved")}`}>
            <ul className="siteRows">
              {d.tests.map((x) => (
                <li key={x.id}>
                  <button type="button" className="workRow sitePick deskRow" data-testref={x.reference} onClick={() => openTest(x.id)}>
                    <span>
                      <b>{planWord(x.title, t)}</b>
                      <small>
                        {[
                          x.lab ? t("Outside laboratory") : t("Site laboratory"),
                          x.labReference,
                          x.dueOn && x.stage !== "CANCELLED" && t("Test due") + " " + fullDate(x.dueOn),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    {x.stage === "CANCELLED" ? (
                      <span className="siteState">{t("Not needed")}</span>
                    ) : (
                      <StageMark x={x} t={t} />
                    )}
                  </button>
                </li>
              ))}
              {d.coveredBy.map((x) => (
                <li key={x.id}>
                  <button type="button" className="workRow sitePick deskRow" data-cover={x.reference} onClick={() => openTest(x.id)}>
                    <span>
                      <b>{planWord(x.title, t)}</b>
                      <small>{t("Test that covers this lot") + " · " + x.reference}</small>
                    </span>
                    <span className="siteState" data-tone={x.approved ? "good" : undefined}>
                      {t(x.approved ? "Approved" : "Not approved yet")}
                    </span>
                  </button>
                </li>
              ))}
              {!d.tests.length && !d.coveredBy.length && (
                <li>
                  <p className="siteNote">{t("The plan asks only for the certificate.")}</p>
                </li>
              )}
            </ul>
          </DeskSection>
        </section>
        {d.usedIn.length > 0 && (
          <section className="siteCard">
            <DeskSection title={t("Used in")} icon={Truck} count={d.usedIn.length} initial={d.state === "REJECTED"}>
              <ul className="siteLevels">
                {d.usedIn.map((u, i) => (
                  <li key={i}>
                    <span>
                      {u.docNo}
                      <small>{[u.wbsCode, fullDate(u.on)].filter(Boolean).join(" · ")}</small>
                    </span>
                    <b>{quantity(u.quantityMilli, d.unit)}</b>
                  </li>
                ))}
              </ul>
            </DeskSection>
          </section>
        )}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {doing?.k === "accept" && <AcceptForm lot={d} {...props} />}
      {doing?.k === "reject" && <RejectForm lot={d} {...props} />}
      {doing?.k === "certificate" && <CertificateForm lot={d} {...props} />}
      {doing?.k === "sample" && <SampleForm d={test} x={doing.x} {...props} />}
      {doing?.k === "result" && <MaterialForm d={test} x={doing.x} {...props} />}
    </>
  );
}
