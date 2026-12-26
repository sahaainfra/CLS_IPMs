import {useWords} from "../../../platform/LanguagePicker.jsx";
import { currency as money } from "../home/homeConfig";
export function BudgetLeft({ data: r }) {
  const word = useWords();
  return (
    <div>
      <b>
        {r.reference} · {r.level}
      </b>
      <p>
        {r.wbsCode} · {r.costCode || "All cost codes"}
      </p>
      <p>
        {word("Budget")} {money(r.budget)} {word("· Used")} {money(r.used)} {word("· Left")}{" "}
        {money(r.balance)}
      </p>
      {r.item && (
        <p>
          {r.item} · {r.quantityLeft / 1000} {word("of")} {r.quantityMilli / 1000} {word("left")}
        </p>
      )}
    </div>
  );
}
