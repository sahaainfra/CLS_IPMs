# Foundation gates

| Gate | Evidence under src/client | Default | Development | Test | CLS demo | Staging | Production |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ff.core.setup | Company setup service and project records | OFF | ON | ON | ON | OFF | OFF |
| ff.core.p0103 | modules/core/index.js | OFF | ON | ON | ON | OFF | OFF |
| ff.iam.p0203 | modules/iam/index.js and IAM service | OFF | ON | ON | ON | OFF | OFF |
| ff.ui.home | modules/ui/home/homeConfig.js and platform/workdesk/useModuleHome.js | OFF | ON | ON | ON | OFF | OFF |
| ff.ui.p0307 | modules/ui/home/homeConfig.js and platform/shell/AppShell.jsx | OFF | ON | ON | ON | OFF | OFF |
| ff.hr.p0701 | modules/hr/index.js | OFF | ON | ON | ON | OFF | OFF |
| ff.pay.p0801 | Payroll register | OFF | ON | ON | ON | OFF | OFF |
| ff.pay.pack59 | Telugu payslip PDF | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p16608 | Pay components master | OFF | ON | ON | ON | OFF | OFF |
| ff.ui.p0311 | My Day | OFF | ON | ON | ON | OFF | OFF |
| ff.ui.p0313 | My profile | OFF | ON | ON | ON | OFF | OFF |
| ff.hr.p0702 | Leave cover | OFF | ON | ON | ON | OFF | OFF |
| ff.core.p0104 | MIS close | OFF | ON | ON | ON | OFF | OFF |
| ff.ops.super | Super Admin, IT requisitions and backup controls | OFF | ON | ON | ON | OFF | OFF |
| ff.ui.p0312 | Agentic work management | OFF | ON | ON | ON | OFF | OFF |
| ff.workflow.protocol | modules/workflow/index.js and workflow service | OFF | ON | ON | ON | OFF | OFF |
| ff.core.revisions | modules/revisions and revision service | OFF | ON | ON | ON | OFF | OFF |
| ff.core.files | modules/files and record history | OFF | ON | ON | ON | OFF | OFF |
| ff.core.numbering | modules/core/index.js and platform/workdesk/CodeCard.jsx | OFF | ON | ON | ON | OFF | OFF |

The CLS override is created only by the opt-in demo seed. The flag service refuses staging and production even for a copied demonstration database. It resolves company first, environment second and default last in development and test. Unknown flags and all pilot packs remain OFF. Existing rows are preserved by the migration. Scan targets use the existing local access token `scan`, not a separate ERP feature key. No unimplemented flag ranges were imported from the reference repository.

