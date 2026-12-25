import { CheckCircle2, Clock3, Layers } from "lucide-react";
import { words } from "../../modules/revisions/labels";
import "./revisions.css";
// `people` shows the names in place of the step.
export function RevisionBadge({
  revision: r,
  language = "en",
  people = false,
}) {
  const t = words(language);
  const Icon = r.inForce ? CheckCircle2 : r.waiting ? Clock3 : Layers;
  let label = t(r.status);
  if (r.waiting && people) label += " " + r.waitingWith?.names.join(", ");
  else if (r.waiting)
    label +=
      " " +
      (language === "te"
        ? t(r.waitingWith?.role === "ACCMGR" ? "finance" : r.waitingWith?.role)
        : r.waitingWith?.step);
  if (r.supersededBy != null) label += " " + t("rev") + " " + r.supersededBy;
  return (
    <span className="revBadge" data-state={r.status}>
      <Icon size={16} />
      {t("rev")} {r.revNo} · {label}
    </span>
  );
}
