// The site work of the two projects up to 18 Dec 2026: the work desk with its
// history and three hindrances. All of it is invented, and all of it goes through
// the services. The daily labour and the daily measurement of 17 Dec are the
// scenario in siteDay.js, because their cost would change the budget pages.
import { readFileSync } from "node:fs";
import { files } from "../../src/server/modules/core/files/service.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/index.js";
import { repository } from "../../src/server/modules/core/numbering/repository.js";
import { withEngg } from "../../src/server/modules/engg/index.js";
import {
  closeHindrance,
  raiseHindrance,
} from "../../src/server/modules/site/hindrances.js";
import { withSite } from "../../src/server/modules/site/index.js";
import { series } from "../../src/server/modules/site/service.js";
import {
  actOnItem,
  createItem,
} from "../../src/server/modules/site/workItems.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { hindranceType } from "../../src/shared/site.js";
const lake = "LVR-A",
  bridge = "NH44-B";
// What every seed of Site work uses: a clock, the people, the approvals and the
// next number of a series. "2026-12-08 10:15" is the time at the site.
// Quality uses the same desk with its own papers (extend) and series (own).
export function siteDesk(db, config, extend = (x) => x, own = series) {
  let now = 0;
  const deps = extend(withSite(withEngg({ db, config, clock: () => now }))),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    who = (login) => s.person("CLS:" + login),
    one = (sql, ...args) => s.one(sql, s.c, ...args)?.id;
  return {
    deps,
    s,
    who,
    at: (time) => (now = Date.parse(time.replace(" ", "T") + ":00+05:30")),
    number(prefix, next_no) {
      ensureSeries(db, {
        companyId: s.c,
        series: prefix,
        next_no,
        createPermission: own[prefix],
      });
      const repo = repository(
          db,
          who("sridhar.v"),
          new Date(now).toISOString(),
        ),
        row = repo.series(prefix),
        counter = repo.counter(row.id, "", "");
      if (counter) repo.advanceCounter(counter, {}, next_no);
      if (row.next_no !== next_no) repo.advanceSeries(row, next_no);
    },
    approve(login, docType, docId) {
      const flow = workflow(deps),
        user = who(login),
        { taskId } = flow.protocol(user, { docType, docId });
      flow.transition(
        user,
        taskId,
        "act",
        { action: "approve" },
        `demo-${docType}-${docId}-${login}`,
      );
    },
    activity: (code) =>
      one(
        "SELECT a.id FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.company_id=? AND a.code=? AND d.state='APPROVED' AND a.deleted_at IS NULL AND d.deleted_at IS NULL",
        code,
      ),
    orderItem: (reference, position) =>
      one(
        "SELECT i.id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE i.company_id=? AND o.reference=? AND i.position=? AND i.deleted_at IS NULL",
        reference,
        position,
      ),
    revision: (number, revision) =>
      one(
        "SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE r.company_id=? AND d.drawing_no=? AND r.revision=?",
        number,
        revision,
      ),
    photo: (login, projectId, name, takenAt) =>
      files(deps).generatedSitePhoto(
        who(login),
        {
          projectId,
          name: name + ".png",
          purpose: "PROGRESS",
          takenAt: new Date(
            Date.parse(takenAt.replace(" ", "T") + ":00+05:30"),
          ).toISOString(),
          lat: projectId === lake ? 17400000 : 15830000,
          lng: projectId === lake ? 78480000 : 78050000,
        },
        readFileSync(new URL("./service-after.png", import.meta.url)),
        "demo-" + name,
      ).id,
  };
}
export function seedSiteRows(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const d = siteDesk(db, config),
    { s, deps, who, at } = d,
    changes = () => s.one("SELECT total_changes() n").n;
  if (s.one("SELECT 1 FROM site_work_items WHERE company_id=?", s.c)) return 0;
  const before = changes();
  return atomic(db, () => {
    // ---------- hindrances ----------
    const raise = (login, body) =>
      raiseHindrance(
        deps,
        { actor: who(login), body },
        "demo-hindrance-" + body.title,
      );
    at("2026-08-12 11:00");
    d.number("HND", 6);
    const flood = raise("gopal.k", {
      projectId: bridge,
      title: "Monsoon flooding of the river",
      cause: "WEATHER",
      from: "2026-08-12T08:00:00+05:30",
      wbsCode: bridge + ".04.001",
      location: "River bed, piers P5 to P10",
    });
    at("2026-08-12 17:30");
    d.approve("srikanth.m", hindranceType, flood);
    at("2026-10-02 18:30");
    closeHindrance(deps, {
      actor: who("srikanth.m"),
      params: { id: flood },
      body: {
        version: s.find("site_hindrances", flood).version,
        to: "2026-10-02T18:00:00+05:30",
      },
    });
    // The programme has the same stop as its delay DL/00009.
    const delay = s.one(
      "SELECT id FROM plan_documents WHERE company_id=? AND reference='DL/00009' AND deleted_at IS NULL",
      s.c,
    );
    if (delay)
      store(deps, who("srikanth.m")).save(
        "site_hindrances",
        { delay_id: delay.id },
        s.find("site_hindrances", flood),
      );
    at("2026-12-10 10:20");
    d.number("HND", 8);
    const lobby = raise("kiran.j", {
      projectId: lake,
      title: "Lobby flooring held for the client's approval of the finish",
      detail:
        "The client has drawing LVR-ARC-TB-401 Rev A since 8 Dec. The gang moved to other work.",
      cause: "CLIENT",
      from: "2026-12-10T08:00:00+05:30",
      wbsCode: lake + ".05",
      location: "Tower B lobby",
      idleNote: "None: the gang moved to other work",
    });
    at("2026-12-10 16:00");
    d.approve("ramya.d", hindranceType, lobby);
    // A cause of the client also needs the Project Manager.
    at("2026-12-10 17:30");
    d.approve("ramesh.p", hindranceType, lobby);
    at("2026-12-15 09:15");
    d.number("HND", 7);
    const rig = raise("gopal.k", {
      projectId: bridge,
      title: "Rig hydraulic failure, boring at P8 stopped",
      cause: "SUBCONTRACTOR",
      workOrderId: s.one(
        "SELECT id FROM ctr_work_orders WHERE company_id=? AND reference='WOP-0002'",
        s.c,
      ).id,
      from: "2026-12-15T08:00:00+05:30",
      wbsCode: bridge + ".03.002",
      activityId: d.activity(bridge + ".03.002-PILE-P8"),
      location: "Pier P8",
    });
    at("2026-12-15 12:00");
    d.approve("srikanth.m", hindranceType, rig);
    at("2026-12-16 18:20");
    closeHindrance(deps, {
      actor: who("gopal.k"),
      params: { id: rig },
      body: {
        version: s.find("site_hindrances", rig).version,
        to: "2026-12-16T18:00:00+05:30",
      },
    });
    d.number("HND", 9);

    // ---------- the work desk ----------
    const item = (login, number, body) => {
      d.number("WI", number);
      const id = createItem(
        deps,
        { actor: who(login), body },
        "demo-item-" + number,
      );
      return (person, action, more = {}) =>
        actOnItem(deps, {
          actor: who(person),
          params: { id },
          body: {
            ...more,
            action,
            version: s.find("site_work_items", id).version,
          },
        });
    };
    const ramya = "CLS:ramya.d",
      kiran = "CLS:kiran.j",
      raju = "CLS:raju.b",
      srikanth = "CLS:srikanth.m",
      gopal = "CLS:gopal.k",
      mahender = "CLS:mahender.g";
    at("2026-12-15 08:30");
    const slab = item("ramya.d", 101, {
      projectId: lake,
      kind: "PLAN",
      title: "Slab 14 Tower B: TMT fixing, grid A to F",
      ownerId: kiran,
      holderId: raju,
      supervisorId: raju,
      reviewerId: ramya,
      foreman: "Srinivas B",
      activityId: d.activity(lake + ".04.002-TB-S14"),
      workOrderItemId: d.orderItem("WOP-0001", 0),
      location: "Tower B, slab 14",
      drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-112", "C") }],
      plannedMilli: 2540,
      unit: "MT",
      crew: 26,
      crewNeeded: 34,
      dueOn: "2026-12-18",
      evidence: "PHOTO",
    });
    const columns = item("ramya.d", 102, {
      projectId: lake,
      kind: "PLAN",
      title: "Columns C1 to C24, level 12 Tower B: shuttering",
      ownerId: kiran,
      holderId: raju,
      supervisorId: raju,
      reviewerId: ramya,
      foreman: "Yellaiah K",
      wbsCode: lake + ".03.004",
      location: "Tower B, columns level 12",
      drawingRefs: [{ revisionId: d.revision("LVR-STR-TB-208", "B") }],
      plannedMilli: 120000,
      unit: "m²",
      crew: 8,
      crewNeeded: 8,
      dueOn: "2026-12-18",
      evidence: "PHOTO",
    });
    const cap = item("srikanth.m", 201, {
      projectId: bridge,
      kind: "PLAN",
      title: "Pile cap P8: TMT fixing",
      detail: "18.640 MT in all.",
      ownerId: gopal,
      holderId: mahender,
      supervisorId: mahender,
      reviewerId: srikanth,
      foreman: "Narsimha R",
      activityId: d.activity(bridge + ".03.002-P8"),
      location: "Pier P8",
      drawingRefs: [{ revisionId: d.revision("NH44-STR-PC-08", "1") }],
      plannedMilli: 3200,
      unit: "MT",
      crew: 14,
      crewNeeded: 16,
      dueOn: "2026-12-18",
      evidence: "PHOTO",
    });
    at("2026-12-15 09:00");
    slab("raju.b", "start");
    columns("raju.b", "start");
    cap("mahender.g", "start");
    at("2026-12-16 09:30");
    item("ramya.d", 99, {
      projectId: lake,
      kind: "FOLLOW_UP",
      title: "Follow up LVR-STR-TB-305 Rev C with design (lift core walls)",
      ownerId: "CLS:anitha.r",
      location: "Tower B, lift core walls",
      dueOn: "2026-12-17",
    });
    const signature = item("srikanth.m", 202, {
      projectId: bridge,
      kind: "TASK",
      title: "JMS-0003, piles of P8: signature of Ramakrishna P",
      ownerId: gopal,
      location: "Pier P8",
      dueOn: "2026-12-18",
    });
    const starters = item("srikanth.m", 206, {
      projectId: bridge,
      kind: "TASK",
      title: "Pier P9 starter bars",
      ownerId: gopal,
      wbsCode: bridge + ".04.001",
      location: "Pier P9",
      dueOn: "2026-12-19",
    });
    at("2026-12-17 09:45");
    signature("gopal.k", "hold", {
      note: "Waiting for the signature of Ramakrishna P",
    });
    starters("gopal.k", "block", {
      note: "waiting for TQ-0015",
      blockedBy: {
        kind: "TECHNICAL_QUERY",
        id: s.one(
          "SELECT id FROM engg_rfis WHERE company_id=? AND reference='TQ-0015'",
          s.c,
        )?.id,
        number: "TQ-0015",
      },
    });
    starters("gopal.k", "help", {
      note: "Ask the designer for the positions of the starter bars",
    });
    at("2026-12-17 11:20");
    const blocks = item("raju.b", 103, {
      projectId: lake,
      kind: "REQUEST",
      title:
        "Cover blocks 40 mm and binding wire for slab 14 and columns level 12",
      detail: "Cover blocks 40 mm 3,000 nos, binding wire 18 SWG 250 kg.",
      reviewerId: kiran,
      wbsCode: lake + ".04.002",
      location: "Tower B",
      dueOn: "2026-12-18",
    });
    blocks("raju.b", "start");
    blocks("raju.b", "submit");
    at("2026-12-17 15:00");
    blocks("kiran.j", "close");
    at("2026-12-17 17:40");
    slab("raju.b", "progress", {
      note: "Bars of grid A to C tied",
      actualMilli: 2500,
      photoIds: ["17:05", "17:12", "17:20"].map((time, i) =>
        d.photo("raju.b", lake, "WI-0101-" + (i + 1), "2026-12-17 " + time),
      ),
    });
    at("2026-12-17 17:50");
    columns("raju.b", "progress", {
      note: "Columns C1 to C18 shuttered",
      actualMilli: 96000,
      photoIds: [d.photo("raju.b", lake, "WI-0102-1", "2026-12-17 17:45")],
    });
    cap("mahender.g", "progress", {
      note: "12.400 MT of 18.640 MT done to 17 Dec",
      actualMilli: 3100,
      photoIds: [
        d.photo("mahender.g", bridge, "WI-0201-1", "2026-12-17 17:30"),
      ],
    });
    at("2026-12-18 08:00");
    for (const [login, project, owner, first] of [
      ["ramya.d", lake, kiran, 104],
      ["srikanth.m", bridge, gopal, 204],
    ])
      ["Daily labour of 18 Dec", "Daily measurement of 18 Dec"].forEach(
        (title, i) =>
          item(login, first + i, {
            projectId: project,
            kind: "TASK",
            title,
            ownerId: owner,
            day: "2026-12-18",
            dueOn: "2026-12-18",
            dueTime: "19:00",
          }),
      );
    at("2026-12-18 08:50");
    const wire = item("mahender.g", 203, {
      projectId: bridge,
      kind: "REQUEST",
      title: "Cover blocks 75 mm and binding wire for pile cap P8",
      detail: "Cover blocks 75 mm 1,200 nos, binding wire 80 kg.",
      reviewerId: "CLS:venkat.s",
      wbsCode: bridge + ".03.002",
      location: "Pier P8",
      dueOn: "2026-12-18",
    });
    wire("mahender.g", "start");
    wire("mahender.g", "submit");
    d.number("WI", 207);
    return changes() - before;
  });
}
