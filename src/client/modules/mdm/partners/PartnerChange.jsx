import { useState } from "react";
import {
  ArrowLeftRight,
  FileText,
  Landmark,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { changesPath, statutoryPath } from "../../../../shared/partners";
import { api } from "../../../platform/api/client";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../../platform/workdesk/ApprovalProtocol";
import { DeskSection, RecordLink } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Row } from "../../ctr/labourParts";
import { BankForm, CheckForm, StatutoryForm } from "./PartnerForms";
import { ChangeState } from "./PartnerRecord";
import {
  CheckState,
  Compare,
  Failed,
  FullNumber,
  Paper,
  useSend,
  useWords,
} from "./parts";
function Withdraw({ c, t, close, done }) {
  const { busy, error, send } = useSend(done);
  return (
    <Overlay title={t("Withdraw") + " · " + c.reference} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const reason = String(
            new FormData(e.currentTarget).get("reason"),
          ).trim();
          send((key) =>
            api("mdm/partner-changes/" + c.id + "/withdraw", {
              method: "POST",
              key,
              body: { reason },
            }),
          );
        }}
      >
        <label>
          {t("Reason")}
          <textarea
            name="reason"
            rows={2}
            required
            minLength={5}
            maxLength={200}
          />
        </label>
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Withdraw")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// The form needs the partner as it is now, beside what was sent.
function Correct({ c, actor, t, close, done }) {
  const bank = !c.form.statutory,
    { data: d, error } = useServerData(
      true,
      "mdm/partners/" + c.code + (bank ? "/banks" : "/statutory"),
    );
  if (!d) return <p role="status">{t(error?.message || "Loading…")}</p>;
  const props = { d, actor, t, close, done, change: c };
  return bank ? <BankForm {...props} /> : <StatutoryForm {...props} />;
}
// One change: old and new side by side, the check of the bank account, the
// papers and the approval.
export function PartnerChange({ actor, route, go, scope }) {
  const { t, dates } = useWords(actor),
    [rev, bump] = useState(0),
    [form, set] = useState(""),
    refresh = (_answer = null) => {
      set("");
      bump((n) => n + 1);
    },
    { data: c, error } = useServerData(
      true,
      "mdm/partner-changes/" + route.id,
      "",
      undefined,
      String(rev),
      true,
    );
  // The form of an added account can be corrected; another main account or a
  // stop is withdrawn and made again.
  const correct =
      c?.can.resend && (c.form.statutory || c.form.bank?.action === "ADD"),
    path = "mdm/partner-changes/" + route.id;
  return (
    <div className="jmsPage jmsStack notePage partnerPage">
      <PageHeader
        title={t("Partner changes")}
        t={t}
        glyph={<ArrowLeftRight />}
        back={() => go(changesPath, "All", "", scope)}
      />
      {!c ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <div className="noteColumns">
          <div className="jmsStack">
            <section className="noteCard">
              <div className="noteWho">
                <RecordLink
                  onOpen={() =>
                    go(statutoryPath, "All", c.code, c.project, {
                      tab: c.bank ? "bank" : "statutory",
                    })
                  }
                >
                  {c.name}
                </RecordLink>
                <ChangeState r={c} t={t} />
              </div>
              <div className="noteBand">
                <div>
                  <small>{c.reference}</small>
                  <strong>
                    {c.bank
                      ? t("Ending {last4}", { last4: c.last4 })
                      : t("Tax details")}
                  </strong>
                </div>
                <span aria-hidden="true">
                  {c.bank ? <Landmark size={28} /> : <ReceiptText size={28} />}
                </span>
              </div>
              <p className="noteWords">{c.reason}</p>
              <p className="noteWords muted">
                <small>
                  {t("Made by")} {c.maker} · {dates(c.madeOn)}
                </small>
              </p>
              {c.withdrawReason && (
                <p className="noteWords">
                  {t("Withdrawn")}: {c.withdrawReason}
                </p>
              )}
              {c.bank && (
                <DeskSection title={t(c.bank.label)} icon={Landmark}>
                  <Compare rows={c.bank.rows} t={t} dates={dates} />
                </DeskSection>
              )}
              {c.statutory.length > 0 && (
                <DeskSection
                  title={t("Tax details")}
                  icon={ReceiptText}
                  count={c.statutory.length}
                >
                  <Compare rows={c.statutory} t={t} dates={dates} />
                </DeskSection>
              )}
            </section>
          </div>
          <div className="jmsStack">
            {(c.bank || c.documents.length > 0) && (
              <section className="noteCard">
                {c.bank?.checks && (
                  <DeskSection
                    title={t("Bank account check")}
                    icon={ShieldCheck}
                  >
                    <Row label={t("Verification")}>
                      <CheckState state={c.bank.check.state} t={t} />
                    </Row>
                    {c.bank.check.on && (
                      <p className="noteWords muted">
                        <small>
                          {[
                            c.bank.check.name,
                            c.bank.check.by,
                            dates(c.bank.check.on),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </p>
                    )}
                    {c.can.check && (
                      <CheckForm
                        path={path + "/check"}
                        holder={
                          c.bank.rows.find((r) => r.label === "Account holder")
                            .new
                        }
                        t={t}
                        done={refresh}
                      />
                    )}
                    {c.can.number && (
                      <FullNumber path={path + "/number"} t={t} />
                    )}
                  </DeskSection>
                )}
                {c.documents.length > 0 && (
                  <DeskSection title={t("Papers")} icon={FileText}>
                    {c.documents.map((row) => (
                      <Paper key={row.label} row={row} t={t} />
                    ))}
                  </DeskSection>
                )}
              </section>
            )}
            <ApprovalProtocol
              key={rev}
              {...c.request}
              language={actor.language}
              onChange={refresh}
              maker={{
                resubmit: () => set(correct ? "correct" : "withdraw"),
                withdraw: () => set("withdraw"),
              }}
            />
          </div>
        </div>
      )}
      {form === "withdraw" && (
        <Withdraw {...{ c, t }} close={() => set("")} done={refresh} />
      )}
      {form === "correct" && (
        <Correct {...{ c, actor, t }} close={() => set("")} done={refresh} />
      )}
    </div>
  );
}
