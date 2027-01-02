// One test with its stages: the cube sets of a pour at one age, or one test of a
// material. The server says what this person can do now.
import { useState } from "react";
import { Boxes, FlaskConical, Layers, PackageCheck } from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts } from "../site/deskParts";
import {
  CubeForm,
  DecideForm,
  limitWords,
  MaterialForm,
  MissedForm,
  ReportForm,
  SampleForm,
  SendForm,
} from "./testForms";
import { PackForm } from "./externalForms";
import { cubeTestType, materialTestType } from "../../../shared/qaTests";
import { ProtocolButton } from "./QaProtocol";
import { Paper, planWord, StageList, StageWord, strength, testName } from "./testParts";
const verdict = (x, d) =>
  x.passed === null
    ? x.testedOn && d.ageDays
      ? d.ageDays === 7
        ? "7-day result, only shows the way"
        : "Only shows the way"
      : null
    : x.passed
      ? "Passed"
      : "Failed";
const by = (name, at) => name && [name, at && fullDate(at)].filter(Boolean).join(" · ");
function TestFacts({ x, d, t }) {
  return (
    <>
      <Facts
        rows={[
          [
            t("Test due"),
            x.dueOn &&
              fullDate(x.dueOn) +
                (x.lateDays ? ` · ${t("Late by")} ${x.lateDays} ${t("days")}` : ""),
          ],
          [t("Standard"), x.standard],
          [t("Sample taken"), by(x.sampledBy, x.sampledOn)],
          [t("Laboratory"), x.sentOn && by(x.laboratory, x.sentOn)],
          [t("Test request number"), x.labReference],
          [t("Tested"), by(x.testedBy, x.testedOn)],
          [t("Machine"), x.machine],
          ...x.limits.map((l) => [
            t(l.label),
            x.testedOn && `${strength(x.values[l.key])} ${l.unit}`,
          ]),
          [
            t("Average"),
            x.meanMilli !== null && x.meanMilli !== undefined && strength(x.meanMilli) + " MPa",
          ],
          [
            t("Result"),
            verdict(x, d) && (
              <span data-tone={x.passed === false ? "bad" : undefined}>
                {t(verdict(x, d))}
                {x.ncrNo ? " · " + x.ncrNo : ""}
              </span>
            ),
          ],
          [t("Remark"), x.remark],
          [t("Checked by"), by(x.checkedBy, x.checkedAt)],
          [t(x.stage === "MISSED" ? "Closed by" : "Approved by"), by(x.approvedBy, x.approvedAt)],
          [t("With"), x.with.join(", ")],
          [t("Why it was missed"), x.missedReason],
        ].map(([k, v]) => [k, v || null])}
      />
      {x.limits.length > 0 && !x.testedOn && (
        <p className="siteNote">
          {x.limits.map((l) => `${t(l.label)}: ${limitWords(l, t)}`).join(" · ")}
        </p>
      )}
      {x.sentBack && !x.testedOn && (
        <p className="siteWarn" role="note">
          <b>{t("Sent back")}</b> · {t(x.sentBack)}
        </p>
      )}
    </>
  );
}
function CubeTable({ x, t }) {
  if (!x.testedOn) return null;
  const rows = x.cubes.length ? x.cubes : x.strengthsMilli.map((s, i) => ({ no: i + 1, strengthMilli: s }));
  return (
    <div className="qaScroll">
      <table className="siteSums qaCubes">
        <thead>
          <tr>
            <th>{t("Cube")}</th>
            {[...(x.cubes.length ? [t("Size, mm"), "kg/m³", "kN"] : []), "MPa"].map((h) => (
              <th key={h} className="num">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.no}>
              <th scope="row">
                {x.reference}/{c.no}
              </th>
              {x.cubes.length > 0 && (
                <>
                  <td className="num">
                    {c.lengthMm} × {c.widthMm} × {c.heightMm}
                  </td>
                  <td className="num">{c.densityKg.toLocaleString("en-IN")}</td>
                  <td className="num">{strength(c.loadN)}</td>
                </>
              )}
              <td className="num">{strength(c.strengthMilli)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
// What had to be cleared before the pour, and the tests that come after it.
function Element({ e, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={t("Element")} icon={Layers} summary={e.reference}>
        <Facts
          rows={[
            [t("Pour card"), e.reference + " · " + e.title],
            [t("Place"), e.location],
            [t("WBS code"), e.wbsCode],
          ]}
        />
        <h3 className="qaHeading">{t("Before the pour")}</h3>
        <ul className="siteLevels">
          {e.before.map((p) => (
            <li key={p.id}>
              <span>
                {p.title}
                {p.request && <small>{p.request}</small>}
              </span>
              <span className="siteState" data-tone={p.word === "Cleared" ? "good" : undefined}>
                {t(p.word)}
              </span>
            </li>
          ))}
        </ul>
        <h3 className="qaHeading">{t("After the pour")}</h3>
        <ul className="siteLevels">
          {e.after.map((a) => (
            <li key={a.ageDays + a.dueOn}>
              <span>
                {t("Cubes")} {a.ageDays} {t("days")}
                <small>{fullDate(a.dueOn)}</small>
              </span>
              <span className="siteState" data-tone={a.weak ? "bad" : a.done === a.sets ? "good" : undefined}>
                {t("Approved")} {a.done}/{a.sets}
              </span>
            </li>
          ))}
        </ul>
        <p className="siteNote">{t("These tests come after the pour and never hold it.")}</p>
      </DeskSection>
    </section>
  );
}
const forms = {
  sample: SampleForm,
  send: SendForm,
  cube: CubeForm,
  material: MaterialForm,
  report: ReportForm,
  missed: MissedForm,
  approve: DecideForm,
  return: DecideForm,
};
export function TestDetail({ actor, d, phone, refresh, openLot, openSample = null, scan = null, t }) {
  const scannedSets = scan ? d.tests.filter((x) => x.canEnter) : [],
    [doing, act] = useState(scannedSets.some((x) => x.recordId === scan?.testId) ? { k: "cube", list: scannedSets } : null),
    // Where the page of the samples is there, the package is sealed and followed on it.
    packs = !!openSample && doing?.k === "send",
    which = (flag) => d.tests.filter((x) => x[flag]),
    // One press decides sets of one stage only.
    approve = which("canApprove").filter((x, _i, all) => x.stage === all[0].stage),
    buttons = [
      ["approve", approve[0]?.stage === "TESTED" ? "Check" : "Approve", approve],
      ["sample", "Take sample", which("canSample")],
      [d.kind, "Enter results", which("canEnter")],
      ["send", openSample ? "Pack and send" : "Send to laboratory", which("canSend")],
      ["return", "Send back", which("canReturn")],
      ["report", "Upload report", which("canReport")],
      ["missed", "Close as missed", which("canMissed")],
    ]
      .filter(([, , list]) => list.length)
      .map(([k, label, list], i) => (
        <button
          key={k}
          type="button"
          className={i ? undefined : "primary"}
          onClick={() => act({ k, list })}
        >
          {t(label)}
        </button>
      )),
    Form = doing && forms[doing.k],
    done = () => {
      act(null);
      refresh();
    };
  return (
    <>
      <div className="siteList siteScroll" data-test={d.tests[0].id}>
        <section className="siteCard">
          <DeskSection
            title={testName(d.ageDays ? d : d.tests[0], t)}
            icon={FlaskConical}
            count={d.tests.length > 1 ? d.tests.length : null}
          >
            <div className="siteHead">
              <h3>{d.place ?? planWord(d.title, t)}</h3>
              <StageWord x={d.tests[0]} t={t} />
            </div>
            <Facts
              rows={[
                [t("Lot"), d.lot?.reference],
                [t("Supplier"), d.lot?.supplier],
                [t("WBS code"), d.wbsCode],
                [
                  t("Limit at 28 days"),
                  d.limitMilli
                    ? strength(d.limitMilli) +
                      " MPa" +
                      (d.ruleConfirmed ? "" : " · " + t("to confirm with the Quality Manager"))
                    : null,
                ],
                [t("Cube sets"), d.sets > 1 ? d.sets : null],
              ]}
            />
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
            {openSample && d.tests[0].sample && (
              <div className="siteButtons">
                <button type="button" onClick={() => openSample(d.tests[0].sample.id)}>
                  <PackageCheck size={15} aria-hidden="true" />
                  {d.tests[0].sample.reference}
                </button>
              </div>
            )}
            {d.lot && (
              <div className="siteButtons">
                <button type="button" onClick={() => openLot(d.lot.id)}>
                  <Boxes size={15} aria-hidden="true" />
                  {t("Open lot")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
        {d.tests.map((x) => (
          <section key={x.id} className="siteCard" data-set={x.reference}>
            <DeskSection
              title={x.reference}
              icon={FlaskConical}
              summary={x.meanMilli ? strength(x.meanMilli) + " MPa" : t(x.missed ? "Missed" : "")}
              initial={d.tests.length < 4 || x.stage !== "PLANNED"}
            >
              <StageList x={x} t={t} />
              <TestFacts x={x} d={d} t={t} />
              {d.kind === "cube" && <CubeTable x={x} t={t} />}
              {x.photos.length > 0 && (
                <div className="sitePhotos">
                  {x.photos.map((p) => (
                    <a key={p.id} className="qaPhoto" href={p.url} target="_blank" rel="noreferrer">
                      <img src={p.preview} alt={t("Photo of the sample")} />
                    </a>
                  ))}
                </div>
              )}
              <Paper file={x.report} earlier={x.earlierFiles} name="Report of the laboratory" t={t} />
              <div className="siteButtons">
                <ProtocolButton {...{ actor, t }} docType={d.kind === "cube" ? cubeTestType : materialTestType} docId={x.recordId} projectId={d.projectId} />
              </div>
            </DeskSection>
          </section>
        ))}
        {d.element && <Element e={d.element} t={t} />}
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {packs && (
        <PackForm
          {...{ actor, t }}
          projects={[{ code: d.projectId, name: d.projectId }]}
          project={d.projectId}
          chosen={doing.list.map((x) => x.recordId)}
          close={() => act(null)}
          done={(x) => openSample(x.id)}
        />
      )}
      {Form && !packs && (
        <Form
          {...{ actor, d, t, done }}
          x={doing.list[0]}
          tests={doing.list}
          action={doing.k}
          scan={scan}
          close={() => act(null)}
        />
      )}
    </>
  );
}
