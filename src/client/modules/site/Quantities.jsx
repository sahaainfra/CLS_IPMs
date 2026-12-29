// The approved quantities of the elements of a drawing: the sheets, one sheet
// with its approval, and the form that makes or corrects one.
import { useEffect, useState } from "react";
import {
  Boxes,
  FileText,
  ListChecks,
  Pencil,
  Plus,
  Ruler,
  Trash2,
} from "lucide-react";
import {
  planningPath,
  quantitiesPath,
  quantityStates,
  quantityType,
  supplyKinds,
} from "../../../shared/siteDesk";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { ItemWait } from "./DeskItem";
import { Facts, quantity, revisionName } from "./deskParts";
import { siteText } from "./words";
const State = ({ row, t }) => (
  <span
    className="siteState"
    data-tone={
      row.state === "APPROVED" && row.usable
        ? "good"
        : row.sent_back || !row.usable
          ? "bad"
          : undefined
    }
  >
    {t(
      !row.usable
        ? "Drawing replaced"
        : row.sent_back && row.state === "DRAFT"
          ? "Sent back"
          : quantityStates[row.state],
    )}
  </span>
);
export default function Quantities({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    [offset, move] = useState(0),
    list = useServerData(
      !route.id && !route.q,
      "site/quantities",
      "",
      { projectId: project, ...(offset && { offset }) },
      String(version),
      true,
    ),
    home = () => go(quantitiesPath, "All", "", project);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  if (route.id)
    return (
      <Sheet
        key={route.id}
        {...{ actor, t, go, hasPath }}
        id={route.id}
        back={home}
      />
    );
  if (route.q)
    return (
      <NewSheet
        key={route.q}
        {...{ actor, t }}
        revisionId={route.q}
        back={home}
        open={(id, p) => go(quantitiesPath, "All", id, p)}
      />
    );
  const { data, error } = list;
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Element quantities")}
        parent={t("Site work")}
        glyph={<Ruler />}
        t={t}
        back={() =>
          go(hasPath(planningPath) ? planningPath : "/home", "All", "", scope)
        }
      />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <div className="siteSplit">
          <section className="siteCard">
            <DeskSection
              title={t("Sheets")}
              icon={ListChecks}
              count={data.total}
            >
              {data.rows.length ? (
                <ul className="siteRows">
                  {data.rows.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="workRow sitePick deskRow"
                        data-ref={r.reference}
                        onClick={() =>
                          go(quantitiesPath, "All", r.id, r.project_id)
                        }
                      >
                        <span>
                          <small>
                            {r.project_id} · {r.reference}
                          </small>
                          <b>
                            {revisionName({
                              drawingNo: r.drawing_no,
                              revision: r.revision,
                            })}
                          </b>
                          <small>
                            {t("Elements")} {r.element_count} · {t("Lines")}{" "}
                            {r.line_count}
                          </small>
                        </span>
                        <State row={r} t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote" role="status">
                  {t("No sheet yet")}
                </p>
              )}
              {(offset > 0 || data.total > offset + data.limit) && (
                <div className="siteActs">
                  <button
                    type="button"
                    disabled={!offset}
                    onClick={() => move(Math.max(0, offset - data.limit))}
                  >
                    {t("Previous")}
                  </button>
                  <button
                    type="button"
                    disabled={offset + data.limit >= data.total}
                    onClick={() => move(offset + data.limit)}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection
              title={t("Drawings without a sheet")}
              icon={FileText}
              count={data.open.length}
            >
              {data.open.length ? (
                <ul className="siteChanges">
                  {data.open.map((r) => (
                    <li key={r.revisionId} data-open={r.drawingNo}>
                      <span>
                        <b>{revisionName(r)}</b>
                        <small>
                          {r.title} · {t("Elements")} {r.elements}
                        </small>
                      </span>
                      {r.canMake && (
                        <button
                          type="button"
                          onClick={() =>
                            go(quantitiesPath, "All", "", r.projectId, {
                              q: r.revisionId,
                            })
                          }
                        >
                          <Plus size={15} aria-hidden="true" />
                          {t("Make sheet")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("Every drawing has its sheet")}</p>
              )}
            </DeskSection>
          </section>
        </div>
      )}
    </div>
  );
}
function Lines({ lines, edit = undefined, remove = undefined, t }) {
  const groups = new Map();
  for (const l of lines)
    groups.set(l.elementId, [...(groups.get(l.elementId) ?? []), l]);
  return (
    <ul className="siteChanges">
      {[...groups.values()].map((rows) => (
        <li key={rows[0].elementId} data-element={rows[0].elementCode}>
          <span>
            <b>{rows[0].elementCode}</b>
            <small>
              {[rows[0].elementName, rows[0].wbsCode]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <ul className="siteNeeds">
              {rows.map((l) => (
                <li key={l.key ?? l.id}>
                  <span>
                    {[l.material, l.grade].filter(Boolean).join(" · ")}
                    <small>
                      {[
                        t(supplyKinds[l.kind]),
                        l.itemCode ??
                          (l.kind === "STORE" && t("No item code yet")),
                        l.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <b>{quantity(l.milli, l.unit)}</b>
                  {edit && (
                    <button
                      type="button"
                      aria-label={
                        t("Change") + " " + l.elementCode + " " + l.material
                      }
                      onClick={() => edit(l)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                  )}
                  {remove && (
                    <button
                      type="button"
                      aria-label={
                        t("Remove") + " " + l.elementCode + " " + l.material
                      }
                      onClick={() => remove(l)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </span>
        </li>
      ))}
    </ul>
  );
}
function Sheet({ id, actor, back, go, hasPath, t }) {
  const [version, bump] = useState(0),
    [editing, edit] = useState(false),
    phone = usePhone(699),
    { busy, send, error: refused } = useSend("site/quantities/", t),
    { data: d, error } = useServerData(
      true,
      "site/quantities/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    refresh = () => bump((n) => n + 1);
  if (d && editing)
    return (
      <SheetForm
        {...{ actor, t }}
        start={{
          projectId: d.project_id,
          revisionId: d.revision_id,
          drawingNo: d.drawingNo,
          revision: d.revision,
          basis: d.basis,
          lines: d.lines,
        }}
        sheet={d}
        back={() => edit(false)}
        done={() => {
          edit(false);
          refresh();
        }}
      />
    );
  const actions =
    d &&
    [
      d.canSend && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy || !d.lines.length}
          onClick={() => send(id + "/send", "POST", {}, refresh)}
        >
          {t("Send for approval")}
        </button>
      ),
      d.canEdit && (
        <button key="edit" type="button" onClick={() => edit(true)}>
          {t("Change")}
        </button>
      ),
      d.canRenew && (
        <button
          key="renew"
          type="button"
          onClick={() =>
            go(quantitiesPath, "All", "", d.project_id, { q: d.revision_id })
          }
        >
          {t("Correct in a new sheet")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="sitePage">
      <PageHeader
        title={d?.reference ?? t("Element quantities")}
        parent={t("Element quantities")}
        glyph={<Ruler />}
        t={t}
        back={back}
        status={null}
      />
      {!d ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteSplit siteScroll">
            <section className="siteCard">
              <DeskSection
                title={t("Quantities")}
                icon={Boxes}
                count={d.lines.length}
              >
                <Lines lines={d.lines} t={t} />
              </DeskSection>
            </section>
            <div className="siteList">
              <section className="siteCard">
                <DeskSection title={t("Sheet")} icon={FileText}>
                  <div className="siteHead">
                    <h3>
                      {revisionName(d)}
                      <small>{d.drawingTitle}</small>
                    </h3>
                    <State row={d} t={t} />
                  </div>
                  {d.sent_back && (
                    <p className="siteWarn" role="note">
                      {t("Sent back")} · {d.sent_back}
                    </p>
                  )}
                  <Facts
                    rows={[
                      [t("Figures from"), d.basis],
                      [t("Made by"), d.maker],
                      [
                        t("Approved"),
                        d.approver &&
                          d.approver + " · " + fullDate(d.approved_at),
                      ],
                    ]}
                  />
                  {refused}
                  {!phone && actions.length > 0 && (
                    <div className="siteButtons">{actions}</div>
                  )}
                </DeskSection>
              </section>
              {d.sent_at && (
                <ApprovalProtocol
                  docType={quantityType}
                  docId={d.id}
                  language={actor.language}
                  onChange={refresh}
                />
              )}
            </div>
          </div>
          {phone && <PhoneActionBar t={t}>{actions}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
function NewSheet({ revisionId, actor, back, open, t }) {
  const { data, error } = useServerData(true, "site/quantities/start", "", {
    revisionId,
  });
  if (!data)
    return (
      <div className="sitePage">
        <PageHeader
          title={t("Element quantities")}
          glyph={<Ruler />}
          t={t}
          back={back}
        />
        <ItemWait error={error} t={t} />
      </div>
    );
  if (data.openSheet)
    return (
      <div className="sitePage">
        <PageHeader
          title={t("Element quantities")}
          glyph={<Ruler />}
          t={t}
          back={back}
        />
        <p className="siteCard siteNote" role="status">
          {t("A sheet of this drawing is open already")}{" "}
          <button
            type="button"
            onClick={() => open(data.openSheet, data.projectId)}
          >
            {t("Open")}
          </button>
        </p>
      </div>
    );
  return (
    <SheetForm
      {...{ actor, t, back }}
      start={data}
      done={(d) => open(d.id, d.project_id)}
    />
  );
}
const milli = (text) => Math.round(Number(text) * 1000);
function SheetForm({ start, sheet = null, back, done, t }) {
  const { busy, send, error } = useSend("site/quantities", t),
    info = useServerData(!start.elements, "site/quantities/start", "", {
      revisionId: start.revisionId,
    }).data,
    elements = start.elements ?? info?.elements ?? [],
    [basis, write] = useState(start.basis),
    [lines, set] = useState(() =>
      start.lines.map((l) => ({ ...l, key: crypto.randomUUID() })),
    ),
    [line, ask] = useState(null);
  const save = () =>
    send(
      sheet ? "/" + sheet.id : "",
      sheet ? "PUT" : "POST",
      {
        ...(sheet
          ? { version: sheet.version }
          : { projectId: start.projectId, revisionId: start.revisionId }),
        basis,
        lines: lines.map(
          ({
            elementId,
            kind,
            itemId,
            material,
            grade,
            unit,
            milli: n,
            note,
          }) => ({
            elementId,
            kind,
            itemId: itemId || undefined,
            material,
            grade: grade || undefined,
            unit,
            milli: n,
            note: note || undefined,
          }),
        ),
      },
      done,
    );
  const buttons = [
    <button
      key="save"
      type="button"
      className="primary"
      disabled={busy || !basis.trim()}
      onClick={save}
    >
      {t("Save")}
    </button>,
    <button
      key="add"
      type="button"
      disabled={!elements.length}
      onClick={() => ask({ elementId: lines.at(-1)?.elementId })}
    >
      <Plus size={15} aria-hidden="true" />
      {t("Add line")}
    </button>,
  ];
  const phone = usePhone(699);
  return (
    <div className="sitePage">
      <PageHeader
        title={revisionName(start)}
        parent={t("Element quantities")}
        glyph={<Ruler />}
        t={t}
        back={back}
      />
      <section className="siteCard siteScroll">
        <DeskSection title={t("Quantities")} icon={Boxes} count={lines.length}>
          <div className="siteForm">
            <label>
              {t("Paper that the figures come from")}
              <input
                value={basis}
                maxLength={200}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          </div>
          {lines.length ? (
            <Lines
              lines={lines}
              t={t}
              edit={ask}
              remove={(l) => set(lines.filter((x) => x.key !== l.key))}
            />
          ) : (
            <p className="siteNote">
              {t("Add for each element the materials with their quantity")}
            </p>
          )}
          {error}
          {!phone && <div className="siteButtons">{buttons}</div>}
        </DeskSection>
      </section>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {line && (
        <LineForm
          {...{ line, elements, t }}
          projectId={start.projectId}
          close={() => ask(null)}
          done={(x) => {
            set(
              line.key
                ? lines.map((l) => (l.key === line.key ? x : l))
                : [...lines, x],
            );
            ask(null);
          }}
        />
      )}
    </div>
  );
}
function LineForm({ line, elements, projectId, close, done, t }) {
  const [kind, choose] = useState(line.kind ?? "STORE"),
    [item, pick] = useState(
      line.itemId
        ? {
            id: line.itemId,
            code: line.itemCode,
            name: line.material,
            unit: line.unit,
          }
        : null,
    ),
    [text, find] = useState(""),
    found = useServerData(
      kind === "STORE" && !item && text.trim().length > 1,
      "site/quantities/items",
      "",
      { projectId, q: text },
    ).data;
  return (
    <Overlay title={line.key ? "Change line" : "Add line"} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)),
            element = elements.find((x) => x.id === f.elementId);
          done({
            key: line.key ?? crypto.randomUUID(),
            elementId: element.id,
            elementCode: element.code,
            elementName: element.name,
            wbsCode: element.wbsCode,
            kind,
            itemId: kind === "STORE" ? (item?.id ?? null) : null,
            itemCode: kind === "STORE" ? (item?.code ?? null) : null,
            material: kind === "STORE" && item ? item.name : f.material,
            grade: f.grade || null,
            unit: f.unit,
            milli: milli(f.quantity),
            note: f.note || null,
          });
        }}
      >
        <div className="sitePair">
          <label>
            {t("Element")}
            <select name="elementId" required defaultValue={line.elementId}>
              {elements.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("How it comes")}
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {Object.entries(supplyKinds).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kind === "STORE" && item ? (
          <p className="sitePickedItem">
            <span>
              <b>{item.name}</b>
              <small>{item.code}</small>
            </span>
            <button type="button" onClick={() => pick(null)}>
              {t("Another item")}
            </button>
          </p>
        ) : (
          <>
            <label>
              {t("Material")}
              <input
                name="material"
                required
                maxLength={120}
                defaultValue={line.itemId ? "" : line.material}
                onChange={(e) => find(e.target.value)}
              />
            </label>
            {found?.length > 0 && (
              <ul className="siteRows siteFound">
                {found.slice(0, 6).map((x) => (
                  <li key={x.id}>
                    <button
                      type="button"
                      className="workRow sitePick"
                      onClick={() => pick(x)}
                    >
                      <b>{x.name}</b>
                      <small>
                        {x.code} · {x.unit}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {kind === "STORE" && (
              <p className="siteNote">
                {t(
                  "Pick the item of the item list. Without a code Stores cannot be asked for it.",
                )}
              </p>
            )}
          </>
        )}
        <div className="sitePair">
          <label>
            {t("Quantity")}
            <input
              name="quantity"
              type="number"
              inputMode="decimal"
              min="0.001"
              step="0.001"
              required
              defaultValue={line.milli ? line.milli / 1000 : ""}
            />
          </label>
          <label>
            {t("Unit")}
            <input
              key={item?.id}
              name="unit"
              required
              maxLength={20}
              defaultValue={
                line.unit ?? item?.unit ?? (kind === "CONCRETE" ? "m³" : "")
              }
            />
          </label>
        </div>
        <div className="sitePair">
          <label>
            {t("Grade")}
            <input
              name="grade"
              maxLength={40}
              required={kind === "CONCRETE"}
              defaultValue={line.grade ?? ""}
            />
          </label>
          <label>
            {t("Line of the paper")}
            <input name="note" maxLength={200} defaultValue={line.note ?? ""} />
          </label>
        </div>
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary">{t("Take over")}</button>
        </div>
      </form>
    </Overlay>
  );
}
