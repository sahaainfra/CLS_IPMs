import { useState } from "react";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { ScanPhotoSheet } from "../../platform/workdesk/ScanPhotoSheet";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { bendPreview, diameters, shapes } from "../../../shared/estPages";
import { num, useWrite, Actions } from "./common";

function EditLine({ line, t, bbs, close, done }) {
  const [draft, set] = useState(
    line ??
      (bbs
        ? {
            mark: "",
            count: 1,
            shape: "Straight",
            diameter: 12,
            a: 1000,
            b: 0,
            c: 0,
            allowance: 0,
          }
        : {
            mark: "",
            quantityMilli: 1000,
            unit: "m³",
            material: "",
            factorMilli: 1000,
            materialUnit: "kg",
          }),
  );
  const change = (key, v) => set({ ...draft, [key]: v });
  const preview = bbs ? bendPreview(draft) : null;
  function field(k, title, opts = null, min = 1, scale = 1) {
    const type = typeof draft[k] === "string" ? "text" : "number";
    return (
      <label>
        {t(title)}
        {opts ? (
          <select
            value={draft[k]}
            name={k}
            onChange={(e) =>
              change(
                k,
                type === "number" ? Number(e.target.value) : e.target.value,
              )
            }
          >
            {opts.map((v) => (
              <option key={v} value={v}>
                {t(v)}
              </option>
            ))}
          </select>
        ) : type === "text" ? (
          <input
            name={k}
            required
            maxLength={200}
            value={draft[k]}
            onChange={(e) => change(k, e.target.value)}
          />
        ) : (
          <input
            name={k}
            required
            type="number"
            min={min / scale}
            step={1 / scale}
            defaultValue={draft[k] / scale}
            onChange={(e) =>
              change(k, Math.round(Number(e.target.value) * scale))
            }
          />
        )}
      </label>
    );
  }
  return (
    <Sheet label={t(line ? "Edit line" : "Add line")} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          done(draft);
        }}
      >
        {field("mark", bbs ? "Bar mark" : "Mark")}
        {bbs ? (
          <>
            {field("diameter", "Diameter (mm)", diameters)}
            {field("shape", "Shape", Object.keys(shapes))}
            {field("count", "Numbers")}
            {field("a", "A (mm)")}
            {draft.shape !== "Straight" && field("b", "B (mm)")}
            {draft.shape === "U" && field("c", "C (mm)")}
            {field(
              "allowance",
              "Hook allowance less bend deductions (mm)",
              null,
              -10000,
            )}
            <p>
              {t("Cut length")} · {num(preview.cutMm)} mm
              <br />
              {t("Total length")} · {num(preview.totalMm / 1000)} m<br />
              {t("Weight")} · {num(preview.grams / 1000)} kg
            </p>
          </>
        ) : (
          <>
            {field("quantityMilli", "Quantity", null, 1, 1000)}
            {field("unit", "Unit")}
            {field("material", "Material")}
            {field("factorMilli", "Material per unit", null, 1, 1000)}
            {field("materialUnit", "Material unit")}
          </>
        )}
        <div className="chips">
          <button type="button" onClick={close}>
            {t("Cancel")}
          </button>
          <button disabled={bbs && preview.cutMm <= 0} className="primary">
            {t("Apply")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
function DrawingViewer({ actor, r, t }) {
  const [photo, open] = useState(false),
    [notice, set] = useState("");
  if (!r?.files)
    return <p>{t(r ? "No permission" : "Save the sheet first")}</p>;
  return (
    <section className="panel padBox stack estDrawing">
      <h2>
        {t("Drawing")} · {r.wbs}
      </h2>
      <RecordFiles
        key={r.wbs_id}
        actor={actor}
        entityType="est_wbs"
        entityId={r.wbs_id}
        projectId={r.project_id}
        canAttach={r.canEdit}
        language={actor.language}
      />
      <h2>
        {t("Site photos")} · {r.code}
      </h2>
      {actor.permissions.includes("core.file.attach") && (
        <button onClick={() => open(true)}>{t("Photo")}</button>
      )}
      {notice && <p role="status">{t(notice)}</p>}
      {photo && (
        <Sheet label={t("Photo")} close={() => open(false)}>
          <strong>
            {r.code} · {r.wbs}
          </strong>
          <ScanPhotoSheet
            actor={actor}
            t={t}
            project={r.project_id}
            record={{
              entityType: "est_sheet",
              entityId: r.id,
              purpose: "OTHER",
            }}
            home={(queued) => {
              open(false);
              set(queued ? "Waiting to send" : "Photo saved");
            }}
          />
          <button onClick={() => open(false)}>{t("Close")}</button>
        </Sheet>
      )}
      <RecordFiles
        key={notice}
        canAttach={false}
        actor={actor}
        entityType="est_sheet"
        entityId={r.id}
        projectId={r.project_id}
        language={actor.language}
      />
    </section>
  );
}
export function Sheets({ data, actor, route, t, go, scope, reload }) {
  const bbs = route.path.includes("bbs");
  const list = bbs ? "bbs" : "takeoffs",
    edit = bbs ? "bbs/sheet" : "takeoff";
  const [index, select] = useState(-1);
  const create = route.q === "new",
    r = create ? null : data.rows[0];
  const [lines, set] = useState(r?.lines || []);
  const { busy, save, error } = useWrite(t);
  const to = (path, id = "", project = scope, q = "") =>
    go("/est/" + path, "All", id, project, { q });
  if (route.path === "/est/" + list)
    return (
      <>
        <div className="chips">
          {!!data.wbs.length && (
            <button
              className="primary"
              onClick={() => to(edit, "", scope, "new")}
            >
              {t("New sheet")}
            </button>
          )}
          {bbs ? (
            <button onClick={() => to("bbs-summary")}>{t("Summary")}</button>
          ) : (
            <>
              <button onClick={() => to("mto-delta")}>
                {t("Revision delta report")}
              </button>
              <button onClick={() => to("mto-explosion")}>
                {t("Material requirement explosion")}
              </button>
            </>
          )}
        </div>
        {!data.rows.length && <p>{t("No matching records")}</p>}
        <div className="panel">
          {data.rows.map((x) => (
            <WorkRow
              key={x.id}
              row={{
                title: x.code + " · " + x.title,
                meta: x.project_id + " · " + x.wbs,
                label: t("Saved"),
                status: "Progress",
                date:
                  "v" + x.version + " · " + x.lines.length + " " + t("Lines"),
              }}
              onClick={() => to(edit, x.id, x.project_id)}
            />
          ))}
        </div>
      </>
    );
  if (!r && !create)
    return (
      <button onClick={() => to(list)}>
        {t("No matching records")} · {t("Back")}
      </button>
    );
  const canEdit = r ? r.canEdit : !!data.wbs.length;
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const p = data.wbs.find((w) => w.id === fields.wbsId)?.project_id;
    save(
      edit,
      { ...fields, lines, id: r?.id, version: r?.version, projectId: p },
      (result) => {
        to(edit, result.id, p);
        reload(t("Sheet saved"));
      },
    );
  }
  const action = (i) =>
    canEdit && (
      <div className="chips">
        <button type="button" onClick={() => select(i)}>
          {t("Edit")}
        </button>
        <button
          type="button"
          onClick={() => set(lines.filter((_, j) => i !== j))}
        >
          {t("Remove")}
        </button>
      </div>
    );
  const labels = [
    "Bar mark",
    "Diameter (mm)",
    "Shape",
    "Numbers",
    "Cut length",
    "Total length",
    "Weight",
  ];
  const values = (l) => [
    l.mark,
    l.diameter,
    l.shape,
    num(l.count),
    num(l.cutMm) + " mm",
    num(l.totalMm / 1000) + " m",
    num(l.grams / 1000) + " kg",
  ];
  return (
    <>
      <div className="chips">
        <button onClick={() => to(list)}>{t("Back")}</button>
        {r && (
          <b>
            {r.code} · v{r.version}
          </b>
        )}
      </div>
      {!bbs && (
        <div className="chips estPhoneTabs">
          {["Sheet", "Drawing"].map((label, i) => (
            <button
              key={label}
              aria-pressed={(route.tab === "drawing") === !!i}
              onClick={() =>
                go(route.path, "All", route.id, scope, {
                  tab: label.toLowerCase(),
                  q: route.q,
                })
              }
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}
      <div
        className={
          bbs
            ? ""
            : "estDrawingGrid " + (route.tab === "drawing" ? "showDrawing" : "")
        }
      >
        <form className="stack estSheet" onSubmit={submit}>
          {canEdit ? (
            <div className="panel padBox stack">
              <label>
                {t("Number")}
                <input
                  name="code"
                  required
                  maxLength={64}
                  defaultValue={r?.code}
                />
              </label>
              <label>
                {t("Title")}
                <input
                  name="title"
                  required
                  maxLength={200}
                  defaultValue={r?.title}
                />
              </label>
              <label>
                WBS
                <select name="wbsId" defaultValue={r?.wbs_id}>
                  {data.wbs
                    .filter((w) => !r || r.project_id === w.project_id)
                    .map((w) => (
                      <option value={w.id} key={w.id}>
                        {w.code} · {w.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          ) : (
            <p>
              {r?.title} · {r?.wbs}
            </p>
          )}
          {bbs && (
            <div className="panel estTable">
              <table data-no-cards="">
                <thead>
                  <tr>
                    {labels.map((k) => (
                      <th key={k}>{t(k)}</th>
                    ))}
                    {canEdit && <th>{t("Edit")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={i}>
                      {values(l).map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                      {canEdit && <td>{action(i)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className={bbs ? "stack estBarCards" : "stack"}>
            {lines.map((l, i) => (
              <article key={i} className="panel padBox stack">
                {bbs ? (
                  <>
                    <b>
                      {l.mark} · Ø{l.diameter} mm · {t(l.shape)}
                    </b>
                    <span>
                      {t("Numbers")} {num(l.count)} · {t("Cut length")}{" "}
                      {num(l.cutMm)} mm
                    </span>
                    <b>
                      {num(l.totalMm / 1000)} m · {num(l.grams / 1000)} kg
                    </b>
                  </>
                ) : (
                  <>
                    <b>
                      {l.mark} · {num(l.quantityMilli / 1000)} {l.unit}
                    </b>
                    <span>
                      {l.material} · {num(l.factorMilli / 1000)}{" "}
                      {l.materialUnit}/{l.unit}
                    </span>
                  </>
                )}
                {action(i)}
              </article>
            ))}
          </div>
          {!lines.length && <p>{t("No matching records")}</p>}
          {error}
          {canEdit && (
            <Actions>
              <button type="button" onClick={() => select(lines.length)}>
                {t("Add line")}
              </button>
              <button className="primary" disabled={busy || !lines.length}>
                {t("Save sheet")}
              </button>
            </Actions>
          )}
        </form>
        {!bbs && <DrawingViewer actor={actor} r={r} t={t} />}
      </div>
      {index >= 0 && (
        <EditLine
          line={lines[index]}
          bbs={bbs}
          close={() => {
            select(-1);
          }}
          t={t}
          done={(draft) => {
            const updated = [...lines];
            updated[index] = bbs ? { ...draft, ...bendPreview(draft) } : draft;
            set(updated);
            select(-1);
          }}
        />
      )}
    </>
  );
}
