import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import fontkit from "@pdf-lib/fontkit";
import {
  consentWords,
  signatureAdmin,
  signatureOption,
  signatureOwn,
  signaturePath,
  signaturesFlag,
  signatureStepUp,
} from "../../../shared/signatures.js";
import { can } from "../../platform/authz/index.js";
import { authenticatorPasses } from "../../platform/auth/authenticator.js";
import { storage } from "../../platform/files/storage.js";
import { replay } from "../../platform/http/idempotency.js";
import { printFonts } from "../../platform/print/fonts.js";
import { check, valid } from "../eng/validators.js";
import { instant, store, today } from "../updates/store.js";
import { signoffTitle } from "../hr/designations.js";
import { longTime, signingKind } from "./documentFormats.js";
import { isEnabled } from "./flags.js";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
// The same content gives the same words, whatever the order of its keys.
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
export const changedWords = "Changed after approval";
const PAGE = 20;
export function signatures(deps, actor) {
  const { db, config } = deps,
    s = store(deps, actor),
    disk = storage(config.fileRoot);
  const enabled = () =>
    isEnabled(db, signaturesFlag, config.mode, actor.companyId);
  // The owner's switch of the company.
  const on = () => enabled() && s.option(signatureOption);
  const profile = (userId = actor.userId) =>
    s.one(
      "SELECT * FROM sig_profiles WHERE company_id=? AND user_id=? AND state='ACTIVE' AND deleted_at IS NULL",
      s.c,
      userId,
    );
  // What the approver agreed to. A module names its printed fields with `printed`;
  // for another document it is the copy that the approval kept when it was sent.
  function content(d) {
    const own = deps.workflowResolvers?.[d.doc_type]?.printed?.(d);
    return sha(
      canonical({
        number: d.doc_no,
        amount: d.amount,
        project: d.project_id,
        printed:
          own ??
          s.one(
            "SELECT details FROM wf_cycle_snapshots WHERE company_id=? AND instance_id=? AND cycle=?",
            s.c,
            d.id,
            d.cycle,
          )?.details ??
          null,
      }),
    );
  }
  // The format of the paper says how its people sign.
  const drawn = (d) => {
    const no = deps.workflowResolvers?.[d.doc_type]?.formatNo;
    return (
      signingKind(deps, actor, typeof no === "function" ? no(d) : no) ===
      "image"
    );
  };
  const rowsOf = (instanceId, cycle) =>
    s.all(
      "SELECT * FROM sig_signatures WHERE company_id=? AND instance_id=? AND cycle=? AND deleted_at IS NULL ORDER BY seq,signed_at",
      s.c,
      instanceId,
      cycle,
    );
  // One step belongs to the other party only when the module says so.
  const outside = (d, step) =>
    deps.workflowResolvers?.[d.doc_type]?.outsideStep?.(d, step) === true;
  // The person whose place the approver takes. Their own role comes first.
  const absent = (d, role, at) =>
    s.one(
      `SELECT u.name FROM wf_delegations g JOIN iam_users u ON u.id=g.user_id
 WHERE g.company_id=? AND g.role=? AND g.delegate_id=? AND (g.instance_id IS NULL OR g.instance_id=?) AND (g.place IS NULL OR g.place=?)
 AND g.starts_at<=? AND g.ends_at>? AND g.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM iam_assignments a WHERE a.company_id=g.company_id AND a.user_id=g.delegate_id
  AND a.role_code=g.role AND (a.project_id IS NULL OR a.project_id=?) AND a.deleted_at IS NULL)
 ORDER BY g.starts_at DESC LIMIT 1`,
      s.c,
      role,
      s.me,
      d.id,
      d.project_id,
      at,
      at,
      d.project_id,
    )?.name ?? null;
  // Called only by the approve act of the person, in its own transaction.
  function place(d, { seq, role, designation, at }) {
    const own = on() && can(actor, signatureOwn) && drawn(d) && profile();
    if (!own) return null;
    check(
      !outside(d, { seq, role }),
      403,
      "This box belongs to the other party",
    );
    const image = disk.read(own.image_id, "original");
    check(sha(image) === own.sha256, 409, "The kept signature was changed");
    const imageId = randomUUID(),
      undo = disk.save(imageId, { original: image });
    try {
      return s.save("sig_signatures", {
        project_id: d.project_id === "COMPANY" ? null : d.project_id,
        instance_id: d.id,
        doc_type: d.doc_type,
        doc_id: d.doc_id,
        doc_no: d.doc_no,
        doc_revision: JSON.parse(d.context).revision?.number ?? 0,
        cycle: d.cycle,
        seq,
        box: d.status === "APPROVED" ? "Authorised by" : "Approved by",
        user_id: s.me,
        person_name: actor.name,
        designation,
        for_name: absent(d, role, at),
        signed_at: at,
        profile_id: own.id,
        profile_no: own.profile_no,
        image_id: imageId,
        image_sha256: own.sha256,
        content_sha256: content(d),
        // All approvals of one round share the code of the paper.
        check_code:
          rowsOf(d.id, d.cycle).find((r) => r.state === "PLACED")?.check_code ??
          randomBytes(15).toString("base64url"),
      });
    } catch (error) {
      undo();
      throw error;
    }
  }
  function remove(instanceId, reason, cycle = null) {
    for (const row of s.all(
      "SELECT * FROM sig_signatures WHERE company_id=? AND instance_id=? AND (? IS NULL OR cycle=?) AND state='PLACED' AND deleted_at IS NULL",
      s.c,
      instanceId,
      cycle,
      cycle,
    ))
      s.save(
        "sig_signatures",
        { state: "REMOVED", removed_reason: reason },
        row,
      );
  }
  // What stands on the paper now. A changed document loses its signatures here.
  function read(docType, docId) {
    const d = s.one(
      "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      docType,
      docId,
    );
    if (!d || !on()) return { placed: [], changed: false };
    const now = content(d);
    let rows = rowsOf(d.id, d.cycle);
    if (rows.some((r) => r.state === "PLACED" && r.content_sha256 !== now)) {
      remove(d.id, changedWords, d.cycle);
      rows = rowsOf(d.id, d.cycle);
    }
    const changed = rows.some((r) => r.removed_reason === changedWords);
    if (changed)
      s.assign(
        "signature:" + d.id + ":" + d.cycle,
        d.submitted_by,
        d.project_id === "COMPANY"
          ? s.person(d.submitted_by)?.roles.find((r) => r.projectId)?.projectId
          : d.project_id,
        "core",
        d.doc_no + " · " + changedWords,
        "The signatures are removed. Send it for approval again.",
        today(deps),
        "/approvals",
      );
    return { d, changed, placed: rows.filter((r) => r.state === "PLACED") };
  }
  // The same without a change to the records.
  const standing = (d) => {
    if (!d || !on()) return [];
    const now = content(d);
    return rowsOf(d.id, d.cycle).filter(
      (r) => r.state === "PLACED" && r.content_sha256 === now,
    );
  };
  const label = (row) => row.doc_no + " · " + longTime(row.signed_at);
  // The picture as it goes on paper: small, with the number and the time through it.
  const stamp = async (row) => {
    let image;
    try {
      image = disk.read(row.image_id, "original");
    } catch (error) {
      // A copy of the data without its files prints the name only.
      if (error.code === "ENOENT") return null;
      throw error;
    }
    check(
      sha(image) === row.image_sha256,
      409,
      "The kept signature was changed",
    );
    return stamped(image, label(row));
  };
  // Everyone who approved in this round, with or without a picture.
  const approvals = (d) =>
    s.all(
      "SELECT seq,created_by,actor_name,created_at FROM wf_history WHERE company_id=? AND instance_id=? AND cycle=? AND action='approve' AND seq>0 AND deleted_at IS NULL ORDER BY seq,created_at",
      s.c,
      d.id,
      d.cycle,
    );
  // The boxes of a paper with the signatures of their people.
  async function sign(boxes, { docType, docId }) {
    if (!docType || !docId || !on()) return { boxes, images: {} };
    const { d, placed, changed } = read(docType, docId);
    if (!d) return { boxes, images: {} };
    if (changed)
      return {
        changed,
        images: {},
        boxes: boxes.map((b, i) =>
          i ? { ...b, name: "", at: "", state: "waiting" } : b,
        ),
      };
    const images = {},
      people = [];
    for (const h of ["SUBMITTED", "APPROVED"].includes(d.status)
      ? approvals(d)
      : []) {
      const row = placed.find((r) => r.seq === h.seq);
      const picture = row && (await stamp(row));
      if (picture) images[row.id] = picture;
      people.push({
        name: h.actor_name,
        designation:
          row?.designation ??
          signoffTitle(
            db,
            s.c,
            h.created_by,
            d.project_id,
            s.person(h.created_by)?.designation,
          ),
        forName: row?.for_name ?? undefined,
        at: longTime(h.created_at),
        image: picture ? row.id : undefined,
      });
    }
    const last = d.status === "APPROVED" ? people.pop() : null;
    const groups = {
      "Approved by": people,
      "Authorised by": last ? [last] : [],
    };
    return {
      images,
      code: placed[0]?.check_code ?? null,
      boxes: boxes.map((b) => {
        const signers = groups[b.role];
        return signers?.length
          ? {
              ...b,
              name: signers.map((x) => x.name).join(" / "),
              state: "signed",
              signers,
            }
          : b;
      }),
    };
  }
  // One line of the approve sheet: where the signature goes, or that there is none.
  const forApprover = (d, last) =>
    on() && can(actor, signatureOwn) && drawn(d)
      ? { ready: !!profile(), box: last ? "Authorised by" : "Approved by" }
      : undefined;
  const needsCode = () => on() && s.option(signatureStepUp) && !!profile();
  return {
    enabled,
    on,
    profile,
    place,
    remove,
    read,
    sign,
    standing,
    forApprover,
    needsCode,
    contentOf: content,
    disk,
    s,
  };
}
// The letters are drawn as shapes, so that no font of the computer is needed.
let letters;
async function shapeOf(text, size) {
  letters ??= fontkit.create(Buffer.from((await printFonts()).la));
  const scale = size / letters.unitsPerEm;
  let x = 0;
  const paths = letters.layout(text).glyphs.map((g) => {
    const path = `<path transform="translate(${x} 0) scale(${scale} ${-scale})" d="${g.path.toSVG()}"/>`;
    x += g.advanceWidth * scale;
    return path;
  });
  return { paths: paths.join(""), width: x };
}
async function stamped(image, text) {
  const base = sharp(image).resize(420, 140, { fit: "inside" }),
    { data, info } = await base.png().toBuffer({ resolveWithObject: true });
  const size = 11,
    { paths, width } = await shapeOf(text, size),
    rows = [];
  for (let y = size, i = 0; y < info.height + size; y += size * 2.4, i++)
    for (let x = i % 2 ? -width / 2 : 0; x < info.width; x += width + 18)
      rows.push(`<g transform="translate(${x} ${y})">${paths}</g>`);
  return sharp(data)
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><g fill="#1F5FA8" fill-opacity="0.55">${rows.join("")}</g></svg>`,
        ),
      },
    ])
    .png()
    .toBuffer();
}
// Trims the picture, clears its paper and keeps it within 900 × 300 points.
export async function cleanSignature(bytes) {
  let raw;
  try {
    raw = await sharp(bytes, { limitInputPixels: 24e6 })
      .rotate()
      .resize(1800, 900, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .greyscale()
      .normalise()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    check(false, 422, "Choose a PNG or JPEG picture");
  }
  const { data, info } = raw,
    { width, height, channels } = info,
    ink = Buffer.alloc(width * height * 4);
  let [left, top, right, bottom, dark] = [width, height, -1, -1, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const grey = data[(y * width + x) * channels],
        alpha = grey >= 170 ? 0 : Math.min(255, Math.round((170 - grey) * 2));
      ink.set([16, 32, 72, alpha], (y * width + x) * 4);
      if (alpha > 60) {
        dark++;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  check(
    dark > 60 && right - left > 20 && bottom - top > 5,
    422,
    "No signature is seen on the picture",
  );
  check(
    dark < width * height * 0.5,
    422,
    "Take the picture on plain white paper",
  );
  return sharp(ink, { raw: { width, height, channels: 4 } })
    .extract({
      left,
      top,
      width: right - left + 1,
      height: bottom - top + 1,
    })
    .resize(900, 300, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
}
function gate(deps, actor, right = signatureOwn) {
  check(actor?.userId, 401, "Sign in required");
  const g = signatures(deps, actor);
  check(g.enabled(), 404, "Page disabled");
  check(can(actor, right), 403, "Signature access required");
  return g;
}
const small = (image) =>
  sharp(image)
    .resize(240, 80, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
export async function mySignature(deps, actor) {
  const g = gate(deps, actor),
    own = g.profile(),
    user = g.s.find("iam_users", actor.userId);
  return {
    on: g.on(),
    consent: consentWords,
    hasAuthenticator: !!user.totp,
    canAdmin: can(actor, signatureAdmin),
    profile: own
      ? {
          no: own.profile_no,
          kind: own.kind,
          since: own.created_at,
          consentedAt: own.consented_at,
          // A small copy for the owner of the signature only.
          preview:
            "data:image/png;base64," +
            (await small(g.disk.read(own.image_id, "original"))).toString(
              "base64",
            ),
        }
      : null,
  };
}
function confirm(deps, g, actor, code) {
  const user = g.s.find("iam_users", actor.userId),
    at = instant(deps);
  check(user.totp, 409, "Set up your authenticator in Account first");
  const wrong = g.s.one(
    "SELECT COUNT(*) n FROM wf_factor_checks WHERE company_id=? AND created_by=? AND created_at>=? AND passed=0",
    g.s.c,
    g.s.me,
    new Date(Date.parse(at) - 300000).toISOString(),
  ).n;
  check(wrong < 5, 429, "Try again later");
  const passed = authenticatorPasses(deps, user, code, at);
  g.s.save("wf_factor_checks", {
    task_id: "signature",
    passed: +passed,
    used: 1,
  });
  return passed;
}
// Takes the picture off the disk. Papers that were signed keep their own copy.
function close(g, row, reason) {
  g.s.save("sig_profiles", { state: "REMOVED", removed_reason: reason }, row);
  g.disk.remove(row.image_id, "original");
}
export function saveProfile(deps, actor, { kind, image }) {
  const g = signatures(deps, actor),
    old = g.profile(),
    at = instant(deps),
    imageId = randomUUID();
  const last = g.s.one(
    "SELECT max(profile_no) n FROM sig_profiles WHERE company_id=? AND user_id=?",
    g.s.c,
    g.s.me,
  ).n;
  const undo = g.disk.save(imageId, { original: image });
  try {
    if (old) close(g, old, "Replaced");
    return g.s.save("sig_profiles", {
      user_id: g.s.me,
      profile_no: (last ?? 0) + 1,
      kind,
      image_id: imageId,
      sha256: sha(image),
      consent: consentWords,
      consented_at: at,
    });
  } catch (error) {
    undo();
    throw error;
  }
}
const pictureOf = (value) => {
  const found =
    typeof value === "string" &&
    value.match(/^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/]+=*)$/);
  check(found, 422, "Choose a PNG or JPEG picture");
  return Buffer.from(found[1], "base64");
};
export function myUses(deps, actor, q = {}) {
  const g = gate(deps, actor);
  return uses(g, q, "user_id=?", actor.userId);
}
function uses(g, q, where, ...args) {
  const page = Number(q.page ?? 1);
  check(Number.isInteger(page) && page > 0, 422, "Invalid page");
  const total = g.s.one(
    "SELECT count(*) n FROM sig_signatures WHERE company_id=? AND " + where,
    g.s.c,
    ...args,
  ).n;
  return {
    page,
    size: PAGE,
    total,
    rows: g.s
      .all(
        "SELECT * FROM sig_signatures WHERE company_id=? AND " +
          where +
          " ORDER BY signed_at DESC,id LIMIT ? OFFSET ?",
        g.s.c,
        ...args,
        PAGE,
        (page - 1) * PAGE,
      )
      .map((r) => ({
        id: r.id,
        number: r.doc_no,
        box: r.box,
        name: r.person_name,
        forName: r.for_name,
        at: r.signed_at,
        profileNo: r.profile_no,
        state: r.state,
        reason: r.removed_reason,
      })),
  };
}
export function signatureLog(deps, actor, q) {
  const g = gate(deps, actor, signatureAdmin);
  return {
    ...uses(g, q, "1=1"),
    people: g.s
      .all(
        "SELECT p.id,u.name,p.profile_no,p.created_at FROM sig_profiles p JOIN iam_users u ON u.id=p.user_id WHERE p.company_id=? AND p.state='ACTIVE' AND p.deleted_at IS NULL ORDER BY u.name",
        g.s.c,
      )
      .map((r) => ({
        id: r.id,
        name: r.name,
        no: r.profile_no,
        since: r.created_at,
      })),
  };
}
// The profile ends on the last day of a person who leaves.
export function removeLeavers(deps, actor) {
  const g = signatures(deps, actor);
  for (const row of g.s.all(
    `SELECT p.* FROM sig_profiles p JOIN iam_users u ON u.id=p.user_id
 WHERE p.company_id=? AND p.state='ACTIVE' AND p.deleted_at IS NULL AND (u.deleted_at IS NOT NULL OR EXISTS(
  SELECT 1 FROM hr_punch_profiles h JOIN hr_cases c ON c.company_id=h.company_id AND c.project_id=h.project_id AND c.person_code=h.person_code
  JOIN wf_instances w ON w.company_id=c.company_id AND w.doc_type='HR_EXIT' AND w.doc_id=c.id AND w.status='APPROVED'
  WHERE h.user_id=p.user_id AND c.kind='exit' AND c.deleted_at IS NULL AND c.event_on<?))`,
    g.s.c,
    today(deps),
  ))
    close(g, row, "Left the company");
}
// The page that the code of a paper opens. Without a login it tells four things.
export function checkPaper(deps, actor, code) {
  check(valid(code) && code.length <= 60, 404, "Unknown code");
  const { db, config } = deps,
    row = db
      .prepare(
        "SELECT * FROM sig_signatures WHERE check_code=? AND deleted_at IS NULL ORDER BY seq LIMIT 1",
      )
      .get(code);
  check(
    row && isEnabled(db, signaturesFlag, config.mode, row.company_id),
    404,
    "Unknown code",
  );
  const g = signatures(deps, { companyId: row.company_id, userId: "check" }),
    d = g.s.find("wf_instances", row.instance_id),
    placed = g.s.all(
      "SELECT * FROM sig_signatures WHERE company_id=? AND check_code=? AND state='PLACED' AND deleted_at IS NULL ORDER BY seq",
      row.company_id,
      code,
    );
  const matches =
    d.cycle === row.cycle &&
    placed.length > 0 &&
    placed.every((r) => r.content_sha256 === g.contentOf(d));
  const canSee =
    actor?.companyId === row.company_id &&
    deps.workflowResolvers?.[d.doc_type]?.canView?.(
      actor,
      d.doc_id,
      d.project_id,
    ) === true;
  return {
    number: row.doc_no,
    revision: row.doc_revision,
    date: row.signed_at.slice(0, 10),
    matches,
    ...(canSee
      ? {
          approvals: placed.map((r) => ({
            box: r.box,
            name: r.person_name,
            designation: r.designation,
            forName: r.for_name,
            at: r.signed_at,
          })),
        }
      : {}),
  };
}
const mine = signaturePath + "/mine";
export const signatureRoutes = [
  ["get", mine, signatureOwn],
  ["post", mine, signatureOwn],
  ["delete", mine, signatureOwn],
  ["get", mine + "/uses", signatureOwn],
  ["get", signaturePath + "/log", signatureAdmin],
  ["post", signaturePath + "/profiles/:id/off", signatureAdmin],
  // Anyone who holds the paper may open its check page.
  ["get", signaturePath + "/check/:code", null],
];
export function mountSignatures(api, deps) {
  const run = (handler) => async (req, res, next) => {
    try {
      res.set("Cache-Control", "private, no-store");
      await handler(req, res);
    } catch (error) {
      next(error);
    }
  };
  const save = (req, res, act) => {
    const { status, body } = replay(deps, req, () => ({
      status: 200,
      body: { data: act() },
    }));
    res.status(status).json(body);
  };
  api.get(
    mine,
    run(async (req, res) =>
      res.json({ data: await mySignature(deps, req.actor) }),
    ),
  );
  api.post(
    mine,
    run(async (req, res) => {
      const g = gate(deps, req.actor),
        b = req.body ?? {};
      check(b.consent === true, 422, "Read and tick the consent");
      check(
        ["DRAWN", "UPLOADED"].includes(b.kind),
        422,
        "Draw or upload the signature",
      );
      const image = await cleanSignature(pictureOf(b.image));
      // A wrong code is counted, so it is written before the answer.
      check(confirm(deps, g, req.actor, b.code), 422, "The code is not right");
      save(req, res, () => ({
        id: saveProfile(deps, req.actor, { kind: b.kind, image }),
      }));
    }),
  );
  api.delete(
    mine,
    run((req, res) => {
      const g = gate(deps, req.actor);
      save(req, res, () => {
        const own = g.profile();
        check(own, 404, "No signature is kept");
        close(g, own, "Taken back by the person");
        return { removed: true };
      });
    }),
  );
  api.get(
    mine + "/uses",
    run((req, res) => {
      res.json({ data: myUses(deps, req.actor, req.query) });
    }),
  );
  api.get(
    signaturePath + "/log",
    run((req, res) => {
      res.json({ data: signatureLog(deps, req.actor, req.query) });
    }),
  );
  api.post(
    signaturePath + "/profiles/:id/off",
    run((req, res) => {
      const g = gate(deps, req.actor, signatureAdmin);
      save(req, res, () => {
        const row = g.s.find("sig_profiles", req.params.id);
        check(row?.state === "ACTIVE", 404, "No signature is kept");
        close(g, row, "Switched off by the administrator");
        return { removed: true };
      });
    }),
  );
  api.get(
    signaturePath + "/check/:code",
    run((req, res) => {
      res.json({ data: checkPaper(deps, req.actor, req.params.code) });
    }),
  );
}
