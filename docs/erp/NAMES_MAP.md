# CLS_IPMs names map

Use the names below when applying subsequent prompts. This snapshot includes Item Master through 072, Machinery through 088 and Batching Plant through 090. Read the registry and the migrations first when extending it.

## Modules

Server modules live under `src/server/modules`. Import each module's index in `registry.js` and mount its routes. Client modules live under `src/client/modules`.

| Location | Names |
| --- | --- |
| server | core, eng, hr, iam, msg, pay, proj, ui, updates, ops, mdm, plant, rmc |
| client | core, files, hr, iam, revisions, ui, updates, workflow, ops, pay, mdm, plant, rmc |
| Future work | est, ctr, bud, plan, fin, proc, inv, sub, site, qc, hse, bill, close, portal, bi, ai, admin, tst, bd |
| Workflow | eng mounts at /api/v1/workflow. The drawings module uses engg and mounts at /api/v1/engg. |

## Flags

Check `isEnabled(db, flag, config.mode, companyId)` in `src/server/modules/core/flags.js` against `core_feature_flags`. Use the next free `ff.<module>.p<nnnn>` per distinct part and update [FLAGS.md](FLAGS.md). Reuse `ff.pay.p0801` for the payroll register where 052 calls it `ff.pay.p2401`. Prompt 056 adds ff.pay.pack59 for Telugu payslip PDFs.

| Flag | Module |
| --- | --- |
| ff.core.setup | core |
| ff.core.p0103 | core |
| ff.iam.p0203 | iam |
| ff.ui.home | ui |
| ff.ui.p0307 | ui |
| ff.hr.p0701 | hr |
| ff.pay.p0801 | pay |
| ff.pay.pack59 | pay |
| ff.mdm.p0602 | mdm tax and places of supply, within p0603 |
| ff.mdm.p0605 | fin accounts, cost codes, category mapping and change requests |
| ff.fin.p2304 | fin company bank accounts |
| ff.fin.p2307 | fin GST registrations |
| ff.fin.p2302 | fin posting rules |
| ff.proc.p1501 to p1505 | proc foundation and opening orders; plan and indents; vendors, RFQ and comparisons; orders; follow-up, rates and reports |
| ff.proc.p1513 | proc terms and conditions library, the terms of an order, the vendor's acceptance |
| ff.inv.p1601 to p1610 | inv foundation and opening stock; goods receipts; requisitions; issues and returns; transfers and gate passes; stock, item card and reorder; counts, adjustments and scrap; ageing and value reductions; approvals and the Storekeeper's day; reports and material reconciliation |
| ff.shut.p0519 | shut, shuttering and scaffolding (ERP-389) |
| ff.site.p0524 | site, productivity against the norms (ERP-394) |
| ff.ctr.p1701 to p1718 | ctr, subcontracts: one flag for each prompt ERP-061 to ERP-078 |
| ff.engg.p1101 to p1105 | engg, drawings: register, site view, transmittals, technical queries, reports |
| ff.engg.p1801 to p1809 | engg, drawings: one flag for each prompt ERP-081 to ERP-089 |
| ff.site.p1901 to p1911 | site, site work: one flag for each prompt ERP-090 to ERP-100 |
| ff.qa.p2001 to p2014 | qa, quality: one flag for each prompt ERP-101 to ERP-114 |
| ff.hse.p2101 to p2115 | hse, safety: one flag for each prompt ERP-115 to ERP-129 |
| ff.bill.p2210 to p2235 | bill, client billing: one flag for each prompt ERP-130 to ERP-155 |
| ff.bill.p2236 | bill, the QS dashboard of ERP-131 |
| ff.bim.p3101 | bim, BIM models: list, record, versions, requirements, settings |
| ff.mdm.p0603 | mdm |
| ff.mdm.register | mdm |
| ff.mdm.p16608 | mdm |
| ff.rmc.register | rmc |
| ff.rmc.p2002 | rmc |
| ff.plant.register | plant |
| ff.plant.p1701 | plant |
| ff.ui.p0311 | ui |
| ff.ui.p0312 | ui |
| ff.ui.p0313 | ui |
| ff.hr.p0702 | hr |
| ff.core.p0104 | core |
| ff.ops.super | ops |
| ff.workflow.protocol | workflow |
| ff.core.revisions | core |
| ff.core.files | core |
| ff.core.numbering | core |
| hr.designation.required | HR company setting |

## Permissions

Check `can(actor, key, { projectId })` in `src/server/platform/authz/index.js`. The baseline has 76 original keys plus three work board keys plus one posting key, team profile access, two MIS keys seven IT operations keys and the Item Master permissions below. For overlapping uses of `pay.run.view`, `pay.wage_run.view` and `pay.component.view`, use `pay.payroll.view` for reading and `pay.payroll.create` for creating. Add distinct permissions for new operations. Reserved keys below identify later modules.

| Key | Granted roles | Use |
| --- | --- | --- |
| admin.super.view | ITADMIN, SUPERADMIN, DIR | Current |
| att.register.view | HRMGR, PAY | Current |
| bud.budget.view | PCE, PCMGR, PM, ACCMGR, PD, DIR, QS, COMMGR | Current |
| bud.budget.create | PCE, PCMGR, QS | Current |
| bud.change.create | PCE, PCMGR, PM | Current |
| core.audit.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| core.company.manage | SYSADM | Current |
| core.file.attach | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| core.file.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| core.fy.edit | SYSADM | Current |
| core.fy.view | SYSADM | Current |
| core.holidays.edit | SYSADM | Current |
| core.misclose.admin | DIR | Current |
| core.misclose.view | PLANTMGR, HRMGR, PM, PD, ACCMGR, ACC, CFO, DIR, COMMGR, PCMGR, PROCMGR, PAY, SK | Current |
| core.numbering.create | SYSADM | Current |
| core.numbering.view | SYSADM | Current |
| core.param.edit | SYSADM | Current |
| core.param.view | SYSADM | Current |
| core.posting.view | ACCMGR, CFO, DIR | Current |
| core.report.downloads | SYSADM | Current |
| core.revision.create | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| core.revision.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| core.settings.edit | SYSADM | Current |
| core.settings.view | SYSADM, DIR | Current |
| core.calendar.view | Every role with ui.home.view | Current |
| core.company_holiday.declare | HRMGR | Current |
| core.theme.edit | ITADM, ITADMIN, SYSADM | Current |
| core.setup.create | ITADM | Current |
| core.setup.view | ITADM, SYSADM, DIR, MDSTEW | Current |
| ctr.contract.create | COMMGR | Reserved |
| est.estimate.create | EST | Current |
| est.estimate.import | EST | Current |
| est.takeoff.view | EST, COMMGR, PM, PD, DIR | Current |
| est.bb.view | EST, COMMGR, PM, PD, DIR | Current |
| est.review.view | EST, COMMGR, PM, PD, DIR | Current |
| est.review.perform | EST, COMMGR | Current |
| fin.bank.manage | CFO, ACCMGR | Current |
| fin.bank.view | CFO, ACCMGR, ACC, DIR | Current |
| fin.change.create | PCMGR, ACCMGR, ACC | Current |
| fin.coa.edit | ACCMGR, ACC | Current |
| fin.coa.view | CFO, ACCMGR, ACC, SACC, FINEX, PCMGR, PCE, QS, PM, PD, DIR, COMMGR, MDSTEW | Current |
| fin.costcode.edit | PCMGR, ACCMGR, ACC | Current |
| fin.gst_setting.edit | ACCMGR, ACC | Current |
| fin.gst_setting.view | CFO, ACCMGR, ACC, DIR, COMMGR | Current |
| fin.posting_rule.view | CFO, ACCMGR, ACC, DIR | Current |
| fin.invoice.create | FINEX | Reserved |
| hr.attendance.manage | HRMGR, PAY | Current |
| hr.cases.manage | HRMGR | Current |
| hr.document.verify | HRMGR, PAY | Current |
| hr.employee.create | HRMGR | Current |
| hr.employee.team.view | HRMGR, PM | Current |
| hr.joining.create | HRMGR, PAY | Current |
| hr.employee.view | HRMGR, PAY, DIR | Current |
| hr.exit.review | PM, ACCMGR, PD | Current |
| hr.expense.analyse | HRMGR, PAY, DIR | Current |
| hr.expense.create | HRMGR, PAY | Current |
| hr.expense.review | PM, ACCMGR, PD, DIR | Current |
| hr.labour.manage | HRMGR, PAY | Current |
| hr.performance.manage | HRMGR, PAY | Current |
| hr.recruitment.manage | HRMGR, PAY | Current |
| hr.self.request | HRMGR, PAY | Current |
| hr.training.manage | HRMGR, PAY | Current |
| hr.worker.view | HRMGR, PAY | Current |
| iam.access.create | SYSADM | Current |
| iam.assignment.view | ITADM | Current |
| iam.factor.manage | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| iam.password.change | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| iam.requisition.fulfil | ITADMIN | Current |
| iam.requisition.raise | PM, HRMGR, ACCMGR, COMMGR, PROCMGR, QCMGR, PCMGR, PLANTMGR, CFO | Current |
| iam.requisition.view | PM, HRMGR, ACCMGR, COMMGR, PROCMGR, QCMGR, PCMGR, PLANTMGR, CFO, ITADMIN, SUPERADMIN, DIR, PD | Current |
| iam.role.view | ITADM | Current |
| iam.security.view | ITADM | Current |
| iam.session.end | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| iam.session.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| iam.user.view | ITADM | Current |
| inv.home.view | SK, SE, BPIC, PMSUP, PROCIC, PROCMGR, PM, ACCMGR, PD, DIR, PCMGR, PLAN, SACC, SUPERVISOR | Current |
| inv.store.edit | SK | Current |
| inv.opening.import | SK | Current |
| inv.grn.view | SK, SE, QCE, QCMGR, PROCIC, PROCMGR, PM, ACCMGR, PD, DIR, PCMGR, PLAN | Current |
| inv.grn.create | SK | Current |
| inv.grn.link_order | PROCIC, PROCMGR | Current |
| inv.quality_hold.edit | PM, PD | Current |
| inv.needs_test.edit | QCMGR | Current |
| inv.req.create | SE, SK, SUPERVISOR | Reserved |
| inv.req.allocate | SK | Reserved |
| inv.issue.create | SK | Reserved |
| inv.return.create | SE, SK | Reserved |
| inv.transfer.create | SK, SE | Reserved |
| inv.count.create | SK | Reserved |
| inv.ledger.view | SK, SE, BPIC, PMSUP, PROCIC, PROCMGR, PM, ACCMGR, PD, DIR, PCMGR, PLAN | Current |
| inv.reorder.edit | SK | Reserved |
| inv.gatepass.create | SK | Current |
| inv.ageing.view | SK, PM, ACCMGR, PD, DIR, PCMGR, PLAN | Reserved |
| inv.ageing.settings | ACCMGR | Reserved |
| inv.report.view | SK, PROCIC, PROCMGR, PM, ACCMGR, PD, DIR, PCMGR, PLAN, SACC | Current |
| inv.recon.view | SK, SE, PM, ACCMGR, PD, DIR, PCMGR, PLAN, SACC | Current |
| inv.recon.create | SK, SE | Current |
| shut.view | SK, SE, CM, PMSUP, PROCIC, PROCMGR, PM, SACC, ACCMGR, PD, DIR, PCMGR, PLAN, QS | Current |
| shut.move | SK, SE | Current |
| shut.move.create | SK, SE | Current |
| shut.master.edit | SK, PM | Current |
| shut.settings.edit | PM, PD | Current |
| shut.hire_bill.create | SK, SACC | Current |
| qa.curing.record | SUPERVISOR, SE | Current |
| qa.audit.create | QCMGR | Current |
| ctr.subhome.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SK, PMSUP | Current |
| ctr.rating.run | COMMGR | Current |
| ctr.rating.remark | PM | Current |
| ctr.subcontractor.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SK, PMSUP, MDSTEW, HRMGR | Current |
| ctr.subcontractor.register | PROCIC, PROCMGR | Current |
| ctr.workorder.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE | Current |
| ctr.workorder.create | PROCIC, QS | Reserved |
| ctr.workorder.amend | PROCIC, QS | Reserved |
| ctr.workorder.close | QS | Reserved |
| ctr.workorder.opening.import | PROCMGR | Current |
| ctr.jms.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE | Reserved |
| ctr.jms.create | SE | Reserved |
| ctr.jms.check | QS | Reserved |
| ctr.subbill.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SACC, ACC | Reserved |
| ctr.subbill.create | QS | Reserved |
| ctr.advance.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, ACC | Reserved |
| ctr.advance.create | QS, PROCIC | Reserved |
| ctr.retention.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, QCE | Reserved |
| ctr.retention.release | QS | Reserved |
| ctr.debitnote.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SK, PMSUP, QCE, HSEE | Current |
| ctr.debitnote.create | SE, SK, PMSUP, QCE, HSEE, QS, PM, PD | Current |
| ctr.matrecon.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SK, SE | Current |
| ctr.matrecon.create | SK, QS | Current |
| ctr.labour.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, HRMGR | Current |
| ctr.closure.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SK, PMSUP, QCE, HSEE, HRMGR | Current |
| ctr.closure.create | QS | Current |
| ctr.approval.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN, SE, SK, PMSUP, QCE, HSEE, HRMGR, MDSTEW, ACC, SACC | Current |
| ctr.statement.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN | Reserved |
| ctr.balconf.send | QS, ACCMGR | Reserved |
| ctr.subreport.view | QS, PROCIC, PROCMGR, COMMGR, PM, ACCMGR, CFO, PD, DIR, PCMGR, PLAN | Reserved |
| ctr.subsettings.edit | ACCMGR, CFO | Current |
| ctr.options.manage | COMMGR, PD | Current |
| ctr.tax.manage | ACCMGR, CFO | Current |
| engg.home.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, SE, SUPERVISOR, QCE, QCMGR | Current |
| engg.drawing.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, SE, SUPERVISOR, QCE, QCMGR, QS | Current |
| engg.drawing.create | DOCCTRL | Current |
| engg.drawing.import | DOCCTRL | Current |
| engg.drawing.unreleased | DOCCTRL, DESIGN, PM, PD, DIR | Current |
| engg.drawing.release | PM | Current |
| engg.transmittal.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, SE, SUPERVISOR, QCE, QCMGR | Current |
| engg.transmittal.create | DOCCTRL | Current |
| engg.transmittal.respond | DOCCTRL, DESIGN | Current |
| engg.copy.acknowledge | SE, SUPERVISOR, QCE, CM | Current |
| engg.rfi.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, SE, SUPERVISOR, QCE, QCMGR | Current |
| engg.rfi.create | SE, SUPERVISOR, QCE | Current |
| engg.rfi.answer | DOCCTRL, DESIGN | Current |
| engg.rfi.close | DESIGN | Current |
| engg.dsp.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM | Current |
| engg.dsp.create | DOCCTRL, DESIGN | Current |
| engg.dsp.record | DOCCTRL, DESIGN | Current |
| engg.drawing_ref.pick | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, SE, SUPERVISOR, QCE, QCMGR, QS | Reserved |
| engg.use_log.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM, QCE, QCMGR | Reserved |
| engg.report.view | DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, PLAN, CM | Reserved |
| engg.settings.edit | PM, PD | Current |
| bill.home.view | QS, BILLMGR, PM, PD, DIR, ACC, ACCMGR, CFO, COMMGR, PCMGR | Current |
| bill.mb.view | QS, SE, BILLMGR, PM, PD, DIR, COMMGR, PCMGR | Current |
| bill.mb.create | QS | Current |
| bill.client_check.record | QS, BILLMGR | Current |
| bill.record.create | QS, BILLMGR, PM, ACC, ACCMGR | Current |
| bill.terms.edit | BILLMGR, PM | Reserved |
| bill.client_bill.prepare | QS | Current |
| bill.client_bill.check | BILLMGR | Current |
| bill.client_bill.approve | PM, PD | Current |
| bill.client_bill.submit | PM | Current |
| bill.certification.record | QS | Current |
| bill.certification.accept | PM | Current |
| bill.receipt.record | ACC | Current |
| bill.deduction.decide | PM | Reserved |
| bill.guarantee.manage | BILLMGR, ACCMGR | Reserved |
| bill.portal.view | QS, BILLMGR, PM, PD, ACC, ACCMGR | Reserved |
| bill.report.view | QS, BILLMGR, PM, PD, DIR, ACCMGR, CFO, COMMGR, PCMGR | Reserved |
| bill.settings.edit | PM, PD | Current |
| bill.qs.view | QS, COMMGR, PM, PD, DIR | Current |
| bim.model.view | PLAN, BIMCO, DOCCTRL, DESIGN, PM, PD, DIR, PCMGR, CM, SE, SUPERVISOR, QCE, QCMGR, QS | Current |
| bim.model.manage | PLAN, BIMCO | Current |
| bim.model.release | PM | Current |
| bim.settings | ITADM, ITADMIN | Current |
| inv.receipt.create | SK | Reserved |
| mdm.item.category.edit | MDSTEW | Current |
| mdm.item.rate.view | MDSTEW, ACCMGR, CFO, PD, DIR | Current |
| mdm.tax.edit | MDSTEW, ACCMGR | Current |
| mdm.finance.edit | MDSTEW, ACCMGR | Current |
| mdm.common.edit | ACCMGR, ACC | Current |
| mdm.item.create | MDSTEW | Current |
| mdm.record.view | MDSTEW, ITADM, ACCMGR, CFO, PAY, HRMGR, PM, PD, DIR | Current |
| mdm.governance.view | MDSTEW, ITADM, ACCMGR, CFO, DIR | Current |
| mdm.register.view | MDSTEW, ITADM, ACCMGR, CFO, DIR | Current |
| mdm.vendor.create | MDSTEW | Current |
| mdm.item.migrate | MDSTEW, ACCMGR, CFO | Current |
| mdm.analyse.view | EST, COMMGR, MDSTEW, ACCMGR, CFO, PM, PD, DIR | Current |
| mdm.analyse.edit | EST, MDSTEW | Submit a new schedule edition |
| mdm.partner.edit | MDSTEW, PROCIC, PROCMGR, ACCMGR, CFO | Current. Opens the partners and their tax and bank pages |
| mdm.partner.statutory.edit | MDSTEW, PROCIC, PROCMGR | Ask for a change of the tax details of a partner |
| mdm.partner.bank.edit | MDSTEW, PROCIC, PROCMGR | Ask for a change of the bank account of a partner |
| mdm.partner.bank.view_full | CFO | Read a full account number. Every reading is written down |
| mdm.partner.group.link | ACCMGR | Link partners of one group |
| mdm.partner.queue | MDSTEW, ACCMGR, CFO | Current |
| ops.backup.download | ITADMIN | Current |
| ops.backup.run | ITADMIN | Current |
| ops.backup.project.view | ITADMIN, SUPERADMIN, DIR, PD | Current |
| ops.backup.project.run | ITADMIN, DIR | Current |
| ops.backup.project.download | ITADMIN, DIR | Current |
| ops.restore.request | ITADMIN | Current |
| org.hr.manage | HRMGR | Current |
| org.view | ITADM, SYSADM | Current |
| pay.payroll.create | PAY, HRMGR | Current |
| pay.payroll.view | PAY, HRMGR, PM, PD, DIR | Current |
| plan.schedule.create | PLAN | Reserved |
| plant.log.create | PMSUP | Current |
| plant.machine.create | PMSUP, PLANTMGR | Current |
| plant.register.view | PMSUP, PLANTMGR, PLAN, PM, PD, DIR | Current |
| plant.service.record | PLANTOP, FOREMAN, PMSUP, PLANTMGR, SE | Current |
| plant.service.view | PLANTOP, FOREMAN, PMSUP, PLANTMGR, SE, PM, PD, DIR, ACCMGR | Current |
| plant.service.bill | PMSUP, PLANTMGR, ACCMGR | Current |
| proc.order.create | PROCIC, PROCMGR | Reserved |
| proc.request.create | SE, PM, SK, PROCIC | Current |
| proj.project.create | PCMGR, PD | Current |
| proj.project.view | DIR, PD, PM, CM, SE, PCMGR, PCE, PLAN, EST, ACC, COMMGR, PMSUP | Current |
| proj.project.export | PCMGR, PLAN, PM, PD, DIR, EST, COMMGR, ACC, QS, PCE | Current |
| proj.project.print | PCMGR, PLAN, PM, PD, DIR, EST, COMMGR, ACC, QS, PCE | Current |
| proj.version.create | QS, EST | Current |
| proj.wbs.create | PLAN, PCMGR | Current |
| rmc.batch.create | BPIC | Current |
| rmc.register.view | BPIC, PLANTMGR, PM, PD, DIR, PLAN, PMSUP | Current |
| site.dpr.create | SUPERVISOR, SE | Current |
| site.workhome.view | SUPERVISOR, SE, CM, PM, PD, DIR, PCMGR, PLAN, QS | Reserved |
| site.desk.view | SUPERVISOR, SE, CM, PM, PD, DIR, PLAN, SK | Current |
| site.desk.create | SUPERVISOR, SE, CM, PM | Current |
| site.desk.assign | SE, CM, PM | Current |
| site.labour.view | SUPERVISOR, SE, CM, PM, PD, DIR, PLAN | Reserved |
| site.labour.create | SUPERVISOR, SE | Reserved |
| site.labour.check | CM | Reserved |
| site.dailymeasure.view | SUPERVISOR, SE, CM, PM, PD, DIR, PLAN, QS | Reserved |
| site.dailymeasure.create | SUPERVISOR, SE | Reserved |
| site.dailymeasure.check | SE, CM | Reserved |
| site.dailymeasure.approve | PM | Reserved |
| site.hindrance.view | SUPERVISOR, SE, CM, PM, PD, DIR, PLAN, QS | Reserved |
| site.hindrance.create | SUPERVISOR, SE | Reserved |
| site.hindrance.approve | CM | Reserved |
| site.report.view | SE, CM, PM, PD, DIR, PLAN, QS | Reserved |
| site.settings.edit | PM, PD | Current |
| site.productivity.view | SUPERVISOR, SE, CM, PM, PD, DIR, PCMGR, PLAN, QS | Current |
| qa.home.view | QCE, QCMGR, SE, CM, PM, PD, DIR, QS | Reserved |
| qa.portal.view | QCE, QCMGR, LABTECH, PM | Reserved |
| qa.itp.view | QCE, QCMGR, SUPERVISOR, SE, CM, PM, PD | Current |
| qa.itp.create | QCE, QCMGR | Current |
| qa.inspection_request.view | SUPERVISOR, SE, QCE, QCMGR, CM, PM, PD, DIR, QS | Current |
| qa.inspection_request.create | SUPERVISOR, SE | Current |
| qa.inspection_request.approve | QCE | Current |
| qa.rfi.raise_from_desk | SUPERVISOR, SE | Current |
| qa.pour_card.view | SUPERVISOR, SE, QCE, QCMGR, CM, PM, PD, PLANTMGR, BPIC | Current |
| qa.pour_card.create | SUPERVISOR, SE | Current |
| qa.pour_card.check | QCE | Current |
| qa.pour_card.release | PM | Current |
| qa.test.view | QCE, QCMGR, LABTECH, SE, CM, PM, PD | Current |
| qa.cube.create | SUPERVISOR, SE, QCE, LABTECH | Current |
| qa.test.enter | LABTECH, QCE, QCMGR | Current |
| qa.test.create | QCE, QCMGR | Current |
| qa.ncr.view | QCE, QCMGR, SE, CM, PM, PD, DIR, QS | Current |
| qa.ncr.create | QCE, QCMGR, SE, LABTECH | Current |
| qa.ncr.decide | QCMGR | Current |
| qa.ncr.cost.view | QCMGR, PM, PD, DIR, QS | Current |
| qa.cost.view | QCMGR, PM, PD, DIR | Reserved |
| qa.report.view | QCE, QCMGR, CM, PM, PD, DIR | Current |
| qa.settings.edit | PM, PD | Current |
| qa.consultant.witness | CONSULTANT | Current |
| hse.home.view | HSEE, HSEMGR, SE, CM, PM, PD, DIR | Reserved |
| hse.portal.view | HSEE, HSEMGR, CM, PM | Reserved |
| hse.plan.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM, PD | Current |
| hse.plan.create | HSEE | Current |
| hse.jsa.create | SUPERVISOR, SE | Current |
| hse.permit.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM, PD, DIR | Current |
| hse.permit.create | SUPERVISOR, SE | Current |
| hse.permit.request_from_desk | SUPERVISOR, SE | Current |
| hse.permit.issue | HSEE | Current |
| hse.permit.authorise | CM | Current |
| hse.worker.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM | Current |
| hse.worker.create | HSEE, HSEMGR | Current |
| hse.medical.view | HSEE, HSEMGR | Current |
| hse.inspection.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM, PD | Current |
| hse.inspection.create | HSEE | Current |
| hse.observation.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM, PD, DIR | Current |
| hse.observation.create | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM | Current |
| hse.observation.close | HSEE, HSEMGR | Current |
| hse.penalty.view | HSEE, HSEMGR, PM, PD, DIR, QS | Current |
| hse.penalty.propose | HSEE | Current |
| hse.penalty.approve | PM, PD | Reserved |
| hse.client_penalty.record | HSEMGR | Current |
| hse.incident.view | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM, PD, DIR | Current |
| hse.incident.create | SUPERVISOR, SE, HSEE, HSEMGR, CM, PM | Current |
| hse.incident.investigate | HSEE | Current |
| hse.contract.view | HSEE, HSEMGR, CM, PM, PD | Current |
| hse.contract.edit | HSEMGR | Current |
| hse.client_inspection.record | HSEMGR | Current |
| hse.client_paper.create | HSEMGR | Current |
| hse.client_inspection.reply | CLIENTHSE | Current |
| hse.rules.edit | HSEMGR | Current |
| hse.checklist.change | HSEE, PM | Current |
| hse.cost.view | HSEMGR, PM, PD, DIR | Current |
| hse.report.view | HSEE, HSEMGR, CM, PM, PD, DIR | Reserved |
| hse.settings.edit | PM, PD | Current |
| hse.gate.scan | SUPERVISOR, SE, HSEE, HSEMGR | Current |
| hse.talk.create | SUPERVISOR, SE, HSEE, HSEMGR | Current |
| hse.labour_document.view | HSEE, HSEMGR, CM, PM, PD | Current |
| hse.labour_document.edit | HSEMGR, PM | Current |
| hse.ppe.issue | HSEE, HSEMGR | Current |
| site.quantity.view | SUPERVISOR, SE, CM, PM, PD, DIR, PLAN, QS | Current |
| site.quantity.create | SE, QS | Current |
| qa.lot.approve | QCMGR | Current |
| qa.test.plan.edit | QCMGR | Current |
| qa.template.view | QCE, QCMGR, LABTECH, SE, CM, PM, PD | Current |
| qa.template.edit | QCE, QCMGR, SE, PM | Current |
| qa.template.approve | QCMGR | Current |
| qa.inspection.create | QCE, PM (the PM only at a step where the ITP says so) | Current |
| qa.hold_point.decide | QCMGR | Current |
| qa.template.edit | QCE, QCMGR, SE, PM | Current |
| qa.template.approve | QCMGR | Current |
| qa.hold_point.decide | QCMGR | Current |
| ui.agentic.configure | DIR | Current |
| ui.agentic.project | PM, PD, DIR | Current |
| ui.agentic.team | PM, PD, DIR, HRMGR | Current |
| ui.home.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| ui.profile.team.view | PM, PD, DIR, HRMGR | Current |
| ui.quality.view | DIR, QCMGR, QCE, PM, SE | Current |
| ui.safety.view | DIR, HSEE, PM, SE, HSEMGR | Current |
| ui.tenders.view | DIR, COMMGR | Current |
| ui.workdesk.view | ITADM | Current |
| workflow.definition.manage | SYSADM | Current |
| workflow.protocol.act | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| workflow.protocol.submit | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |
| workflow.protocol.view | DIR, CFO, ACCMGR, PROCMGR, COMMGR, HRMGR, QCMGR, PCMGR, PD, PM, CM, SE, PMSUP, SK, SACC, QCE, HSEE, ACC, PCE, PLAN, PAY, QS, FINEX, PROCIC, MDSTEW, SYSADM, ITADM, BPIC, PLANTMGR, EST, ITADMIN, SUPERADMIN | Current |

