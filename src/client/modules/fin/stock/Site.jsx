import { HardHat, ShieldCheck } from "lucide-react";
import { noTheory } from "../../../../shared/finStock";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { money, percent, State } from "../centres/parts";
import { fullDate } from "../words";
import { figure, Name, Table } from "./parts";
// What the works got from the stores, and the secured advance beside what it stands on.
export function Site({ d, t }) {
  return d.projects.map((p) => (
    <section className="accCard" key={p.id} data-project={p.id} data-keeps={p.keeps}>
      <DeskSection title={p.name} icon={HardHat} count={p.works.length}>
        <p className="accNote">
          {t(p.keeps ? "This project keeps stock at its works: what is issued and not built in yet is shown as stock there." : "An issue to a work is use in the books from its day. No stock is kept at the works.")}
        </p>
        {p.works.length ? (
          <Table
            name="works"
            rows={p.works.flatMap((w) => w.rows.map((r) => ({ ...r, work: w.work, name: w.name })))}
            keyOf={(r) => r.work + " " + r.code}
            columns={[
              ["Work", (r) => <Name name={r.name} small={r.work} />],
              ["Material", (r) => r.item],
              ["Issued", (r) => figure(r.issuedMilli, r.unit), true],
              ["Value", (r) => money(r.issuedPaise), true],
              ...(p.keeps
                ? [
                    ["Used in the work", (r) => (r.why ? t(noTheory[r.why]) : figure(r.builtMilli, r.unit)), true],
                    ["At the work", (r) => figure(r.siteMilli, r.unit), true],
                    ["Value at the work", (r) => money(r.sitePaise), true],
                  ]
                : []),
            ]}
            t={t}
          />
        ) : (
          <p className="accNote">{t("Nothing is issued to a work yet")}</p>
        )}
        {p.works.length > 0 && (
          <p className="stockSum" data-sum={p.keeps ? p.sitePaise : p.issuedPaise}>
            <span>{t(p.keeps ? "Stock at the works" : "Issued to the works")}</span>
            <b className="postMoney">{money(p.keeps ? p.sitePaise : p.issuedPaise)}</b>
          </p>
        )}
      </DeskSection>
      {p.secured && !p.secured.hidden && <Secured s={p.secured} t={t} />}
    </section>
  ));
}
function Secured({ s, t }) {
  const short = s.outstandingPaise > s.coverPaise;
  return (
    <div data-secured={s.outstandingPaise}>
      <DeskSection title={t("Secured advance of the client")} icon={ShieldCheck}>
        <dl className="centreFacts">
          {[
            ["Outstanding", money(s.outstandingPaise)],
            s.bill && ["Paid with the bill", s.bill.reference.split("/").at(-1) + " · " + fullDate(s.bill.on)],
            s.bill?.materials.length > 0 && ["Paid on", s.bill.materials.map((m) => m.name + " " + figure(m.quantityMilli, m.unit) + " × " + money(m.ratePaise)).join(", ")],
            ["These materials in the stores", money(s.valuePaise)],
            ["Covered at the share of the contract", money(s.coverPaise) + (s.shareBp ? " · " + percent(s.shareBp) : "")],
          ]
            .filter(Boolean)
            .map(([label, value]) => (
              <div key={label} data-fact={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        {s.materials.length > 0 && (
          <Table
            name="secured"
            rows={s.materials}
            keyOf={(r) => r.code}
            columns={[
              ["Material", (r) => <Name name={r.name} small={r.code} />],
              ["In the stores", (r) => figure(r.quantityMilli, r.unit), true],
              ["Rate", (r) => money(r.ratePaise), true],
              ["Value", (r) => money(r.valuePaise), true],
            ]}
            t={t}
          />
        )}
        {s.outstandingPaise > 0 && (
          <p className="stockWord">
            <State tone={short ? "bad" : "good"}>{t(short ? "The materials in the stores cover less than the advance" : "The materials in the stores cover the advance")}</State>
            {short && <span>{t("The next bill takes the whole advance back and pays it again on what is there.")}</span>}
          </p>
        )}
      </DeskSection>
    </div>
  );
}
