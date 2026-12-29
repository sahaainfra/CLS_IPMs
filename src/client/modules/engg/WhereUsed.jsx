import { FileText } from "lucide-react";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { drawingText } from "../../platform/workdesk/DrawingFile";
import { RecordLink } from "../../platform/workdesk/DeskParts";
import "./engg.css";
// The open records that name each revision of a drawing. A tab of the drawing
// page, and a section of the drawing file.
export function WhereUsed({ drawingId, language }) {
  const t = drawingText(language),
    { data, error } = useServerData(true, "engg/uses/where", "", { drawingId });
  if (!data)
    return <p role={error ? "alert" : "status"}>{error?.message ?? t("Loading")}</p>;
  if (!data.length)
    return <p className="enggNote">{t("No open record names this drawing.")}</p>;
  return (
    <ul className="enggValues enggUsed">
      {data.map((x) => (
        <li key={x.id}>
          <span>
            <RecordLink
              icon={FileText}
              onOpen={x.link ? () => (location.hash = x.link) : null}
            >
              {x.sourceNo ?? t(x.sourceName ?? "Record")}
            </RecordLink>
            <small>
              {[x.sourceName && t(x.sourceName), x.person, fullDate(x.usedAt)]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <span
            className="enggState"
            data-tone={x.inForce ? "bad" : undefined}
          >
            {"Rev " + x.revision}
          </span>
        </li>
      ))}
    </ul>
  );
}
