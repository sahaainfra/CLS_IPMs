import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  access,
  decision,
  rows,
  withProjects,
} from "../../src/server/modules/proj/provision.js";
import { saveRecord, locate } from "../../src/server/modules/proj/service.js";
import { documentPage } from "../../src/shared/projectPages.js";

export function seedCoordination(db, config) {
  if (!config?.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const deps = withProjects({ db, config }),
      s = store(deps, { companyId: "CLS" });
    const count = () => s.one("SELECT total_changes() n").n,
      before = count();
    for (const code of ["LVR-A", "NH44-B"]) {
      const bridge = code === "NH44-B",
        pm = bridge ? "venkat.s" : "ramesh.p";
      const scope = (kind, user = "sravani.t") =>
        access(deps, s.person("CLS:" + user), documentPage(kind).key, code);
      const docs = rows(s, "proj_records", code);
      if (docs.some((d) => d.kind === "MEETING" && d.reference === "MOM-01"))
        continue;
      const site = rows(s, "proj_sites", code)[0];
      const author = scope("VERSION", "lakshmi.k").s;
      for (const l of rows(s, "proj_boq_lines", code)) {
        if (
          docs.some(
            (d) =>
              d.id === l.record_id &&
              ["BOQ-0001", "BOQ-0002", "BOQ-0003", "BOQ-0004"].includes(
                d.reference,
              ),
          ) &&
          !author.one("SELECT id FROM proj_boq_locations WHERE line_id=?", l.id)
        )
          locate(author, code, l.id, site.id);
      }
      const add = (kind, title, description, extra = {}) => {
        const g = scope(kind);
        const { id } = saveRecord(g, {
          title,
          description,
          due: "2026-12-29",
          ...extra,
        });
        for (const [login, action] of [
          ["sravani.t", "submit"],
          [pm, "approve"],
          ["mahesh.r", "approve"],
        ]) {
          const version = s.find("proj_records", id).version;
          decision(
            scope(kind, login),
            { action, id, version },
            id + "-" + login,
          );
        }
        return id;
      };
      const ownerId = "CLS:" + pm;
      const project = scope("TEAM").projects[0];
      add(
        "TEAM",
        s.person(ownerId).name,
        bridge ? "Pier works and lifting plans" : "Structure and finishing",
        { category: "Project Manager", ownerId, due: project.end_date },
      );
      add("TEAM", "Sravani T", "Programme and weekly review", {
        category: "Project controls",
        ownerId: "CLS:sravani.t",
        due: project.end_date,
      });
      add(
        "STAKEHOLDER",
        bridge ? "Highway liaison" : "Client representative",
        bridge
          ? "Land release and utility clearances"
          : "Shop drawing approvals",
        {
          organisation: project.client,
          category: "Client",
          contact: bridge ? "liaison@example.org" : "review@example.org",
          ownerId,
        },
      );
      const sourceId = add(
        "MEETING",
        bridge ? "Pier P7 access review" : "Tower B coordination",
        bridge ? "Review access to lifting zone" : "Review slab pour sequence",
        {
          venue: site.name,
          attendees: s.person(ownerId).name + " · Sravani T",
          minutes: bridge
            ? "Issue the traffic diversion plan before lifting."
            : "Coordinate the shaft opening before the next pour.",
          due: "2026-12-17",
          ownerId,
        },
      );
      add(
        "ACTION",
        bridge ? "Issue traffic diversion plan" : "Confirm shaft opening",
        bridge
          ? "Send the approved sketch to the liaison team."
          : "Confirm dimensions with the lift vendor.",
        {
          sourceId,
          ownerId: "CLS:sravani.t",
          due: bridge ? "2026-12-28" : "2026-12-20",
        },
      );
      saveRecord(
        scope("RISK"),
        {
          title: bridge ? "Delay to bearing delivery" : "Reuse slab formwork",
          reference: bridge ? "R-05" : "O-01",
          description: bridge
            ? "Supplier inspection slot pending"
            : "The tower floor plates repeat.",
          type: bridge ? "Risk" : "Opportunity",
          category: bridge ? "Procurement" : "Structure",
          response: bridge
            ? "Book a second inspection slot."
            : "Confirm reuse with the formwork designer.",
          likelihood: 4,
          impact: bridge ? 5 : 3,
          progress: "OPEN",
          featured: false,
          stage: 2,
          ownerId,
          due: "2026-12-30",
        },
        true,
      );
    }
    return count() - before;
  });
}
