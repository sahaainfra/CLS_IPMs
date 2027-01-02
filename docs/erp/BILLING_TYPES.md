# Billing types

How a part of a client contract is paid: by the quantity of its items (**BOQ item rate**), by its stages (**Stage payment**), by milestones (**Milestone**). Each way is one module in its own folder behind one interface (ERP-146). **Mixed** is not a type. It is a contract whose parts carry different types.

- `src/server/modules/bill/types/adapter.js`: the registry, the common line and its checks
- `src/server/modules/bill/types/<type>/index.js`: one type
- `src/server/modules/bill/types/index.js`: one line for each type
- `src/server/modules/bill/planning.js`: what a type may use (parts, gates and holds, photos)
- `src/server/modules/bill/billLines.js`: the one place that puts the types together, and the only one that other modules call
- `tests/bill-types-contract.test.js`: every registered type runs through the same checks

## Add a type

1. Make `types/<name>/index.js` that exports one object with the fields below.
2. Add one import and one `registerBillingType(...)` line in `types/index.js`.
3. Run `tests/bill-types-contract.test.js`. A type that does not pass is not accepted.

Nothing else changes: the preview, the draft, the revision, the certification, the page Billing type and the gates find the type through the registry. A new word for Step 11 (`basis`) has to be one that the contract terms accept (`bases` in `client/modules/proj/billingBasis.js` and `validate` in `proj/setup.js`), and a new kind of line one that `bill_client_bill_items.item_kind` allows. Today those are BOQ, EXTRA, STAGE, MILESTONE, AREA and ESCALATION. Another one needs a migration, and so does a new kind of bill (`bill_bills.bill_kind_detail`).

## The fields of a type

`g` is the scope of a call (`billScope`), `part` a row of `proj_payment_parts`.

| Field | What it is |
| --- | --- |
| `key`, `label`, `word` | `BOQ`, "BOQ item rate", "BOQ" (the word of a contract that has only this type) |
| `basis` | The words of Step 11 for it, as `proj_payment_parts.basis` has them |
| `flag`, `version`, `prompts` | The flag that switches it on, its version, the prompts that built it |
| `kinds`, `billKind` | The `item_kind` of the lines that it makes, and the kind of a bill that has only them |
| `picks` | The name under which a request gives what a person chose: `mbEntryIds`, `stages`, `milestoneIds` |
| `ownsPart` | Optional. The words why a measured item is not billed by its quantity in a part of this type |
| `otherWay` | Optional. The words that refuse a line chosen by hand in a part that is billed another way |

| Function | Gets and answers |
| --- | --- |
| `masterOf(g, part)` | What the part is paid from: `{ kind, name, valuePaise, count, lines }`, a line with `code, description, uom, rateX4, qtyTh, valuePaise, weightBp`. `valuePaise` is the value of the part |
| `progressOf(g, part, date, { only })` | The approved work up to a day: `[{ code, uom, qtyTh, pctDoneBp, valuePaise }]`. `only`: the contract has no other part |
| `collect(ctx)` | What the next bill takes: a list in the type's own form. `ctx.leave(reason, { code, name, amountPaise })` names what stays out |
| `chosen(ctx)` | The same from what a person chose by hand (`ctx.body[picks]`) |
| `again(g, items)` | The saved lines of a bill in the form of `chosen`, for its next revision |
| `lines(ctx, picked)` | The lines: `{ code, wbsCode, fields, entries, gates, hold }`, made with `withGates(ctx, key, line)`. `fields` are columns of `bill_client_bill_items` |
| `recordOf(g, item)` | What the gates need to read of a saved line, such as `{ stage }` |
| `gatesOf(g, opt, line)` | Optional. Gates of the type after the common ones: `[{ gate, word, id, no, reason }]` with the word ELIGIBLE, HELD, NOT_NEEDED or NOT_CHECKED |
| `worthOf(g, line)` | `{ contractValuePaise, weightBp, pctDoneBp }` of a line, null where it has none |
| `refresh(g, item, { at, seen })` | What a saved line has to say anew before the bill leaves, or null |
| `ledgerLine(item)` | The line for the ledger of certified bills (Step 11) |
| `loadTemplate(g, part, key)` | Optional. The rows of a template. It writes nothing: the terms of Step 11 hold the master |
| `reportTables(g, part, lines)` | Optional. Its own table in a printed bill: `[{ key, title, columns, rows }]` |
| `seedDemo({ deps, s, at, who })` | Optional. Demo rows of its own, after the bills. Answers how many |

