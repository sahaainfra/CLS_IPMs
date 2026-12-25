import { cash } from "../../../shared/rupees";
import { gateTone } from "./parts";
import { procText } from "./words";
// What a Procurement document that waits for a person says about itself.
const rank = (card, t) =>
  card.lowest === undefined ? null : t(card.lowest ? "Lowest" : "Not lowest");
const gate = (card, t) => card.gateWords && t(card.gateWords.split(" · ")[0]);
// The card in one line, for a list.
export function cardLine(card, language) {
  const t = procText(language);
  return [
    card.amountPaise && cash(card.amountPaise),
    card.vendor || card.items?.join(", "),
    gate(card, t),
    rank(card, t),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function ApprovalCard({ card, project, docNo, language }) {
  const t = procText(language);
  return (
    <div className="procCard">
      <dl>
        {[
          ["Document", docNo],
          ["Project", project],
          ["Vendor", card.vendor],
          ["Items", card.items?.join(", ")],
          ["Total without GST", card.amountPaise && cash(card.amountPaise)],
          [
            "Total with GST",
            card.totalPaise === null
              ? t("No GST code in force")
              : card.totalPaise && cash(card.totalPaise),
          ],
          [
            "Rate",
            card.lowest !== undefined &&
              rank(card, t) + (card.reason ? " · " + card.reason : ""),
          ],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      {card.gateWords && (
        <p className="procGate" data-tone={gateTone(card.gateResult)}>
          <b>{t(card.gateWords)}</b>
        </p>
      )}
      <a href={"#" + card.link}>{t("Open the document")}</a>
    </div>
  );
}
