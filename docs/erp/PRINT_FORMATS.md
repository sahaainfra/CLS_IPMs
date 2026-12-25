# Printed papers and their formats

ISO 9001 asks a company to control its documents: each has an identification, a suitable format, a review and approval, and a known revision; the current one is the one in use. It does not design the page. So the ERP prints the format number, format revision and date, document number, document revision and page X of Y on **every** page, and a superseded format cannot print. Never print or write "ISO certified" or an ISO logo.

## Files

| File | Holds |
|---|---|
| `src/shared/print/layout.js` | Places every text, line and box in mm. Text wraps and is never cut; the lowest size is 7 pt |
| `src/shared/print/documents.js`, `papers.js` | The parts of each kind of paper. `slip` in `papers.js` is the plain one: boxes, one table, totals and texts |
| `src/shared/print/paper.js` | `builders` (format number to paper), `makePaper`, the marks across the page and what a tax invoice must hold |
| `src/shared/print/check.js` | `checkLayout`, the faults |
| `src/shared/print/renderPdf.js` | Draws the pages as PDF |
| `src/shared/print/samples.js` | Invented data for the sample page and the check |
| `src/shared/print/formats.js` | The choices of a layout |
| `src/shared/i18n/print.js` | The words of the forms in Telugu and Hindi |
| `src/server/modules/core/documentFormats.js` | The register, its revisions and `printPaper` |
| `src/client/platform/print/PrintSheet.jsx` | Preview, copies, colour, download and share |

## Print a new kind of paper

1. Add a row to `qa_formats` in a migration (company empty, revision 0) and its builder in `paper.js`, a sample in `samples.js` and its words in `i18n/print.js`.
2. On the server call `printPaper(deps, actor, { formatNo, data, docType, docId, docRevision, issued, q })`. `issued` is true after the last approval. The first issued print ties the paper to the format revision in use; later prints keep it. Until then the page says "DRAFT · NOT APPROVED".
3. Send the answer with `sendPaper(res, paper)`. `?view=pages` gives the pages to the preview, `?copies=0,2` the copies wanted and `?mono=true` black and white.
4. On the page open `PrintSheet` with the address of the route.
5. Run `npm run erp:print-check`. `-- --out <folder>` keeps the PDFs.

## Rules

- A change of a format is a new revision: the manager of the module, then the Director. The manager is PROCMGR for Purchase and Stores, COMMGR for Subcontracts and Client billing, ACCMGR for Accounts and HRMGR for Administration.
- The choices of a format stand over the company default, and that over the first settings.
- The fonts do not hold ≤, ½, ², ³, ± and a few others. The engine prints <=, 1/2, 2, 3 and +/- in their place.
- A paper with a fault is written to the log, says "Check this print" on the screen and cannot be shared until it is made again without one.
- The tax invoice list follows rule 46 of the CGST Rules, and the copy marks follow rules 48 and 55. Confirm the present wording with the tax adviser.