The API checks the IAM flag on sign-in and on authenticated IAM requests. Root app visibility uses the returned identity. The standalone frame retains its local demo roles.
| ff.pay.p2402 | modules/pay/index.js and payroll reporting | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1701 | Machinery dashboard, reports, filtered lists, record pages and close checks | OFF | ON | ON | ON | OFF | OFF |
| ff.est.register | Estimates, analyses and rate sources | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p1905 | Plant electricity readings and meter evidence | OFF | ON | ON | ON | OFF | OFF |
| ff.rmc.p2003 | Plant, mix and production setup | OFF | ON | ON | ON | OFF | OFF |
| ff.rmc.p2004 | Batch cost and transfer rates | OFF | ON | ON | ON | OFF | OFF |
| ff.rmc.p2005 | Dispatch board, receipt and trips | OFF | ON | ON | ON | OFF | OFF |
| ff.rmc.p2002 | Batching Plant home, records, material reconciliation, plant issues, readings, reminders and close checks. Requires ff.rmc.register | OFF | ON | ON | ON | OFF | OFF |
| ff.rmc.register | Batching plant project register and pour approvals | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.register | Machinery fleet and operational register | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.register | modules/mdm/index.js and Item Master register | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0602 | Dated GST, HSN/SAC and states | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0605 | Chart of accounts, cost codes, category mapping and finance change requests | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2304 | Company bank accounts | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2307 | GST registrations | OFF | ON | ON | ON | OFF | OFF |
| ff.core.print_documents | Format register, layouts and prints of the company's papers | OFF | ON | ON | ON | OFF | OFF |
| ff.core.signatures | Own signature, placed on approval, and the check page of a paper | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1501 | Procurement foundation and the orders placed before the ERP | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1502 | Purchase plan and indents | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1503 | Vendors, requests for quotation and comparative statements | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1504 | Purchase, hire and service orders and their revisions | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1505 | Delivery follow-up, last purchase rates and reports | OFF | ON | ON | ON | OFF | OFF |
| ff.proc.p1513 | Terms and conditions library, the terms of an order and their acceptance by the vendor | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1601 | Stores foundation and the stock counted before the ERP | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1602 | Goods receipts | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1603 | Site requisitions and allocation | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1604 | Issues and returns | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1605 | Transfers and gate passes | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1606 | Stock, item card, reorder and labels | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1607 | Stock counts, adjustments and scrap | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1608 | Stock ageing and value reductions | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1609 | Stores approvals and the day of the Storekeeper | OFF | ON | ON | ON | OFF | OFF |
| ff.inv.p1610 | Stores reports and material reconciliation | OFF | ON | ON | ON | OFF | OFF |
| ff.shut.p0519 | Shuttering and scaffolding: material, movements, formwork sets | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1701 | Subcontracts foundation and work orders placed before the ERP | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1702 | Subcontracts dashboard, and budget against work orders | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1702 | Subcontracts dashboard and budget comparison | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1703 | Subcontractor entry and approval | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1704 | Subcontractor dashboard and rating | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1705 | Work RFQs and comparisons | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1706 | Work orders, commitments, issue and acceptance | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1707 | Work order revisions, extra items, price variation, cancellation and short close | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1708 | Joint measurements | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1709 | Measurement checks | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1710 | Subcontractor RA bills | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1711 | Advances and retention | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1712 | Material with subcontractors | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1713 | Debit notes | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1714 | Labour and compliance | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1715 | Final bill and closure | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1716 | Approvals and history of subcontract documents | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1717 | Statements and balance confirmation | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p1718 | Subcontract reports | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1101 | Drawing register and revisions | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1102 | Current drawings for the site | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1103 | Transmittals and controlled copies | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1104 | Technical queries (TQ) | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1105 | Deliverables of the designers and comment sheets | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1801 | Drawings foundation, settings and options | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1802 | Drawings dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1803 | Issue, release to the site and superseded drawings | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1804 | Drawing picker and use log | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1805 | Transmittals, copies and queries, new parts | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1806 | Design submittals (EPC) | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1807 | Drawings approvals and history | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1808 | Drawings reports | OFF | ON | ON | ON | OFF | OFF |
| ff.engg.p1809 | Drawings, the whole step checked | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1901 | Site work foundation, options and offline entry | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1902 | Site work dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1903 | Site work desk and daily planning | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1904 | Requisitions from the work desk | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1905 | Daily labour | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1906 | Daily measurement | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1907 | Hindrance register | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1908 | Daily progress report from the day's entries | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1909 | Site work approvals | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1910 | Site work reports | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p1911 | Site work, the whole step checked | OFF | ON | ON | ON | OFF | OFF |
| ff.site.p0524 | Productivity against the norms | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2001 | Quality foundation, options and offline inspection | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2002 | Quality dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2003 | Request for Inspection (RFI) | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2004 | Inspection and decision | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2005 | Hold points and pour cards | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2006 | QC portal and the client's witness | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2007 | NCR register, cost and closure | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2008 | Tests and cubes | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2009 | Contract quality rules and outside laboratories | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2010 | Checklist and test options | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2011 | Quality additions, each with its own switch | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2012 | Quality approvals | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2013 | Quality reports | OFF | ON | ON | ON | OFF | OFF |
| ff.qa.p2014 | Quality, the whole step checked | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2101 | Safety foundation and options | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2102 | Safety dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2103 | Safety plan, HIRA and JSA | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2104 | Permits to work and the hard gate | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2105 | Workers, training and toolbox talks | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2106 | PPE | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2107 | Safety inspections and observations | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2108 | Violations and penalties | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2109 | Incidents and near misses | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2110 | Safety portal, contract clauses and client inspections | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2111 | Welfare, drills and safety additions | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2112 | Subcontractor score, rounds, display and pre-check | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2113 | Safety approvals | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2114 | Safety reports | OFF | ON | ON | ON | OFF | OFF |
| ff.hse.p2115 | Safety, the whole step checked | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2210 | Client billing foundation, settings and options | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2211 | Client billing dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2212 | Contract billing terms | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2213 | Client measurement book | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2214 | Client bills (RA and stage) | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2215 | Deductions and advances | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2216 | Price variation and material consumption | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2217 | Deviations, extra items and client instructions | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2218 | Certification, payments and follow-up | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2219 | Tax invoices and notes to the client | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2220 | Guarantees, retention and security deposit | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2221 | Back-to-back with subcontractors | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2222 | Final bill and closure | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2223 | Billing portal and client portal | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2224 | Billing approvals and audit trail | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2225 | Client billing reports | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2226 | Billing type of each part of a project | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2227 | BOQ item-rate billing | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2228 | Stage payment schedule | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2229 | Stage progress and assessment | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2230 | Work-done value of the day | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2231 | Billing additions | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2232 | Work-done statement | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2233 | Chain from the RFI to the payment | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2234 | References on every measurement line | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2235 | Reference exceptions | OFF | ON | ON | ON | OFF | OFF |
| ff.bill.p2236 | QS dashboard | OFF | ON | ON | ON | OFF | OFF |
| ff.bd.p0801 | Tenders: leads, opportunities and contacts | OFF | ON | ON | ON | OFF | OFF |
| ff.bd.p0802 | Tenders: the tender record, its team and credentials | OFF | ON | ON | ON | OFF | OFF |
| ff.bd.p0803 | Tenders: earnest money, submission, results and awards | OFF | ON | ON | ON | OFF | OFF |
| ff.bd.p0850 | Rate setup: authorities, disciplines, options and approvals of tenders and rate schedules | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0650 | Library of the schedules of rates: books by year, correction slips, cost index and the rate as on a date | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0651 | Import of a schedule of rates from Excel: columns, preview, comparison with the last edition and the draft | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0652 | Basic rates by place, lead and lift | OFF | ON | ON | ON | OFF | OFF |
| ff.bd.p0852 | Overheads and contractor's profit: profiles, versions and release | OFF | ON | ON | ON | OFF | OFF |
| ff.bim.p3101 | BIM models: list, record, versions, model requirements, BIM settings | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2302 | Posting rules | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2316 | Accounts foundation: options and the health of the rules | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2317 | Accounts, the step of ERP-158 | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2318 | Postings: the posting engine, failed postings, coverage, module match and replay (ERP-159) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2319 | Links between entries and papers, the edit log | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2320 | Books of account, ledger and trial balance, manual vouchers (ERP-161) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2321 | Party ledgers and balance confirmations | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2322 | Cost centres and head office costs | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2323 | Supplier bills with the three-way match, bills of hire and services, bills without an order, debit notes to suppliers (ERP-164) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2322 | Cost centres, profit centres, the head office cost shared with the projects, own machines charged each month (ERP-163) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2323 | Supplier bills and the three-way match | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2324 | Subcontractor bills in Accounts | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2325 | Payment runs by priority with approval and release, and the limits on cash (ERP-166) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2326 | MSME payment tracking | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2327 | Accounts, the step of ERP-168 | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2328 | Retention, security deposit and withheld money on both sides (ERP-169) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2327 | Receivables from client billing: pipeline, ageing, receipts and short payments (ERP-168) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2328 | Retention and security deposits | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2329 | Advances and their recovery | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2330 | Guarantees and EMD: the register of both sides, limits of the banks, margin money, commission, letters (ERP-171) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2331 | Bank reconciliation and imprest | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2332 | GST by registration: credit rules, reverse charge, the working of the month with its challans, the credit and the cash ledger (ERP-173) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2333 | GST credit and the e-way bill check | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2334 | TDS and Form 26AS | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2335 | Statutory dues and labour cess | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2336 | Payroll and plant in the books: the employer share, concrete charged to the works, own and hired machines, diesel of the store against the log (ERP-177) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2337 | Accounts, the step of ERP-178 | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2336 | Machines as profit centres | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2337 | Stock in the books: value of each store against the ledger, material at site, theoretical against actual use, slow stock (ERP-178) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2338 | Fixed assets and depreciation | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2338 | Fixed assets: the register with the machine, its papers and both values, the depreciation of a month, the return of each machine, the tax blocks (ERP-179) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2339 | Revenue over time | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2340 | Cost value reconciliation and cost to complete | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2341 | Budget against committed against actual, the accruals of the month, costs spread over months, alerts of a budget line (ERP-182) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2342 | Cash flow and the cash curve of a project | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2343 | Loans, cash credit and drawing power | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2344 | Period close | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2345 | Year end, tax audit and the yearly GST return | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2346 | Accounts, the step of ERP-187 | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2347 | Queries and papers of the auditor | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2348 | Accounts protocol: dated limits, stand-ins and the matrix of duties (ERP-189) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2349 | Accounts, the step of ERP-190 | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2350 | Unusual entries, morning summary and partner portal | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2351 | Site overheads and mess | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2352 | Escalation, money held back, insurance and advance tax | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2353 | E-invoice | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2354 | Our own e-way bills | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2355 | Connection to the government portals | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2356 | Labour licences and registers | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2357 | Alerts of final approvals in the group chats, and the approval of a paper with its links (ERP-198) | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2358 | Page of an approved paper | OFF | ON | ON | ON | OFF | OFF |
| ff.fin.p2359 | Check of the whole Accounts step | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0606 | Schedule editions, analysis list and record, rate impact | OFF | ON | ON | ON | OFF | OFF |
| ff.mdm.p0603 | Item Master home, requests, catalogues, migration, rates, partners and approvals | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1702 | Machine Master, equipment classes and papers, requisitions, allocations and availability | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1703 | Daily logs, verification and utilisation. Shift evidence and sign-off | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1704 | Fuel issues, dips, stores, reports and anomalies. Diesel limits, reconciliation and matching | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1705 | Recurring service plans, service due and job card bills | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1706 | Hire agreements, dated rates, certified rent drafts, billing and comparison | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1707 | Fleet, monthly costs, replacement and capacity planning. Machine rates and monthly library publication | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1709 | Service engineer visits: call authorisation, photos, work certificate | OFF | ON | ON | ON | OFF | OFF |
| ff.plant.p1710 | Service bills per machine, what holds the payment, cost of a machine | OFF | ON | ON | ON | OFF | OFF |
| ff.est.p0901 | Estimates home, rates for analysis, commercial settings, estimate reports, BOQ import and pricing, cost build-up, filtered lists, resource mix, draft creation, re-pricing, file targets and snapshot. Requires ff.est.register and ff.mdm.register | OFF | ON | ON | ON | OFF | OFF |
| ff.est.p0902 | Estimate quantity take-offs, bar bending schedules, revision and material reports | OFF | ON | ON | ON | OFF | OFF |
| ff.est.p0903 | Estimate review evidence, director bid and price finalisation | OFF | ON | ON | ON | OFF | OFF |
| ff.proj.p1004 | Projects home, portfolio, setup, awards, commercial baseline, WBS, locations, work packages, BOQ versions and milestone tracking | OFF | ON | ON | ON | OFF | OFF |
| ff.proj.boq | BOQ import, location mapping and reports within Projects | OFF | ON | ON | ON | OFF | OFF |
| ff.proj.coordination | Project team, stakeholder contacts, meetings and action tracking | OFF | ON | ON | ON | OFF | OFF |
| ff.proj.field | Issues, geofence map, chainage strip, layers, Project 360 and portfolio overview | OFF | ON | ON | ON | OFF | OFF |
| ff.proj.p1001 | Project setup, contract, EOT, activation, stage transitions and signed agreements | OFF | ON | ON | ON | OFF | OFF |
| ff.bud.p1201 | Budget dashboard, versions, reports, checks, transfers and allocation rules | OFF | ON | ON | ON | OFF | OFF |