## Routes and menu placeholders

Add each dashboard at `/<module>/home`. Migrate its existing row in `ui_navigation_entries` to that path and use the module permission and flag. Item Master adds a row in 064. Keep ui.tenders.view, ui.quality.view, ui.safety.view and ui.workdesk.view on old rows only.

| Path | Module | Prompt | Current permission | Current flag |
| --- | --- | --- | --- | --- |
| /mdm/home | mdm | 064 | mdm.record.view | ff.mdm.p0603 |
| /admin/master-data/change-requests | mdm | 065 | mdm.record.view | ff.mdm.p0603 |
| /admin/master-data/duplicates | mdm | 065 | mdm.governance.view | ff.mdm.p0603 |
| /admin/master-data/common/uom | mdm | 065 | mdm.record.view | ff.mdm.p0603 |
| /admin/master-data/common/gst-rates | mdm | 071 | mdm.record.view | ff.mdm.p0602 |
| /admin/master-data/common/hsn-sac | mdm | 071 | mdm.record.view | ff.mdm.p0602 |
| /admin/master-data/common/states | mdm | 071 | mdm.record.view | ff.mdm.p0602 |
| /admin/items/reports | mdm | 070 | mdm.record.view | ff.mdm.p0603 |
| /admin/items | mdm | 065 | mdm.record.view | ff.mdm.p0603 |
| /admin/items/item | mdm | 066 | mdm.record.view | ff.mdm.p0603 |
| /admin/items/new | mdm | 068 | mdm.record.view | ff.mdm.p0603 |
| /admin/items/categories | mdm | 066 | mdm.record.view | ff.mdm.p0603 |
| /admin/items/migration | mdm | 066 | mdm.item.migrate | ff.mdm.p0603 |
| /admin/rate-library | mdm | 066, 103 | mdm.analyse.view | ff.mdm.p0603 |
| /admin/rate-analyses | mdm | 103 | mdm.analyse.view | ff.mdm.p0606 |
| /admin/rate-analyses/analysis | mdm | 103 | mdm.analyse.view | ff.mdm.p0606 |
| /admin/rate-analyses/impact | mdm | 103 | mdm.analyse.view | ff.mdm.p0606 |
| /admin/schedule-of-rates | mdm | 103 | mdm.analyse.view | ff.mdm.p0606 |
| /admin/partners | mdm | 066 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/partner | mdm | 067 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/statutory | mdm | 380 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/changes | mdm | 380 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/settings | mdm | 380 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/new | mdm | 067 | mdm.partner.edit | ff.mdm.p0603 |
| /admin/partners/approvals | mdm | 067 | mdm.partner.queue | ff.mdm.p0603 |
| /pay/home | pay | 052 | pay.payroll.view | ff.pay.p0801 |
| /payroll/components | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/assignments | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/statutory | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/calendar | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/runs | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/register | pay | 053 | pay.payroll.view | ff.pay.p0801 |
| /payroll/wage-runs | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/wage-register | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/contractor-wages | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/compliance | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/registers | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/posting | pay | 054 | pay.payroll.view | ff.pay.p0801 |
| /payroll/fnf | pay | 055 | pay.payroll.view | ff.pay.p0801 |
| /payroll/my-payslips | pay | 055 | ui.home.view and own employee link | ff.pay.p0801 |
| /payroll/declarations | pay | 055 | pay.payroll.view | ff.pay.p0801 |
| /plant/home | plant | 074 | plant.register.view | ff.plant.p1701 |
| /plant/dashboard | plant | 074 | plant.register.view | ff.plant.p1701 |
| /plant/maintenance | plant | 074 | plant.register.view | ff.plant.p1701 |
| /plant/record | plant | 074 | plant.register.view | ff.plant.p1701 |
| /rmc/home | rmc | 090 | rmc.register.view | ff.rmc.p2002 |
| /est/home | est | 100 | est.estimate.view | ff.est.p0901 |
| /projects | proj | 111 | proj.project.view | ff.ui.p0307 |
| /bud/home | bud | 128 | bud.budget.view | ff.bud.p1201 |
| /planning | plan | 143 | plan.schedule.create | ff.ui.p0307 |
| /finance/setup (`/finance` opens it) | fin | 157, then 290 | fin.coa.view | ff.mdm.p0605 |
| /proc/purchase-plans | proc | ERP-036 | proc.plan.view | ff.proc.p1502 |
| /proc/indents | proc | ERP-037 | proc.indent.view | ff.proc.p1502 |
| /proc/vendors-by-category | proc | ERP-038 | proc.rfq.view | ff.proc.p1503 |
| /proc/rfqs | proc | ERP-038 | proc.rfq.view | ff.proc.p1503 |
| /proc/comparisons | proc | ERP-039 | proc.cs.view | ff.proc.p1503 |
| /proc/orders | proc | ERP-042 | proc.order.view | ff.proc.p1504 |
| /proc/follow-up | proc | ERP-046 | proc.order.view | ff.proc.p1505 |
| /proc/last-rates | proc | ERP-046 | proc.rates.view | ff.proc.p1505 |
| /proc/reports | proc | ERP-047 | proc.report.view | ff.proc.p1505 |
| /proc/terms | proc | ERP-241 | proc.terms.view | ff.proc.p1513 |
| /proc/opening-orders | proc | ERP-034 | proc.opening.import | ff.proc.p1501 |
| /proc | proc | ERP-035 | proc.home.view | ff.proc.p1501 |
| /inv/opening-stock | inv | ERP-049 | inv.opening.import | ff.inv.p1601 |
| /ctr/opening-work-orders | ctr | ERP-061 | ctr.workorder.view | ff.ctr.p1701 |
| /ctr/settings/options | ctr | ERP-061 | ctr.subhome.view | ff.ctr.p1701 |
| /inv (`/inventory` opens it) | inv | ERP-050 | inv.home.view | ff.inv.p1601 |
| /inv/stores | inv | ERP-072A | inv.home.view | ff.inv.p1601 |
| /shut/home | shut | ERP-389 | shut.view | ff.shut.p0519 |
| /shut/stock | shut | ERP-389 | shut.view | ff.shut.p0519 |
| /shut/moves | shut | ERP-389 | shut.view | ff.shut.p0519 |
| /shut/sets | shut | ERP-389 | shut.view | ff.shut.p0519 |
| /shut/settings | shut | ERP-389 | shut.settings.edit | ff.shut.p0519 |
| /shut/hire | shut | ERP-390 | shut.view | ff.shut.p0519 |
| /ctr/sub | ctr | ERP-062 | ctr.subhome.view | ff.ctr.p1702 |
| /ctr/sub/budget | ctr | ERP-062 | ctr.subhome.view | ff.ctr.p1702 |
| /contracts | ctr | goes to /ctr/sub | ctr.subhome.view | ff.ctr.p1702 |
| /engg/settings | engg | ERP-081 | engg.home.view | ff.engg.p1801 |
| /engg/drawings | engg | ERP-083 | engg.drawing.view | ff.engg.p1101 |
| /engg/drawing | engg | ERP-083; not in the menu | engg.drawing.view | ff.engg.p1101 |
| /engg/site | engg | ERP-083 | engg.drawing.view | ff.engg.p1102 |
| /drawings | engg | goes to /engg/drawings; not in the menu | proj.project.view | ff.ui.p0307 |
| /engg/uses | engg | ERP-084 | engg.use_log.view | ff.engg.p1804 |
| /engg/file?id=<revision> (not in the menu) | engg | ERP-084 | engg.drawing.view | ff.engg.p1804 |
| /engg/transmittals | engg | ERP-085 | engg.transmittal.view | ff.engg.p1103 |
| /engg/transmittal?id=, /engg/copy?id= (not in the menu) | engg | ERP-085 | engg.transmittal.view | ff.engg.p1103, ff.engg.p1805 |
| /engg/rfis | engg | ERP-085 | engg.rfi.view | ff.engg.p1104 |
| /engg/rfi?id= (not in the menu) | engg | ERP-085 | engg.rfi.view | ff.engg.p1104 |
| /engg/rfi-raise (not in the menu) | engg | ERP-085 | engg.rfi.create | ff.engg.p1104 |
| /engg/design-submittals | engg | ERP-086; in the menu only where a project has the option `engg.opt.design_submittals` | engg.dsp.view | ff.engg.p1806 |
| /engg/approvals | engg | ERP-087; one paper with `id=<paper type>~<record id>` | engg.drawing.view | ff.engg.p1807 |
| /site/desk | site | ERP-092 | site.desk.view | ff.site.p1903 |
| /site/planning | site | ERP-092; one work item with `id`, another day with `q=2026-12-19` | site.desk.view | ff.site.p1903 |
| /site/quantities | site | ERP-092; one sheet with `id`, a new one with `q=<revision>` | site.quantity.view | ff.site.p1903 |
| /site/labour | site | ERP-094; one paper with `id`, its form with `id` and `q=edit`, a new one with `q=2026-12-18` | site.labour.view | ff.site.p1905 |
| /site/dprs | site | ERP-097; one report with `id`, the words of a day without signal with `q=2026-12-18`. The older `/site` opens the same register | site.workhome.view | ff.site.p1908 |
| /site/productivity | site | ERP-394; the parts with `q=norms`, `q=machines`, `q=concrete` | site.productivity.view | ff.site.p0524 and the option `site.opt.productivity` |
| /site/approvals | site | ERP-098; one approval with `id` (the id of the record) and `q` (the kind of paper), the group of a project with `q=group` | site.desk.view | ff.site.p1909 |
| /site/settings | site | ERP-090 | site.settings.edit | ff.site.p1901 |
| /qa/settings | qa | ERP-101 | qa.settings.edit | ff.qa.p2001 |
| /qa/test-tracker (the prompt: /qa/tests, /qa/lots/:id) | qa | ERP-108 | qa.test.view | ff.qa.p2008 |
| /qa/ncrs, one NCR with `id`, the form with `q` (the prompt: /qa/ncrs/new, /qa/ncrs/:id) | qa | ERP-107 | qa.ncr.view | ff.qa.p2007 |
| /qa/checklists | qa | ERP-110 | qa.template.view | ff.qa.p2010 |
| /qa/inspection-requests/inspect (the prompt: /qa/inspection-requests/:id/inspect), the request with `id` | qa | ERP-104 | qa.inspection.create | ff.qa.p2004 |
| /qa/pour-cards, one card with `id` (the prompt: /qa/pour-cards/:id) | qa | ERP-105 | qa.pour_card.view | ff.qa.p2005 |
| /qa/hold-points | qa | ERP-105 | qa.pour_card.view | ff.qa.p2005 |
| /qa/curing, one element with `id` (the id of its pour card) | qa | ERP-111 | qa.pour_card.view | ff.qa.p2011 |
| /qa/element-files, one element with `id` | qa | ERP-111 | qa.report.view | ff.qa.p2011 |
| /qa/lookahead | qa | ERP-111 | qa.report.view | ff.qa.p2011 |
| /qa/audits, one audit with `id` | qa | ERP-111 | qa.report.view | ff.qa.p2011 |
| /qa/portal | qa | ERP-106 | qa.portal.view | ff.qa.p2006 |
| /portal/qa/rfis, the one page of the client's consultant, outside the menu and the shell; one request with `id` | qa | ERP-106 | qa.consultant.witness | ff.qa.p2006 |
| /qa/external-samples, one package with `id` | qa | ERP-109 | qa.external_sample.view | ff.qa.p2009 |
| /qa/contract-rules | qa | ERP-109 | qa.external_sample.view | ff.qa.p2009 |
| /qa/tpqa, one visit with `id` | qa | ERP-109 | qa.external_sample.view | ff.qa.p2009 |
| /qa/method-statements, one with `id` | qa | ERP-109 | qa.itp.view | ff.qa.p2009 |
| /qa/approvals, one paper with `id` and `q` (its kind); the Quality group with `q=group` here and at /qa/inspection-requests | qa | ERP-112 | qa.home.view | ff.qa.p2012 |
| /hse/settings | hse | ERP-115 | hse.settings.edit | ff.hse.p2101 |
| /hse/workers | hse | ERP-119 | hse.worker.view | ff.hse.p2105 |
| /hse/gate | hse | ERP-119 | hse.worker.view | ff.hse.p2105 |
| /hse/induction | hse | ERP-119 | hse.worker.view | ff.hse.p2105 |
| /hse/toolbox | hse | ERP-119 | hse.worker.view | ff.hse.p2105 |
| /hse/labour-documents | hse | ERP-119 | hse.labour_document.view | ff.hse.p2105 |
| /hse/ppe-issue | hse | ERP-120 | hse.ppe.issue | ff.hse.p2106 |
| /hse/ppe-register | hse | ERP-120 | hse.worker.view | ff.hse.p2106 |
| /bill/settings | bill | ERP-130 | bill.settings.edit | ff.bill.p2210 |
| /bill/terms | bill | ERP-132 | bill.home.view to read, bill.terms.edit to change | ff.bill.p2212 |
| /bill/mb-entries (tabs MB entries and From site; one entry with `id`; the month or `site.` and the month with `q`) | bill | ERP-133 | bill.mb.view | ff.bill.p2213 |
| /bill/client-check | bill | ERP-133 | bill.mb.view to read, bill.client_check.record to record | ff.bill.p2213 |
| /bill/client-bills (the list; one bill with `id`; the lines of the checklist of a contract with `q=checklist`) | bill | ERP-134 | bill.home.view; to send and revise bill.client_bill.submit; to propose a checklist line bill.client_bill.check | ff.bill.p2214 |
| /bill/client-bill-new | bill | ERP-134 | bill.client_bill.prepare | ff.bill.p2214 |
| /bill/bills/:id/checklist | bill | ERP-134 | bill.home.view to read, bill.client_bill.prepare to attach and send, bill.client_bill.check to ask for a release | ff.bill.p2214 |
| /bill/deductions (tabs with `q`: none for Advances, `retention`, `withheld`, `client`; `id` names the bill, or the client deduction) | bill | ERP-135 | bill.home.view; to enter a client deduction bill.client_bill.prepare, to decide it bill.deduction.decide, to enter an advance bill.receipt.record, to enter withheld money bill.client_bill.check, to ask for its refund bill.client_bill.submit | ff.bill.p2215 |
| /bill/price-variation (`id` names the bill of a statement, `q` the project when both are shown), /bill/consumption | bill | ERP-136 | bill.home.view; to make a statement, enter an index or make a check bill.client_bill.prepare, to check an index bill.client_bill.check | ff.bill.p2216 |
| /bill/tracker (a chip with `q`: `WEEK`, `OVERDUE`, `CERTIFICATION`, `PAYMENT`, `GUARANTEE`, `REFUND`, or `letters`; `id` marks the rows of a bill) | bill | ERP-138 | bill.home.view; to approve a reminder bill.certification.accept, to enter that it was sent bill.client_bill.submit | ff.bill.p2218 |
| /bill/certifications (the list; one certificate with `id`), /bill/certification-new (`id` is the bill) | bill | ERP-138 | bill.home.view; to enter one bill.certification.record, to check it bill.client_bill.check, to accept or dispute it bill.certification.accept | ff.bill.p2218 |
| /bill/receipts (`id` marks a bill or a receipt) | bill | ERP-138 | bill.home.view; to enter a receipt or the reason of a short payment bill.receipt.record | ff.bill.p2218 |
| /bill/guarantees (`q=requests` with `id` names a letter) | bill | ERP-140 | bill.home.view; to enter a guarantee, draft a letter and record an answer bill.guarantee.manage, to record that a letter was sent bill.client_bill.submit, to record released money bill.receipt.record |
| /bill/tax-invoices (the list; one invoice or note with `id`) | bill | ERP-139 | bill.invoice.view; to draft and send bill.invoice.create, to approve bill.invoice.approve | ff.bill.p2219 |
| /bill/guarantees (`q=requests` with `id` names a letter) | bill | ERP-140 | bill.home.view; to enter a guarantee, draft a letter and record an answer bill.guarantee.manage, to record that a letter was sent bill.client_bill.submit, to record released money bill.receipt.record |
| /bill/home | bill | ERP-131 | bill.home.view | ff.bill.p2211 |
| /bill/qs (the prompt: the older /bill/qs-dashboard) | bill | ERP-131 | bill.qs.view | ff.bill.p2236 |
| /site | site | 223 | site.dpr.create | ff.ui.p0307 |
| /quality | qa | 234 | ui.quality.view | ff.ui.p0307 |
| /safety | hse | 248 | ui.safety.view | ff.ui.p0307 |
| /billing | bill | goes to /bill/home once ERP-131 builds it; not in the menu | fin.invoice.create | ff.ui.p0307 |
| /reports | bi | 437 | core.audit.view | ff.ui.p0307 |
| /tenders | bd | 487 | ui.tenders.view | ff.ui.p0307 |

