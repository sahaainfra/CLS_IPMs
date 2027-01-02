import {
  CalendarCheck,
  ClipboardCheck,
  FileText,
  MapPin,
  Receipt,
  ScrollText,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import {
  assetPaper,
  assetsPath,
  costParts,
  methods,
  paperKinds,
  ways,
} from "../../../../shared/finAssets";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { usePhone } from "../../../platform/workdesk/PageHeader";
import { useSend } from "../../proc/parts";
import { Loaded, Result } from "../centres/parts";
import { fullDate } from "../words";
import { PaperForm } from "./AssetForms";
import {
  AssetState,
  Confirmed,
  Fact,
  money,
  PaperState,
  percent,
  State,
  years,
} from "./parts";
// One asset: what it is, its two values, the papers of its machine, its costs, its
// depreciation and the papers with their approval. Its QR tag opens this page, and
// the person at the machine says here that it is there.
const open = ["SUBMITTED", "RETURNED"];
export function AssetPage({ tools, frame, id }) {
  const { go, scope, lang, t } = tools,
    phone = usePhone(699),
    [version, again] = useState(0),
    [form, edit] = useState(null),
    [checking, check] = useState(false),
    page = useServerData(
      true,
      "fin/assets/" + encodeURIComponent(id),
      "",
      {},
      String(version),
      true,
    ),
    d = page.data,
    reload = () => again((n) => n + 1),
    building = d?.state === "BUILDING",
    actions =
      d?.can.paper && !phone
        ? building
          ? [["USE", "Put to use"], ["COST", "Add a cost"]]
          : [["OUT", "Sell, scrap or lost"], ...(d.parent ? [] : [["MOVE", "Move to another project"]])]
        : [];
  return frame(
    <Loaded of={page} t={t}>
      {() => {
        const waits = d.papers.find((p) => open.includes(p.state));
        return (
          <>
            <section className="accCard assetHead">
              <div>
                <h2>{d.name}</h2>
                <p className="accNote">
                  {[d.number, d.machine?.code, d.projectName].filter(Boolean).join(" · ")}
                </p>
                <AssetState of={d.state} t={t} />
              </div>
              <figure className="assetTag">
                <QRCodeSVG
                  value={
                    window.location.origin +
                    "/#" +
                    assetsPath +
                    "?" +
                    new URLSearchParams({ project: d.project, id: d.id })
                  }
                  size={92}
                  title={say(lang, "QR tag of {number}", { number: d.number })}
                />
                <figcaption>{d.number}</figcaption>
              </figure>
            </section>
            {waits && (
              <section className="accCard" data-waits={waits.number}>
                <DeskSection title={t(paperKinds[waits.kind])} icon={ScrollText} summary={waits.number}>
                  <PaperFacts {...{ p: waits, lang, t }} />
                  <ApprovalProtocol
                    docType={assetPaper}
                    docId={waits.id}
                    language={lang}
                    maker={waits.mine ? { withdraw: () => {} } : undefined}
                    onChange={reload}
                  />
                </DeskSection>
              </section>
            )}
            <div className="assetColumns">
              <Values {...{ d, go, scope, lang, t }} />
              <MachinePapers {...{ d, lang, t }} />
            </div>
            <Costs {...{ d, lang, t }} />
            <Wear {...{ d, lang, t }} />
            <Papers {...{ d, lang, t }} />
            <Checks {...{ d, check, lang, t }} />
            {form && (
              <PaperForm
                kind={form}
                asset={d}
                {...{ lang, t }}
                close={() => edit(null)}
                done={() => {
                  edit(null);
                  reload();
                }}
              />
            )}
            {checking && (
              <CheckForm
                {...{ d, t }}
                close={() => check(false)}
                done={() => {
                  check(false);
                  reload();
                }}
              />
            )}
          </>
        );
      }}
    </Loaded>,
    {
      phoneAction: !!d?.can.check,
      primary: phone
        ? d?.can.check && (
            <button type="button" className="primary" onClick={() => check(true)}>
              <ClipboardCheck size={16} aria-hidden="true" />
              {t("Check at the machine")}
            </button>
          )
        : actions.slice(0, 1).map(([kind, label]) => (
            <button key={kind} type="button" className="primary" onClick={() => edit(kind)}>
              {t(label)}
            </button>
          ))[0],
      secondary: actions.slice(1).map(([kind, label]) => (
        <button key={kind} type="button" onClick={() => edit(kind)}>
          {t(label)}
        </button>
      )),
    },
  );
}
function Values({ d, go, scope, lang, t }) {
  const life = d.life,
    link = (x) => (
      <button type="button" className="accLink" onClick={() => go(assetsPath, "All", x.id, scope)}>
        {x.number} · {x.name}
      </button>
    );
  return (
    <section className="accCard" data-values="true">
      <DeskSection title={t("Values")} icon={Receipt}>
        <dl className="centreFacts">
          <Fact label="Cost" t={t}>{money(d.costPaise)}</Fact>
          <Fact label="Depreciation so far" t={t}>{money(d.wearPaise)}</Fact>
          <Fact label="Value in the books" t={t}>{money(d.bookPaise)}</Fact>
          {d.tax && (
            <Fact label="Value for tax" t={t}>
              {d.tax.known ? money(d.tax.closingPaise) : "—"}
              <small>
                {[d.tax.block, d.tax.yearName, d.tax.short && t("Half the rate")]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </Fact>
          )}
          <Fact label="Put to use" t={t}>{d.usedOn ? fullDate(d.usedOn) : "—"}</Fact>
          {d.closedOn && <Fact label="Left the company" t={t}>{fullDate(d.closedOn)}</Fact>}
          {life && (
            <>
              <Fact label="Class" t={t}>{t(life.name)}</Fact>
              <Fact label="Life and method" t={t}>
                {years(life.months, lang)} · {t(methods[life.method])}
                <small>
                  {life.endsOn && say(lang, "Ends {date}", { date: fullDate(life.endsOn) })}
                </small>
              </Fact>
              <Fact label="Value at the end" t={t}>{percent(life.residualBp)}</Fact>
            </>
          )}
          {d.parent && <Fact label="Component of" t={t}>{link(d.parent)}</Fact>}
          {d.components.map((c) => (
            <Fact key={c.id} label="Component" t={t}>
              {link(c)} {money(c.costPaise)}
            </Fact>
          ))}
        </dl>
        {life && <Confirmed yes={life.confirmed} t={t} />}
      </DeskSection>
    </section>
  );
}
const MachinePapers = ({ d, t }) => (
  <section className="accCard" data-machine-papers="true">
    <DeskSection title={t("Papers of the machine")} icon={FileText} count={d.machinePapers.length}>
      {d.machinePapers.length ? (
        <dl className="centreFacts">
          {d.machinePapers.map((p) => (
            <div key={p.label} data-fact={p.label}>
              <dt>
                {t(p.label)}
                {p.expiry && <small>{fullDate(p.expiry)}</small>}
              </dt>
              <dd>
                <State tone={p.action ? "bad" : "good"}>
                  {t(p.status.startsWith("Ends ") ? "Ends soon" : p.status)}
                </State>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="accNote centreEmpty">
          {t(d.machine ? "The machine is not on a site" : "No machine is linked")}
        </p>
      )}
    </DeskSection>
  </section>
);
const Costs = ({ d, t }) =>
  (d.costs.length > 0 || d.origin === "OPENING") && (
    <section className="accCard" data-costs="true">
      <DeskSection title={t("What it cost")} icon={Receipt} count={d.costs.length || null}>
        {d.origin === "OPENING" ? (
          <dl className="centreFacts">
            <Fact label="From the opening balances" t={t}>{fullDate(d.openingOn)}</Fact>
            <Fact label="Depreciation before" t={t}>{money(d.openingWearPaise)}</Fact>
          </dl>
        ) : (
          <ul className="accRows">
            {d.costs.map((c, i) => (
              <li key={i} data-cost={c.sourceNo}>
                <div className="assetRow">
                  <span>
                    <b>{t(costParts[c.part])}</b>
                    <small>{[c.sourceNo, fullDate(c.day), c.journal].join(" · ")}</small>
                  </span>
                  <span className="postMoney">{money(c.amountPaise)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
const Wear = ({ d, lang, t }) => (
  <section className="accCard" data-wear="true">
    <DeskSection title={t("Depreciation in the books")} icon={CalendarCheck} count={d.wear.length}>
      {d.wear.length ? (
        <ul className="accRows">
          {d.wear.map((w) => (
            <li key={w.id}>
              <div className="assetRow">
                <span>
                  <b>
                    {fullDate(w.from)} – {fullDate(w.through)}
                  </b>
                  <small>{[w.project, w.journal].filter(Boolean).join(" · ")}</small>
                  {w.shifts > 0 && (
                    <small>
                      {say(lang, "{n} days with two shifts, {amount} more", {
                        n: w.shifts,
                        amount: money(w.extraPaise),
                      })}
                    </small>
                  )}
                </span>
                <span className="postMoney">{money(w.paise)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="accNote centreEmpty">{t("No depreciation is in the books yet")}</p>
      )}
    </DeskSection>
  </section>
);
const PaperFacts = ({ p, t }) => (
  <dl className="centreFacts">
    <Fact label="Date" t={t}>{fullDate(p.day)}</Fact>
    {p.way && <Fact label="How it left" t={t}>{t(ways[p.way])}</Fact>}
    {p.to && <Fact label="To" t={t}>{p.to}</Fact>}
    {p.party && <Fact label="Who pays" t={t}>{p.party}</Fact>}
    {p.moneyPaise != null && (
      <Fact label="Money before GST" t={t}>{money(p.moneyPaise)}</Fact>
    )}
    {p.taxPaise > 0 && <Fact label="GST" t={t}>{money(p.taxPaise)}</Fact>}
    {p.kind !== "OUT" && p.amountPaise > 0 && (
      <Fact label="Amount" t={t}>{money(p.amountPaise)}</Fact>
    )}
    {p.resultPaise != null && (
      <>
        <Fact label="Value in the books on that day" t={t}>{money(p.bookPaise)}</Fact>
        <Fact label="Result" t={t}>
          <Result paise={p.resultPaise} t={t} />
        </Fact>
      </>
    )}
    <Fact label="Reason" t={t}>{p.reason}</Fact>
    {p.journal && <Fact label="In the books" t={t}>{p.journal}</Fact>}
  </dl>
);
function Papers({ d, lang, t }) {
  const [shown, show] = useState(null),
    p = d.papers.find((x) => x.id === shown),
    done = d.papers.filter((x) => !open.includes(x.state));
  return (
    done.length > 0 && (
      <section className="accCard" data-papers="true">
        <DeskSection title={t("Papers")} icon={ScrollText} count={done.length}>
          <ul className="accRows">
            {done.map((x) => (
              <li key={x.id} data-paper={x.kind}>
                <button
                  type="button"
                  className="workRow accPick"
                  aria-haspopup="dialog"
                  onClick={() => show(x.id)}
                >
                  <span>
                    <b>{t(x.way ? ways[x.way] : paperKinds[x.kind])}</b>
                    <small>{[x.number, fullDate(x.day), x.maker].filter(Boolean).join(" · ")}</small>
                  </span>
                  <PaperState of={x.state} t={t} />
                </button>
              </li>
            ))}
          </ul>
        </DeskSection>
        {p && (
          <Overlay title={p.number} close={() => show(null)} t={t}>
            <div className="accAbout">
              <PaperFacts {...{ p, lang, t }} />
              <ApprovalProtocol docType={assetPaper} docId={p.id} language={lang} />
            </div>
          </Overlay>
        )}
      </section>
    )
  );
}
const Checks = ({ d, check, t }) => (
  <section className="accCard" data-checks="true">
    <DeskSection title={t("Checked at the machine")} icon={MapPin} count={d.checks.length}>
      {d.can.check && (
        <div className="centreClear assetDesk">
          <span className="accNote">{t("Scan the tag on the machine and say that it is there")}</span>
          <button type="button" onClick={() => check(true)}>
            {t("Check at the machine")}
          </button>
        </div>
      )}
      {d.checks.length ? (
        <ul className="accRows">
          {d.checks.map((c) => (
            <li key={c.id}>
              <div className="assetRow">
                <span>
                  <b>{fullDate(c.day)}</b>
                  <small>{[c.by, c.project, c.note].filter(Boolean).join(" · ")}</small>
                </span>
                <State tone={c.found ? "good" : "bad"}>{t(c.found ? "Found" : "Not found")}</State>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="accNote centreEmpty">{t("Nobody has checked it yet")}</p>
      )}
    </DeskSection>
  </section>
);
function CheckForm({ d, close, done, t }) {
  const { busy, send, error } = useSend("fin/assets/" + d.id + "/checks", t),
    [found, set] = useState(true);
  return (
    <Overlay title={t("Check at the machine")} close={close} t={t}>
      <form
        className="accForm centreForm"
        onSubmit={(e) => {
          e.preventDefault();
          send("", "POST", { found, note: new FormData(e.currentTarget).get("note") }, done);
        }}
      >
        <label className="centreWide">
          {t("The asset")}
          <select value={found ? "1" : "0"} onChange={(e) => set(e.target.value === "1")}>
            <option value="1">{t("Found")}</option>
            <option value="0">{t("Not found")}</option>
          </select>
        </label>
        <label className="centreWide">
          {t(found ? "Note" : "Where you looked")}
          <textarea name="note" rows={2} maxLength={300} required={!found} minLength={found ? undefined : 5} />
        </label>
        <div className="centreWide">{error}</div>
        <button type="submit" className="primary centreWide" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </Overlay>
  );
}