Milestone tracking (120) uses the existing ff.proj.p1001 contract flag under `ff.proj.p1004`. Project readers can view the register. Changes require proj.milestone.manage, proof uses ff.core.files, and linked amounts and billing require ctr.contract.view and bill.control_tower.view respectively.

| Flag | Scope | Default | Development | Test | Demo | Staging | Production |
|---|---|---|---|---|---|---|---|
| ff.ctr.p2101 | Client contracts and milestone handoff | OFF | ON | ON | ON | OFF | OFF |
| ff.ctr.p2102 | Bank guarantees and exposure | OFF | ON | ON | ON | OFF | OFF |

Payment terms, stage schedules and money use `ff.proj.p1001`. The BOQ and WBS editors retain `ff.proj.boq` and `ff.proj.p1004`.

| ff.bud.p1202 | Budget changes, revisions and comparison | development, test and demo |

| ff.bud.p1203 | Budget controls, gate, ledger and dashboard comparisons | development, test and demo |

| ff.bud.p1204 | Budget departments and allocation | development, test and demo |
| ff.bud.pack69 | Budget alert pilot | disabled by default |
| ff.plan.p1301 | Planning schedule, progress and dashboard | development, test and demo |

- `ff.plan.p1302` enables Gantt Planner, Resource Histogram, Printable Programme in development, test and demo.