## Shared pieces and everyday operations

| Operation | Implementation |
| --- | --- |
| Module home | buildHome in src/server/platform/widgets/home.js with ui_work_items |
| Validation | check(condition, status, message) in src/server/modules/eng/validators.js |
| Audit | writeAudit(db, companyId, table, id, before, after, userId) in src/server/platform/audit/index.js with core_audit and core_audit_chain. Replace core_audit_log. |
| Approvals | src/server/platform/workflow/ service.js and chains.js under /api/v1/workflow replace qa/flow.js. Register workflowResolvers[DOC_TYPE] with canView, details and onDecision as in pay for HR_PAYROLL and PAY_OVERTIME. HR_PAY and STANDARD_PROJECT_NO_MONEY are chain data. |
| Revisions | src/server/platform/revisions/ and core_revisions. Create core_change_requests when first required. |
| Attachments | core_record_files replaces ui_record_documents. Use RecordFiles and RecordHistory. |
| Numbering | core_number_series and CodeCard |
| Financial years | core_financial_years in src/server/modules/core/setup.js with core.fy.view and core.fy.edit |
| Report sign-off | core_signoff_chains and core_report_signoffs. Use src/client/platform/print/ until 439 adds server export. |
| Demo data | seeds/demo/two-projects.js, users.js and pay.js |
| Client navigation | Register [path, label] pairs under src/client/modules/<m>/index.js and lazyPage imports. Write permission, flag, icon and group by migration. Use module label files for translations. |
| PageHeader, Kpi and Chart.jsx | src/client/platform/workdesk/ ModuleHome and HomeWidgets including KpiRow and Chart |
| StatusBadge, ListReport, ObjectPage, EmptyState | WorkList, DetailPanel, StepBar, PhoneActionBar and ApiState for loading, empty and error states |
| QrScanField | CodeScanner in ScanPhotoSheet |
| WorkDesk.jsx | /agentic with registerAgenticSource in src/server/modules/ui/agentic.js |
| Daily sections | registerMyDaySection in src/server/modules/ui/myDay.js |
| Punch | GET and POST /api/v1/hr/punch, att.* permissions, /att/punch |
| Payroll | GET /api/v1/pay/register reads pay_periods and pay_items. /pay/pages and /pay/my-payslips use pay_documents. /pay/no-bank and /pay/runs/:id/warnings check HR profiles |
| Pay components | /admin/master-data/common/pay-components uses pay.payroll.view. /api/v1/pay/components uses pay_components and pay_run_components. Changes require pay.payroll.create via pay.component and HR_PAY. |
| Chat | msg_media and msg_receipts for the photos and codes of a project. msg_conversations, msg_members and msg_messages for the groups (ERP-198); ERP-202 extends them. |

## Shared pieces added by 051D

Paths below use /api/v1. Service files are relative to src/server/platform. The read endpoints are in events/routes.js.

| Service | File | Storage | GET |
| --- | --- | --- | --- |
| eventTypes.define, defineEvent, emit, on | events/index.js | wf_outbox | /core/events |
| queuePosting via money events | events/index.js | core_posting_queue | /core/posting-queue |
| idempotent and idempotentRequired | http/idempotency.js | core_idempotency_keys | Used on synchronous JSON writes |
| registerFinalAct and workflow approvals | events/index.js | ntf_approval_alerts | /ui/approval-alerts |

Use `idempotentRequired(deps, handler)` with a synchronous handler returning JSON. For a money event supply a source document, project, integer amount in paise, named tax split and posting date. Read module-specific queues with the module filter. Accounts picks up the rows in 291 and chat posts recorded alerts in 330.

## Service extensions for 051E through 051J

Use the existing module registries. The files in `src/server/modules/updates` extend the registered services. The application mounts these routes through the shared registry.

| Feature | Integration |
| --- | --- |
| Approval review | The workflow resolver supplies details, lineRules and onLines. A fastLane resolver must supply a version and a check. It stays off until approved. See `src/server/platform/workflow/upgrades.js`. |
| Dashboard | Pass deps to buildHome and retain server scope. ModuleHome uses the shared Overview component. Add the formula, destination filter and download permission for each new report. |
| Employee profile | `registerProfileSection(code, fn)` in profile.js. Return permission and data scoped to the selected project. The employee page is /me. |
| Leave cover | `registerCoverSource(code, fn)` in cover.js. Return duties with stable identifiers. Supply transfer and restore hooks for module-owned work. View /hr/cover. |
| Monthly close | `registerCloseItem(spec)` in close.js. The check returns lines plus the figures that need freezing. Register a unique code for each item. View /mis-close. |
| Settings | Managers request changes at /api/v1/workflow/options. WF_POLICY requires HR Manager and Director review. Calendar values use mis.close keys in core_parameters. |
| Close alerts | mis.close.intimation records the intended recipient and delivery channels. Chat and email transports are future integrations. |

## Database and checks

Index each foreign key and avoid REAL columns. Except for core_migrations and core_audit, every table including queues, logs and links needs id, company_id, created_at, updated_at, created_by, updated_by, deleted_at and version. Verify with `npm run erp:db-lint`.

`npm test` runs unit tests then Playwright. `npm run erp:route-check` selects Playwright tests matching routes. Skip erp:db-baseline, migration:new and erp:schema-diff because package.json has no such scripts. Add erp:module-check at 433, erp:report-standard at 439 and erp:final-check at 480.

## IT operations · 051J

Use `/admin/super`, `/admin/it-requisitions` and `/admin/backups`. ITADMIN fulfils approved IT_REQUISITION records and manages backups. SUPERADMIN reviews full downloads and restores. The Director approves OPS_POLICY and completes OPS_RESTORE. ITADM and SYSADM retain their previous duties.

Project packs (ERP-012) share `/admin/backups` in the **Project-wise** tab. `src/server/modules/ops/projectScope.js` says how each table is treated. `ops_project_backups` holds the packs and `ops_project_backup_schedules` the schedules. OPS_PROJECT_POLICY changes a schedule (IT admin → Director, Director → Super Admin). OPS_PROJECT_DOWNLOAD approves one download of a sealed or readable copy. A Project Director sees the state and dates of their own project.

