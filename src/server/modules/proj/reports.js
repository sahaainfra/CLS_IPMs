import { createHash } from "node:crypto";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { access } from "./provision.js";
import {
  paymentTerms,
  clientAction,
  activePack,
  list,
  flag,
  permitted,
} from "./commercial.js";
import { projectData, setupCheck } from "./setup.js";
import { report } from "./contracts.js";
import { register } from "./milestones.js";
import { money } from "./money.js";
import { schedule } from "./billing.js";
import { projectCatalog } from "./reportCatalog.js";
import {
  timeline,
  period,
  amountWords,
  types,
  ruleText,
  difference,
  share,
  absent,
} from "../../../client/modules/proj/contractTerms.js";
const unique = (xs) => [...new Set(xs)];
const total = (xs, key = "amount_paise") =>
  xs.reduce((n, x) => n + (x[key] ?? 0), 0);
const flat = (v) =>
  v == null
    ? "—"
    : Array.isArray(v)
      ? v.map(flat).join("; ")
      : typeof v === "object"
        ? Object.entries(v)
            .map(([k, x]) => k + " " + flat(x))
            .join(", ")
        : String(v);
import { cash as rupees } from "../../../shared/rupees.js";
const words = (n) =>
  amountWords(n)
    .replace(/\b\w/g, (s) => s.toUpperCase())
    .replace(/ Only$/, " only")
    .replace(
      /(Twenty|Thirty|Forty|Fifty|Sixty|Seventy|Eighty|Ninety) (One|Two|Three|Four|Five|Six|Seven|Eight|Nine)\b/g,
      "$1-$2",
    );