- `ff.plan.p1303` enables Import Schedule, baseline revision history, comparisons, variance and quality in development, test and demo.

- `ff.plan.p1304` enables Look-ahead Board, Weekly Work Plan, Constraint Log in development, test and demo.

- `ff.plan.p1305` enables delay registers, analysis and summaries in development, test and demo.

Planning delivery (151–155) uses the existing Planning gate `ff.plan.p1301`. The material page requires `plan.resource.view`, with `plan.schedule.edit` for changes. The photo register uses `core.file.view` and `core.file.attach` for capture. Report access follows the source page permission and flag. The weekly, baseline and delay protocols retain their existing feature gates.

`ff.core.calendar` enables the company calendar, state holiday lists and company holidays (`/calendar`, `/admin/holidays`, `/admin/company-holidays`) in development, test and demo, and the daily check of the holiday sources. With the flag off the working-day service still answers from the approved company holidays.

`ff.core.theme` enables the company colour theme and `/admin/theme` in development, test and demo. The page and its save require `core.theme.edit`. With the flag off everyone sees Light blue.

`ff.ops.project_backup` enables project packs and their schedules, and the Project-wise tab of `/admin/backups`, in development, test and demo. The three `ops.backup.project.*` permissions decide who sees, takes and downloads. With the flag off the company backup works as before.

Prompt 462 must update `src/server/modules/core/flags.js` to read approved go-live values in staging and production instead of always returning false. Until then the flags stay off.
| ff.core.words1 | Company and personal language choices, glossary summary | Off by default, enabled in development and test. Off forces English and preserves choices. |
| ff.core.words2 | Word suggestions, named language reviewers and live corrections | Enabled in development and test. Company options core.opt.words_second_person and core.opt.words_suggest default on, core.opt.words_new_word_note defaults off. |

ERP-065 uses the existing ff.ctr.p1705 for Work RFQs, quotes and comparisons. The work menu requires ctr.workorder.view. Procurement creation and quote entry retain their individual permissions. Client rates and margins require project access to ctr.statement.view and ctr.workorder.view.