Speed (ERP-013): file databases run in WAL mode, so `-wal` and `-shm` files sit beside the database. `src/server/modules/ops/queue.js` is the one queue of company and project backups. `companyBackups.js` starts the company backup, check and restore test in `companyWorker.js`. `src/server/platform/files/heicWorker.js` converts HEIC photos. `tests/helpers/large.js` fills a scratch database for `tests/speed.test.js`. Never use it on live data.

Stability (ERP-014): `src/client/platform/shell/ErrorBoundary.jsx` shows a message in place of a page that fails. `src/shared/today.js` gives the date in India (`todayIST`); never take a day from `toISOString()` of a time. `src/server/modules/ops/auditCheck.js` checks the audit chain once a day into `core_audit_checks`. `.github/workflows/checks.yml` runs the checks on every push and pull request.

### Payroll reporting and Item Master register · 058–063

Payroll Home stays at `/pay/home`. Cost analysis and the 21-report directory use `/payroll/costs` and `/payroll/reports`. The separate `pay.run.view` and salary permissions limit confidential reporting. Operational pages, the approved component master and personal PDF downloads retain their existing permission checks. Reports read the dated HR history and the approved reporting lines through `/pay/reports/:key`. The reporting register has a separate opt-in demo history. Item Master starts with `/mdm/register`.

### Item requests and partner registers · 066–068

The existing MDM_CHANGE protocol resolves catalogue rows as well as master changes. Partner and bank drafts require mdm.vendor.create. Category and label settings use mdm.item.category.edit. Rate and migration drafts require mdm.item.create in addition to the page gate. New item requesters need mdm.record.view for their project. The assigned category steward approves a request before the item code enters the number series. The earlier draft endpoint remains available for existing ITM records.

A category uses its two-to-six-letter prefix as its code. Enter one attribute per line in the template field. Each line contains a name, an optional approved unit, comma-separated choices and the word required or optional, separated by vertical bars. For example, `Grade||33,43,53|required` and `Pack size|KG||required` describe the Cement template.

### Item Master 069–071

Keep prefixes unique within the project and lock them after first issue. Use `mdm_catalog.details` for allowed types, GL mapping, template, default HSN and steward. Use `mdm.label.size` for the company label dimensions in millimetres. The item register groups legacy items by profile category, while prefix history follows the codes actually issued.

Read approved dated rates through `/api/v1/mdm/tax/gst` by code or HSN. Use `/api/v1/mdm/items/:id/gst` for a priced unit with supplier state. The shared split helper accepts integer paise. GST and HSN/SAC revisions use mdm.tax.edit and States uses mdm.finance.edit. The Item Master report catalogue is in `src/shared/mdmReports.js`. Its named and keyed endpoints use the same scoped register service and the shared items sign-off chain.

### Machinery register 073

`GET /api/v1/plant/register?projectId=all` returns visible projects with counts and owned rows. A single project code restricts results further. The register uses `plant_machines` for asset codes, site tags and current status, and `plant_records` for observations and work. The six assigned records use the `PLANT_RECORD` approval resolver.

### Machinery dashboard 074

The old /plant address opens /plant/home. Only the home is a menu entry. The dashboard and maintenance routes open scoped, read-only lists. The record route opens an asset or its observation. Reuse GET /api/v1/plant/home, /api/v1/plant/list and /api/v1/plant/record and the plant.register.view permission. The weekly totals live in plant_weekly_use. Additional documents and running or idle readings use plant_checks. Month close reads plant_reconciliations and approved log and hire records. The three close codes are plant.logs, plant.diesel and plant.hire.

### Machinery operations 075–077

The 17 new menu entries extend 074. The dashboard and machine detail links still use plant.register.view. The equipment register and log books reuse that permission. Allocation and availability use plant.allocation.view. Fuel registers and reports use plant.fuel.report. The existing plant.machine.create and plant.log.create permissions control forms in the selected project.

The server reads /api/v1/plant/pages/:key and /record, with equipment-new, requisitions-new and allocations-new for nested form paths. Drafts and returned edits use plant_entries and /api/v1/plant/entries/:kind. The submit endpoint uses PLANT_ENTRY and the standard project review chain. Approved assets join plant_machines. Earlier PLANT_RECORD shifts remain available for verification. The operations ledger uses project stores as diesel stores, with a closing dip after that day's issues. These are quantity records without a monetary release.

### Machinery 078–080

Equipment 360 uses the existing plant.register.view permission for equipment viewing and ff.plant.p1701 on the existing equipment register. Its tabs respect the allocation, log, diesel, maintenance and fleet gates. Monthly costs and hire records require plant.fleet.costs. The project maker needs plant.machine.create and the relevant view permission. Machinery papers also need core.file.attach. The QR record type is plant_machine. The signed file owner is plant_document.

The Machinery page and entry routes also support plant_actions with PLANT_ACTION review. A hire bill covers certified shifts in one approved agreement and calendar month. Only final approval releases plant.hire.approved to Accounts. Monthly snapshots are analytical. Resource scenarios group equipment by name and compare required units with on-site units free of open repairs and approved allocations. The seven-day board shows available divided by required as two counts. Operating cost above owning cost marks a machine for review. PLANT_PAPER approval makes an uploaded paper current, retaining the preceding version.

### Machinery 081–083

| Page | Gate | Permission |
| --- | --- | --- |
| /plant/log-entry | ff.plant.p1703 | plant.log.create |
| /plant/logs | ff.plant.p1703 | plant.register.view |
| /plant/log-verification | ff.plant.p1703 | plant.log.approve |
| /admin/approval-matrix | ff.workflow.protocol | workflow.definition.manage |
| /plant/fuel-reports, /plant/fuel-tanks, /plant/fuel-anomalies | ff.plant.p1704 | plant.fuel.report |
| /plant/fuel-dip, /plant/fuel-issue | ff.plant.p1704 | plant.log.create |
| /plant/machine-rates | ff.plant.p1707 | plant.fleet.costs |

PLANT_LOG is Equipment log verification. The operator submits. FOREMAN verifies, PMSUP certifies, and the PM receives one personal notification. Existing PLANT_ENTRY history stays on its original definition. Meter photos use the plant_meter file resolver and purpose METER. The dip tank ID is the project store ID. Fuel quantities and rates use thousandths, money uses paise.

The rate library uses mdm_catalog page rates. A manual send needs the same mdm.analyse.view and mdm.item.create rights as other library writes, plus the machinery cost permission. A class item is an active project item code. A MACHINERY source links the approved cost or hire and the machine to the library record. Configurable company values are plant.log.available_hours_per_day, plant.rates.working_days and plant.rates.auto_send. The existing workflow options approval controls changes.

### Machinery 084–085

| Page | Gate | Permission |
| --- | --- | --- |
| /plant/hire-agreements | ff.plant.p1706 | plant.fleet.costs to read, plant.machine.create to write |
| /plant/hire-bill | ff.plant.p1706 | plant.fleet.costs to read. Preview and draft actions require plant.hire_bill.create and plant.machine.create |
| /plant/reports | ff.plant.p1701 | plant.register.view is the existing equipment view permission. Each report also enforces its data gate and project rights |

POST /api/v1/plant/hire-bills/preview reads an approved agreement or all agreements for a project and month. POST, PUT and submit under /api/v1/plant/entries/hire-bill use the same calculation. The draft is a PLANT_ACTION on STANDARD_PROJECT. The dedicated creation right is assigned to PMSUP and PLANTMGR. Reviewers retain their existing read access.

GET /api/v1/plant/reports lists permitted reports and dashboard metrics. GET /api/v1/plant/reports/:key returns columns, rows, totals and the source digest used by core/report-signoffs. Equipment, logs, diesel, maintenance, hire and cost groups follow the existing p1702 through p1707 gates. Diesel requires plant.fuel.report and cost or hire reports require plant.fleet.costs. Each download uses the plant chain in core_signoff_chains. The administrator download ledger reads core_report_signoffs.

### Machinery 086–088

Use the Item Master field mdm_items.machine_type and the class link plant_machine_units.class_item_id. The short site identifier is plant_machines.fleet_no. The immutable asset code is plant_machines.code. For preview, equipment:EXC and machine:EXC address the same counter. MachineBadge uses the shared construction glyphs. Use npm run erp:tokens to regenerate the map.

| Page | Existing gate | Access |
| --- | --- | --- |
| /plant/equipment | ff.plant.p1702 | plant.register.view for the list and details |
| /plant/equipment/new | ff.plant.p1702 | plant.machine.create for one machine or CSV import |
| /plant/pm-schedule | ff.plant.p1705 | plant.register.view for plans and due, plant.machine.create for a plan |
| /plant/job-cards | ff.plant.p1705 | The job bill uses core.file.attach and the job write scope |
| /plant/reports | ff.plant.p1701 | Machine papers uses the machine-papers handle and the Machinery print chain |

### Service engineer visits (ERP-019)

| Page | Gate | Access |
| --- | --- | --- |
| /plant/service-visits (list, `id=` one visit, `tab=new` entry) | ff.plant.p1709 | plant.service.view to read, plant.service.record to write |
| /plant/service-bills (list, `status=` the tab, `id=` one bill, `tab=new` entry) | ff.plant.p1710 | plant.service.view to read, plant.service.bill to write, amounts with plant.fleet.costs |

Use `src/shared/serviceVisits.js` for the word lists and `src/server/modules/plant/serviceVisits.js` for the rules. A visit (`plant_service_visits`, series MSV) is what the outside engineer did. The job card stays our own work instruction. PLANT_SERVICE_CALL authorises the call and PLANT_SERVICE_VISIT certifies the work. Both open on the visit page, also from `/work/approvals`. Estimates go only to holders of plant.fleet.costs. Settings: `plant.service.need_before`, `plant.service.need_after`, `plant.service.need_report` and `plant.service.came_again_days`. The phone sends every save and photo through the shared offline queue (`visit` items).

Use `src/shared/serviceBills.js` for the words of a service bill and `src/server/modules/plant/serviceBills.js` for the rules. A service bill (`plant_service_bills`, series MSB) is an invoice or cash spent for an outside visit. The hire bill stays the rent of a hired machine. `serviceReadiness` is the one answer to what holds a payment, and `machineServiceCost` is the one sum of the approved service money of a machine. PLANT_SERVICE_BILL approves it and `plant.service_bill.approved` goes to the posting queue once.

### Batching Plant 090

The single Plant menu entry now opens `/rmc/home`. The shell redirects old `/batching` links. Keep Machinery at `/plant/home`. Use `rmc.register.view` in project scope and both RMC flags. The dashboard reads `GET /api/v1/rmc/home`. Its four lists use `GET /api/v1/rmc/list` with a filter from `src/shared/rmc.js`. Each record opens through `GET /api/v1/rmc/record`. Use `POST /api/v1/rmc/remind` for reminders, `rmc_record` for linked proof and the existing `RMC_POUR` protocol for approval. Monthly close item `rmc.material-cost` checks material and cost on each batch.

### Batching Plant 089

GET /api/v1/rmc/register?projectId=LVR-A reads the project register with rmc.register.view under ff.rmc.register. The optional day selects the batch and dispatch date. The demo defaults to the latest batch date, live installations to today in India. RMC_POUR uses STANDARD_PROJECT_NO_MONEY. BPIC is the Batching Plant In-charge. The RMC, BAT and DC series issue numbers under rmc.batch.create. External references such as B-2291 and DT-0398 are kept separately as source_code.

### 091–094 · Batching plant operations

- The control room and eleven registers are listed in `src/shared/rmcPages.js`. The service root is `/api/v1/rmc`. Use `/rmc/home` for the dashboard and `/rmc/control` for planning. Legacy KPI drill-downs retain their query filters. The waiting KPI selects the approval chip in Control.
- Concrete requisitions use `rmc_pours` and the CRQ series. `RMC_REQUISITION` records site submission and resolves QC, PM and Plant via the workflow matrix. Pre-existing `RMC_POUR` records retain their original approval history. Only approved requests can receive machine allocations or be released.
- `rmc_pour_machines` stores the selection. The first selected mixer populates the request's `equipment_id`. Tickets preserve their actual mixer, driver and `truck_no`. TMX and CPM come from the Machinery class link. The plan uses integer thousandths per m³ and plant output per hour.
- `rmc_batches` is the source of consumption and unit cost. Approved batch charges emit `rmc.batch.approved` for Accounts. `rmc_rates` stores approved effective dates and paise per m³. Report keys use the rmc- prefix with the shared plant print chain.
- `rmc_tickets` and `rmc_ticket_events` drive the five normal lanes and conditional rejection lane. `rmc_ticket:<id>` resolves a receipt QR. Proof kinds TICKET and POUR both require DELIVERY. Earlier dashboard proof remains under `rmc_record`.
- Project access uses `rmc.requisition.view`, `rmc.ticket.view`, `rmc.register.view` and `rmc.cost.view`. Site users get a delivery summary on the launchpad and Plant home. The general register remains restricted.

### 095 · Plant materials

- `/rmc/consumption` uses `rmc.consumption.view` with the same project roles as the original register. Keep `ff.rmc.register` and `ff.rmc.p2002` enabled. `/rmc/batches` keeps `rmc.register.view`.
- `GET /api/v1/rmc/consumption` accepts projectId, plantId, from, to, by (material, batch or day), status and period (today, week or month to date). The dashboard sends q=overLimit for the filtered batch view. The report key is `rmc-consumption` with the Plant sign-off chain.
- Use the live project parameter `rmc.consumption.tolerance_pct` (default 2). Compare the absolute difference to the target before rounding. The signed percentage is relative to the mix weight. Zero targets have no percentage. Metered water uses the batch reading when there is no store item.
- `GET /api/v1/rmc/plants/:id/silos` returns dated stock and the material to Item Master mapping. `GET /api/v1/rmc/plants/:id/scales` returns the last calibration and next due date.
- Stores owns `inv_issues`. The scoped `GET /api/v1/inv/issues` read requires plantId, from and to. Match posted kilogram quantities by company, project, plant and item. A null plant never matches. Only a direct batch link assigns an issue to an individual load. Step 16 can populate these links through the Stores workflow.

### Batching costs, reporting and estimate inputs

| Page or service | Module | Prompt | Permission | Flag |
| --- | --- | --- | --- | --- |
| /rmc/power-staff | rmc | 096 | rmc.cost.view | ff.rmc.p2003 |
| /hse/esg/readings | hse | 096 | rmc.cost.view for reads, rmc.cost.create for meter entry | ff.hse.p1905 |
| /rmc/cost-report | rmc | 096 | rmc.cost.view | ff.rmc.p2004 |
| /rmc/reports | rmc | 097 | rmc.batch.view plus each data permission | ff.rmc.p2002 |
| /est/rates | est | 096, 099 | est.rate.view | ff.est.register |
| /est/register | est | 099 | est.estimate.view | ff.est.register |

Power requires the cost, plant, and electricity features. The report catalogue is filtered by source permissions and features. Dates are inclusive. Staff, grade and close reports use the full cost months intersecting the requested dates. All other reports use transaction dates or calibration history as of the end date.

Meter photo links use `rmc_meter` and purpose `METER`. The first reading establishes a baseline. A replacement requires a reason and starts a new baseline. The power amount uses `rmc.cost.power_rate_paise` and `rmc.cost.power_share_pct`. Approved generator logs take precedence over imported hours on the same day. A measured generator reading supersedes the hours estimate for that period.

The plant cost report with plantId and month uses actual batch prices and apportions shared costs by volume. Closed snapshots are immutable until explicitly reopened. The monthly rate job respects `plant.rates.auto_send`. The Item Master holds each dated price and `est_rate_sources` records plant, grade and period or the other commercial source. Submitted estimates and analyses follow `EST_COMMERCIAL` through the Commercial Manager and Project Director. Imported analysis references are kept in source_code alongside the generated document number.

### Estimates dashboard (100)

The existing /estimates menu entry becomes /est/home and old links resolve to it. ScopedHome connects the workdesk to buildHome. est.estimate.cost permits EST, COMMGR, PD and DIR to see estimate prices and allocations. est.estimate.edit allows EST to re-price unlocked estimates. mdm.analyse.view now includes EST and COMMGR for the rate analysis links. /est/rates already serves the plant handoff and now supports four category tabs. The waiting list includes submissions of supporting analyses, and shared BOQ lines count only once. Each resource mix uses the newest open estimate's recorded allocation. Re-pricing applies released revisions, preserving allocation proportions. A change to a published input remains flagged until the analysis is revised and released.


### Estimates 101–102

All paths below use the `/est/` prefix. The shared registry in `src/shared/estPages.js` connects the new destinations to their API permission and page flag.

| Page | Permission | Flag |
|---|---|---|
| estimates, estimate, compare, resources | est.estimate.view | ff.est.p0901 |
| estimate/new | est.estimate.create | ff.est.p0901 |
| import | est.estimate.import | ff.est.p0901 |
| takeoffs, takeoff, mto-delta, mto-explosion | est.takeoff.view | ff.est.p0902 |
| bbs, bbs/sheet, bbs-summary | est.bb.view | ff.est.p0902 |
| review, bid-price | est.review.view | ff.est.p0903 |

