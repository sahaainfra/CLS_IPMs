Status: complete

# ERP-072A · Nine gaps in Stores, Item Master and Subcontracts, before ERP-073

Full test: left to ERP-073 (npm test and erp:route-check were not run here).
Visual approval: pending with the owner.

## The nine parts

### A. Stores and bins can be set up
- **Was wrong:** only the demo seed could make a store. A real company could not start.
- **Now:** page `/inv/stores` "Stores and bins" with `GET, POST /inv/stores`, `PATCH /inv/stores/:id`, `POST /inv/stores/:id/bins` and `PATCH /inv/bins/:id` for holders of `inv.store.edit`. A used code answers 409 and names the store that has it, deleted ones included. Code, kind and tank stay once a paper names the store. A store with stock, a reservation or an open paper does not close. Stores home, Goods received and Stock before the ERP say when a project has no store, and who can add one.
- **Tests:** `tests/inv-stores.test.js`, `e2e/inv-stores.spec.js`.

### B. Shelf life, stock unit and scrap item reach Stores
- **Was wrong:** the approval of an item kept only its category and unit.
- **Now:** the final approval writes shelf life, stock unit and scrap item (`mdm/itemFacts.js`), and the item change carries them with before and after. The stock unit stays once Stores has moves of the item. Empty fields were filled once from requests already approved.
- **Tests:** `tests/mdm-item-stores.test.js`, `e2e/mdm-pages.spec.js`.

### C. A unit is converted by the item's own factor
- **Was wrong:** an order in bags could not be received into a stock kept in tonnes.
- **Now:** table `mdm_item_units` and `mdm/units.js` (whole millionths, no floating point, rounded once to the thousandth). A receipt line keeps the stock unit, and beside it the order's unit, its quantities, rate and factor. The value is the order's quantity by the order's rate. The order side stays in its own unit. Links without a PO, "Ask Procurement", the night job, the cover, F-01 and the goods received report use it. Lakeview's cement has 1 bag = 0.05 t.
- **Tests:** `tests/mdm-units.test.js`, `tests/inv-grn-units.test.js` (PO-0412 with the figures of the prompt), `e2e/inv-stores.spec.js`. The browser test of the receipt in bags is in that file because it needs the clock of 4 Jan 2027.

### D. The Quality Manager marks what needs a test
- **Was wrong:** only the demo seed wrote the mark, so nothing was held outside the demo.
- **Now:** `PUT /inv/needs-test` with the new right `inv.needs_test.edit` (QCMGR), for a category or one item, with a reason and an audit entry. Cement and steel start marked. The mark moves on to the new row of a changed category. The page Hold until test report has the list, the items that differ and a search.
- **Tests:** `tests/inv-quality-hold.test.js`, `e2e/inv-stores.spec.js`, `e2e/inv-grn.spec.js`.

### E. The Site Accountant can do the check
- **Was wrong:** SACC could not open the adjustment or reconciliation that waited for them.
- **Now:** SACC has `inv.home.view`, `inv.report.view` and `inv.recon.view`, and nothing to change.
- **Tests:** `tests/inv-site-accountant.test.js`, with the general test over every step of every Stores chain. They stand in their own file and not in the count and reconciliation tests, because the demo has no SACC.

### F. Stores in the month close
- **Was wrong:** Stores had no item in the close.
- **Now:** `inv/close.js` with five items (papers, material without a PO, transfers in transit, stock counts, cement and steel reconciliation), department Stores, owner SK. SK has `core.misclose.view`; pay figures stay hidden. The Stores home shows the block Month close.
- **Tests:** `tests/inv-close.test.js`, `tests/mis-close.test.js`, `e2e/inv-stores.spec.js`.

### G. No amendment for a blacklisted subcontractor
- **Was wrong:** no step of an amendment looked at the registration.
- **Now:** `amendmentStop()` in `ctr/registrationLife.js`. A blacklisted firm is refused at the start (422), at the submission and at the final approval (409). Any other firm that could not get an order now gets no new item and no raise; dates, terms and reductions go on. The Amend button gives way to the reason.
- **Tests:** `tests/ctr-wo-revisions.test.js`, `e2e/ctr-wo-revisions.spec.js`.

### H. A work order with a recovered advance can be closed early
- **Was wrong:** closing read two pairs of columns that nothing updates after the opening import.
- **Now:** `closing()` uses `accounts(g).left` and `noDues()`. Free-issue material that was never given is not a due.
- **Tests:** `tests/ctr-wo-revisions.test.js`.

### I. A correction lowers the work done
- **Was wrong:** `account()` added corrections.
- **Now:** approved corrections are subtracted, one that still waits changes nothing, and no plant ticket is matched to one. An approved reconciliation keeps its figures.
- **Tests:** `tests/ctr-material.test.js` with the figures of the prompt.

## Old assertions that changed

| Test | Was | Now |
| --- | --- | --- |
| `tests/inv-stock.test.js` | the cement line says "buys this in bag" and cannot be asked | it can be asked, once, in bags |
| `tests/inv-stock.test.js` | the night job makes one draft, for M-sand only | two drafts, the cement in bags too |
| `e2e/inv-stock.spec.js` | "Procurement buys this in bag" | the button Ask Procurement |
| `tests/foundation-start.test.js` | 68 audit rows of the Stores setup | 69, with the factor of cement |
| `tests/ctr-wo-revisions.test.js` | SQL set `advance_recovered_paise` | the recovery stands on an approved bill |

## Migrations

`20261228170000_inv_store_setup`, `20261228171000_mdm_item_units`, `20261228172000_inv_test_marks`. All three went up, down and up again on a database filled by main's code; schema, foreign keys and audit chain were right each time.

## Pictures

`audit-reports/fresh-ui/ERP-072A/`, each at 360, 390, 768 and 1280 px. The browser tests ran on GitHub with a workflow of this branch that is removed again.

## Left as they are

- Items whose stock unit differs from the item's own unit get no factor by guess. In the demo: CEM-00019 Cement OPC 53 grade (its factor for bag is seeded), ITM-00121 20 mm aggregate, ITM-00123 M-sand, ITM-00127 Shuttering plywood 12 mm, ITM-00128 and ITM-04108 TMT scrap and cut pieces, ITM-04100 Bulk cement, ITM-04106 HSD diesel, ITM-04107 GI pipe 50 mm. Imported items without a request have no stock unit until someone sets it by an item change.
- The second counter of a blind count, the check of a scrap record, the scan button in Count, project settings, the extra item approved after the work and the Commercial Manager's check are not part of this file.

## For ERP-073

- The square of the heading's icon is 34 to 38 px (`--desk-icon-size`), a shared part. The approved screen has 28 to 32 px.
