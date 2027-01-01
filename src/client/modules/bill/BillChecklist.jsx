// The checklist of one bill: every line with its word, who answers for it and what proves
// it. The bill leaves for its approval from here, and only when no line is missing.
import { useState } from "react";
import { ListChecks, Paperclip } from "lucide-react";
import { billsPath } from "../../../shared/bill";
import { registerPapers } from "../../../shared/billRa";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useSend } from "../qa/testParts";
import { money } from "./bookParts";
import { BillState, CheckRows, MissingLines, PaperForm, Papers, ReleaseForm, revisionOf } from "./raParts";
import { raText } from "./raWords";
export default function BillChecklist({ actor, go, route, scope }) {
  const t = raText(actor.language),
    phone = usePhone(),
    [version, bump] = useState(0),
    [form, open] = useState(null),
    { busy, run, error: refused } = useSend(t),
    { data: d, error } = useServerData(!!route.id, `bill/client-bills/${route.id}/checklist`, "", undefined, String(version), true),
    close = () => open(null),
    done = () => {
      close();
      bump((n) => n + 1);
    },
    bill = () => go(billsPath, "All", route.id, d?.projectId ?? scope),
    head = (
      <PageHeader
        title={t("Bill checklist") + (d ? " · " + revisionOf(d) : "")}
        parent={t("Bills (RA and stage)")}
        glyph={<ListChecks />}
        t={t}
        back={route.id ? bill : () => go(billsPath, "All", "", scope)}
      />
    );
  if (!d)
    return (
      <div className="sitePage bookPage cbPage">
        {head}
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t(route.id ? "Loading" : "Choose a bill")}</p>}
      </div>
    );
  const asked = (key) => d.requests.find((r) => r.lineKey === key && r.action === "ASKED" && !r.decidedBy),
    buttons = [
      d.can.submit && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy || d.missing > 0}
          data-submit={d.missing}
          onClick={() => run((send) => send(`bill/client-bills/${d.id}/submit`, {}), bill)}
        >
          {t("Send for check")}
          {d.missing > 0 && !phone && ` (${d.missing} ${t("missing")})`}
        </button>
      ),
      d.can.attach && (
        <button key="paper" type="button" onClick={() => open({ kinds: [...registerPapers, "MATERIAL_BILLS"] })}>
          <Paperclip size={15} aria-hidden="true" />
          {t("Attach a paper")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="sitePage bookPage cbPage">
      {head}
      <div className="siteScroll siteList" data-checklist={d.reference} data-missing={d.missing}>
        <section className="siteCard">
          <DeskSection title={t("Checklist")} icon={ListChecks} count={d.lines.length - d.missing + " / " + d.lines.length}>
            <div className="siteHead">
              <h3>
                {money(d.grossPaise)}
                <small>{d.can.submit ? t("The bill can be sent when no line is missing") : d.projectName}</small>
              </h3>
              <BillState b={d} t={t} />
            </div>
            <CheckRows
              lines={d.lines}
              t={t}
              tool={(l) => {
                const paper = d.can.attach && l.word === "MISSING",
                  release = d.can.release && l.word === "MISSING" && !l.never;
                return paper || release || asked(l.key) ? (
                  <span className="cbTools">
                    {paper && l.missing?.some((k) => [...registerPapers, "MATERIAL_BILLS"].includes(k)) && (
                      <button type="button" className="siteView" onClick={() => open({ kinds: l.missing })}>
                        {t("Attach")}
                      </button>
                    )}
                    {paper && l.own && (
                      <button type="button" className="siteView" onClick={() => open({ line: l })}>
                        {t("Confirm the line")}
                      </button>
                    )}
                    {asked(l.key) ? (
                      <small>{t("The release waits for the Project Director")}</small>
                    ) : (
                      release && (
                        <button type="button" className="siteView" onClick={() => open({ release: l })}>
                          {t("Ask for a release")}
                        </button>
                      )
                    )}
                  </span>
                ) : null;
              }}
            />
            {d.can.submit && <MissingLines lines={d.lines} t={t} />}
            {refused}
            {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
          </DeskSection>
        </section>
        {d.papers.length > 0 && (
          <section className="siteCard">
            <DeskSection title={t("Papers of the bill")} icon={Paperclip} count={d.papers.length}>
              <Papers papers={d.papers} t={t} />
            </DeskSection>
          </section>
        )}
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {(form?.kinds || form?.line) && <PaperForm {...{ actor, close, done, t }} bill={d} kinds={form.kinds} line={form.line} />}
      {form?.release && (
        <ReleaseForm
          {...{ close, done, t }}
          title={d.reference + " · " + t(form.release.label)}
          path={`bill/client-bills/${d.id}/override`}
          body={{ key: form.release.key }}
        />
      )}
    </div>
  );
}
