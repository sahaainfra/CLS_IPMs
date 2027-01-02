// Extra and substituted items and changes of scope (ERP-137): the instruction behind each,
// the rate from its analysis, the client's decision, and the subcontractor beside it.
import { useEffect, useState } from "react";
import { CirclePlus, HardHat, Plus, Ruler, TriangleAlert } from "lucide-react";
import { extrasPath, instructionsPath, itemKinds, notRecoverable, outcomes } from "../../../shared/billDeviation";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, uploadAll, useSend } from "../qa/testParts";
import { shortDay } from "../site/deskParts";
import { milliOf, money, much, plain } from "./bookParts";
import { AnswerForm, FileLink, Known, ItemWord, Pages, PaperFlow, SendForm, VariationTabs, Wait } from "./deviationParts";
import { percent } from "./deductionParts";
import { variationText } from "./deviationWords";
const api = "bill/extra-items",
  isScope = (x) => x.kind === "CHANGE_OF_SCOPE",
  paiseOf = (text) => (/^\s*\d{1,12}(\.\d{1,2})?\s*$/.test(text ?? "") ? Math.round(Number(text) * 100) : null),
  shown = (paise) => (paise === null || paise === undefined ? "" : String(paise / 100)),
  rated = (x) => (isScope(x) ? null : much(x.quantityMilli, x.unit) + " × " + money(x.ratePaise)),
  from = (x) => (x.instruction ? [x.instruction.reference, x.instruction.documentRef, shortDay(x.instruction.givenOn)].filter(Boolean).join(" · ") : null),
  beside = (w) => [w.reference, w.firm].join(" · ");
export default function ExtraItems({ actor, go, route, scope, hasPath }) {
  const t = variationText(actor.language),
    phone = usePhone(),
    project = scope && scope !== "all" ? scope : "all",
    [turn, bump] = useState(0),
    [page, change] = useState(1),
    [form, open] = useState(null),
    { data, error } = useServerData(true, api, "", { projectId: project, ...(route.id && { id: route.id }), ...(page > 1 && { page }) }, String(turn), true),
    asked = !route.id && route.q?.startsWith("new.") ? route.q.slice(4) : "",
    close = () => {
      open(null);
      if (asked) go(extrasPath, "All", "", scope);
    },
    refresh = () => bump((n) => n + 1),
    done = () => {
      open(null);
      refresh();
    },
    one = route.id && data?.rows[0],
    choices = data?.choices ?? [],
    add = choices.length > 0 && !route.id && (
      <button type="button" className="primary" onClick={() => open({ edit: null })}>
        <Plus size={16} aria-hidden="true" />
        {t("New item")}
      </button>
    ),
    sheet = { actor, close, done, t, today: data?.today, choices },
    props = { actor, go, hasPath, open, refresh, t, data };
  useEffect(() => {
    if (asked && data) open({ edit: null, instructionId: asked });
  }, [asked, !data]);
  return (
    <div className="sitePage bookPage cbPage varPage">
      <PageHeader
        title={t(route.id ? "Extra item" : "Deviations and extra items")}
        parent={t(route.id ? "Extra items" : "Client billing")}
        glyph={<CirclePlus />}
        t={t}
        back={() => (route.id ? go(extrasPath, "All", "", scope) : go(hasPath("/bill/home") ? "/bill/home" : "/home", "All", "", scope))}
        primary={add || null}
        phoneAction
      />
      {!route.id && <VariationTabs path={extrasPath} {...{ go, scope, hasPath, t }} />}
      {!data ? (
        <Wait error={error} t={t} />
      ) : one ? (
        <One key={one.id} x={one} {...props} />
      ) : (
        <div className="siteScroll siteList">
          <List {...props} {...{ phone, page, change }} />
          {data.notRecoverable.length > 0 && <Lost list={data.notRecoverable} t={t} />}
        </div>
      )}
      {phone && add && <PhoneActionBar t={t}>{[add]}</PhoneActionBar>}
      {form && "edit" in form && <ItemForm old={form.edit} instructionId={form.instructionId} {...sheet} done={(x) => (form.edit ? done() : go(extrasPath, "All", x.id, x.projectId))} />}
      {form?.send && <SendForm x={form.send} path={api} {...sheet} />}
      {form?.answer && (isScope(form.answer) ? <ScopeAnswer x={form.answer} {...sheet} /> : <ItemAnswer x={form.answer} {...sheet} />)}
      {form?.link && <WorkForm x={form.link} {...sheet} />}
      {form?.measure && <MeasureForm x={form.measure} {...sheet} />}
    </div>
  );
}
const Beside = ({ w, t }) =>
  w ? (
    <>
      {beside(w)}
      <small>
        {money(w.ratePaise)} / {w.unit}
      </small>
      {w.word && <small data-tone="bad">{t(w.word)}</small>}
    </>
  ) : (
    "—"
  );