`ctx` has `g`, `rules` (the terms and options of the contract), `body`, `to` (the last day), `part` (only for a series of one part), `parts`, `ways`, `wayOf(partId)`, `off`, `mine(partId)`, `leave`, `kept`, `exceptId` (the draft itself) and `at`.

## What others call

From `bill/billLines.js`, never a table of a type:

| Call | Answer |
| --- | --- |
| `planLines(g, rules, body, { to, part, exceptId, kept })` | Every line of a bill and what is left out. The preview and the draft |
| `eligibleLines(g, rules, part, { to })` | The common lines of one part |
| `progressOf(g, part, date)`, `workDoneValueOf(g, part, from, to)` | The work done up to a day, and its money value in a period. Two periods side by side add up to the paisa |
| `reportTables(g, rules, part, { to })` | The tables for a printed bill |
| `partWays(g)`, `typeOfPart(g, part)`, `partHasBills(g, part)` | How a part is paid, and whether its type may still change |

## The common line

`{ kind, refId, code, description, uom, basis, contractValuePaise, weightBp, rateX4, qtyTh, pctDoneBp, prevPaise, thisPaise, cumPaise, evidence, gates, drawingRefs, wbsCode, held }`

Money is in whole paise, `qtyTh` in thousandths of the unit, `rateX4` in ten-thousandths of a rupee, `weightBp` and `pctDoneBp` in hundredths of a percent. Previous and this are the cumulative. A line with a rate is its quantity at that rate, another one its share of `contractValuePaise`. `held` names the gate that keeps the line out, or is null.

Only approved work is in a line: an approved entry of the measurement book, an achieved share of a stage, an achieved milestone with its day. A quantity of the plan or of a model never is.

## The items of a BOQ

The type BOQ item rate reads its master from the BOQ version in force (`types/boq/items.js`). Nobody types an item: what the client approves as an extra or a substituted item comes after the BOQ, and each approval is the next version of the list. An item is the same through the versions of Step 11 by its code and unit (`types/boq/identity.js`), so what was measured and billed of it goes on. Its part is the one that was said for it, else the one whose stages name its place in the WBS, else the only part.

`types/boq/daily.js` gives the work of each day at the rate of the contract, sent or approved. It is for the value of the day (ERP-150) and never the basis of a bill: `progressOf` and `workDoneValueOf` count what is approved.

## The stages of a tender

The type Stage payment reads its master from the schedule of Step 11 (`proj_payment_stages`). A line also says its level, its number and annexure in the tender, how its % is meant (`weight_mode`), pro rata and its evidence; the terms of the contract carry these, so an amendment keeps them. `OF_PARENT` is a share of the line above, `OF_PART` of the whole part, `OF_ITEM` of the item of the annexure. For the last two the figure of the tender stands in the units and the weight follows from it, so the amounts keep the exact ratio. `src/shared/billStages.js` has the sums of every level.

`types/stage/templates.js` holds the schedules that a contract can copy. `stageMaster.js` changes a schedule by a paper (`BSC-`, chain `BILL_STAGE_CHANGE`) that keeps the schedule before and after it: these are the versions. A line that is switched off is not in Step 11; the last version remembers it. A line that is billed or recorded as done keeps its amount.

## The type of a part

Step 11 holds it. A change is a paper (`BTC-`, chain `BILL_TYPE_CHANGE`) with the client's agreement attached; the Project Manager and the Project Director approve, and `proj/partBasis.js` writes it into the terms in force (the signed baseline stays as it was signed). A part that has a bill, a draft or a certified line keeps its type: a new part starts from the next period. When a part goes from its stages to its items, the stages stay as the plan of the progress. They are never claimed.
