import { useState } from "react";
import {
  ArrowUpRight,
  BadgePercent,
  FileText,
  History,
  Landmark,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  ReceiptText,
  ShieldCheck,
  Star,
  Store,
} from "lucide-react";
import {
  changeStates,
  gstStateNames,
  gstinStates,
  msmeCategories,
  partnerAccountTypes,
  statutoryPath,
} from "../../../../shared/partners";
import { cash } from "../../../../shared/rupees";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, RecordLink } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { percent, Row, Step, Word } from "../../ctr/labourParts";
import {
  AccountForm,
  BankForm,
  CheckForm,
  LinkForm,
  StatutoryForm,
} from "./PartnerForms";
import {
  Badge,
  CheckState,
  FullNumber,
  openChange,
  Paper,
  partnerPath,
  PartnerTabs,
  spoken,
  useWords,
} from "./parts";
const titles = {
  statutory: "Tax details",
  bank: "Bank details",
  changes: "Partner changes",
};
const stateTone = (state) => ({
  good: state === "APPROVED",
  bad: ["REJECTED", "RETURNED"].includes(state),
});
export const ChangeState = ({ r, t }) => (
  <Word t={t} text={changeStates[r.state]} {...stateTone(r.state)} />
);
const Who = ({ d, t, go }) => (
  <div className="noteWho">
    <RecordLink
      onOpen={() => go(partnerPath, "All", d.partner.id, d.partner.project)}
    >
      {d.partner.name}
    </RecordLink>
    <small>
      {[d.partner.code, t(d.partner.kind), d.partner.city]
        .filter(Boolean)
        .join(" · ")}
    </small>
  </div>
);
const Band = ({ label, value, icon: Icon, children = null }) => (
  <div className="noteBand">
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
      {children}
    </div>
    <span aria-hidden="true">
      <Icon size={28} />
    </span>
  </div>
);
const Waiting = ({ d, t, go }) =>
  d.change && (
    <Step
      icon={ArrowUpRight}
      title={t("Compare")}
      detail={
        d.change.reference +
        " · " +
        d.change.kinds.map((k) => t(k)).join(", ") +
        " · " +
        t(d.change.label)
      }
      open={() => openChange(go, d.change)}
    />
  );