function List({ data, go, phone, page, change, t }) {
  const open = (x) => go(extrasPath, "All", x.id, x.projectId);
  return (
    <section className="siteCard" data-extras={data.total}>
      {!data.rows.length ? (
        <p className="siteNote" role="status">
          {t("No extra item yet")}
        </p>
      ) : phone ? (
        <ul className="siteRows varStack">
          {data.rows.map((x) => (
            <li key={x.id}>
              <button type="button" className="workRow sitePick deskRow" data-extra={x.reference} onClick={() => open(x)}>
                <span>
                  <small>
                    {x.reference} · {t(outcomes[x.kind])}
                  </small>
                  <b>{x.description}</b>
                  {rated(x) && <small>{rated(x)}</small>}
                  {from(x) && <small>{from(x)}</small>}
                  {x.work && (
                    <small>
                      {beside(x.work)} · {money(x.work.ratePaise)} / {x.work.unit}
                    </small>
                  )}
                </span>
                <span className="bookEnd">
                  <b>{money(x.approvedPaise ?? x.amountPaise)}</b>
                  <ItemWord x={x} t={t} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rfiTable cbTable varTable">
          <table>
            <thead>
              <tr>
                <th>{t("Item")}</th>
                <th>{t("Comes from")}</th>
                <th className="bookNumber">{t("Amount")}</th>
                <th>{t("Subcontractor beside")}</th>
                <th>{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((x) => (
                <tr key={x.id} data-extra={x.reference}>
                  <th scope="row">
                    <button type="button" className="rfiOpen" onClick={() => open(x)}>
                      {x.reference}
                    </button>{" "}
                    {x.description}
                    <small>{[t(outcomes[x.kind]), rated(x)].filter(Boolean).join(" · ")}</small>
                  </th>
                  <td>{from(x) ?? "—"}</td>
                  <td className="bookNumber">{money(x.approvedPaise ?? x.amountPaise)}</td>
                  <td>
                    <Beside w={x.work} t={t} />
                  </td>
                  <td>
                    <ItemWord x={x} t={t} />
                    {x.sentOn && x.state === "WITH_CLIENT" && (
                      <small>
                        {t("Sent on")} {shortDay(x.sentOn)}
                      </small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pages data={data} page={page} turn={change} t={t} />
    </section>
  );
}
// Work that a subcontractor is paid for and that no instruction of the client stands behind.
const Lost = ({ list, t }) => (
  <section className="siteCard" data-not-recoverable={list.length}>
    <DeskSection title={t("Extra work of subcontractors without an instruction")} icon={TriangleAlert} count={list.length}>
      <ul className="bookDays">
        {list.map((w) => (
          <li key={w.id} data-work={w.reference}>
            <span>
              <b>{w.description}</b>
              <small>{beside(w)}</small>
              <small>
                {much(w.quantityMilli, w.unit)} × {money(w.ratePaise)}
              </small>
              <small data-tone="bad">{t(notRecoverable)}</small>
            </span>
            <span className="bookFigure">
              <b>{money(w.amountPaise)}</b>
            </span>
          </li>
        ))}
      </ul>
    </DeskSection>
  </section>
);
function One({ x, actor, go, hasPath, open, refresh, t }) {
  const { busy, run, error } = useSend(t),
    hash = (link) => () => {
      location.hash = "#" + link;
    },
    buttons = [
      x.can.submit && (
        <button key="submit" type="button" className="primary" disabled={busy} onClick={() => run((send) => send(`${api}/${x.id}/submit`, {}), refresh)}>
          {t("Send for approval")}
        </button>
      ),
      x.can.edit && (
        <button key="edit" type="button" onClick={() => open({ edit: x })}>
          {t("Change")}
        </button>
      ),
      x.can.send && (
        <button key="send" type="button" className="primary" onClick={() => open({ send: x })}>
          {t("Send to the client")}
        </button>
      ),
      x.can.answer && (
        <button key="answer" type="button" className="primary" onClick={() => open({ answer: x })}>
          {t("Record the answer")}
        </button>
      ),
      x.can.measure && (
        <button key="measure" type="button" onClick={() => open({ measure: x })}>
          <Ruler size={16} aria-hidden="true" />
          {t("Measure this item")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="siteScroll siteList">
      <section className="siteCard" data-extra={x.reference} data-state={x.state}>
        <DeskSection title={x.reference} icon={CirclePlus} summary={t(outcomes[x.kind])}>
          <div className="siteHead">
            <h3>
              {x.description}
              <small>{rated(x)}</small>
            </h3>
            <ItemWord x={x} t={t} />
          </div>
          <Known
            rows={[
              [t("Amount"), money(x.amountPaise)],
              [
                t("Comes from"),
                x.instruction &&
                  (hasPath(instructionsPath) ? (
                    <button type="button" className="siteView" onClick={() => go(instructionsPath, "All", x.instruction.id, x.projectId)}>
                      {from(x)}
                    </button>
                  ) : (
                    from(x)
                  )),
              ],
              [
                t("Rate analysis"),
                x.analysis &&
                  (x.analysis.link ? (
                    <button type="button" className="siteView" onClick={hash(x.analysis.link)}>
                      {x.analysis.reference}
                    </button>
                  ) : (
                    x.analysis.reference
                  )),
              ],
              [t("Basis of the amount"), isScope(x) && x.rateBasis],
              [t("In place of"), x.replaces && `${x.replaces.code} ${x.replaces.name ?? ""} · ${money(x.replaces.ratePaise)} / ${x.replaces.unit}`],
              [t("Part of the contract"), x.part],
              [t("Sent on"), x.sentOn && [fullDate(x.sentOn), x.sentRef].filter(Boolean).join(" · ")],
              [t("Sent back"), x.sentBack],
              [t("Decided on"), x.decidedOn && fullDate(x.decidedOn)],
              [t("Approved by the client"), x.approvedPaise && [!isScope(x) && much(x.approvedMilli, x.unit) + " × " + money(x.approvedRatePaise), money(x.approvedPaise)].filter(Boolean).join(" · ")],
              [t("Document of the client"), x.file && <FileLink file={x.file} t={t} />],
              [t("Measured"), !isScope(x) && much(x.measuredMilli, x.unit)],
              [t("Billed"), x.billedPaise > 0 && money(x.billedPaise)],
              [t("Billed above the approved rate"), x.billedAbovePaise > 0 && money(x.billedAbovePaise)],
            ]}
          />
          {error}
          {buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
          <PaperFlow {...{ x, actor, refresh, t }} />
        </DeskSection>
      </section>
      {!isScope(x) && (
        <section className="siteCard" data-beside={x.work?.reference ?? ""}>
          <DeskSection title={t("Subcontractor beside")} icon={HardHat}>
            {x.work ? (
              <Known
                rows={[
                  [t("Work order"), beside(x.work)],
                  [t("Rate of the subcontractor"), money(x.work.ratePaise) + " / " + x.work.unit],
                  [t("Rate of the client"), money(x.approvedRatePaise ?? x.ratePaise) + " / " + x.unit],
                ]}
              />
            ) : (
              <p className="siteNote">{t("No work order does this item yet")}</p>
            )}
            <div className="siteButtons">
              {x.work && (
                <button type="button" className="siteView" onClick={hash(x.work.link)}>
                  {t("Open the work order")}
                </button>
              )}
              {x.can.link && (
                <button type="button" className="siteView" onClick={() => open({ link: x })}>
                  {t(x.work ? "Choose another line" : "Choose the line of the work order")}
                </button>
              )}
            </div>
          </DeskSection>
        </section>
      )}
    </div>
  );
}
// ---------- the forms ----------
function ItemForm({ old, instructionId = "", choices, close, done, t }) {
  const first = choices.find((c) => c.instructions.some((i) => i.id === instructionId)) ?? choices.find((c) => c.projectId === old?.projectId) ?? choices[0],
    [project, choose] = useState(first.projectId),
    c = choices.find((x) => x.projectId === project),
    notes = old?.instruction ? [{ id: old.instruction.id, reference: old.instruction.reference, description: old.description }, ...c.instructions] : c.instructions,
    [note, link] = useState(old?.instruction?.id ?? instructionId),
    asked = notes.find((i) => i.id === note),
    [kind, set] = useState(old?.kind ?? c.instructions.find((i) => i.id === instructionId)?.leadsTo ?? "EXTRA"),
    [analysis, rate] = useState(""),
    a = c.analyses.find((x) => x.id === analysis) ?? c.analyses.find((x) => x.reference === old?.analysis?.reference),
    scope = kind === "CHANGE_OF_SCOPE";
  return (
    <EntryForm
      wide
      title={t(old ? "Change" : "New item") + (old ? " · " + old.reference : "")}
      {...{ close, t }}
      done={(x) => done({ ...x, projectId: project })}
      save={(v, send) => {
        const quantityMilli = scope ? undefined : milliOf(v.quantity),
          amountPaise = scope ? paiseOf(v.amount) : undefined;
        if (quantityMilli === null) throw Error("Enter the quantity");
        if (amountPaise === null) throw Error("Enter the amount");
        if (!scope && !a) throw Error("Choose the rate analysis of this item");
        return send(
          old ? `${api}/${old.id}` : api,
          {
            projectId: project,
            version: old?.version,
            kind,
            instructionId: note || undefined,
            description: v.description,
            partId: v.part || undefined,
            ...(scope ? { amountPaise, rateBasis: v.basis } : { unit: a.unit, quantityMilli, analysisId: a.id, replacesLineId: v.replaces || undefined }),
          },
          old ? { method: "PUT" } : undefined,
        );
      }}
    >
      {!old && choices.length > 1 && (
        <label>
          {t("Project")}
          <select value={project} onChange={(e) => (choose(e.target.value), link(""))}>
            {choices.map((x) => (
              <option key={x.projectId} value={x.projectId}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="sitePair">
        <label>
          {t("Kind")}
          <select value={kind} onChange={(e) => set(e.target.value)} disabled={!!old && isScope(old)}>
            {itemKinds
              .filter((k) => !old || isScope(old) === (k === "CHANGE_OF_SCOPE"))
              .map((k) => (
                <option key={k} value={k}>
                  {t(outcomes[k])}
                </option>
              ))}
          </select>
        </label>
        <label>
          {t("Client instruction")}
          <select value={note} required={!scope} onChange={(e) => link(e.target.value)}>
            <option value="">{t("Choose")}</option>
            {notes.map((i) => (
              <option key={i.id} value={i.id}>
                {i.reference} · {i.description.slice(0, 50)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("Description")}
        <textarea name="description" key={asked?.id} rows={2} required maxLength={500} defaultValue={old?.description ?? asked?.description ?? ""} />
      </label>
      {scope ? (
        <div className="sitePair">
          <label>
            {t("Amount")} (₹)
            <input name="amount" inputMode="decimal" required defaultValue={shown(old?.amountPaise)} />
          </label>
          <label>
            {t("Basis of the amount")}
            <input name="basis" required maxLength={200} defaultValue={old?.rateBasis ?? ""} />
          </label>
        </div>
      ) : (
        <>
          <label>
            {t("Rate analysis")}
            <select value={a?.id ?? ""} required onChange={(e) => rate(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {c.analyses.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.reference} · {x.title} · {money(x.ratePaise)} / {x.unit}
                </option>
              ))}
            </select>
          </label>
          {!c.analyses.length && <p className="siteWarn">{t("The rate analysis is not released yet")}</p>}
          {a && (
            <p className="siteNote" data-rate={a.ratePaise}>
              {t("Rate from the analysis")} {money(a.ratePaise)} / {a.unit}
            </p>
          )}
          <label>
            {t("Provisional quantity")}
            {a ? ` (${a.unit})` : ""}
            <input name="quantity" inputMode="decimal" required defaultValue={plain(old?.quantityMilli)} />
          </label>
          {kind === "SUBSTITUTED" && (
            <label>
              {t("In place of")}
              <select name="replaces" required defaultValue={old?.replaces?.id ?? ""}>
                <option value="">{t("Choose")}</option>
                {c.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.code} · {i.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {c.parts.length > 1 && (
            <label>
              {t("Part of the contract")}
              <select name="part" required defaultValue={c.parts.find((p) => p.name === old?.part)?.id ?? ""}>
                <option value="">{t("Choose")}</option>
                {c.parts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="siteNote">
            {c.onAccount ? t("Before the approval the contract pays on account") + " " + percent(c.onAccount) : t("Nothing of it is billed before the client approves it.")}
          </p>
        </>
      )}
    </EntryForm>
  );
}
const Decision = ({ said, say, t }) => (
  <label>
    {t("Decision of the client")}
    <select value={said} onChange={(e) => say(e.target.value)}>
      <option value="APPROVED">{t("Approved")}</option>
      <option value="REJECTED">{t("Rejected")}</option>
    </select>
  </label>
);
function ItemAnswer({ x, t, ...sheet }) {
  const [said, say] = useState("APPROVED");
  return (
    <AnswerForm
      {...{ x, t, ...sheet }}
      path={api}
      read={(v) => {
        if (said === "REJECTED") return { answer: said };
        const approvedRatePaise = paiseOf(v.rate),
          approvedMilli = milliOf(v.quantity);
        if (approvedRatePaise === null || approvedMilli === null) throw Error("Check the approved rate and quantity");
        return { answer: said, approvedRatePaise, approvedMilli };
      }}
    >
      <Decision {...{ said, say, t }} />
      {said === "APPROVED" && (
        <div className="sitePair">
          <label>
            {t("Approved rate")} (₹ / {x.unit})
            <input name="rate" inputMode="decimal" required defaultValue={shown(x.ratePaise)} />
          </label>
          <label>
            {t("Approved quantity")} ({x.unit})
            <input name="quantity" inputMode="decimal" required defaultValue={plain(x.quantityMilli)} />
          </label>
        </div>
      )}
    </AnswerForm>
  );
}
// The ordered work becomes a part of the contract: by stages that are named here, or by its
// items.
function ScopeAnswer({ x, t, ...sheet }) {
  const [said, say] = useState("APPROVED"),
    [type, set] = useState("STAGE"),
    [stages, write] = useState([{ code: x.reference + "-1", name: "", weight: "100" }]),
    put = (n, k) => (e) => write(stages.map((s, i) => (i === n ? { ...s, [k]: e.target.value } : s))),
    total = stages.reduce((n, s) => n + (Number(s.weight) || 0), 0);
  return (
    <AnswerForm
      {...{ x, t, ...sheet }}
      path={api}
      read={(v) => {
        if (said === "REJECTED") return { answer: said };
        const approvedPaise = paiseOf(v.amount);
        if (approvedPaise === null) throw Error("Enter the amount");
        return {
          answer: said,
          approvedPaise,
          part: { name: v.part, type, ...(type === "STAGE" && { stages: stages.map((s) => ({ ...s, weight: Number(s.weight) })) }) },
        };
      }}
    >
      <Decision {...{ said, say, t }} />
      {said === "APPROVED" && (
        <>
          <div className="sitePair">
            <label>
              {t("Ordered amount")} (₹)
              <input name="amount" inputMode="decimal" required defaultValue={shown(x.amountPaise)} />
            </label>
            <label>
              {t("Name of the new part")}
              <input name="part" required maxLength={80} />
            </label>
          </div>
          <label>
            {t("How the new work is paid")}
            <select value={type} onChange={(e) => set(e.target.value)}>
              <option value="STAGE">{t("Stage payment")}</option>
              <option value="BOQ">{t("BOQ item rate")}</option>
            </select>
          </label>
          {type === "STAGE" && (
            <div className="varStages">
              {stages.map((s, n) => (
                <div className="varStage" key={n}>
                  <label>
                    {t("Code")}
                    <input required maxLength={40} value={s.code} onChange={put(n, "code")} />
                  </label>
                  <label>
                    {t("Stage")}
                    <input required maxLength={120} value={s.name} onChange={put(n, "name")} />
                  </label>
                  <label>
                    %
                    <input required inputMode="decimal" value={s.weight} onChange={put(n, "weight")} />
                  </label>
                </div>
              ))}
              <p className="siteNote" data-weight={total}>
                {t("All stages together")} {total.toLocaleString("en-IN", { maximumFractionDigits: 2 })} %
              </p>
              <div className="siteButtons">
                <button type="button" className="siteView" onClick={() => write([...stages, { code: x.reference + "-" + (stages.length + 1), name: "", weight: "" }])}>
                  {t("Add a stage")}
                </button>
                {stages.length > 1 && (
                  <button type="button" className="siteView" onClick={() => write(stages.slice(0, -1))}>
                    {t("Take out the last stage")}
                  </button>
                )}
              </div>
            </div>
          )}
          <p className="siteNote">{t("After the approval the new work is a part of the contract, and its value goes up.")}</p>
        </>
      )}
    </AnswerForm>
  );
}
const WorkForm = ({ x, choices, close, done, t }) => {
  const works = (choices.find((c) => c.projectId === x.projectId)?.works ?? []).filter((w) => w.unit === x.unit);
  return (
    <EntryForm
      title={t("Subcontractor beside") + " · " + x.reference}
      {...{ close, done, t }}
      save={(v, send) => send(`${api}/${x.id}/work-order`, { workOrderItemId: v.work || null, version: x.version }, { method: "PUT" })}
    >
      <label>
        {t("Line of the work order")}
        <select name="work" defaultValue={x.work?.id ?? ""}>
          <option value="">{t("None")}</option>
          {x.work && <option value={x.work.id}>{beside(x.work)}</option>}
          {works.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <p className="siteNote">{t("Only lines that are not in the client's BOQ and have the same unit.")}</p>
    </EntryForm>
  );
};
function MeasureForm({ x, actor, today, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Measure this item") + " · " + x.reference}
      {...{ close, done, t }}
      save={async (v, send) => {
        const quantityMilli = milliOf(v.quantity);
        if (!quantityMilli) throw Error("Enter a quantity");
        return send("bill/mb-entries", {
          projectId: x.projectId,
          extraItemId: x.id,
          template: "QTY",
          quantityMilli,
          place: v.place,
          measuredOn: v.on,
          photoIds: await uploadAll(actor, files),
        });
      }}
    >
      <label>
        {t("Quantity")} ({x.unit})
        <input name="quantity" inputMode="decimal" required />
      </label>
      <div className="sitePair">
        <label>
          {t("Measured on")}
          <input name="on" type="date" required max={today} defaultValue={today} />
        </label>
        <label>
          {t("Place")}
          <input name="place" required maxLength={200} />
        </label>
      </div>
      <FilePick {...{ actor, files, change, t }} projectId={x.projectId} label="Photos" />
      <p className="siteNote">{t("It goes into the client measurement book as a draft. Send it for check there.")}</p>
    </EntryForm>
  );
}
