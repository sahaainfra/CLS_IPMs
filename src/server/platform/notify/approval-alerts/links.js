// What an approval is about, in one line, and which records stand before and after
// it. The chain of the money (modules/fin/docLinks.js) gives most of it; here are
// the records that carry no money, and the papers that stand for several others.
/**
 * A record is named by the kind of its approval (`docType`) or by its kind in the
 * chain of the money (`type`), with its id. `roots` are followed through the chain.
 * `extra` are rows that have no approval of their own.
 * @typedef {{docType?:string,type?:string,id:string}} Ref
 * @typedef {{roots?:Ref[],before?:Ref[],after?:Ref[],wbs?:string[],
 *  extra?:{key:string,label:string,right:string,money?:string,no:string,day?:string|null,amountPaise?:number|null,last?:boolean}[]}} Links */
/** @type {Map<string,{about?:(s:any,id:string)=>any,links?:(s:any,id:string)=>Links}>} */
const papers = new Map();
/** A module says what its paper is about and what it is linked to. */
export const describeApproval = (docTypes, spec) => {
  for (const type of [docTypes].flat())
    papers.set(type, { ...papers.get(type), ...spec });
};
/** Plain text, or a sentence of the word list with its values. */
export const aboutPaper = (s, docType, id) =>
  papers.get(docType)?.about?.(s, id) ?? null;
/** @returns {Links} */
export const linksOf = (s, docType, id) =>
  papers.get(docType)?.links?.(s, id) ?? {};
const ids = (rows) => rows.map((r) => r.id).filter(Boolean);
const count = (n) => ({ n, count: n });
const refs = (docType, rows) => ids(rows).map((id) => ({ docType, id }));
const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: milli % 1000 ? 3 : 0,
    maximumFractionDigits: 3,
  });
// ---------- buying
const orderLines = (s, id) =>
  s.all(
    "SELECT * FROM proc_order_lines WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY position,id",
    s.c,
    id,
  );
describeApproval(["PROC_ORDER", "PROC_RELEASE", "PROC_OPENING"], {
  about(s, id) {
    const [first, ...more] = orderLines(s, id);
    if (!first) return null;
    const plain = `${first.description} ${quantity(first.quantity_milli)} ${first.unit}`;
    return more.length
      ? { text: "{first} and {n} more", values: { first: plain, n: more.length } }
      : { plain };
  },
  links(s, id) {
    const lines = orderLines(s, id),
      order = s.find("proc_orders", id),
      used = JSON.stringify(lines.map((l) => l.indent_line_id).filter(Boolean)),
      budget = s.all(
        "SELECT * FROM bud_lines WHERE company_id=? AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY wbs_code,id",
        s.c,
        JSON.stringify(lines.map((l) => l.budget_line_id).filter(Boolean)),
      );
    return {
      roots: [{ type: "PROC_ORDER", id }],
      before: [
        ...refs(
          "PROC_INDENT",
          s.all(
            "SELECT DISTINCT indent_id id FROM proc_indent_lines WHERE company_id=? AND id IN (SELECT value FROM json_each(?))",
            s.c,
            used,
          ),
        ),
        ...refs("PROC_COMPARISON", [{ id: order?.comparison_id }]),
      ],
      wbs: [...new Set(lines.map((l) => l.wbs_code).filter(Boolean))],
      extra: budget.map((b) => ({
        key: "BUDGET" + b.id,
        label: "Budget line",
        right: "bud.budget.view",
        money: "bud.ledger.view",
        no: [b.wbs_code, b.cost_code].filter(Boolean).join(" · "),
        amountPaise: b.amount_paise,
      })),
    };
  },
});
describeApproval("PROC_COMPARISON", {
  links: (s, id) => ({
    before: refs(
      "PROC_INDENT",
      s.all(
        `SELECT DISTINCT i.indent_id id FROM proc_comparisons c JOIN proc_rfq_lines r ON r.rfq_id=c.rfq_id AND r.deleted_at IS NULL
         JOIN proc_indent_lines i ON i.id=r.indent_line_id WHERE c.company_id=? AND c.id=?`,
        s.c,
        id,
      ),
    ),
    roots: s
      .all(
        "SELECT id FROM proc_orders WHERE company_id=? AND comparison_id=? AND deleted_at IS NULL",
        s.c,
        id,
      )
      .map((r) => ({ type: "PROC_ORDER", id: r.id })),
  }),
});
describeApproval("PROC_INDENT", {
  links(s, id) {
    const orders = s.all(
      `SELECT DISTINCT o.id,o.comparison_id FROM proc_indent_lines i JOIN proc_order_lines l ON l.indent_line_id=i.id AND l.deleted_at IS NULL
       JOIN proc_orders o ON o.id=l.order_id AND o.deleted_at IS NULL WHERE i.company_id=? AND i.indent_id=?`,
      s.c,
      id,
    );
    return {
      after: refs("PROC_COMPARISON", [
        ...new Set(orders.map((o) => o.comparison_id)),
      ].map((x) => ({ id: x }))),
      roots: orders.map((o) => ({ type: "PROC_ORDER", id: o.id })),
    };
  },
});
// ---------- a payment run stands for its lines
const runLines = (s, id) =>
  s.all(
    "SELECT * FROM fin_pay_lines WHERE company_id=? AND run_id=? AND state<>'DROPPED' AND deleted_at IS NULL ORDER BY position,id",
    s.c,
    id,
  );