The existing `est.estimate.edit` permission controls sheet changes, estimate edits, submission and bid preparation. Only `est.review.perform` may save the five review checks. `est.estimate.cost` controls sensitive rate fields and bid figures. `EST_ESTIMATE` and `EST_BID` use the existing `EST_COMMERCIAL` chain. The file service reads shared drawings by `est_wbs` and site photos by `est_sheet`.

### Rate analysis 103

Item Master owns the four analysis destinations and links to the existing Resource Rate Library. The app shell resolves the original Estimates shortcut to the Item Master component. The Estimation menu keeps the separate `/est/rates` feed labelled Rate sources when both destinations are available.

Analyses and consumption come from `est_documents` and `est_resources`. Released prices come from the dated `mdm_catalog` records. The independent newer-release and out-of-date indicators distinguish revision changes from changed inputs. Unit rates require `mdm.analyse.view`. Cost details and open estimate impacts additionally require `est.estimate.cost`, and estimate links require `est.estimate.view`. Published schedule references use `ra_sor_books` and `ra_sor_items`. The `MDM_SOR` workflow uses `EST_COMMERCIAL`.

### Projects workspace (110–113)

The project gate is `ff.proj.p1004`. The existing `proj.project.view` controls the home and portfolio. The registry exposes `/proj/home` once, with the original `/projects` address retained for old personal tasks. Project, WBS and BOQ numbers use PRJ, WBS and BOQ. `proj_records` links awards, setup reviews, baselines, versions, packages, milestones, risks and changes to the original project master. Approved project setup updates the reporting date, plan, billed progress, work weight and actual progress. Only approved BOQ versions can become baselines. The comparison uses the current version and discloses draft status. Project planning and contract references are non-posting documents. The dashboard uses the approved reporting dates and computes weighted progress across projects. Only the six named assignments feature on the initial work list. Supporting milestones still count toward the register.

### Projects 114–115

The BOQ record, import and mapping pages reuse VERSION documents and the BOQ number series. A version can contain one line per WBS item. Import accepts WBS code or name, unit, decimal quantity, rupee rate and optional location. Mapping updates only the maker's draft or returned version. Each drawing comes from the current WBS item. Reports separate revisions and use the projects sign-off chain. Team roles describe assignments only and never change IAM permissions. Approved minutes can source actions. Completion requires the assigned owner and an outcome. Risks and opportunities share RISK documents, scored as likelihood times impact on two scales from one to five. A score of 15 or higher is highlighted for open risks. All new documents are operational and do not generate financial postings.

### Projects 116–119

The Issues and Layers registers use the existing proj_records approval and assignment service. Project setup uses proj_contracts as a one-to-one extension of proj_projects, keyed by company and project code. The original project row remains authoritative for the sale value in paise and the appointed and scheduled dates. The revised date is separate. Each setup milestone extends one proj_records entry through proj_milestones. The contract BOQ uses proj_boq_lines with typed references on proj_wbs and a proj_contract_versions link. Commercial baseline clauses are attached to a PACK record. The agreement resolver uses proj_projects with the project code as entityId, OTHER as purpose and AGREEMENT as kind.

The existing PROJ_CHANGE document is a separate change request. PROJ_CONTRACT_CHANGE and PROJ_ACTIVATION use STANDARD_PROJECT. PROJ_EOT and PROJ_STAGE use STANDARD_PROJECT_NO_MONEY. The wizard and contract entry require ff.proj.p1001 in addition to the parent ff.proj.p1004. Only an awarded record categorised as Tender is eligible for prefill. Older award records keep their progress editor.

### Project reports and Budget (125–128)

The Project reports menu at `/proj/reports` uses `ff.proj.p1001` within Projects. Each of the 27 named reports checks `proj.project.view` plus the data permissions in `src/server/modules/proj/reportCatalog.js`. The core sign-off service checks `proj.project.print` for PDF and `proj.project.export` for spreadsheets. The provisional project chain uses the existing PCE role for the project or contracts engineer. The provisional projmoney chain uses ACC, COMMGR and DIR. Step 24 will confirm both chains.

The Budget menu at `/bud/home` uses `ff.bud.p1201` and `bud.budget.view`. The register accepts a project code and a document ID. The generate and change screens also require `bud.budget.create` and `bud.change.create`, respectively. `BUD_BUDGET`, `BUD_CHANGE`, `BUD_CONTINGENCY` and `BUD_POLICY` run through the workflow protocol. FIN resolves to the existing ACCMGR designation. The revision label counts from zero, independently of the optimistic write version. The current budget is the highest approved revision. An approved drawdown or transfer changes the effective line amounts while preserving the original lines and total.

Amounts use integer paise. Quantities use thousandths. The resource chart separates concrete from the company's own plant within MATERIAL. Direct costs, site overheads and contingency reduce margin. Management reserve also reduces the after-reserve margin. Committed and actual costs stay empty until source transactions exist. The Project controls close includes a budget review for each permitted project.

## Finance masters

Use `src/server/modules/fin/`. An account (`fin_accounts`), dimension rule, cost head, cost code (`fin_cost_codes`), category mapping, company bank account and GST registration is never saved directly. `createChange` makes a change request (`fin_changes`, series FMC) that holds the old and the new values and goes through the existing FIN_MASTER chain with the document type FMC_CHANGE. `kinds.js` says how each master is read, checked and written. The TDS sections, currencies, banks and payment terms use the same requests, with their kinds in `src/server/modules/mdm/common.js`. `effectOf` in `effect.js` lists what a change touches today (budget lines, items, vendors, projects), and `ChangeApproval.jsx` shows it with the approval, the correction and the withdrawal. The active chain is `FIN_MASTER` version 2, described in `src/client/modules/fin/approval/chains.md`. `proposeCodes` in `wbsMapping.js` is the one rule that gives a budget line its cost code: first the overrides of the project (`fin_wbs_costcode_rules`), then the item category mapping, then the type and words of the resource. The page `/finance/wbs-cost-codes` shows the proposal (`/fin/wbs-mapping/preview`) and writes it on a draft revision (`/fin/wbs-mapping/apply`). A budget revision with the reason COST_CODE_MAPPING changes codes only.

`financeHome` in `src/server/modules/fin/home.js` answers `GET /fin/home` and the launchpad count. The readiness list and the chart are counted there, never on the page. A person without `bud.budget.view` sees that a cost code mapping waits, and no money.

## Procurement

Use `src/server/modules/proc/`. `service.js` holds the parts every document shares: `procScope` (right, flag and project), `nextNumber` (MR, RFQ, CS, PO, HO, SO, PPL and OPN series), `budgetLine` (the line of the budget in force with its unit, cost code and what is left) and `protocolOf`. `vendors.js` reads the vendor, its hold and the approved vendor list. The sign-off chains are `PROC_PLAN`, `PROC_INDENT`, `PROC_ORDER`, `PROC_RELEASE` and `PROC_OPENING`; the document types carry the same names. `home.js` holds the dashboard: `procHome`, `procNeeds` for the Home page, `spendThisMonth` and `approvedOrders`, which read `proc_orders.approved_on` and `approved_paise`. Every order prompt sets both at the first approval. `close.js` holds the month-end items. The old address `/procurement` opens `/proc`. `gate.js` asks the budget for one line of any procurement paper and gives its words (`gateOf`). `plans.js` holds the purchase plan. `bud/ledger.js` `materialQuantities` is what the budget in force has, has ordered and has left of every material, and `plan/material.js` `approvedMaterials` is the approved material plan of a month with its need-by dates. `indents.js` holds the indents. `askIndent` in `gate.js` asks the budget again for one indent and `regateProject` in `plans.js` for everything of a project that is not ordered. An approved item posts `mdm.item.approved`. `vendors.js` holds the approved list: `onHold` gives the reason a vendor is on hold and `vendorRows` the list with its states. `rfqs.js` holds the requests and the quotations. `landedRate` in `src/shared/procurement.js` is the one landed rate. `comparisons.js` holds the comparative statement (`createComparison`, `chooseVendors`, `submitComparison`; the chosen quotation lines are in `proc_comparison_lines`, one row for each vendor of a split line), and `print.js` has `paper`, which makes the PDF of every procurement document with its sign-off. `orders.js` holds the orders: `ordersFromComparison`, `createOrder`, `submitOrder` (chain `PROC_RELEASE` when every line is within its statement, else `PROC_ORDER`), `issueOrder`, `orderPdf` and `ordersOf`. `hire.js` holds the lines of hire and service orders. `cards.js` holds what an approver sees of a document in a list. `askOrder` in `gate.js` asks the budget for one order and gives back what its indents hold. `orderRevisions.js` holds every change of an approved order: the approval type is `PROC_ORDER_REV` (called `proc.order` in ERP-045), and its way is `PROC_ORDER` or `PROC_RELEASE`. `followUps.js` listens for `inv.grn.posted`, `inv.grn.order_linked` and `bill.vendor.posted`. An event for an order carries `orderLineId`, `quantityMilli`, `docNo`, its `eventId` (or `linkId`) and, when known, `scheduleId` and `amountPaise`. Without `orderLineId` it is left alone. `rates.js` holds the last purchase rates and the suggestions for the rate library. The receipt tolerance is the project parameter `proc.receipt_tolerance_pct`. `reports.js` reads the 18 reports from the services of the pages and `reportFiles.js` makes the Excel file, the PDF and the preview. The list is in `src/shared/procurementReports.js`. A module whose reports are checked again at the sign-off gives its reader to `core/ownedReports.js`.

`terms.js` holds the clause library: `listClauses`, `listTemplates`, `newVersion` (chain `PROC_TC_LIBRARY`) and `templateFor`, which finds the template of an order by its type, item group and project. `orderTerms.js` holds the terms of one order: `startTerms` copies the template, `changeTerms` is the one place that changes them, `termsInForce` gives the clauses of the revision in force and `orderDeviations` what needs an approval. An order gives its chain two facts, `termsDeviation` and `termCategories`; the steps `PD` and `DIR` of `PROC_ORDER` and `PROC_RELEASE` read them. `rfqTerms.js` holds the terms of a request and the exceptions of a quotation. `vendorLinks.js` holds the page of the vendor (`#vendor-order?<secret>`), and only there terms are accepted. A step of a chain can name `any` of several conditions, and `some` compares a list. The categories, item groups and placeholders are in `src/shared/orderTerms.js`. The days a vendor has are the project parameter `proc.po.ack_days`.

An approved order is committed by emitting `proc.po.approved`, `proc.hire_order.approved` or `proc.service_order.approved` with its budget line (`sourceLineId`). `bud/ledger.js` listens. A committed row follows the present cost code of its budget line, so a cost code revision moves orders with the line. Orders placed before the ERP carry `source: "OPENING"`: they are committed, are not stopped by the budget gate and never count as spend of a month. `proc.pr.consumed` with `consumes` frees the commitment of the indent when its order is approved. `proc.po.amended`, `proc.po.closed` and `proc.po.cancelled` are defined and only checked until the prompts of the orders fill them.

## Partner master: tax details and bank accounts

Use `src/server/modules/mdm/partner*.js`. A partner is one firm in the company, found by its code. Its tax details are in `mdm_catalog.details.statutory`, the numbers are indexed in `mdm_partner_ids`, and its bank accounts are in `mdm_partner_banks`. Nothing else keeps these facts as its own. Two approved doors write them: a partner change (`mdm_partner_changes`, series PCR, chain `MDM_PARTNER_CHANGE`) and the registration of a subcontractor (`takeRegistration`). `ctr/partnerForm.js` takes an approved partner change into the registration.

Later steps read `partnerTax(s, code, day)` for the deduction of tax and `payableAccount(s, code, day)` before a payment, both in `partnerMaster.js`. `payableAccount` says `ready` and why not: no account, a change that waits, a name that is not checked, or the cooling days (`fin.pay.cooling_days`). The event `mdm.partner.bank_changed` tells the last four digits and the first day of payment. Account numbers are sealed by `sealNumber` of `fin/kinds.js`, the one method of the ERP.

## Printed papers

Read [PRINT_FORMATS](PRINT_FORMATS.md). The page engine is in `src/shared/print/`, used by the server and the browser. `printPaper` in `src/server/modules/core/documentFormats.js` prints a paper of the company; `paper` in `proc/print.js` adds the sign-off of a procurement document. `qa_formats` is the one format register; a later module adds its rows there. `PrintSheet` in `src/client/platform/print/` is the one print sheet. The words of the forms are in `src/shared/i18n/print.js`.

Own signatures: `src/server/modules/core/signatures.js` (`sig_profiles`, `sig_signatures`). `place` runs only in `workflow.transition`. `sign(boxes, { docType, docId })` gives a paper its boxes, pictures and check code; pass its answer to `printPaper` as `signed`. A printed document names `formatNo` and `printed` in its workflow resolver, and `outsideStep` when a step belongs to the other party.

Stores: use `src/server/modules/inv/`. `post` in `posting.js` is the only writer of stock. Document types of its moves are the chain names (`INV_ISSUE` is what the days of stock are counted from). `nextNumber` and `invScope` are in `service.js`, `setUpStore`, `setLevel` and `setItemRule` in `stores.js`. A receipt that waits for its order has the kind `AWAITED` until `order_id` is set. A transfer on the road has the state `DISPATCHED`. The challan photo is a file of the record `INV_GRN`.

Drawings: use `src/server/modules/engg/`. A revision is in use only when `inUse` in `service.js` says so. Any module whose records name drawings uses `drawingRefs.js` and nothing else of the module: `attachDrawingRefs` inside its own save when the record has a WBS code, an activity or a place, `checkDrawingRefs` when it has none, `registerDrawingUseSource` once, `shownRefs` for the page, `drawingRefsBlock` for the paper, and `DrawingRefPicker` and `DrawingRefChips` on the screen (`docs/erp/prompt-log/ERP-084.md` shows how). `optionOf` in `options.js` gives an option in force for a project. Every service file exports `routes`, and `routes.js` collects them. The pages that are built stand in `src/shared/enggPages.js`; the server leaves the others out of the menu. On screen a question to the designer is a Technical query (TQ), and RFI means Request for Inspection. The route `/engg/rfis`, the table `engg_rfis` and the rights `engg.rfi.*` keep their names. An element of the structure is a row of `engg_elements`: it names the revision it was read from, and `elementRows` in `elements.js` says which revision to work from. The file of a revision opens at `/api/v1/engg/revisions/:id/file`; a resolver of files that answers `band` gets that text on every page of the file (`platform/files/band.js`).

Drawings approvals (ERP-087): the papers of Drawings are made with `drawingPaper` of `src/server/modules/engg/recorded.js`, which adds the steps with `recorded` in `wf_definitions` (the check of the document, the answer of the client) and the remark of at least 10 characters. A withdrawal goes through `withdrawRevision` of `withdrawals.js`; listen to `engg.revision.withdrawn`. The history of a revision is `revisionHistory` of `approvals.js`.
Site work: use `src/server/modules/site/`. `siteScope`, `siteRecord` and the checks of the named work are in `service.js`, `optionOf` in `options.js`, the approval papers in `papers.js`. The pages that are built stand in `src/shared/sitePages.js`; the server leaves the others out of the menu. The rows of the daily measurement stay in `site_daily_measures`, with their sheet in `site_daily_measure_sheets`. An entry from the phone carries `offline.madeAt`; a changed record answers 409 with `details.conflict`. `src/shared/siteKeys.js` names a work, day, activity and selection. The desk (ERP-092): every action goes through POST `/site/desk`; `needs.js` answers what the picked elements need and takes the requests of Stores through `registerCoverSource` and the inspections of Quality through `registerClearanceSource`; `quantities.js` holds the approved quantities; `sumUp` in `src/shared/siteDesk.js` is the one sum of the server and the page. The old `/api/v1/ui/agentic` shows the same items through `registerAgenticSource("site")`. The daily labour (ERP-094): the rules of an entry are in `labour.js`, its money in `labourCost.js`, the pages in `labourBook.js`, the days that are not in in `labourDue.js`. A paper that is approved has `reversed_at` once its correction is approved, so a reader takes `state='APPROVED' AND reversed_at IS NULL`. `site.labour.approved` carries the gangs of the day, and Subcontracts keeps its diary from it (`ctr/siteLabour.js`). An approved wage rate (`hr_wages`) may hold an hour of overtime, and with `contractor` it is the rate card of hired labour.

Requests for inspection (ERP-103): use `src/server/modules/qa/`. `requests.js` raises, sends and asks again; `requestForm.js` fills the form and gives the state of each element; `requestList.js` is the register, the work of each activity and the data of the period report; `requestPage.js` is one request; `coverage.js` says how far a point is at an element. Measured work that waits for its RFI: `workHolds(g, rows)` in `src/server/modules/core/workHolds.js`; add up `countedRows(g, rows)` of the daily measurement. Reports of Quality: `qaReportKeys` in `src/shared/qa.js` and `getReport`.

