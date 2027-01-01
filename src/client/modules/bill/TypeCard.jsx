// The billing type of the parts on the page of the billing terms: read here, changed on its
// own page.
import { Shapes } from "lucide-react";
import { typesPath } from "../../../shared/billTypes";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PartRows } from "./typeParts";
import { typeText } from "./typeWords";
export default function TypeCard({ contractId, projectId, actor, go }) {
  const t = typeText(actor.language),
    { data: d } = useServerData(true, `bill/contracts/${contractId}/part-types`, "", {}, contractId, true);
  return (
    d && (
      <section className="billCard" data-card="TYPE" data-word={d.word}>
        <DeskSection title={t("Billing type")} icon={Shapes} summary={t(d.word)}>
          <PartRows {...{ d, t }} />
          <p className="termSource">
            <span>{t("The type of a part is changed on its own page.")}</span>
            <button type="button" onClick={() => go(typesPath, "All", "", projectId)}>
              {t("Open the billing type")}
            </button>
          </p>
        </DeskSection>
      </section>
    )
  );
}
