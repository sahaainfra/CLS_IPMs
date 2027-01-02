import { Award, FileText, Pencil, Plus, Send } from "lucide-react";
import { useState } from "react";
import { tenderPath } from "../../../../shared/tenders";
import { credentialChips, credentialKinds, credentialsPath } from "../../../../shared/tenderMoney";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../../platform/workdesk/PageHeader";
import { Card, Facts, Line, None, StageWord, StateWord, Word } from "../tenderParts";
import { Pages, useDesk, useTyped, Wait } from "./desk";
import { AskSheet, Entries, Entry, paise, post, Proofs } from "./parts";
// The library of the credentials: works we finished, turnover, machines, people and
// registrations, with the day each one ends and the tenders that use it.
const Life = ({ c, date, t }) => (
  <>
    {date(c.expiresOn)} {c.life && <Word tone="bad">{t(c.life === "ENDED" ? "Expired" : "Ends soon")}</Word>}
  </>
);
export default function Credentials(props) {
  return props.route.id ? <Record {...props} /> : <Library {...props} />;
}
function Library({ actor, route, go, scope }) {
  const { t, date, money } = useDesk({ actor, go, scope }),
    phone = usePhone(),
    [adding, add] = useState(false),
    { status, search = "", page = "1" } = route.listParams,
    chip = Object.hasOwn(credentialChips, status) ? status : "all",
    show = (part) => {
      const next = { status: chip, search, page: "1", ...part };
      go(credentialsPath, "All", "", scope, Object.fromEntries(Object.entries(next).filter(([k, v]) => v && !(k === "page" && v === "1") && !(k === "status" && v === "all"))));
    },
    [typed, type] = useTyped(search, (words) => show({ search: words })),
    { data, error } = useServerData(true, "bd/credentials", "", { chip, q: search.trim(), page, size: "25" }, "", true),
    open = (id) => go(credentialsPath, "All", id, scope),
    fresh = data?.canCreate && (
      <button type="button" className="primary" aria-haspopup="dialog" onClick={() => add(true)} aria-label={t("New credential")}>
        <Plus size={16} aria-hidden="true" />
        {!phone && t("New credential")}
      </button>
    );
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("Credentials")} glyph={<Award />} parent={t("Tenders")} back={() => go("/tenders", "All", "", scope)} icon={phone ? fresh : null} primary={phone ? null : fresh} />
      <Toolbar
        t={t}
        filterSheet={false}
        active={chip !== "all"}
        search={<input type="search" value={typed} maxLength={100} aria-label={t("Find a credential")} placeholder={t("Number, name or client")} onChange={(e) => type(e.target.value)} />}
        tabs={
          <DeskTabs label={t("Kind")}>
            {Object.entries(credentialChips).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={chip === key} onClick={() => show({ status: key })}>
                {t(label)}
                {data && <span className="tdrCount">{data.counts[key]}</span>}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <Entries empty={t("No credential here")}>
            {data.rows.map((c) => (
              <Entry
                key={c.id}
                id={c.reference}
                number={c.reference}
                more={t(credentialKinds[c.kind])}
                name={c.title}
                small={[c.clientName, c.issuer].filter(Boolean).join(" · ")}
                end={<StateWord state={c.state} t={t} />}
                open={() => open(c.id)}
                facts={[
                  [t("Value"), money(c.valuePaise)],
                  [t("Date of the paper"), date(c.issuedOn)],
                  c.expiresOn && [t("Valid until"), <Life key="life" {...{ c, date, t }} />],
                  [t("Use"), c.used ? t("Used in {n} tenders", { n: c.used }) : t("Not used yet")],
                ]}
              />
            ))}
          </Entries>
          <Pages page={data.page} turn={(n) => show({ page: String(n) })} t={t} />
        </>
      )}
      {adding && <Form {...{ t }} close={() => add(false)} done={(r) => open(r.id)} />}
    </div>
  );
}
/** @param {any} props */
function Form({ c = null, t, close, done }) {
  return (
    <AskSheet
      {...{ t, close, done }}
      title={t(c ? "Change the credential" : "New credential")}
      action={t("Save")}
      save={(v, key) =>
        post(
          "bd/credentials" + (c ? "/" + c.id : ""),
          key,
          { kind: v("kind"), title: v("title"), issuer: v("issuer"), clientName: v("client"), valuePaise: paise(v("value")), issuedOn: v("issued"), expiresOn: v("expires") },
          c ? "PUT" : "POST",
        )
      }
    >
      <label>
        {t("Kind")}
        <select name="kind" required defaultValue={c?.kind ?? ""}>
          <option value="">{t("Choose")}</option>
          {Object.entries(credentialKinds).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Name of the credential")}
        <input name="title" required maxLength={200} defaultValue={c?.title} />
      </label>
      <div className="ratePair">
        <label>
          {t("Client")}
          <input name="client" maxLength={200} defaultValue={c?.clientName ?? ""} />
        </label>
        <label>
          {t("Issuer")}
          <input name="issuer" maxLength={200} defaultValue={c?.issuer ?? ""} />
        </label>
        <label>
          {t("Value")}
          <input name="value" inputMode="decimal" placeholder="₹" defaultValue={c?.valuePaise == null ? "" : c.valuePaise / 100} />
        </label>
        <label>
          {t("Date of the paper")}
          <input name="issued" type="date" defaultValue={c?.issuedOn ?? ""} />
        </label>
        <label>
          {t("Valid until")}
          <input name="expires" type="date" defaultValue={c?.expiresOn ?? ""} />
        </label>
      </div>
    </AskSheet>
  );
}
function Record({ actor, route, go, scope, hasPath }) {
  const { t, date, money } = useDesk({ actor, go, scope }),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { data: c, error } = useServerData(true, "bd/credentials/" + encodeURIComponent(route.id), "", undefined, String(version), true),
    done = () => {
      show("");
      refresh((n) => n + 1);
    };
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={c?.reference ?? t("Credential")} glyph={<Award />} parent={t("Credentials")} back={() => go(credentialsPath, "All", "", scope)} status={c && <StateWord state={c.state} t={t} />} />
      {!c ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="rateGrid">
          <div className="rateSide">
            <Card name="credential" title={t("Record details")} icon={FileText}>
              <p className="tdrWork">{c.title}</p>
              <Facts
                rows={[
                  [t("Kind"), t(credentialKinds[c.kind])],
                  [t("Client"), c.clientName],
                  [t("Issuer"), c.issuer],
                  [t("Value"), money(c.valuePaise)],
                  [t("Date of the paper"), date(c.issuedOn)],
                  c.expiresOn && [t("Valid until"), <Life key="life" {...{ c, date, t }} />],
                  [t("Made by"), c.by],
                ]}
              />
              <div className="rateFoot tdrActs">
                {c.canChange && (
                  <button type="button" className="rateAdd" aria-haspopup="dialog" onClick={() => show("change")}>
                    <Pencil size={15} aria-hidden="true" />
                    {t("Change")}
                  </button>
                )}
                {c.canSend ? (
                  <button type="button" className="primary" aria-haspopup="dialog" onClick={() => show("send")}>
                    <Send size={15} aria-hidden="true" />
                    {t("Send for approval")}
                  </button>
                ) : (
                  c.state !== "DRAFT" && (
                    <button type="button" className="rateAdd" onClick={() => go("/work/approvals", "All", c.id, c.filedUnder, { q: c.type })}>
                      {t("Open the approval")}
                    </button>
                  )
                )}
              </div>
            </Card>
          </div>
          <div className="rateSide">
            <Proofs {...{ actor, t }} title={t("The certificate")} photo="Scan" entityType="tdr_credentials" entityId={c.id} projectId={c.filedUnder} kind="CREDENTIAL" canAttach={c.canChange} />
            <Card name="tenders" title={t("Used in tenders")} icon={FileText} count={c.tenders.length}>
              {!c.tenders.length && <None>{t("Not used yet")}</None>}
              <ul className="rateRows">
                {c.tenders.map((x) => (
                  <Line key={x.id} title={x.reference + (x.usedFor ? " · " + t(x.usedFor) : "")} small={[x.name]} open={hasPath(tenderPath) ? () => go(tenderPath, "All", x.id, scope) : null}>
                    <StageWord stage={x.stage} t={t} />
                  </Line>
                ))}
              </ul>
            </Card>
          </div>
          {sheet === "change" && <Form {...{ c, t, done }} close={() => show("")} />}
          {sheet === "send" && (
            <AskSheet {...{ t, done }} title={t("Send for approval")} action={t("Send for approval")} close={() => show("")} save={(_v, key) => post("bd/credentials/" + c.id + "/submit", key)}>
              <p>{t("After this the credential cannot be changed. A tender can use it after the approval.")}</p>
            </AskSheet>
          )}
        </div>
      )}
    </div>
  );
}
