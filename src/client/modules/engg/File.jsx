import { FileText, ListChecks } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingFile, drawingText } from "../../platform/workdesk/DrawingFile";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { WhereUsed } from "./WhereUsed";
import "./engg.css";
// One revision with its file: the codes on the papers and the use log open it.
export default function File({ actor, route, go, scope }) {
  const t = drawingText(actor.language),
    id = route.id ?? "",
    { data } = useServerData(!!id, "engg/drawing-refs/state", "", {
      revisions: id,
    }),
    drawing = data?.[0];
  return (
    <div className="enggPage">
      <PageHeader
        title={
          drawing
            ? drawing.drawingNo + " Rev " + drawing.revision
            : t("Drawing file")
        }
        parent={t("Drawings")}
        t={t}
        glyph={<FileText />}
        back={() =>
          history.length > 1 ? history.back() : go("/home", "All", "", scope)
        }
      />
      <section className="enggCard enggPad">
        <DrawingFile key={id} actor={actor} revisionId={id} />
      </section>
      {drawing && (
        <section className="enggCard">
          <DeskSection title={t("Where used")} icon={ListChecks}>
            <WhereUsed drawingId={drawing.drawingId} language={actor.language} />
          </DeskSection>
        </section>
      )}
    </div>
  );
}
