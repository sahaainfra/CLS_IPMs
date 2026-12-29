import { cash } from "../../../shared/rupees";
import { gateTone } from "./parts";
import { procText } from "./words";
// What a Procurement document that waits for a person says about itself.
const rank = (card, t) =>
  card.lowest === undefined ? null : t(card.lowest ? "Lowest" : "Not lowest");
const gate = (card, t) => card.gateWords && t(card.gateWords.split(" · ")[0]);
// "+₹2,90,000.00" of an amendment.
const change = (card) =>
  (card.changePaise < 0 ? "−" : "+") + cash(Math.abs(card.changePaise));
const changes = {
  AMEND: "Change of the value",
  CLOSE: "Short close",
  CANCEL: "Cancellation",
};
// The card in one line, for a list.
export function cardLine(card, language) {
  const t = procText(language);
  return [
    card.amountPaise && cash(card.amountPaise),
    card.change && change(card),
    card.vendor || card.items?.join(", "),
    gate(card, t),
    card.changedTerms && t("Terms deviation"),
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
          card.change && [changes[card.change], change(card)],
          card.change && ["Reason", card.reason],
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
        ]
          .filter(Boolean)
          .map(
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
      {card.changedTerms && (
        <p className="procGate" data-tone={gateTone("Warning")}>
          <b>
            {t("Terms deviation")}: {card.changedTerms.join(", ")}
          </b>
        </p>
      )}
      <a href={"#" + card.link}>{t("Open the document")}</a>
    </div>
  );
}
