import { Landmark, PieChart } from "lucide-react";
import { overheadsPath, shareMethods } from "../../../../shared/finCentres";
import { say } from "../../../../shared/words/say";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { finText, fullDate } from "../words";
import { Loaded, money, monthWord, percent, State } from "./parts";
// The runs that share the head office cost, month by month: the rule of the CFO,
// the share of each project and its entry in the books.
const tones = {
  APPROVED: "good",
  REJECTED: "bad",
  RETURNED: "bad",
};
const words = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export default function Overheads({ actor, go, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    page = useServerData(
      true,
      "fin/overheads/runs",
      "",
      { projectId: scope || "all" },
      "",
      true,
    ),
    by = (x) =>
      x &&
      say(lang, x.role === "CFO" ? "Approved by the CFO, {name}, {date}" : "Approved by {name}, {date}", {
        name: x.name,
        date: fullDate(x.at.slice(0, 10)),
      });
  return (
    <div className="accPage centrePage" data-path={overheadsPath}>
      <PageHeader
        title={t("Head office cost")}
        parent={t("Accounts")}
        t={t}
        glyph={<Landmark />}
        back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)}
      />
      <Loaded of={page} t={t}>
        {(d) => (
          <>
            <section className="accCard centreClear" data-rule>
              <span>
                <small>{t("Shared by")}</small>
                <b>
                  {d.rule
                    ? t(shareMethods[d.rule.method] ?? d.rule.method)
                    : t("No rule is approved yet")}
                </b>
                {d.rule && <small>{by(d.rule.approval)}</small>}
              </span>
              <State tone={d.posts ? "good" : "off"}>
                {t(d.posts ? "Enters the books" : "Only in the budget")}
              </State>
            </section>
            {!d.rows.length && (
              <p className="accCard accNote centreEmpty">{t("No runs yet")}</p>
            )}
            {d.rows.map((r) => (
              <section className="accCard" key={r.id} data-run={r.month ?? ""}>
                <DeskSection
                  title={r.month ? monthWord(r.month, lang) : r.number}
                  icon={PieChart}
                >
                  <div className="centreClear">
                    <span>
                      {r.totalPaise != null && (
                        <b className="postMoney" data-total>
                          {money(r.totalPaise)}
                        </b>
                      )}
                      <small>
                        {[
                          r.method && t(shareMethods[r.method] ?? r.method),
                          by(r.approval),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <State tone={tones[r.state]}>
                      {t(
                        r.approval?.role === "CFO"
                          ? "Approved by the CFO"
                          : (words[r.state] ?? r.state),
                      )}
                    </State>
                  </div>
                  <ul className="accLevels">
                    {r.shares.map((x) => (
                      <li key={x.project} data-share={x.project}>
                        <span>
                          <b>{x.name}</b>
                          <small>
                            {x.journal ??
                              t(x.failed ? "Not in the books" : "Not posted yet")}
                          </small>
                        </span>
                        <b className="postMoney">{money(x.paise)}</b>
                        {x.shareBp != null && <span>{percent(x.shareBp)}</span>}
                      </li>
                    ))}
                  </ul>
                </DeskSection>
              </section>
            ))}
          </>
        )}
      </Loaded>
    </div>
  );
}
