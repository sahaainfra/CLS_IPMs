import {seedBook} from "./jms.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";

// Optional historical document fixture for 18 December. The opening-only
// scenario is retained for the tests of the earlier register and import.
export function seedDashboard({ db, config }) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const base = store({ db, config }, { companyId: "CLS" });
    const before = base.one("select total_changes() n").n;
    const date = (n) => "2026-12-" + n;
    function writer(login, n) {
      const actor = base.person("CLS:" + login);
      if (!actor) throw Error("Seed demo users first");
      return store(
        { db, config, clock: () => Date.parse(date(n) + "T00:00:00+05:30") },
        actor,
      );
    }
    function add(s, table, row) {
      const old = base.one(
        "SELECT * FROM " + table + " WHERE company_id=? AND reference=?",
        base.c,
        row.reference,
      );
      if (old) {
        if (
          old.work_order_id !== row.work_order_id ||
          old.project_id !== row.project_id ||
          old.deleted_at
        )
          throw Error("Conflicting demo document " + row.reference);
        return { id: old.id, fresh: false };
      }
      return { id: s.save(table, row), fresh: true };
    }
    for (const lake of [true, false]) {
      const ref = lake ? "WOP-0001" : "WOP-0002";
      const order = base.one(
        "SELECT * FROM ctr_work_orders WHERE company_id=? AND reference=? AND deleted_at IS NULL",
        base.c,
        ref,
      );
      if (!order) throw Error("Seed opening orders first");
      const project_id = order.project_id,
        common = { project_id, work_order_id: order.id };
      const items = base.all(
        "SELECT * FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY position",
        base.c,
        order.id,
      );
      function measurement(reference, quantities, n, waiting = false) {
        const s = writer(lake ? "kiran.j" : "gopal.k", n);
        const lines = quantities.map((quantity_milli, i) => {
          const item = items[i];
          return {
            project_id,
            work_order_item_id: item.id,
            quantity_milli,
            amount_paise: Math.round((item.rate_paise * quantity_milli) / 1000),
          };
        });
        const gross = lines.reduce((v, l) => v + l.amount_paise, 0);
        const book_no = lake ? "MB-LVR-07" : "MB-NH44-03";
        const m = add(s, "ctr_measurements", {
          ...common,
          reference,
          book_no,
          book_page: lake ? 41 : waiting ? 15 : 12,
          measured_to: date(n),
          state: waiting ? "TO_SIGN" : "APPROVED",
          checked_on: waiting ? null : date(lake ? 18 : 13),
          amount_paise: gross,
        });
        if (m.fresh)
          lines.forEach((line, position) =>
            s.save("ctr_measurement_lines", {
              ...line,
              position,
              measurement_id: m.id,
            }),
          );
        seedBook(db,config,s,m.id,items,lake,waiting);
        const row=s.find("ctr_measurements",m.id);
        if(!waiting&&!row.review_json){
          const measured=lake?199500:22750;
          const review={qs:lake?"Pavan R":"Mounika S",pm:lake?"Ramesh P":"Venkat S",day:row.checked_on,testDay:row.checked_on,approvedOn:row.checked_on,approvedBy:lake?"Ramesh P":"Venkat S",tests:[{description:lake?"Slab 13 RCC":"P7-3",measured,test:lake?199300:measured,diffBp:lake?10:0,unit:lake?"m³":"m",outside:false}]};
          s.save("ctr_measurements",{review_json:JSON.stringify(review)},row);
        }
        return { lines, gross, id: m.id };
      }
      const m = lake
        ? measurement("JMS-0001", [25400, 398500], 17)
        : measurement("JMS-0002", [182000, 22000, 214000], 12);
      if (!lake) measurement("JMS-0003", [96000, 31000], 18, true);
      const s = writer(lake ? "pavan.r" : "mounika.s", lake ? 18 : 15);
      const adjustments = lake
        ? {
            GST: 5847300,
            RETENTION: 1624250,
            ADVANCE: 3248500,
            MATERIAL: 4698551,
            DEBIT: 450000,
            TDS: 649700,
            CESS: 324850,
          }
        : {
            GST: 21243600,
            RETENTION: 5901000,
            ADVANCE: 11802000,
            DEBIT: 3600000,
            TDS: 2360400,
            CESS: 1180200,
          };
      const net = Object.entries(adjustments).reduce(
        (v, [key, amount]) => v + (key === "GST" ? amount : -amount),
        m.gross,
      );
      const bill = add(s, "ctr_bills", {
        ...common,
        reference: lake ? "SRA-0001" : "SRA-0002",
        running_no: lake ? 18 : 12,
        billed_on: date(lake ? 18 : 15),
        invoice_no: lake ? "BC/RA-18/26-27" : "KP/112/2026-27",
        gross_paise: m.gross,
        net_paise: net,
        state: lake ? "SUBMITTED" : "APPROVED",
        approved_on: lake ? null : date(17),
        due_on: lake ? null : "2027-01-16",
      });
      if (bill.fresh) {
        m.lines.forEach((line, i) =>
          s.save("ctr_bill_lines", {
            ...line,
            measurement_id: m.id,
            bill_id: bill.id,
            rate_paise: items[i].rate_paise,
          }),
        );
        Object.entries(adjustments).forEach(([code, amount_paise], position) =>
          s.save("ctr_bill_adjustments", {
            project_id,
            bill_id: bill.id,
            position,
            code,
            name: code,
            amount_paise,
            kind: code === "GST" ? "ADD" : "DEDUCT",
          }),
        );
      }
      add(
        writer(lake ? "kiran.j" : "srinu.m", lake ? 15 : 11),
        "ctr_debit_notes",
        {
          ...common,
          reference: lake ? "SDN-0002" : "SDN-0001",
          kind: lake ? "LABOUR" : "PLANT",
          day: date(lake ? 15 : 11),
          words: lake ? "Slab 12 debris removal" : "Crane for cage lowering",
          amount_paise: adjustments.DEBIT,
          state: "APPROVED",
          answer: "ACKNOWLEDGED",
          approved_on: date(lake ? 16 : 12),
          bill_id: bill.id,
        },
      );
      if (lake) {
        add(writer("kiran.j", 17), "ctr_debit_notes", {
          ...common,
          reference: "SDN-0003",
          kind: "REPAIR",
          day: date(17),
          words: "Beam B14 repair",
          amount_paise: 1860000,
          state: "SENT",
          answer: "DISPUTED",
          answer_words: "Concrete came stiff from your plant",
        });
        add(s, "ctr_material_accounts", {
          ...common,
          reference: "SMR-0001",
          period_from: "2026-12-01",
          period_to: date(17),
          recovery_paise: adjustments.MATERIAL,
          state: "APPROVED",
          bill_id: bill.id,
        });
      }
    }
    return base.one("select total_changes() n").n - before;
  });
}
