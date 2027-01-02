// The permits that wait for this person: to issue at the place, to authorise, more time
// to decide, and to close.
import { ClipboardCheck } from "lucide-react";
import { approvalsPath, permitsPath, waitWords } from "../../../shared/hsePermits";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PermitRow } from "./permitParts";
import { Wait } from "./workerParts";
import { hseText } from "./words";
export default function PermitApprovals({ actor, go, scope }) {
  const t = hseText(actor.language),
    { data, error } = useServerData(true, approvalsPath.slice(1), "", { projectId: scope || "all" }, "", true),
    groups = Object.entries(waitWords)
      .map(([k, label]) => [k, label, data?.rows.filter((x) => x.what === k) ?? []])
      .filter(([, , rows]) => rows.length);
  return (
    <div className="sitePage hseRisk hsePermits">
      <PageHeader title={t("Permits waiting for me")} parent={t("Permits to work")} glyph={<ClipboardCheck />} t={t} back={() => go(permitsPath, "All", "", scope)} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteScroll siteList" data-waiting={data.rows.length}>
          {!groups.length && (
            <p className="siteCard siteNote" role="status">
              {t("No permit waits for you")}
            </p>
          )}
          {groups.map(([k, label, rows]) => (
            <section key={k} className="siteCard" data-what={k}>
              <DeskSection title={t(label)} icon={ClipboardCheck} count={rows.length}>
                <ul className="siteRows">
                  {rows.map((x) => (
                    <li key={x.id}>
                      <PermitRow x={x} many={data.projects.length > 1} open={() => go(permitsPath, "All", x.id, x.projectId, k === "ISSUE" ? { q: "issue" } : {})} t={t} />
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