function Statutory({ d, t, dates, go, ask }) {
  const v = d.statutory,
    { msme, ldc } = v,
    left = d.daysLeft;
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <Who {...{ d, t, go }} />
        <Band
          label={t("PAN")}
          value={v.pan || t("Not given")}
          icon={ReceiptText}
        />
        <Row label={t("State of the papers")}>
          <Badge state={d.badges.pan ?? "CHECKED"} t={t} />
        </Row>
        <Row label={t("Legal name as on PAN")}>{v.legalName || "—"}</Row>
        <Row label={t("Holder of the PAN")}>{d.holder ? t(d.holder) : "—"}</Row>
        {v.tan && <Row label={t("TAN")}>{v.tan}</Row>}
        {v.companyNo && <Row label={t("CIN or LLPIN")}>{v.companyNo}</Row>}
        <DeskSection
          title={t("GST registrations")}
          icon={Store}
          count={v.gstins.length}
        >
          {!v.gstins.length && (
            <p className="noteEmpty">{t("No GSTIN. GST is optional.")}</p>
          )}
          {v.gstins.map((g) => (
            <div className="noteRow partnerGst" key={g.gstin}>
              <span>
                <b>{gstStateNames[g.stateCode]}</b>
                <small>{g.tradeName}</small>
              </span>
              <b>
                {g.gstin}
                <small>
                  {t(gstinStates[g.status])} ·{" "}
                  {g.checkedOn
                    ? t("Checked on {day}", { day: dates(g.checkedOn) })
                    : t("Not checked")}
                </small>
              </b>
            </div>
          ))}
          {d.badges.gst && (
            <Row label={t("State of the papers")}>
              <Badge state={d.badges.gst} t={t} />
            </Row>
          )}
        </DeskSection>
      </section>
      <section className="noteCard">
        {(d.change || d.can.link || d.registration) && (
          <DeskSection title={t("Follow-up")} icon={ListChecks}>
            <Waiting {...{ d, t, go }} />
            <Step
              icon={Landmark}
              title={t("Bank details")}
              detail={t("Accounts, checks and changes")}
              open={() =>
                go(statutoryPath, "All", d.partner.code, d.partner.project, {
                  tab: "bank",
                })
              }
            />
            {d.registration && (
              <Step
                icon={FileText}
                title={t("Registration of the subcontractor")}
                detail={d.registration.reference}
                open={() =>
                  go(
                    "/ctr/subcontractors",
                    "All",
                    d.registration.id,
                    d.partner.project,
                  )
                }
              />
            )}
            {d.can.link && (
              <Step
                icon={Link2}
                title={t("Same group as another partner")}
                detail={
                  d.group.map((g) => g.name).join(", ") || t("Not in a group")
                }
                open={() => ask("link")}
              />
            )}
          </DeskSection>
        )}
        {d.options.msme_flag && (
          <DeskSection title={t("MSME")} icon={BadgePercent}>
            {!msme ? (
              <p className="noteEmpty">{t("Not an MSME")}</p>
            ) : (
              <>
                <Row label={t("MSME category")}>
                  {t(msmeCategories[msme.category] ?? "Not given")}
                </Row>
                <Row label={t("Udyam number")}>{msme.no || "—"}</Row>
                <Row label={t("Date of the Udyam certificate")}>
                  {dates(msme.certifiedOn)}
                </Row>
                <Row label={t("State of the papers")}>
                  <Badge state={d.badges.msme} t={t} />
                </Row>
              </>
            )}
          </DeskSection>
        )}
        {d.options.ldc_tracking && (
          <DeskSection title={t("Lower deduction certificate")} icon={FileText}>
            {!ldc ? (
              <p className="noteEmpty">{t("No certificate")}</p>
            ) : (
              <>
                <Row label={t("State of the certificate")}>
                  <Badge state={d.badges.ldc} t={t} />
                </Row>
                {d.badges.ldc === "EXPIRING" && (
                  <p className="noteWords" role="note">
                    {t(left ? "Ends in {n} days" : "Ends today", { n: left })}
                  </p>
                )}
                <Row label={t("Certificate number")}>{ldc.no}</Row>
                <Row label={t("Section")}>{ldc.section || "—"}</Row>
                <Row label={t("Rate")}>{percent(ldc.rateBp)}</Row>
                <Row label={t("Valid from")}>{dates(ldc.from)}</Row>
                <Row label={t("Valid to")}>{dates(ldc.to)}</Row>
                <Row label={t("Limit amount")}>{cash(ldc.limitPaise)}</Row>
                <p className="noteWords muted">
                  <small>{t("Confirm with tax adviser")}</small>
                </p>
              </>
            )}
          </DeskSection>
        )}
        <DeskSection title={t("Papers")} icon={FileText}>
          {d.papers
            .filter((p) => p.name || p.key === "panCard" || p.key === "gst")
            .map((p) => (
              <Paper key={p.key} row={p} t={t} />
            ))}
        </DeskSection>
      </section>
    </div>
  );
}
function Account({ r, d, t, dates, refresh }) {
  return (
    <>
      <Row label={t("Account holder")}>{r.holder}</Row>
      <Row label={t("Bank")}>{r.bank || "—"}</Row>
      <Row label={t("Branch")}>{r.branch || "—"}</Row>
      <Row label={t("IFSC")}>{r.ifsc}</Row>
      <Row label={t("Type of account")}>
        {t(partnerAccountTypes[r.type] ?? "Not given")}
      </Row>
      <Row label={t("Verification")}>
        <CheckState state={r.check.state} t={t} />
      </Row>
      {r.check.on && (
        <p className="noteWords muted">
          <small>
            {[r.check.name, r.check.by, dates(r.check.on)]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </p>
      )}
      <Row label={t("Approval")}>
        {r.source} · {dates(r.changedOn)}
      </Row>
      {r.state === "ACTIVE" && (
        <Row label={t("Payments from")}>{dates(r.payableFrom)}</Row>
      )}
      <Paper
        row={{
          label: "Cancelled cheque or bank letter",
          url: r.proof,
          name: r.proof ? "" : "x",
        }}
        t={t}
      />
      {d.can.number && (
        <FullNumber
          path={"mdm/partners/" + d.partner.code + "/banks/" + r.id + "/number"}
          t={t}
        />
      )}
      {d.can.check &&
        r.state === "ACTIVE" &&
        r.check.state !== "NAME_MATCHES" && (
          <CheckForm
            path={
              "mdm/partners/" + d.partner.code + "/banks/" + r.id + "/check"
            }
            holder={r.holder}
            t={t}
            done={refresh}
          />
        )}
    </>
  );
}
function Bank({ d, t, dates, go, ask, refresh }) {
  const [main, ...others] = d.accounts,
    change = d.can.bank && !d.change;
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <Who {...{ d, t, go }} />
        <Band
          label={t("Account")}
          value={
            main
              ? t("Ending {last4}", { last4: main.last4 })
              : t("No bank account")
          }
          icon={Landmark}
        />
        {main ? (
          <DeskSection title={t("Record details")} icon={Landmark}>
            <Account r={main} {...{ d, t, dates, refresh }} />
          </DeskSection>
        ) : (
          <p className="noteEmpty">
            {t("The first account goes to the approval too.")}
          </p>
        )}
      </section>
      <section className="noteCard">
        <DeskSection title={t("Follow-up")} icon={ListChecks}>
          <p className="noteWords" role="note">
            {d.payment.ready
              ? t("Payments can go to this account")
              : spoken(t, d.payment.why)}
          </p>
          <Waiting {...{ d, t, go }} />
          <Step
            icon={History}
            title={t("Partner changes")}
            detail={t("Old and new values, with who approved")}
            open={() =>
              go(statutoryPath, "All", d.partner.code, d.partner.project, {
                tab: "changes",
              })
            }
          />
        </DeskSection>
        {others.length > 0 && (
          <DeskSection
            title={t("Other accounts")}
            icon={Landmark}
            count={others.length}
          >
            {others.map((r) => (
              <details className="partnerAccount" key={r.id}>
                <summary>
                  <b>{t("Ending {last4}", { last4: r.last4 })}</b>
                  <small>
                    {r.bank} · {t(r.state === "ACTIVE" ? "Active" : "Stopped")}
                  </small>
                </summary>
                <Account {...{ r, d, t, dates, refresh }} />
                {change && r.state === "ACTIVE" && (
                  <div className="noteActs closingAnswers">
                    <button type="button" onClick={() => ask("STOP", r)}>
                      {t("Stop this account")}
                    </button>
                    <button type="button" onClick={() => ask("PRIMARY", r)}>
                      <Star size={16} aria-hidden="true" />
                      {t("Pay into this account")}
                    </button>
                  </div>
                )}
              </details>
            ))}
          </DeskSection>
        )}
      </section>
    </div>
  );
}
function Changes({ d, t, dates, go }) {
  const { data, error } = useServerData(
    true,
    "mdm/partner-changes",
    "",
    { partner: d.partner.code },
    "",
  );
  if (!data)
    return (
      <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
    );
  return (
    <section className="noteCard">
      <Who {...{ d, t, go }} />
      {!data.rows.length && (
        <p className="noteEmpty" role="status">
          {t("No changes yet")}
        </p>
      )}
      {data.rows.map((r) => (
        <button
          type="button"
          key={r.id}
          className="workRow closingItem"
          onClick={() => openChange(go, r)}
        >
          <span>
            <b>
              {r.reference} · {r.kinds.map((k) => t(k)).join(", ")}
            </b>
            <small>
              {r.maker} · {dates(r.madeOn)}
            </small>
            <small>{r.reason}</small>
          </span>
          <span className="closingState">
            <ChangeState r={r} t={t} />
          </span>
        </button>
      ))}
    </section>
  );
}
// One partner: its tax details, its bank accounts and its changes.
export function PartnerRecord({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    tab = Object.hasOwn(titles, route.tab ?? "") ? route.tab : "statutory",
    [rev, bump] = useState(0),
    [form, set] = useState(null),
    refresh = (_answer = null) => bump((n) => n + 1),
    { data: d, error } = useServerData(
      true,
      "mdm/partners/" + route.id + (tab === "bank" ? "/banks" : "/statutory"),
      "",
      undefined,
      String(rev),
      true,
    ),
    ask = (name, row = null) => set({ name, row }),
    close = () => set(null),
    done = (answer) => {
      close();
      if (answer?.id) openChange(go, answer);
      else refresh();
    };
  const props = { d, t, dates, go, ask, refresh };
  const change = d?.can[tab === "bank" ? "bank" : "statutory"] && !d.change;
  return (
    <div className="jmsPage jmsStack notePage partnerPage">
      <PageHeader
        title={t(titles[tab])}
        t={t}
        glyph={tab === "bank" ? <Landmark /> : <ShieldCheck />}
        back={() => go(statutoryPath, "All", "", scope)}
        primary={
          d?.change ? (
            <button
              type="button"
              className="deskAction"
              onClick={() => openChange(go, d.change)}
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("Compare")}
            </button>
          ) : change ? (
            <button
              type="button"
              className="deskAction"
              onClick={() => ask(tab === "bank" ? "bank" : "statutory")}
            >
              {tab === "bank" ? (
                <Plus size={16} aria-hidden="true" />
              ) : (
                <Pencil size={16} aria-hidden="true" />
              )}
              {t(tab === "bank" ? "New account" : "Change")}
            </button>
          ) : null
        }
      />
      {!d ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <>
          <PartnerTabs
            code={d.partner}
            project={d.partner.project}
            {...{ tab, go, actor, t }}
          />
          {tab === "statutory" && <Statutory {...props} />}
          {tab === "bank" && <Bank {...props} />}
          {tab === "changes" && <Changes {...props} />}
        </>
      )}
      {form?.name === "statutory" && (
        <StatutoryForm {...{ d, actor, t, close, done }} />
      )}
      {form?.name === "bank" && <BankForm {...{ d, actor, t, close, done }} />}
      {["PRIMARY", "STOP"].includes(form?.name) && (
        <AccountForm
          action={form.name}
          row={form.row}
          {...{ d, t, close, done }}
        />
      )}
      {form?.name === "link" && <LinkForm {...{ d, t, close, done }} />}
    </div>
  );
}
