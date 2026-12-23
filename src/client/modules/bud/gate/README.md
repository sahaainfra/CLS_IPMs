# Budget gate integration

Use the project code for projectId, WBS code for wbsId and cost code for costCodeId. Pass rupees in amount and decimal units in qty. Include the resource name or item identifier when requesting a quantity. The stage is PLAN for planning, PR for a requisition, PO for a purchase order, WO for a work order, ALLOC for allocation, ISSUE for stores issues or OTHER for other checks.

```jsx
import { BudgetGate } from "./BudgetGate";

<BudgetGate ctx={ctx} input={{projectId, wbsId, costCodeId, stage, amount, qty, item}}>
  {disabled => <button disabled={disabled}>Submit</button>}
</BudgetGate>
```

For custom forms, useBudgetGate(input) exposes run, busy, error, result and disabled. Changing the input invalidates the displayed result. Keep submission disabled until a matching check succeeds. The navigation context opens the relevant budget or revision when the user can amend it.

GET /api/v1/bud/availability reads the approved balance. POST /api/v1/bud/check records a decision with an idempotency key. API amounts use integer amountPaise and quantities use integer quantityMilli. The caller needs bud.check.use and project access. Head-specific effective settings take priority over project settings. The pilot blocks PR, PO and WO at zero tolerance and warns on OTHER. A submitted revision can explain a shortfall but cannot increase available funds.

A check does not reserve funds. Recheck during the server transaction before committing. Publish the corresponding business event with projectId, eventId, docNo, wbsCode, costCode, amountPaise and optional item, quantityMilli and vendor. Set consumes to the prior eventId when converting an existing commitment or cost. Keep project, item and codes consistent and consume only the outstanding value and quantity. Replay with identical data is safe. The downstream screens and their event publishers belong to the owning modules.