describeApproval("FIN_PAYMENT", {
  about: (s, id) => ({
    text: "{n} bills",
    values: count(runLines(s, id).length),
  }),
  links(s, id) {
    const lines = runLines(s, id);
    return {
      roots: lines.map((l) =>
        ["PAID", "RETURNED"].includes(l.state)
          ? { type: "FIN_PAYMENT_LINE", id: l.id }
          : {
              type: l.source === "PO_ADVANCE" ? "PROC_ORDER" : l.source,
              id: l.source_id,
            },
      ),
      extra: lines
        .filter((l) => l.cleared_on)
        .map((l) => ({
          key: "BANK" + l.id,
          label: "Bank",
          right: "fin.payrun.view",
          no: l.bank_reference ?? l.cheque_no ?? l.number,
          day: l.cleared_on,
          amountPaise: l.paid_paise,
          last: true,
        })),
    };
  },
});
// ---------- a pour and what allows it
const requestsOfPour = `SELECT DISTINCT r.id FROM qa_pour_card_points p JOIN qa_inspection_requests r ON r.point_id=p.point_id AND r.company_id=p.company_id AND r.deleted_at IS NULL
   WHERE p.company_id=? AND p.deleted_at IS NULL AND `;
describeApproval("QA_POUR_CARD", {
  about(s, id) {
    const c = s.find("qa_pour_cards", id);
    return c && { plain: c.title };
  },
  links(s, id) {
    const c = s.find("qa_pour_cards", id);
    return {
      before: [
        ...refs(
          "QA_INSPECTION_REQUEST",
          s.all(requestsOfPour + "p.pour_card_id=?", s.c, id),
        ),
        ...JSON.parse(c?.drawing_refs_json ?? "[]").map((d) => ({
          docType: "ENGG_DRAWING_IFC",
          id: d.revisionId,
        })),
      ],
      after: refs(
        "QA_CUBE_TEST",
        s.all(
          "SELECT t.id FROM qa_cube_samples x JOIN qa_cube_tests t ON t.sample_id=x.id AND t.deleted_at IS NULL WHERE x.company_id=? AND x.pour_card_id=? AND x.deleted_at IS NULL ORDER BY x.reference,t.age_days",
          s.c,
          id,
        ),
      ),
      wbs: c?.wbs_code ? [c.wbs_code] : [],
    };
  },
});
describeApproval("QA_INSPECTION_REQUEST", {
  about(s, id) {
    const r = s.find("qa_inspection_requests", id);
    return r && { plain: r.title };
  },
  links: (s, id) => ({
    after: refs(
      "QA_POUR_CARD",
      s.all(
        `SELECT DISTINCT p.pour_card_id id FROM qa_inspection_requests r JOIN qa_pour_card_points p ON p.point_id=r.point_id AND p.company_id=r.company_id AND p.deleted_at IS NULL
         WHERE r.company_id=? AND r.id=?`,
        s.c,
        id,
      ),
    ),
  }),
});
describeApproval("QA_CUBE_TEST", {
  links: (s, id) => ({
    before: refs(
      "QA_POUR_CARD",
      s.all(
        "SELECT x.pour_card_id id FROM qa_cube_tests t JOIN qa_cube_samples x ON x.id=t.sample_id WHERE t.company_id=? AND t.id=?",
        s.c,
        id,
      ),
    ),
  }),
});
describeApproval("ENGG_DRAWING_IFC", {
  about(s, id) {
    const d = s.one(
      "SELECT d.title FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND r.id=?",
      s.c,
      id,
    );
    return d && { plain: d.title };
  },
  links: (s, id) => ({
    after: refs(
      "QA_POUR_CARD",
      s.all(
        "SELECT DISTINCT p.id FROM qa_pour_cards p,json_each(p.drawing_refs_json) j WHERE p.company_id=? AND p.deleted_at IS NULL AND json_extract(j.value,'$.revisionId')=? ORDER BY p.reference",
        s.c,
        id,
      ),
    ),
  }),
});
