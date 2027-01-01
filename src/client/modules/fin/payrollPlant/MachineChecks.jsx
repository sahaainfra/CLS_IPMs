import { Fuel, KeyRound, Truck } from "lucide-react";
import { meterUnits } from "../../../../shared/finCentres";
import { dieselWords, rateWords } from "../../../../shared/finPayrollPlant";
import { cash } from "../../../../shared/rupees";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { Figures, percent, quantity, Result, State } from "../centres/parts";
import { Fact, Word } from "./PayrollChecks";
// Each machine: its hours in the books, what it earned and cost, where it worked,
// and its diesel. A hired machine shows its bill, which is in the books once.
const rateTones = { COVERS: "good", BELOW: "bad", OPEN: "wait" };
const dieselTones = {
  EQUAL: "good",
  WITHIN: "good",
  DIFFERS: "bad",
  NOT_LOGGED: "bad",
  NOT_ISSUED: "bad",
};
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export function MachineChecks({ d, t }) {
  const group = (title, icon, rows, Card) =>
    rows.length > 0 && (
      <section className="accCard" data-group={title}>
        <DeskSection title={t(title)} icon={icon} count={rows.length}>
          <div className="payCards">
            {rows.map((r) => (
              <Card key={r.source ? r.id + r.machineId : r.id} {...{ r, t }} />
            ))}
          </div>
        </DeskSection>
      </section>
    );
  return (
    <>
      <Figures
        t={t}
        rows={[
          ["Hire earned", cash(sum(d.own, "revenuePaise"))],
          ["Running cost", cash(sum(d.own, "costPaise"))],
          ["Hired machines in the books", cash(sum(d.hired, "booksPaise"))],
          ["Diesel to look at", d.flagged, d.flagged ? "bad" : "good"],
        ]}
      />
      {group("Own machines", Truck, d.own, Own)}
      {group("Hired machines", KeyRound, d.hired, Hired)}
      {group("Diesel of other machines", Fuel, d.others, Other)}
      {!d.own.length && !d.hired.length && !d.others.length && (
        <p className="accNote">{t("No machine has a figure in this month")}</p>
      )}
    </>
  );
}
const Head = ({ name, code, project }) => (
  <header>
    <b>{name}</b>
    <small>{[code, project].filter(Boolean).join(" · ")}</small>
  </header>
);
const Works = ({ works, t }) =>
  works.length > 0 && (
    <Fact label="By work (WBS)" t={t}>
      <ul className="payWorks">
        {works.map((w) => (
          <li key={w.wbs ?? ""}>
            <span>{w.wbs ?? t("Without a work")}</span>
            <span className="postMoney">{cash(w.paise)}</span>
          </li>
        ))}
      </ul>
    </Fact>
  );
const Diesel = ({ d, t }) =>
  d && (
    <Fact label="Diesel, store and log" t={t}>
      <span>
        {quantity(d.storeMilli)} / {quantity(d.logMilli)} {t("L")}
        {d.shareBp ? " · " + percent(d.shareBp) : ""}
      </span>{" "}
      <Word of={d.word} words={dieselWords} tones={dieselTones} t={t} />
    </Fact>
  );
const Own = ({ r, t }) => (
  <article data-machine={r.code}>
    <Head {...r} />
    <dl className="centreFacts">
      {r.word === "OPEN" ? (
        // A month that is not charged has no result: its cost waits with it.
        <Fact label="Charged" t={t}>
          <Word of={r.word} words={rateWords} tones={rateTones} t={t} />
        </Fact>
      ) : (
        <>
          <Fact label="Charged" t={t}>
            {quantity(r.quantityMilli)} {t(meterUnits[r.meter])}
          </Fact>
          <Fact label="Hire earned" t={t}>
            {cash(r.revenuePaise)}
          </Fact>
          <Fact label="Running cost" t={t}>
            {cash(r.costPaise)}
          </Fact>
          <Fact label="Result" t={t}>
            <Result paise={r.resultPaise} t={t} />
            <Word of={r.word} words={rateWords} tones={rateTones} t={t} />
          </Fact>
        </>
      )}
      <Works works={r.works} t={t} />
      <Diesel d={r.diesel} t={t} />
    </dl>
  </article>
);
const Hired = ({ r, t }) => (
  <article data-hire={r.number}>
    <Head
      name={r.machine}
      code={r.code}
      project={[r.project, r.owner].filter(Boolean).join(" · ")}
    />
    <dl className="centreFacts">
      <Fact
        label={r.source === "PLANT" ? "Bill of Machinery" : "Bill in Accounts"}
        t={t}
      >
        {r.number} · {cash(r.paise)}
      </Fact>
      <Fact label="In the books" t={t}>
        {r.journal ? r.journal + " · " + cash(r.booksPaise) : ""}
        {!r.journal && (
          <State tone={r.reason ? "bad" : "wait"}>
            {t(r.reason ?? "Waiting for the books")}
          </State>
        )}
      </Fact>
      <Works works={r.works} t={t} />
      <Diesel d={r.diesel} t={t} />
    </dl>
  </article>
);
const Other = ({ r, t }) => (
  <article data-other={r.code}>
    <Head {...r} />
    <dl className="centreFacts">
      <Diesel d={r.diesel} t={t} />
    </dl>
  </article>
);