function contexts(deps, actor, scope) {
  const root = access(deps, actor, "project", scope);
  check(flag(root, "ff.proj.p1001"), 404, "Project reports disabled");
  return root.projects.map((project) => ({
    ...root,
    projectId: project.code,
    projects: [project],
  }));
}
function allowed(g, r) {
  return (
    r.rights.every((key) => permitted(g, key)) &&
    (r.key !== "guarantees-and-expiry" ||
      !list(g, "ctr_contracts").length ||
      (flag(g, "ff.ctr.p2102") && permitted(g, "ctr.bank_guarantee.view"))) &&
    (r.group !== "Team" || flag(g, "ff.proj.coordination")) &&
    (r.group !== "WBS and BOQ" || flag(g, "ff.proj.boq"))
  );
}
function versions(g) {
  const contracts = list(g, "proj_contract_versions").filter(
    (r) => r.vtype === "CONTRACT",
  );
  return list(g, "proj_records")
    .filter((r) => r.kind === "VERSION")
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      title: r.title,
      project: g.projectId,
      state: r.state,
      contract: contracts.some((c) => r.id === c.record_id),
    }))
    .sort((a, b) => Number(b.contract) - Number(a.contract));
}
function asOf(g) {
  return g.deps.config.demo && !g.deps.clock
    ? list(g, "proj_progress").at(-1)?.as_of || today(g.deps)
    : today(g.deps);
}
export function projectCatalogView(deps, actor, q) {
  const contextsAll = contexts(deps, actor, "all");
  const scope = q.projectId || "all",
    groups = contexts(deps, actor, scope);
  const data = groups.map((g) => ({ g, p: projectData(g) }));
  const tiles = { setup: 0, attention: 0 };
  if (groups.every((g) => permitted(g, "proj.baseline_pack.view")))
    tiles.terms = 0;
  if (groups.every((g) => permitted(g, "bill.advance.view"))) tiles.advance = 0;
  for (const { g, p } of data) {
    if (!p || p.approval !== "APPROVED" || setupCheck(p).blocking.length)
      tiles.setup++;
    if (!p) continue;
    tiles.attention += register(g, p, asOf(g)).rows.filter((m) =>
      ["Late", "At risk"].includes(m.status),
    ).length;
    if ("terms" in tiles) tiles.terms += paymentTerms(g, p).checks.length;
    if ("advance" in tiles)
      tiles.advance += total(
        list(g, "bill_advances")
          .filter((r) => r.direction === "received")
          .map((r) => ({ amount_paise: r.amount_paise - r.recovered_paise })),
      );
  }
  return {
    tiles,
    asOf: asOf(groups[0]),
    projects: contextsAll.map((g) => ({
      code: g.projectId,
      name: g.projects[0].name,
    })),
    reports: projectCatalog
      .filter((r) => groups.every((g) => allowed(g, r)))
      .map(({ title, key, group }) => ({ title, key, group })),
    formats: ["xlsx", "pdf"].filter((fmt) =>
      groups.every((g) =>
        permitted(
          g,
          fmt === "xlsx" ? "proj.project.export" : "proj.project.print",
        ),
      ),
    ),
    versions: groups.flatMap((g) =>
      permitted(g, "proj.version.view") && flag(g, "ff.proj.boq")
        ? versions(g)
        : [],
    ),
  };
}
function selectedVersion(g, version) {
  const docs = versions(g);
  return version
    ? docs.find((r) => r.id === version)
    : docs.find((r) => r.contract && r.state === "APPROVED") || docs[0];
}
function billOfQuantities(g, version) {
  const nodes = list(g, "proj_wbs"),
    v = selectedVersion(g, version);
  check(!version || v, 422, "Choose a BOQ in this project");
  if (!v) return [];
  const items = list(g, "proj_boq_items").filter((l) => l.record_id === v.id),
    standard = list(g, "proj_boq_lines").filter((l) => l.record_id === v.id);
  const splits = list(g, "proj_boq_allocations");
  // A work breakdown can supplement a native BOQ. Count a mapped line once.
  const linked = new Set(items.map((item) => item.line_id));
  const lines = [...items, ...standard.filter((line) => !linked.has(line.id))];
  return lines.map((l, i) => {
    const node = nodes.find((n) => n.id === l.wbs_id || n.code === l.wbs_code);
    const wbs = node?.code || l.wbs_code;
    const amountPaise = Math.round((l.quantity_milli * l.rate_paise) / 1000);
    const assigned = splits
      .filter((a) => a.line_id === (l.line_id || l.id))
      .map((a) => ({
        wbs: nodes.find((n) => n.id === a.wbs_id)?.code,
        sharePct: a.share_bp / 100,
        amountPaise: a.amount_paise,
      }));
    return {
      wbs,
      item: l.item_code || String(i + 1),
      description:
        l.title || l.item_title || node?.name?.replace(/^\d+[.\d]* /, ""),
      unit: l.unit,
      quantity: l.quantity_milli / 1000,
      ratePaise: l.rate_paise,
      amountPaise,
      assigned: assigned.length
        ? assigned
        : [{ wbs, sharePct: wbs ? 100 : 0, amountPaise }],
    };
  });
}
function boq(g, key, version) {
  const items = billOfQuantities(g, version);
  if (key === "boq-with-wbs-codes")
    return items.map(({ assigned, ...r }) => ({
      ...r,
      wbs:
        assigned
          .map((a) => a.wbs)
          .filter(Boolean)
          .join(", ") || r.wbs,
    }));
  const rows = items
    .flatMap((r) =>
      r.assigned.map((a) => ({
        ...a,
        item: r.item,
        description: r.description,
        status: a.wbs ? "Mapped" : "Unmapped",
      })),
    )
    .sort((a, b) => Number(!!a.wbs) - Number(!!b.wbs));
  if (key === "boq-to-wbs-mapping") return rows;
  if (key === "abstract-by-wbs-section") {
    const sections = rows.map(
      (r) => r.wbs?.split(".").slice(0, 2).join(".") || "Unmapped",
    );
    return unique(sections).map((section) => {
      const ls = rows.filter((_, i) => sections[i] === section);
      return {
        section,
        items: unique(ls.map((l) => l.item)).length,
        amountPaise: total(ls, "amountPaise"),
      };
    });
  }
  const info = list(g, "proj_wbs_details");
  return list(g, "proj_wbs").map((n) => {
    const d = info.find((l) => l.wbs_id === n.id),
      amountPaise = total(
        rows.filter((r) => r.wbs === n.code),
        "amountPaise",
      );
    return {
      wbs: n.code,
      name: n.name,
      level: n.code.split(".").length - 1,
      control: !!d?.control_account,
      weightPct: d?.weight_bp == null ? null : d.weight_bp / 100,
      amountPaise,
      sharePct:
        Math.round((10000 * amountPaise) / (total(rows, "amountPaise") || 1)) /
        100,
    };
  });
}
function makeRows(g, spec, p, range) {
  const { key, group } = spec,
    { from, to, version } = range,
    inPeriod = (day) => day >= from && day <= to;
  if (group === "WBS and BOQ") return boq(g, key, version);
  if (!p) return [];
  const c = p.contract,
    end = c.revisedCompletion || c.completion,
    now = range.asOf;
  if (group === "Contract" || group === "Team") {
    const summary = report(g, p),
      time = timeline(summary, now);
    const data = {
      client: c.client + " " + summary.clientName,
      number: c.contractNo,
      type: types[c.contractType]?.[0] || c.contractType,
      start: c.start,
      completion: end,
      valuePaise: c.valuePaise,
      withGstPaise:
        summary.withGST ?? c.valuePaise + share(c.valuePaise, c.gstPct),
      advancePct: c.mobAdvancePct,
      retentionPct: c.retentionPct,
    };
    if (key === "project-data-sheet")
      return [
        ["Project", p.basics.name],
        ["Client", data.client],
        ["Consultant", summary.consultantName],
        ["Contract", data.number + " · " + data.type],
        ["Contract value", rupees(c.valuePaise)],
        ["In words", words(c.valuePaise)],
        ["Start / completion", c.start + " – " + end],
        [
          "Advance / retention",
          data.advancePct + " % / " + data.retentionPct + " %",
        ],
        ["Defects period", c.dlpMonths + " months"],
        ["LD", c.ldSummary],
        ["Project manager", summary.manager],
        ["Director", summary.director],
      ].map(([field, value]) => ({ field, value }));
    if (key === "contract-summary") return [data];
    if (key === "key-dates")
      return [
        {
          start: c.start,
          completion: c.completion,
          revised: c.revisedCompletion,
          dlpEnd: p.defects
            .map((d) => d.ends_on)
            .filter(Boolean)
            .sort()
            .at(-1),
          gonePct: time.gone,
          donePct: p.done,
          daysLeft: time.left,
        },
      ];
    if (key === "contract-amendments-log")
      return summary.history
        .filter((h) => inPeriod(h.date))
        .flatMap((h) =>
          Object.keys(h.after).map((field) => ({
            number: h.number,
            field,
            oldValue: flat(h.before[field]),
            newValue: flat(h.after[field]),
            reason: h.reason,
            date: h.date,
            status: h.status,
            approvedBy: h.approvedBy,
          })),
        );
    if (key === "completion-time-and-extensions") {
      const eots = summary.history.filter(
        (h) => h.reason?.startsWith("EOT:") && inPeriod(h.date),
      );
      return (eots.length ? eots : [{}]).map((h) => {
        const e = summary.extensions.find((r) => r.amendment_id === h.id);
        return {
          loa: c.loaDate,
          startRule: ruleText(c),
          start: c.start,
          ...period(c.start, c.completion),
          completion: c.completion,
          reason: h.reason,
          askedDays: e?.asked_days,
          grantedDays: e?.granted_days,
          approval: h.approvedBy || h.status,
          revised: end,
          requested: e?.new_completion,
          daysLeft: time.left,
        };
      });
    }
    const staff = list(g, "proj_records")
      .filter(
        (r) =>
          ["TEAM", "STAKEHOLDER"].includes(r.kind) && r.state === "APPROVED",
      )
      .map((r) => {
        const a = JSON.parse(r.setup || "{}");
        return {
          name: r.title,
          role: r.category,
          organisation: a.organisation,
          email: a.contact?.includes("@") ? a.contact : null,
          phone: a.contact && !a.contact.includes("@") ? a.contact : null,
        };
      });
    return [
      { role: "Project manager", name: summary.manager },
      { role: "Director", name: summary.director },
      { role: "Client", name: data.client },
      { role: "Consultant", name: summary.consultantName },
      ...(summary.fundingName
        ? [{ role: "Funder", name: summary.fundingName }]
        : []),
      ...staff,
    ];
  }
  if (group === "Milestones") {
    const ms = register(g, p, now).rows.filter((r) =>
      inPeriod(r.actual || r.planned),
    );
    const rows = ms.filter((m) => !m.micro);
    if (key === "milestones-register") return rows;
    if (key === "payment-milestones")
      return rows
        .filter((m) => m.paymentLinked)
        .map((m) => ({
          ...m,
          stage: m.stage?.name,
          paysPct:
            m.paysPct ??
            (m.paysPaise == null && m.stage ? Number(m.stage.weight) : null),
          paysPaise:
            m.paysPaise ??
            (m.stage ? share(c.valuePaise, Number(m.stage.weight)) : null),
        }));
    if (key === "milestone-achievement")
      return ms.map((m) => ({
        ...m,
        photo: !!g.s.one(
          "SELECT 1 FROM core_record_files WHERE company_id=? AND entity_type='proj_milestones' AND entity_id=? AND deleted_at IS NULL",
          g.s.c,
          m.id,
        ),
      }));
    if (key === "withheld-and-released")
      return rows
        .filter((m) => m.contractual && m.lateDays > 0)
        .map((m) => ({
          ...m,
          ...(m.bills.length
            ? m.money
            : { withheldPaise: null, releasedPaise: null, heldPaise: null }),
        }));
    return rows
      .filter((m) => m.contractual && m.lateDays > 0 && m.ld)
      .map((m) => ({
        ...m,
        ratePct: m.ld.rate,
        unit: m.ld.unit,
        capPct: m.ld.cap,
        capPaise: m.ld.capPaise,
        exposurePaise: Math.min(
          m.ld.capPaise,
          m.ld.ratePaise *
            Math.ceil(m.lateDays / (m.ld.unit === "week" ? 7 : 1)),
        ),
      }));
  }
  if (group === "Contract terms") {
    const t = paymentTerms(g, p),
      clause = (name) => t.items.find((r) => r.title === name);
    if (key === "payment-terms-sheet")
      return t.items.map((i) => ({
        clause: i.title,
        value: flat(i.value),
        reference: i.ref,
        source: i.source,
      }));
    if (key === "commercial-baseline-summary") {
      const pack = activePack(g);
      if (!pack) return [];
      const approved = g.s.one(
        "SELECT created_by AS actor_id FROM wf_history WHERE company_id=? AND instance_id IN (SELECT id FROM wf_instances WHERE company_id=? AND doc_id=?) AND action='approve' ORDER BY created_at DESC LIMIT 1",
        g.s.c,
        g.s.c,
        pack.id,
      );
      return [
        {
          pack: pack.reference,
          boq: versions(g).find((v) => v.id === pack.source_id)?.reference,
          valuePaise: pack.amount_paise,
          clauses: t.items.map((r) => r.title).join(", "),
          status: pack.state,
          approvedBy: g.s.person(approved?.actor_id)?.name,
        },
      ];
    }
    if (key === "guarantees-and-expiry") {
      const bank = list(g, "ctr_contracts").length
        ? clientAction(g, "guarantees", {}, {}).rows
        : [];
      const names = unique([
        "Performance guarantee",
        "Advance guarantee",
        "Security deposit",
        ...bank.map((r) => r.number),
      ]);
      return names.map((name) => {
        const r = bank.find((r) => r.number === name),
          cl = clause(name),
          v = cl?.value,
          adv =
            name === "Advance guarantee"
              ? clause("Mobilisation advance")?.value?.Guarantee
              : null;
        const validTo = r?.valid_to || v?.Validity,
          daysEarly = validTo ? difference(validTo, end) : 0;
        const percent =
          v?.Percent ?? (adv ? Number(adv.match?.(/[0-9.]+/)?.[0]) : undefined);
        return {
          name,
          percent,
          amountPaise:
            r?.amount_paise ??
            cl?.amountPaise ??
            (adv && percent
              ? share(share(c.valuePaise, c.mobAdvancePct), percent)
              : null),
          form:
            v?.Form || v?.Method || adv || (v === absent ? absent : r?.bank),
          due: v?.Due,
          validTo,
          daysToExpiry: validTo ? difference(now, validTo) : null,
          warning:
            daysEarly > 0
              ? "Ends before completion (" + daysEarly + " days)"
              : null,
        };
      });
    }
    if (key === "dlp-register")
      return p.defects.map((d) => ({
        part: d.part,
        months: d.months,
        startsFrom: d.starts_from,
        handover: d.handover,
        end: d.ends_on,
        release: d.release_text,
        amountPaise:
          /retention/i.test(d.release_text) &&
          permitted(g, "bill.retention.view")
            ? money(g).retention.client
            : null,
      }));
    const points = clause("Points to raise")?.value;
    return Array.isArray(points)
      ? points
          .map((i) => ({
            point: i.item,
            status: i.Status,
            date: i.Date,
            answer: i.Answer,
          }))
          .sort(
            (a, b) =>
              Number(a.status === "Answered") - Number(b.status === "Answered"),
          )
      : [];
  }
  if (group === "Billing basis") {
    const data = schedule(g, p);
    if (key === "billing-basis-by-part")
      return data.parts.map((part) => ({
        ...part,
        part: part.name,
        sharePct: Math.round((part.valuePaise * 10000) / c.valuePaise) / 100,
      }));
    return data.parts.flatMap((part) =>
      part.stages
        .filter((s) => key === "stage-wise-payment-schedule" || s.leaf)
        .map((s) => ({
          ...s,
          part: part.name,
          wbs: s.wbs.join(", "),
          weightPct: s.weight,
          status: s.achievedOn ? "Achieved" : s.leaf ? "Pending" : "Group",
          claimedPaise: data.hasBills ? s.claimedPaise : null,
          nextBill: s.claimablePaise > 0,
        })),
    );
  }
  const bills = list(g, "bill_client_bills"),
    deductions = list(g, "bill_deductions"),
    receipts = list(g, "fin_receipts").filter((r) => inPeriod(r.posted_on));
  if (key === "advances-and-recovery")
    return money(g, { from, to }, "advances")
      .rows.filter((r) => inPeriod(r.received_on))
      .map((r) => ({
        reference: r.reference,
        date: r.received_on,
        direction: r.direction,
        paidPaise: r.amount_paise,
        recoveredPaise: r.recovered_paise,
        remainingPaise: r.amount_paise - r.recovered_paise,
      }));
  if (key === "retention-and-defects-period")
    return money(g, { from, to }, "retention")
      .rows.filter((d) =>
        inPeriod(bills.find((b) => b.id === d.bill_id)?.posted_on),
      )
      .map((d) => ({
        bill: bills.find((b) => b.id === d.bill_id)?.reference,
        party: d.party_type,
        amountPaise: d.amount_paise,
        release: c.retentionRelease,
        date: p.defects.find((d) => d.ends_on)?.ends_on,
      }));
  if (key === "payments-received")
    return receipts.map((r) => {
      const b = bills.find((x) => x.id === r.bill_id);
      return {
        bill: b?.reference || r.reference,
        amountPaise: b?.amount_paise,
        deductionsPaise: total(deductions.filter((x) => x.bill_id === b?.id)),
        receivedPaise: r.amount_paise,
        date: r.posted_on,
      };
    });
  const paid = list(g, "fin_payments").filter((r) => inPeriod(r.posted_on)),
    invoices = bills.filter((r) => inPeriod(r.posted_on));
  return unique(
    [...invoices, ...receipts, ...paid].map((r) => r.posted_on.slice(0, 7)),
  )
    .sort()
    .map((month) => {
      const here = (rs) => rs.filter((r) => r.posted_on.startsWith(month)),
        out = here(paid),
        paidPaise = total(out),
        receivedPaise = total(here(receipts));
      return {
        month,
        billedPaise: total(here(invoices)),
        receivedPaise,
        heads: unique(out.map((r) => r.account_head))
          .map(
            (h) =>
              h + " " + rupees(total(out.filter((r) => r.account_head === h))),
          )
          .join(", "),
        paidPaise,
        netPaise: receivedPaise - paidPaise,
      };
    });
}
export function projectReport(deps, actor, key, q = {}, format) {
  const groups = contexts(deps, actor, q.projectId || "all");
  const spec = projectCatalog.find((r) => r.key === key);
  check(spec, 404, "Unknown project report");
  const { from = "1900-01-01", to = "9999-12-31", version } = q;
  check(
    date(from) &&
      date(to) &&
      from <= to &&
      (!version ||
        (valid(version) &&
          groups.length === 1 &&
          spec.group === "WBS and BOQ")),
    422,
    "Check filters",
  );
  const rows = [],
    micro = [],
    approvals = [];
  let approved = true;
  for (const g of groups) {
    check(
      allowed(g, spec) &&
        (!format ||
          permitted(
            g,
            format === "xlsx" ? "proj.project.export" : "proj.project.print",
          )),
      403,
      "Report access denied",
    );
    const p = projectData(g);
    const records = makeRows(g, spec, p, { from, to, version, asOf: asOf(g) });
    for (const record of records) {
      const row = { project: g.projectId, ...record };
      const data = Object.fromEntries(
        spec.columns.map(({ key: k }) => [k, row[k] ?? null]),
      );
      if (key === "stage-wise-payment-schedule") data.leaf = row.leaf;
      if (key === "milestone-achievement" && row.micro) micro.push(data);
      else rows.push(data);
    }
    const pack = key === "commercial-baseline-summary" ? activePack(g) : null;
    const boqVersion =
      spec.group === "WBS and BOQ" ? selectedVersion(g, version) : null;
    if (boqVersion && boqVersion.state !== "APPROVED") approved = false;
    const activation = list(g, "proj_amendments").find(
      (r) => r.kind === "ACTIVATE" && r.status === "APPROVED",
    );
    let instance;
    if (pack) instance = { docType: "PROJ_PACK", docId: pack.id };
    else if (boqVersion && key === "boq-with-wbs-codes")
      instance = { docType: "PROJ_VERSION", docId: boqVersion.id };
    else if (
      [
        "project-data-sheet",
        "contract-summary",
        "key-dates",
        "payment-terms-sheet",
      ].includes(key) &&
      activation
    )
      instance = { docType: "PROJ_ACTIVATION", docId: activation.id };
    if (
      instance &&
      g.s.one(
        "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='APPROVED' AND deleted_at IS NULL",
        g.s.c,
        instance.docType,
        instance.docId,
      )
    )
      approvals.push(instance);
    if (
      p?.approval !== "APPROVED" ||
      (key === "commercial-baseline-summary" && pack?.state !== "APPROVED")
    )
      approved = false;
  }
  const single = groups.length === 1 && approved ? approvals[0] : undefined;
  const counts =
    key === "stage-wise-payment-schedule" ? rows.filter((r) => r.leaf) : rows;
  const totals = { count: rows.length };
  for (const c of spec.columns.filter(
    (c) => c.type === "money" && c.key !== "ratePaise",
  )) {
    const present = counts.filter((r) => r[c.key] != null);
    totals[c.key] = present.length ? total(present, c.key) : null;
  }
  // Achievement values are cumulative observations, not independent payments.
  if (key === "milestone-achievement") {
    delete totals.plannedPaise;
    delete totals.actualPaise;
    totals.kept = micro.filter((m) => m.actual && m.actual <= m.planned).length;
    totals.missed = micro.filter((m) =>
      m.actual ? m.actual > m.planned : m.status === "Late",
    ).length;
  }
  const result = {
    key,
    title: spec.title,
    chain: spec.chain,
    columns: spec.columns,
    rows,
    micro,
    totals,
    approved,
    single,
    projectId: q.projectId || "all",
    from,
    to,
    version,
    asOf: asOf(groups[0]),
  };
  // The comparison register has one project per column in both file formats.
  if (key === "contract-summary" && rows.length > 1) {
    result.columns = [
      { key: "field", label: "Contract", type: "text" },
      ...rows.map(({ project }, i) => ({
        key: "value" + i,
        label: project,
        type: "text",
      })),
    ];
    result.rows = spec.columns.slice(1).map(({ key, label, type }) => ({
      field: label,
      ...Object.fromEntries(
        rows.map((row, i) => [
          "value" + i,
          row[key] != null && type === "money" ? rupees(row[key]) : row[key],
        ]),
      ),
    }));
    totals.count = result.rows.length;
  }
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export const reportRoutes = [
  ["get", "/proj/reports", "reportCatalog"],
  ["get", "/proj/reports/:key", "projectReport"],
  ["get", "/proj/baseline-packs/:id/print", "packPrint"],
];
export function readReport(deps, req, key) {
  const { actor, query, params } = req;
  if (key === "reportCatalog") return projectCatalogView(deps, actor, query);
  if (key === "packPrint") {
    const g = contexts(deps, actor, query.projectId || "all").find(
      (ctx) => activePack(ctx)?.id === params.id,
    );
    check(
      g &&
        permitted(g, "proj.project.print") &&
        permitted(g, "proj.baseline_pack.view"),
      403,
      "Pack print denied",
    );
    return projectReport(
      deps,
      actor,
      "commercial-baseline-summary",
      { projectId: g.projectId },
      "pdf",
    );
  }
  return projectReport(deps, actor, params.key, query);
}