Inspection and decisions (ERP-104): `src/server/modules/qa/inspect.js`. `decide` makes one decision for all elements of a request or for some of them, `decisionsOf` reads them, `finalize` ends the attempt, `witness` takes the signature of the client, `handOver` gives the request to another inspector, `escalate` runs every minute. Each decision is a row of `qa_request_decisions` with its own checklist, photos, drawings, place and times, and `decision_id` on a line of the request names it. Never read a clearance from the state of the request: ask `standing(point, lines, element)` of `coverage.js`. Listen to `qa.rfi.decided`: `elements` is what the decision is about, `cleared` where the next work may start, `holdLifted` that the whole request is cleared, `final` that nothing of the attempt is open. `inspections.js` starts the look and keeps the answers. Metres on the ground: `src/shared/distance.js`.

QC portal and witness (ERP-106): `src/server/modules/qa/portal.js` counts the day of Quality from the records of their own parts and decides nothing. `handovers.js`: `holds(g, userId)` says whether this person may act on the inspections of another one today; ask it instead of comparing `inspector_id`. `consultant.js` is all that the client's consultant reads, field by field: a new column stays inside until it is named there. `src/server/platform/authz/partnerDoor.js` closes every other route of the ERP to people of another company, also routes that come later: a new partner role gets one line with the doors of its portal. Not satisfied is `consultant_state` WITNESSED with the request REJECTED.

Contract quality rules (ERP-109): `rulesOf(g)` in `src/server/modules/qa/contractRules.js` gives the rules of a project that are in force; read them there and nowhere else. `witness.js` counts witnesses, `externalSamples.js` the packages and the share of the outside laboratory, `tpqa.js` the visits of the agency, `methodStop` in `methodStatements.js` says whether work waits for its method statement.

Approval protocol of Quality (ERP-112): a new paper gets its line in `qaPapers` of `src/shared/qaApprovals.js` and its resolver in `qa/index.js`; `withProtocol` in `qa/protocol.js` then gives it the protocol, the thread, the history and its place in `/qa/approvals`. Messages stand in `ui_record_comments` only. `core/paperTrail.js` and `core/paperDraft.js` serve every module.

Quality: use `src/server/modules/qa/`. RFI means Request for Inspection; a question to the designer is a Technical query (TQ). `qaScope`, `qaRecord`, the numbers and `onlineOnly` are in `service.js`, `optionOf` in `options.js`, ITPs, planned points and the three purposes in `itps.js`, requests in `requests.js`, the hold of a pour in `pourCards.js` (`holdsOf`, `pourStop`), NCRs in `ncrWork.js`, the quality budget in `budget.js`. The built pages stand in `src/shared/qaPages.js`. The options of Site work and Quality share `core/optionBook.js`, `src/shared/optionKinds.js` and `platform/workdesk/OptionsPage.jsx`; a new module uses these and `core/moduleScope.js`, `core/mountRoutes.js`. The interface for ERP-102 to ERP-114 is in `prompt-log/ERP-101.md`.

Shuttering: use `src/server/modules/shut/`. `take` and `put` in `stock.js` are the only writers of the pieces. Each layer keeps the day since when the pieces stand there (`since_on`). `heldDays` gives the days that rented pieces were with us, `usesOf` the uses of our own pieces, `setsOf` in `sets.js` the full formwork sets of a project. A component (`shut_components`) names the place, the WBS code, the drawing revision and the model element. Own and rented pieces never come into one total. The bill of a hirer is checked in `hireBills.js` (`rentOf` in `rent.js` is our own figure for a month), its claims against our papers with `recordedOf` in `returns.js`. The cost of one use and of one m² of our own is `costOf` and `ownCosts` in `costs.js`: other modules read it there (ERP-416).


### Tenders and rate schedules (ERP-355)

| Page | Gate | Permission |
| --- | --- | --- |
| /bd/settings/rate-schedules | ff.bd.p0850 | bd.settings.manage |
| /bd/settings/overheads-profit, /bd/settings/overheads-profit/profile | ff.bd.p0852 | bd.ohp.view |

Schedules of rates stay in Item Master: `ra_sor_books` (one row is one edition) and `ra_sor_items`. A schedule of the whole company has `company_wide=1` and is made by `src/server/modules/mdm/books.js`; the books of one project keep `schedules.js` and the type `MDM_SOR`. `authority_id` holds the `id` of `ra_sor_authorities`, `discipline` a code of `ra_disciplines`, `book_kind` a code of `bookKinds` in `src/shared/rateSchedules.js`. Read both masters through `mdm/masters.js`. A row without a company is the start list. `releasedProfile(s, code)` in `mdm/ohpProfiles.js` gives the percentages of a costing. No percentage is written in the program.

### Basic rates by place, lead and lift (ERP-363)

| Path | Flag | Right |
| --- | --- | --- |
| /admin/rate-library (with a place) | ff.mdm.p0652 | mdm.analyse.view |
| /admin/rate-library/lead-lift | ff.mdm.p0652 | mdm.analyse.view |

`mdm/basicRates.js`: `ratesAt(s, place, day)` and `rateAt(s, place, code, day)` give the rates in force at a city, a state or everywhere, the nearest level first; `placeRates(s, day)` gives them as the rate library does, so that `lookup` of `est/sources.js` reads project, city, state, central in one go. `mdm/basicSheets.js` writes and releases a sheet, `mdm/leadLift.js` works out lead and lift, `mdm/basicImpact.js` tells what new rates move. Papers: `OWN_RATE` for an own rate, a sheet and a lead or lift (`mdm/releases.js`).

### Library of the schedules of rates (ERP-361)

| Page | Gate | Permission |
| --- | --- | --- |
| /admin/schedule-of-rates | ff.mdm.p0606 | mdm.analyse.view |
| /admin/schedule-of-rates/book | ff.mdm.p0650 | mdm.analyse.view |
| /admin/schedule-of-rates/cost-index | ff.mdm.p0650 | mdm.analyse.view |
| /admin/schedule-of-rates/import | ff.mdm.p0651 | mdm.sor.import |

`mdm/sorLibrary.js` reads: `library`, `pick` (the edition in force on a date), `search`, `bookRecord`, `bookItems`, `itemOn` (an item as it stands on a day). `mdm/sorRate.js` has `rateOf(s, itemId, {place, day, region, escalateTo})`, the only place that works out the rate of a schedule on a date; every caller shows its steps. `mdm/corrections.js` makes slips, `mdm/costIndexes.js` makes cost indexes, `mdm/sorItems.js` checks items and joins the words of a heading with those of its items. An edition, a slip and a cost index are released by one type of paper, `SOR_EDITION` (`mdm/releases.js`). `chapter_id` of an item holds the code of its chapter in `ra_sor_chapters`, not an id. Drafts of slips and indexes need `mdm.rate.edit`; a draft edition keeps `mdm.analyse.edit`.

Import of a schedule (ERP-362): `platform/files/workbook.js` reads every sheet of an .xlsx, .xls or .csv file on the server (`readWorkbook(bytes)`), `mdm/sorReader.js` finds the heading, the columns and the rows of a schedule without the database, `mdm/sorImports.js` keeps the file, its map and its log (`ra_sor_imports`, `ra_sor_import_maps`) and makes one draft edition through `saveBook` or `replaceBook` of `mdm/books.js`. An item of an imported edition names its sheet and row (`source_sheet`, `source_row`), an item of a data book keeps its inputs (`inputs_json`).

Overheads and profit (ERP-365): `mdm/ohpProfiles.js` keeps the versions (`saveProfile`, `submitProfile`, `inForce(s, day)`, `pickProfile(s, tender, day)`, `projectProfile`), `mdm/ohpMath.js` the arithmetic (`waterfall`, `financePercent`, `withChanges`), `bd/ohp.js` the routes `/bd/ohp/*`, the figures of the books and `costingLines` for the costing of a tender. A paper that uses a profile keeps `keptOf(profile)` in its own row; analyses and estimates have it in `settings.ohp`.

Tenders are in `src/server/modules/bd/`, one service file for each area: `leads.js`, `tenders.js`, `submissions.js`, `awards.js`, `credentials.js`, `options.js`. Each file exports `tables`, `routes` and `resolvers`, and `index.js` and `routes.js` collect them. `bdOption(s, key)` reads an option of `src/shared/bdOptions.js`. `tenderFilter`, `seesTender` and `openTender` in `access.js` decide who sees a tender. `companyPaper` in `src/server/platform/workflow/companyPapers.js` is the approval of a paper of the whole company, which is filed under the first project. The steps are in `seeds/base/approval-matrix-10.js`, the alerts of the last yes in `seeds/base/approval-alert-catalogue-10.js`. Money goes to Accounts with the events `bd.post.*`. New roles: ESTMGR, TDRMGR, TDREX, MD.

Transmittals, copies and technical queries: the writes are in `transmittals.js`, `copies.js` and `queries.js`, the reads in `transmittalPages.js`, `copyPages.js` and `queryPages.js`. `returnedRevisions(g)`, `openCopies(g, { late, mine })` and `holdingQueries(g)` give the lists for a dashboard and the look-ahead. `needs.js` puts them on My work and My day. `recordHistory(g, parts)` in `history.js` reads the history of a record from the audit log.

The record thread (comments with people who are called and files, on the record itself) is one service for every module: `ui/comments.js`, table `ui_record_comments`. A module calls `registerCommentRecord(table, open)` once and shows `<RecordThread actor entityType entityId projectId />` from `platform/workdesk/RecordThread.jsx`; `<RecordTimeline rows />` shows a history.

Design submittals: `submittals.js` in `src/server/modules/engg/` records the steps, `submittalPages.js` reads them. A step names its transmittal, and an answer of the proof consultant or the client is the answer on that transmittal, so call `recordStage`, never save a stage. `pipeline` gives the counts, the pending list and the average days for a dashboard. `constraintStages(g)` tells the look-ahead where the submittal of a drawing stands. The days of each stage are the option `engg.dsp_sla_days`.

### Client billing (ERP-130)

| Page | Gate | Permission |
| --- | --- | --- |
| /bill/settings | ff.bill.p2210 | bill.settings.edit |
| /bill/terms | ff.bill.p2212 | bill.home.view |
| /bill/home | ff.bill.p2211 | bill.home.view |
| /bill/qs | ff.bill.p2236 | bill.qs.view |

The figures of a contract are worked out in one place, `src/server/modules/bill/billingComparison.js`: `projectComparison(g)` for one project up to today, `totalOf(rows)` for several, `GET /bill/billing-comparison` with `from` and `to` for a period, `unbilledWork(g)` and `heldLines(g)`. The portal, the back-to-back page and the reports call it and add nothing up themselves. `BillingComparisonTable` in `src/client/modules/bill/home/` draws the rows. The older names `qsdash.js` and `/bill/qs-dashboard` are `qsDashboard.js` and `/bill/qs` here.

The other pages of the group Client billing have their menu row already. `src/shared/billPages.js` keeps each one out of the menu until its prompt sets its line to true.

The prompts of Step 22 (ERP-131 to ERP-156) were written with table names that Step 11 had used for something else. Read them so:

| Name in the prompts | Table here |
| --- | --- |
| bill_client_bills (a bill with its states) | `bill_bills`. `bill_client_bills` is the ledger of certified bills of Step 11 (one row for each certified bill, `amount_paise` above zero); `bill_bills.ledger_bill_id` names the row that the accepted certification wrote |
| lines of a bill | `bill_client_bill_items`. `bill_client_lines` is the ledger's line of a certified bill |
| deductions, retention ledger, security deposit | `bill_deductions` of Step 11: one row for each deduction of a certified bill, with the refund of retention |
| mobilisation and secured advance | `bill_advances` of Step 11 |
| fin_receipts | `fin_receipts` of Step 11 is written by `bill_receipts` when Accounts approves it; `bill_receipt_allocations` shares it between the bills |
| ctr_bank_guarantees, client guarantees | `proj_guarantees`, with kind, issued_on and claim_until |
| contract terms | `bill_contract_terms` (one row for each contract) and `bill_term_clauses`; retention, security and advance rates stay on `proj_contracts` |

Every sum of certified, deducted and received money is read from the ledgers of Step 11, never from two places. `src/server/modules/bill/figures.js` has the one function for the figures of a project.

Billing terms (ERP-132): a bill reads its terms through `contractRules(g)` in `options.js` and nowhere else. A term that `proj_contracts` holds is never saved a second time; `src/shared/billTerms.js` lists the fields that stand in `bill_contract_terms` (`ownFields`) and the controls that a clause can have (`controls`). A prompt that builds a control needs no change there: once its page is set to true in `billPages.js`, the clause register stops saying that the page comes later. `bill_bills.terms_id` is the version that a bill followed when it went for approval. `raisePoints` in `src/server/modules/proj/pointsToRaise.js` is the one way for another module to add a question to the points to raise.

Client's measurement book (ERP-133): `bill/siteBook.js` makes entries from the approved rows of `site_daily_measures`; `bill_mb_sources` says which row stands in which entry, and nothing else may write it. `getEligibility` in `bill/bookPages.js` answers every line that no bill has, with its gates: the preview of a bill (ERP-134) starts from it. The gates of a line are asked through `eligibility` in `bill/gates.js`; `siteGates.js` has what Quality and Safety know, `lineGates.js` the drawing and the quantity of the contract. `holdPointsAt(g, rows)` in `qa/clearance.js` says for any place, element and drawing revision which hold point is open. `openNcrs` in `site/measureChecks.js` finds the NCRs of a place, by the activity or the WBS code. A check of the client is a row of `bill_mb_checks`, one for each level (`recordCheck` in `bill/clientChecks.js`).

RA bills (ERP-134). What stands in a bill is decided in one place, `planLines` in `bill/billLines.js`; the preview (`billPreview.js`) and the draft (`saveBill` in `bills.js`) both use it, and `partWays` says whether a part is billed by its items, its stages or its milestones. `readBill` and `getBill` in `billView.js` show a bill, `checklist(g, rules, bill)` in `checklist.js` answers its lines. A later prompt answers a line of the checklist with `registerGate("CONSUMPTION" | "PRICE_VARIATION" | "DEVIATION" | "GUARANTEES" | "REGISTERS" | "MATERIAL_BILLS", (g, bill) => …)`: null or `{ word: "ELIGIBLE", evidence: [[label, value]] }` is Done, an answer without a word is Missing with its `reason`. The papers of a bill are `bill_papers` (`papersOf`, `keepPaper`); a revision goes on with the papers of the one before. Events: `bill.client_bill.submitted`, `bill.client_bill.revised`, `bill.gate.held`, `bill.gate.released`, and the note `bill.post.wip_memo` for Accounts at the submission (taken back with a minus by a revision).

