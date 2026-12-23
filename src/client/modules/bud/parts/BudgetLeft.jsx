import { currency as money } from "../home/homeConfig";
export function BudgetLeft({ data: r }) {
  return (
    <div>
      <b>
        {r.reference} · {r.level}
      </b>
      <p>
        {r.wbsCode} · {r.costCode || "All cost codes"}
      </p>
      <p>
        Budget {money(r.budget)} · Used {money(r.used)} · Left{" "}
        {money(r.balance)}
      </p>
      {r.item && (
        <p>
          {r.item} · {r.quantityLeft / 1000} of {r.quantityMilli / 1000} left
        </p>
      )}
    </div>
  );
}