Deductions (ERP-135): `fillDeductions(g, rules, { id, grossPaise, kind, on })` in `bill/deductions.js` makes every line and the net of a bill, with `notes` that say why a line of the contract is not there; `calc.js` has the arithmetic and nothing else may have it. Without `materials` it asks the stores (`materialsAtSite(g, itemIds, on)`); the list of the contract is the billing term `securedItems`, the rate of the interest on the advance `advanceInterestBp`. `workingOf(line, t)` in `src/shared/billDeductions.js` says a line in words, in any language. `recovery-preview` of the prompts is `recoverySchedule` in `bill/advances.js`. The deductions of the client are `bill_client_deductions` through `bill/clientDeductions.js` (`expectedOn(g, bill)` gives the ones of a bill), withheld money `bill/withheld.js`. Events: `bill.post.advance_received`, `bill.post.withheld_refund`, `bill.post.client_deduction`.
Price variation (ERP-136): `componentPaise(value, shareBp, base, months)` in `ctr/priceFormula.js` is the one arithmetic, for the client and the subcontractors; `ctr/priceIndices.js` has the one table of the indices (`ctr_pv_indices`, the prompts' `ctr.pv.indices`). `ctr_pvc_formulas` of the prompts is the clause Price escalation of the contract with the billing terms `priceComponents`, `priceCycle`, `priceValue` and `priceParts`; `ctr_escalation_calcs` is `bill_escalation_statements`. `workOut(g, rules, from, to)` in `bill/priceVariation.js` says what a statement comes to and what it waits for. The check of the material is `consumptionNow(g, rules, { bill, upto })` in `bill/consumption.js`; the norms of the contract are the billing term `consumptionNorms`, its stock items `consumptionItems`. Event: `consumption.above`.

Certification, receipts, tracker (ERP-138): `readCertification(g, id)` in `bill/certifications.js` gives one certificate (certified, `deductions` of the contract, `deductionDifferences`, `clientDeductions`, `workedNetPaise`, `netPaise`), `workOut(g, bill, body)` works a paper out without saving, and the last yes runs `accept` once. `carriedOf(g, billId)` and `carriedForward(g)` in `bill/carried.js` say what the client left out and what holds it; the plan of a bill reads it. `openBills(g)` in `bill/receipts.js` gives every certified bill with what is still open, the first certified first; `shortPayments(g)` in `bill/tracker.js` the ones that came short with the reason of the client; `taxesTaken(g, { from, to })` in `bill/receiptPages.js` the TDS, GST TDS and cess of certificates and payments. `timeline(g, bill, terms)` gives the steps of a bill and `dueOf` in `src/shared/billCert.js` the word of a day. Disputes are in `bill/disputes.js`, the letters in `bill/reminders.js` (printed on CLS/ADM/F-01). Events: `bill.certification.accepted` (billId, certifiedPaise, on), `bill.certification.disputed`, `bill.dispute.decided`, `bill.receipt.approved`, `bill.payment.short` (docId is the bill, shortPaise), `bill.client_bill.paid`. `bill_followups` keeps the days of the steps; the record thread of a bill is `bill_bills`.

Guarantees and money with the client (ERP-140): `guaranteeFacts(g)` in `bill/guaranteeWords.js` gives every guarantee its word, and `contractDates(g)` the completion, the day of completion and the end of the defects period; the dashboard, the gate GUARANTEES, the alerts and the page read them. `moneyOf(g)` in `bill/moneyWithClient.js` has retention, deposit and withheld money with the day of each part, `releasedPaise(g, kind)` what came back. `releaseRule(text)` in `shared/billGuarantees.js` reads the release sentence of the contract. `draftRequest(g, kind, {...}, key)` in `bill/securityRequests.js` makes a letter. `ctr_bank_guarantees` of the prompt is `proj_guarantees` here, `bill_retention_ledger` is `bill_deductions` with the party CLIENT, and `/bill/releases` is an API whose page is `/bill/guarantees`.

Retention on both sides (ERP-169): `heldRows(g, 'client' | 'ours')` in `fin/retention/held.js` reads `moneyOf` of Client billing and `portions` of Subcontracts; `expectedReleases(g, rows)` gives every part with its day for the cash flow (ERP-183), `bookMatch` puts each balance beside its ledger account, `blockedMoney` in `blocked.js` has one row for each project.

Tax invoices (ERP-139): the prompt says `invoice.js`, `ar_state` and `createFlow`. Here `bill/taxInvoices.js`: `invoiceAt(g, moment, billId)` is called when a bill is sent, certified or paid and drafts the invoice or the note; `invoiceOf(g, bill)`, `notesOn(g, invoiceId)` and `invoicedNow(g, row)` read them; `settlementNote(g, billId, taxablePaise, words)` is for the final bill (ERP-142); `recordEarlierInvoice` enters one from before the ERP. Reading, the sales register and the paper are in `taxInvoicePages.js`. The state of the receivable is worked out (`moneyState`), not kept. `eInvoice.js` asks `deps.eInvoiceProvider`, which nobody sets yet: its `register(invoice)` answers `{ irn, ackNo, ackOn, qr }`. Events: `bill.invoice.approved` (kind INVOICE, CREDIT or DEBIT), and for the books `bill.invoice.issued`, `bill.post.credit_note`, `bill.post.debit_note`. In the chain of the money a paper may stand `aside` (`fin/docLinks.js`).

### Tender data (ERP-356)

| Page | Gate | Permission |
| --- | --- | --- |
| /bd/tender-data | ff.bd.p0802 | bd.tender.view |

`src/shared/tenders.js` holds the stages of a tender and where each may go, the words and the checklists. Only `moveTender` in `bd/stages.js` changes a stage, and the opportunity behind the tender follows. `bd/tenderParts.js` has the team, tasks, eligibility, corrigenda, queries, documents, schedules and the BOQ, `bd/decisions.js` the go or no-go, `bd/papers.js` the sending of a paper, `bd/fields.js` the readers of the fields. Reading is in `bd/tenderRead.js`: `tenderList`, `tenderRecord`, `tenderWork` (what is to do now) and `boqWorkbook`. The EMD and the tender fee are two kinds of one paper in `tdr_emd`. The files of a tender belong to the record type `tdr_tenders`. Number series: TDR, BD, LEAD, OPP, CR, EMD, FEE, AW; a bid has the number of its tender with SUB. The words are in `src/shared/words/text/tenders.json`, the demo in `seeds/demo/tenders/`.

### BIM models (ERP-462)

| Page | Gate | Permission |
| --- | --- | --- |
| /bim/models, /bim/models/:id | ff.bim.p3101 | bim.model.view |
| /bim/settings | ff.bim.p3101 | bim.settings |

BIM models: use `src/server/modules/bim/`. `begin`, `putPart` and `finish` in `uploads.js` take a large file in parts and hand it to the files service with `adopt`; no other code writes a model file. `moveVersion` in `models.js` is the only writer of the state of a version and `versionMoves` in `src/shared/bim.js` is the list of moves. `releasedOf` gives the one released version of a model, `versionIdentity` and `resolveElement` in `identity.js` say which element of which version a guid means, and `markRequirement` in `requirements.js` records the result of one line of the model requirements. `outsideLines` in `src/server/modules/proj/outsideBoq.js` reads a BOQ part that is outside the contract.

Reading of a model file (ERP-463): `modelReading` in `src/server/modules/bim/reading.js` is the one queue; the server starts it and gives it to the app as `deps.bimReading`. It runs `convert.js` in a process of its own, which uses only `reader/step.js` (the text format), `reader/shape.js` (volume and faces) and `reader/elements.js` (what an element says). `elementOf` in `report.js` gives one element, `judge.js` marks the requirements sheet. Quantities stand in millionths in `bim_elements` and leave the module in thousandths (`milli` in `src/shared/bimParts.js`).

### Accounts (ERP-157)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/settings/accounts | ff.fin.p2316 | fin.settings.edit |

Accounts: use `src/server/modules/fin/`. Read an option with `optionValue(s, "fin.opt.<name>", { projectId, gstin })` of `options.js`; the list and the first values stand in `src/shared/finOptions.js`, and `waits: false` is set on an option when the first service reads it. Only an approved change request of the kind `ACCOUNTS_OPTION` writes `fin_options`. A party ledger joins the daily check with `registerSubledger`, a dated tax master with `registerTaxFigure`, both in `health.js`. The general ledger, the posting engine and parts 23.01 to 23.15, which the prompts name as built, are not in this repository. The rules of the books are in `ACCOUNTS_RULES.md`.

### Daily measurement (ERP-095)

| Page | Gate | Permission |
| --- | --- | --- |
| /site/measure; a day with `q=2026-12-17`, a new sheet with `q=new:2026-12-18`, one sheet with `id` | ff.site.p1906 | site.dailymeasure.view |

Daily measurement: the rows are in `site_daily_measures` and nowhere else. Only `saveSheet`, `sendSheet` of `src/server/modules/site/measures.js` and `writeActual` of `deskMeasure.js` write them. What a row is compared with is in `measureChecks.js`, the reads are in `measurePages.js`. Listen to `site.dailymeasure.approved` for approved work: `items` holds `{ rowId, activityId, quantityMilli, unit }`. The progress of an activity from quantities goes through `takeQuantity` of `src/server/modules/plan/quantityProgress.js`. The measurement book against the daily rows: `dailyBook` of `src/server/modules/ctr/dailyBook.js`.

Daily progress report: `src/server/modules/site/dprSources.js` reads the records of a day, `dprs.js` keeps the report and its approval (`SITE_DPR`), `dprPages.js` answers the pages, `dprPrint.js` the paper `CLS/SIT/F-01`. Every row of `site_dpr_work`, `site_dpr_labour`, `site_dpr_materials`, `site_dpr_equipment` and `site_dpr_photos` names its record; nobody types a figure there. The events `site.dpr.submitted`, `site.dpr.approved` and `site.dpr.returned` carry `rowIds` (the ids of `site_dpr_work`, the same all the way) and `items` with `{ rowId, measureId, activityId, quantityMilli, unit }`. Done against planned is summed for each work only (`workSums` in `src/shared/siteDpr.js`).

Site approvals: `src/shared/siteApprovals.js` lists the papers of the site with what waits until their last step and the hours of a step. `site/protocol.js` adds that to the engine for all of them (`withProtocol`), and the whole history of a record (`withHistory`, `noted` for prints). `site/approvals.js` answers the list and opens the threads (`registerCommentRecord`; `links` turns the number of a record in a message into a link). On a page use `SiteProtocol`. The close of a work item goes through the engine (`itemResolver` in `site/workItems.js`).

Safety: use `src/server/modules/hse/`. The menu says Safety, the module is `hse`. `hseScope`, `hseRecord`, the numbers, `refuse` and `logGate` are in `service.js`, `option` in `options.js`, permits in `permits.js`, the hard gate in `permitGate.js` (`permitGate`, `stopWithoutPermit`, `heldWork`), plans, HIRA and JSA in `risk.js` (`permitNeeds`), workers and what a worker may do in `workers.js` (`workerFaults`), scaffolds, equipment, crane papers and check lines in `checks.js`, observations and penalties in `violations.js`, incidents in `incidents.js`, the client's side and drills in `client.js`, the safety budget in `budget.js`. The built pages stand in `src/shared/hsePages.js`. `observations.js` is the older door of Subcontracts. The interface for ERP-116 to ERP-129 is in `prompt-log/ERP-115.md`.

Safety: use `src/server/modules/hse/`. The menu says Safety, the module is `hse`. `hseScope`, `hseRecord`, the numbers, `refuse` and `logGate` are in `service.js`, `option` in `options.js`, permits in `permits.js`, the hard gate in `permitGate.js` (`permitGate`, `stopWithoutPermit`, `heldWork`), plans, HIRA and JSA in `risk.js` (`permitNeeds`), workers and what a worker may do in `workers.js` (`workerFaults`), scaffolds, equipment, crane papers and check lines in `checks.js`, observations and penalties in `violations.js`, incidents in `incidents.js`, the client's side and drills in `client.js`, the safety budget in `budget.js`. The built pages stand in `src/shared/hsePages.js`. `observations.js` is the older door of Subcontracts. The interface for ERP-116 to ERP-129 is in `prompt-log/ERP-115.md`. The gate is `gate.js` (`scanGate`, `inductionCover`, `dayCounts`), the induction `induction.js`, talks `talks.js`, the register of the workers with the papers that end soon `workerRegister.js` (`certificateAlerts`), our labour papers `labourDocuments.js` (`labourAlerts`, and the gate LABOUR_DOCUMENTS of the client bill); their constants are in `src/shared/hseWorkers.js`.

Safety: use `src/server/modules/hse/`. The menu says Safety, the module is `hse`. `hseScope`, `hseRecord`, the numbers, `refuse` and `logGate` are in `service.js`, `option` in `options.js`, permits in `permits.js`, the hard gate in `permitGate.js` (`permitGate`, `stopWithoutPermit`, `heldWork`), plans, HIRA and JSA in `risk.js` (`permitNeeds`), workers and what a worker may do in `workers.js` (`workerFaults`), scaffolds, equipment, crane papers and check lines in `checks.js`, observations and penalties in `violations.js`, incidents in `incidents.js`, the client's side and drills in `client.js`, the safety budget in `budget.js`. The built pages stand in `src/shared/hsePages.js`. `observations.js` is the older door of Subcontracts. The interface for ERP-116 to ERP-129 is in `prompt-log/ERP-115.md`. The gate is `gate.js` (`scanGate`, `inductionCover`, `dayCounts`), the induction `induction.js`, talks `talks.js`, the register of the workers with the papers that end soon `workerRegister.js` (`certificateAlerts`), our labour papers `labourDocuments.js` (`labourAlerts`, and the gate LABOUR_DOCUMENTS of the client bill); their constants are in `src/shared/hseWorkers.js`. PPE: `ppe.js` (issue, confirmation, register), `ppeKits.js` (`kitStates`, `ppeMissing`, `withoutKit`), `ppeRecovery.js`; the slip of Stores is made by `issueForSafety` in `src/server/modules/inv/safetyIssue.js`, and another module gives a recovery to the bill of a subcontractor with `registerRecovery` of `ctr/materialClaims.js`.

Accounts: use `src/server/modules/fin/`. Read an option with `optionValue(s, "fin.opt.<name>", { projectId, gstin })` of `options.js`; the list and the first values stand in `src/shared/finOptions.js`, and `waits: false` is set on an option when the first service reads it. Only an approved change request of the kind `ACCOUNTS_OPTION` writes `fin_options`. A party ledger joins the daily check with `registerSubledger`, a dated tax master with `registerTaxFigure`, both in `health.js`. Parts 23.03 to 23.15, which the prompts name as built, are not in this repository. The rules of the books are in `ACCOUNTS_RULES.md`.

### Postings (ERP-159)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/postings | ff.fin.p2318 | fin.posting.view; to post again and to replay fin.posting.create |

The prompts say `gl.js`, `posting.js`, `EVENTS`, `fin_posting_rules` with versions. Here: `journals.js` is the only writer of `fin_journals` and `fin_journal_lines` (`writeJournal`, `reverseJournal`, `journalOf`, `balanceOf`, `closedPeriod`, `registerPeriodLock`), `engine.js` posts the queue (`postWaiting`, `repost`), `posting/registry.js` holds the events (`definePostingEvent`, `awaitPostingEvent`, `definePostingCheck`), and each module registers its own in `src/server/modules/<module>/posting-events.js`, listed in `fin/posting/all.js`. A rule is a finance master (`POSTING_RULE`), its versions are the revisions of that master. The first rules are in `fin/posting/defaults.js`. A journal tells the other modules with the event `fin.journal.posted`. `inv.transfer.posted` of the prompt is `inv.transfer.dispatched` here, `pay.wage_run.approved` is `pay.wages.approved`, `pay.wage_run.paid` is `pay.payment.approved`, `pay.fnf.approved` is `pay.settlement.approved`, `plant.hire_bill.approved` is `plant.hire.approved`, `plant.repair.approved` is `plant.service_bill.approved`, `proj.advance.received` and `proj.milestone.withheld` stand for the opening advances and withheld money of a project.

### Material from the work desk (ERP-093)

| Page | Gate | Permission |
| --- | --- | --- |
| /site/requisitions, the work desk at its Requests | ff.site.p1904 and the option `site.opt.desk_requisition` | site.desk.view; to ask `inv.req.create` |

Requisitions from the desk: the paper is in `inv_requisitions` with `source_work_item_id`, and nowhere in Site work. Only `askMaterial` of `src/server/modules/site/requisitions.js` sets it; it calls `createRequisition` of Stores. The elements of a line are in `inv_requisition_elements`, written by the same call. `coverage.js` answers the planning (`coverageOf`), holds the norm of an activity (`normsOf`), used against allowed (`materialUse`), and the place for the module that takes concrete (`registerConcreteDesk`, for ERP-105). The prompt says `inv.requisition.create`; the right here is `inv.req.create`. Listen to `inv.requisition.moved` (only for requisitions of the desk) and `inv.issue.acknowledged`.

### Hindrance register (ERP-096)

| Page | Gate | Permission |
| --- | --- | --- |
| /site/hindrances; a new one with `q=new`, from a blocked work item with `q=new:<work item id>`, one with `id` | ff.site.p1907 and the option `site.opt.hindrance` of the project (off: no menu entry, routes 404) | site.hindrance.view |

Hindrances: only `src/server/modules/site/hindrances.js` writes them (`raiseHindrance`, `editHindrance`, `sendAgain`, `closeHindrance`, `addPhotos`), the reads and papers are in `hindrancePages.js`, idle labour and machines with their approved rates in `hindranceIdle.js`, the draft delay, the debit note and the letter in `hindranceLinks.js`. The days come from `stopDays` of `src/shared/siteHindrance.js` through `daysOf`; add days of several with `onceDays`, because two stops on one day are one day lost. Subcontracts reads `hindrancesOf` of `src/server/modules/ctr/hindranceDays.js`: `causedMilli` counts against the subcontractor, `otherMilli` is left out of its progress. A delay that came from the register has `payload.hindrance`.

### Chain of the papers (ERP-160)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/trace/KIND/ID | ff.fin.p2319 | fin.trace.view, and the view right of each paper |

A module names its papers and its links in `src/server/modules/<module>/doc-links.js` (`defineDocument`, `defineLinks` of `fin/docLinks.js`) and adds its file to `fin/documents.js`. No other code writes `fin_doc_links`. The money line under the heading comes from the shell for the paths of `paperPages` in `src/shared/finTrace.js`; a page never draws it itself. Any figure of Accounts opens its lines with `DrillPanel` of `src/client/modules/fin/DrillPanel.jsx`, which reads `fin/drill`. The edit log is `core_audit`; the objects of the books are the lists in `fin/auditTrail.js`.

### Party ledgers (ERP-162)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/parties, /finance/parties/:type/:id | ff.fin.p2321 | fin.party.view |
| /finance/balance-confirmations | ff.fin.p2321 | fin.party.view; to make, send and answer a letter fin.balconf.send |

The prompts say `subledger-balances.js`. Here: `src/server/modules/fin/parties/`. The control accounts of each kind of party stand in `partyLedgers` of `src/shared/finParties.js`; a party ledger is read from `fin_journal_lines` (`sums`, `lines` in `ledgers.js`) and stored nowhere. `checkLedger` in `check.js` compares, `registerPartyFacts(type, read)` in `registers.js` takes the open bills of a kind of party from the module that keeps them, `statement` in `statement.js` gives the account of a party, `letters.js` holds the balance letters (`fin_balance_confirmations`, numbers `BCF`). The letters of Subcontracts (`ctr_balance_confirmations`, `SBC`) stay in Subcontracts and stand in the same list.

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/cost-centres, /finance/profit-centres, /finance/overheads | ff.fin.p2322 | fin.centre.view; to move a cost fin.centre.create; the head office fin.pl.view_overheads |
| /finance/retention (tabs with `q`: none for Held by clients, `ours`, `blocked`) | ff.fin.p2328 | fin.retention.view; a release needs the right of its module: bill.guarantee.manage for the client's side, ctr.retention.release for ours; the comparison with the books fin.party.view |

Centres are not a table. `centreBook(s)` in `fin/centres/places.js` gives each line of cost or income its centre when `writeJournal` writes it: the code of the project, `EQ.<machine>`, `RMC.<project>`, `HO` and `HO.<department>`. FR-04 of part 23.10 is the event `bud.overhead.allocated` here, sent by the run of the budget (`POST /bud/alloc/runs`, now with its month). `chargeMachines` in `fin/centres/machines.js` sends `plant.internal_hire.month`. The close of a month asks `clearing(s, day)` in `fin/centres/transfers.js`.

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/payables | ff.fin.p2323 | fin.ap.view; to enter fin.ap.create, to hold and ask fin.ap.hold, to answer fin.ap.answer |

The prompts say vendor invoices of 22.06 and `ap.js` of part 23.03. Here: `fin/ap.js` keeps the bill (`createBill`, `stand`, `assertPayable` before any payment), `apMatch.js` matches it (`hireEvidence(basis)`, `registerHireSource`), `apTax.js` reads the dated masters (`tdsOf`, `advanceTds`, `registerGstStatement` for GSTR-2B), `apFlow.js` approves and posts (`ap.invoice.matched`, `ap.expense.approved`, `ap.debit_note.approved`). `PO-0412` and `GRN-0003` of the prompt are not in the demo; `PO-0398` and `GRN-0002` stand for them.

### Stock in the books (ERP-178)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/stock (tabs with `q`: none for Valuation, `site`, `use`, `slow`; `from` and `to` are the days) | ff.fin.p2337 | fin.stock.view |

`closingStock(stockScope(deps, actor, { projectId, day }))` in `fin/stock/ledger.js` is the closing stock of a day by project, store and category, with the same figure in the books and a reason for every paper that differs; for the drawing power (ERP-184) and the statements (ERP-187). The accounts stand in `stockAccounts` and `provisionAccounts` of `src/shared/finStock.js` and in the item categories. The theory comes from `pulled` and `judged` of `inv/reconciliations.js`, the client's check from `bill_consumption_checks`. `inv.opt.site_stock` of the prompts is read as a project setting; Stores has no page for it yet.

### Books, ledger and manual vouchers (ERP-161)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/books, /finance/ledger | ff.fin.p2320 | fin.ledger.view |
| /finance/journals | ff.fin.p2320 | fin.journal.view; to enter a voucher fin.journal.create |

The prompts say `gl.js`. Here: `fin/journals.js` writes every journal, and `fin/books/` reads them: `books.js` (day book, registers; `registerSalesPapers` for the tax invoices), `ledger.js` (`accountLines`, cash book, bank book), `trial.js`. `vouchers.js` keeps the manual voucher (`fin_vouchers`) and writes its journal with the last approval. `typeOfVoucher` and `controlAccounts` in `src/shared/finBooks.js` say what a voucher is and which accounts only a module writes.

Payments: a module brings its own papers with `registerPayable` of `fin/paySources.js` (`account` is the account that the payment takes down). A line on a control account gets its party by a voucher with `placesLine` and `party` (`fin/books/party.js`), POST `/fin/vouchers`; GET `/fin/vouchers/parties/:line` gives the choice. The consultant's concessions: `/portal/qa/concessions/:id` of `qa/consultant.js`.

### Payroll, machinery and the concrete plant in the books (ERP-177)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/payroll-plant | ff.fin.p2336 | fin.ledger.view; salary figures only with pay.salary.view in that project |

`fin/payrollPlant.js` sends two events each minute, before the postings: `pay.post.employer_share` (`sendShares`, one for each approved register of a month that has ended) and `rmc.delivery.accepted` (`chargeConcrete`, one for each received load, at the cost of 1 m³ of the last closed month of its plant). `deployedOn` in `pay/deployment.js` answers the days of a person by project. `hireParts` in `plant/works.js` splits a hire bill by the works of its shifts. `dieselChecks` gives the diesel of the store against the machine log; ERP-191 reads it. `senderOf` in `fin/sender.js` picks the person who sends a paper of the server. `shareOut` in `src/shared/shareOut.js` divides paise by weights to the paisa.

## Accounts protocol (ERP-189)

Use `src/server/modules/fin/protocol.js`. The list `documents` holds the money papers of Accounts. Their steps come from the approval engine (`definitionOf(s, chain)`), their limits from dated masters (`protocolLimits.js` with the kind `PROTOCOL_LIMIT`, and the bands of `payLimits.js`), their makers from the rights. `cfoDecides(s, chain, amountPaise, optionKey, projectId)` is the one answer to whether the CFO approves. A later prompt that builds a paper uses its chain, which stands already: `FIN_IMPREST`, `FIN_CLIENT_CREDIT`, `FIN_WRITE_OFF`, `FIN_REVENUE`, `FIN_PERIOD_CLOSE`, `FIN_PERIOD_REOPEN`, `FIN_BANK_LETTER`. It registers its resolver under the same name with `stepUp: true`, adds the right that opens it to `papers`, and puts `make` in place of `makers`. `registerCoverStart` of `updates/cover.js` tells a module that a leave with its cover was approved. `sod.js` holds the pairs of duties. `seeds/demo/approve.js` approves in the demo and gives the code where the paper asks for it; `tests/helpers/code.js` does the same in a test.

### Approval alerts in the group chats (ERP-198)

| Page | Gate | Permission |
| --- | --- | --- |
| /approvals/TYPE/ID | ff.fin.p2357 | ntf.approval.view, and the view right of the paper and of each linked record |
| /settings/approval-alerts | ff.fin.p2357 | ntf.approval.admin: a Director all papers, the head of a department those of the department |

Server: `src/server/platform/notify/approval-alerts/` and `src/server/modules/msg/conversations.js`. The prompts name `ntf_approval_posts` and the routes; here they are the tables of the migration 20270104119800. A new kind of paper gets its groups with one row in `seeds/base/approval-alert-catalogue-23.js`; what it is about and its linked records with `describeApproval(types, { about, links })` in `links.js`; who sees its money stands in `moneyRights` of `cards.js`, and a kind that is not there shows no amount. `onFinalAct(fn)` of `platform/events` tells every final act.

## Budget against actual and the accruals of a month (ERP-182)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/budget-actual (tabs accruals and alerts) | ff.fin.p2341 | fin.bca.view; to run the accruals fin.accrual.create; to confirm them fin.accrual.confirm; to ask for a line above its budget fin.budget_release.create |

`costFacts(g, day)` in `fin/budgetActual.js` gives every budget line, commitment and cost of a project once, each from one source: the cost ledger of the budget (`entries(g, until)` in `bud/ledger.js`), the measured work without a bill (`unbilledWork` in `site/measures.js`), and from the books only what `bookedSources` in `src/shared/budgetActual.js` names. A new event whose cost is in the books and not in the cost ledger gets its line there. `collect` in `fin/accrualSources.js` reads what a month has used without a bill. The gate of the budget asks `registerRelease`, and `onCost` tells of each cost the moment it stands in the ledger.

## Guarantees, EMD and margin money (ERP-171)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/guarantees (`q` the view, `id` one guarantee) | ff.fin.p2330 | fin.guarantee.view; to enter guarantees, money and letters fin.guarantee.create; the limit of a bank fin.guarantee.limit |

Server: `src/server/modules/fin/guarantees/`. `registerRows(g)` in `register.js` gives every guarantee and deposit of both sides with its word, read from its home: `ctr_bank_guarantees` of the prompts is `proj_guarantees` (client contracts, ERP-140) and `ctr_sub_guarantees` (subcontractors), the earnest money of a tender is `tdr_emd`. A saved row of these tables takes its number by itself (`onSaved`). `limitsOn(g, rows, day)` and `contingentOn(deps, companyId, day)` are for the treasury (ERP-184) and the note on contingent liabilities (ERP-187). The commission reaches the cost by the accruals of a month: `commissionDue` in `money.js`, read by `fin/accrualSources.js`. Events: `fin.guarantee.margin_blocked`, `margin_released`, `commission_paid`, `emd_paid`, `emd_refunded`, `emd_forfeited`, `emd_to_security`; the money of a tender goes by `bd.post.emd_*`. ERP-370 gives the figure of these as `amount`. Letters to a bank have the chain `FIN_BANK_LETTER`, money `FIN_GUARANTEE_MONEY`.

## Violations and penalties (ERP-122)

| Page | Flag | Right to read; to act |
| --- | --- | --- |
| /hse/penalties | ff.hse.p2108 | hse.penalty.view; on the observation hse.penalty.propose |
| /hse/penalty-schedule | ff.hse.p2108 | hse.penalty.view; to ask for a change hse.rules.edit |
| /hse/client-penalties | ff.hse.p2108 | hse.penalty.view; to enter hse.client_penalty.record |

`penaltyRules.js` has the schedule: `ruleOf(g, code, orderId)` is the rule in force, `ruleAt` the one of an earlier moment, `rulesIn(g)` those of a project. `saveRule` of `permitTypes.js` is gone: `requestRules` and `decideRules` take its place. `violations.js` keeps `penaltyWorking`, `proposePenalty`, `recover`, `recoveryRecord` (a closed record that only carries a recovery, with `origin_id`) and `penaltiesOf(g, month)`, the figures for the dashboard. `penaltyMonth.js` answers the page, `warnings.js` has the letter (format `CLS/HSE/F-07`) and the removal list, `arrangements.js` the work that we did at the cost of the party. `notesOf` in `ctr/debitNotes.js` says how far the debit note of a safety record is.

Safety before the work (ERP-117): `needs.js` says which permits a work needs (`permitNeeds`, `hiraOf`; HIRA, height, depth, crane) and is the only place for it; `risk.js` keeps the safety plan and the HIRA and the steps of the three papers; `jsa.js` the JSA with its crew and the briefing (`jsaFor`, `crewOfWork`, `briefCrew`); `needList.js` the permits of the next days and the safety part of one work (`GET /hse/permit-needs`, `/hse/work-safety`); `methodSafety.js` the safety aspects of a method statement, which Quality calls. Words of a risk, paths and states are in `src/shared/hseRisk.js`. `WorkSafety` in `src/client/modules/hse/WorkSafety.jsx` is the part that the work desk and the look-ahead show.

### Productivity against the norms (ERP-394)

The figures are not stored. `dailyRows(g, from, to)` in `src/server/modules/site/productivity.js` counts them from the approved measurement, the approved labour, the approved machine logs and the norm; `grouped(rows, by)` and `summed(rows)` add them up, `lowWorks(g)` names the works below the limit for three days. A later module (ERP-258, ERP-311) reads these and keeps no copy. `site_productivity` of the prompt is this read. The norm of a work is in `src/server/modules/est/norms.js` (`normBook(s, projectId).norm({ wbsCode, unit, day, chosen })`): the rate analysis that the estimate names for the WBS code and the unit, or the one that a person chose (`site_productivity_norms`). The hours of a machine log by work are in `site_productivity_machines`, written only by `putMachine`. Concrete by place is `concreteSupply` in `src/server/modules/rmc/siteSupply.js`.

Pages of the tenders (ERP-359), flag `ff.bd.p0802`:

| Path | Right |
| --- | --- |
| /bd/tender-dashboard, /bd/tenders, /bd/tender, /bd/tender-calendar | bd.tender.view |
| /bd/tender/new | bd.tender.create |
| /bd/bid-decisions, /bd/bid-decision | bd.bid_decision.view |

`src/server/modules/bd/tenderDesk.js` counts for them: `tenderDashboard`, `chipSql` and `registerExtras` of the register, `readinessOf` (what is missing before the bid), `tenderCalendar`, `decisionList`, `tenderOptions`. The cards of a tender stand once, in `src/client/modules/bd/TenderRecord.jsx`, and both record pages use them.

### Fixed assets (ERP-179)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/assets | ff.fin.p2338 | fin.asset.view by project; the tax blocks and the check against the books only for a person who sees every project |

The code is in `fin/assets/`: `masters.js` (the dated lives and rates, changed by `/fin/changes` with the kinds `ASSET_CLASS`, `TAX_BLOCK`, `TAX_OPENING`), `book.js` (`wearDue`, the wear by day and place), `tax.js` (`blockYear`, `taxYear`, for the computation and the deferred tax), `papers.js` (the papers and what their approval does), `months.js` (`confirmMonth`; `monthOpen` for the month close, ERP-185), `pages.js`. The prompt calls the older file `assets.js`.

Pages of ERP-360, flag `ff.bd.p0803`:

| Path | Right |
| --- | --- |
| /bd/credentials | bd.credential.view |
| /bd/emd, /bd/emd/record | bd.emd.view |
| /bd/submission | bd.submission.view |
| /bd/bid-results, /bd/award, /bd/awards | bd.award.view |
| /bd/competitors | bd.competitor.view |

`src/server/modules/bd/deposits.js` has the register of the EMD and the fees, the ageing of the refunds and `settleDeposit`; `maskNumber` and `heldSql` stand in `papers.js`. `credentials.js` has the library and `endingCredentials`, the one list of credentials that end (My day, later ERP-366). `results.js` reads the bids, the openings, the competitors and the awards. The words and paths are in `src/shared/tenderMoney.js`. Reads of a deposit are under `/bd/emd`, its writes under `/bd/deposits` as since ERP-356.

The permit to work (ERP-118): `hse/permitGate.js` answers for this moment (`permitGate`, `stopWithoutPermit` of the work desk, `stopPour` of the pour card, `heldWork`, `permitHold`, the log), `hse/permitDays.js` for the hours of a day (`dayCover`, `holdLabour`, `stopMeasure`, `stopLift`). No flag and no option is read there. `waCheck` of the prompts is `permitGate`, `activate` is not a step: an approved permit is active between its times (`permitNow`). `hse/permits.js` keeps the steps, `permitPage.js` one permit, `permitWork.js` the filled form, `permitBoard.js` the board, the list of who decides and the warning before the end. `PACK-32 stop-work warning` is `scheduledPermits`, each minute, into My work.

| Page | Flag | Right |
| --- | --- | --- |
| /hse/permits, /hse/permit-board, /hse/permit-approvals | ff.hse.p2104 | hse.permit.view |
| /hse/permit-request | ff.hse.p2104 | hse.permit.create |

Incidents and near misses (ERP-123): `incidents.js` writes (the report, who is told, the stop, the investigation, the cost, the back-charge, the closure), `incidentPage.js` reads (one incident, the list, the figures, the form of the phone), `incidentStops.js` says whether a place stands still after a lost-time injury (`stopAt`, asked by every permit and by the gate), `incidentRules.js` keeps the forms of the states and the man-hours before the ERP, and `kpi.js` is the only place that works out man-hours, LTIFR, TRIR, severity, near misses and safe man-hours (`manHours`, `safeHours`, `siteKpi`, `ratesOf`). Kinds, lists, roles that are told and paths: `src/shared/hseIncidents.js`. The name `kpi.js` of the prompts is this file.

Receivables (ERP-168): the prompt says `ar.js`, `/finance/receivables` and `fin.ar.*`. Here the page is `/finance/client-receivables` (`q`: `ageing`, `short`, `taxes`; flag `ff.fin.p2327`, right fin.ar.view, to enter a receipt fin.ar.create with bill.receipt.record), because `/finance/receivables` is the receipts of the project ledger with a right of its own. `fin/receivables.js` reads: `pipeline`, `ageing`, `shortList`, `clientTaxes`, `interestClaims(scopes)`; `fin/arReceipts.js` enters: `headsOf(g, billId)` is the certificate head by head to its net, `enterReceipt` saves one `bill_receipts` row through `recordReceipt` of Client billing. The voucher of a receipt is the event `bill.post.receipt_memo` (figures banked, tds, gst_tds, cess, kept_back, client).

## GST by registration (ERP-173)

| Page | Gate | Permission |
| --- | --- | --- |
| /finance/gst (tabs itc, rcm, ledgers and rules) | ff.fin.p2332 | fin.gst.view; to run reversals, prepare a challan and ask for a credit fin.gst.create; to confirm a month and record a challan as paid fin.gst.confirm |

`position(s, r, month)` in `fin/gst/working.js` gives the figures of a registration in a month, and `roll(s, r, month)` every month up to it. A confirmed month stands in `fin_gst_months` with its figures. `markInStatement(deps, actor, r, month, papers)` in `fin/gst/moves.js` says that papers are in a GSTR-2B (ERP-174). `registerOutputRates(type, read)` takes the output of a paper by rate (ERP-139, 175). Events for later steps: `fin.gst.in_statement`, `fin.gst.credit_claimed`, `fin.gst.month_confirmed`, `fin.gst.challan_paid`. `ruleOn(s, code, day)` in `fin/gst/rules.js` reads a dated rule.
