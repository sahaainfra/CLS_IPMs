// The forms of a pour card: make one, tick the checks, give the permission, and the
// times of the pour. Nothing here is kept for later: every decision is taken online.
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { cardsApi, cubic, holdLine } from "./pourParts";
import { amount, fromField, shortDay, toField } from "./rfiParts";
import { Reason } from "./testForms";
import { EntryForm, FilePick, milli, uploadAll, useSend } from "./testParts";
import { WeatherLine } from "./weatherParts";
import { cementKinds } from "../../../shared/qaAdditions";
import { lineText } from "./words";
const Head = ({ d }) => (
  <p>
    <b>{d.reference}</b> · {d.title}
    <small>{[d.location, d.grade, cubic(d.volumeMilli)].join(" · ")}</small>
  </p>
);
const nowField = () => toField(new Date().toISOString());
const Moment = ({ name, label, start = nowField(), needed = true, t }) => (
  <label>
    {t(label)}
    <input name={name} type="datetime-local" required={needed} defaultValue={start} />
  </label>
);
// ---------- a new card ----------
export function NewCard({ actor, projectId, projects, close, done, t }) {
  const [project, choose] = useState(projectId !== "all" ? projectId : ""),
    { data, error } = useServerData(!!project, cardsApi + "/draft", "", { projectId: project }, "", false);
  return project && data ? (
    <CardForm key={project} {...{ actor, project, data, close, done, t }} />
  ) : (
    <Overlay title={t("Make a pour card")} close={close} t={t}>
      <div className="siteForm qaForm">
        {!project && (
          <label>
            {t("Project")}
            <select value={project} onChange={(e) => choose(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {projects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
        {error ? <p role="alert">{t(error.message ?? error)}</p> : project && <p role="status">{t("Loading")}</p>}
      </div>
    </Overlay>
  );
}
function CardForm({ project, data, t, ...props }) {
  const [key, place] = useState(data.places.length === 1 ? data.places[0].key : ""),
    [request, ask] = useState(""),
    [volume, fill] = useState(""),
    at = data.places.find((p) => p.key === key),
    chosen = data.requests.find((r) => r.id === request),
    [grade, setGrade] = useState(""),
    sets = useServerData(milli(volume) > 0, cardsApi + "/draft", "", { projectId: project, volumeMilli: milli(volume) }, "", false).data?.cubeSets,
    take = (id) => {
      const r = data.requests.find((x) => x.id === id);
      ask(id);
      if (r) {
        fill(String(r.quantityMilli / 1000));
        setGrade(r.grade);
      }
    };
  return (
    <EntryForm
      {...props}
      t={t}
      title={t("Make a pour card")}
      press="Make a pour card"
      save={(v, send) => {
        if (!at) throw Error("Name the place");
        return send(cardsApi, {
          projectId: project,
          title: v.title,
          element: v.element || undefined,
          wbsCode: at.wbsCode,
          activityId: at.activityId ?? undefined,
          location: at.location,
          grade,
          volumeMilli: milli(volume),
          plannedAt: fromField(v.plannedAt),
          requisitionId: request || undefined,
        });
      }}
    >
      {!data.places.length && (
        <p className="siteWarn" role="note">
          {t("No place waits for a pour card. The approved ITP plans the hold points first.")}
        </p>
      )}
      <label>
        {t("Place")}
        <select required value={key} onChange={(e) => place(e.target.value)}>
          <option value="">{t("Choose")}</option>
          {data.places.map((p) => (
            <option key={p.key} value={p.key}>
              {p.location} · {p.wbsCode}
            </option>
          ))}
        </select>
        {at && (
          <small>
            {at.steps.map((s) => t(s)).join(", ")} · {at.done} / {at.of} {t("Done")}
          </small>
        )}
      </label>
      <label>
        {t("Concrete request")}
        <select value={request} onChange={(e) => take(e.target.value)}>
          <option value="">{t("Comes later")}</option>
          {data.requests.map((r) => (
            <option key={r.id} value={r.id}>
              {[r.reference, r.title, r.grade, cubic(r.quantityMilli), shortDay(r.day)].join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Title")}
        <input name="title" required minLength={3} maxLength={200} defaultValue={at?.location ?? ""} key={key} />
      </label>
      <label>
        {t("Element")}
        <input name="element" maxLength={200} />
      </label>
      <div className="sitePair">
        <label>
          {t("Grade")}
          <input list="pourGrades" required maxLength={40} value={grade} readOnly={!!chosen} onChange={(e) => setGrade(e.target.value)} />
          <datalist id="pourGrades">
            {data.grades.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <label>
          {t("Volume") + ", m³"}
          <input type="number" inputMode="decimal" min="0.001" step="0.001" required value={volume} onChange={(e) => fill(e.target.value)} />
        </label>
      </div>
      <Moment name="plannedAt" label="Time of the pour" start={chosen ? chosen.day + "T" + (chosen.time ?? "07:00") : ""} key={"at" + request} t={t} />
      {sets > 0 && (
        <p className="siteNote" role="status">
          {t("Cube sets")}: {sets}
        </p>
      )}
    </EntryForm>
  );
}
// ---------- the check before the pour ----------
export function CheckForm({ d, actor, close, done, t }) {
  const [ticks, set] = useState({}),
    { busy, run, error } = useSend(t),
    needed = d.checkLines.length,
    good = (l) => {
      const x = ticks[l.key];
      return !!x?.ok && (l.kind !== "VALUE" || (x.value ?? "") !== "") && (!l.photo || x.files?.length > 0);
    },
    ready = d.checkLines.filter(good).length,
    put = (key, more) => set({ ...ticks, [key]: { ...ticks[key], ...more } }),
    submit = (e) => {
      e.preventDefault();
      run(async (send) => {
        const checks = [];
        for (const l of d.checkLines) {
          const x = ticks[l.key],
            photoIds = await uploadAll(actor, x.files ?? []);
          checks.push(
            l.kind === "VALUE" || photoIds.length
              ? { key: l.key, ...(l.kind === "VALUE" && { valueMilli: milli(x.value) }), photoIds }
              : l.key,
          );
        }
        return send(`${cardsApi}/${d.id}/check`, { version: d.version, checks });
      }, done);
    };
  return (
    <Overlay title={t("Check before the pour")} close={close} t={t}>
      <form className="siteForm qaForm" onSubmit={submit}>
        <Head d={d} />
        <p className="siteNote" role="status">
          {ready} / {needed}
        </p>
        <ul className="pourChecks">
          {d.checkLines.map((l) => (
            <li key={l.key} data-check={l.key}>
              <label>
                <input type="checkbox" checked={!!ticks[l.key]?.ok} onChange={(e) => put(l.key, { ok: e.target.checked })} />
                <span>
                  {lineText(l, t)}
                  {l.kind === "VALUE" && (
                    <small>
                      {[
                        l.least !== null && l.least !== undefined && t("At least") + " " + amount(l.least),
                        l.most !== null && l.most !== undefined && t("At most") + " " + amount(l.most),
                      ]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      {l.unit}
                    </small>
                  )}
                </span>
              </label>
              {l.kind === "VALUE" && (
                <input
                  type="number"
                  step="0.001"
                  inputMode="decimal"
                  aria-label={lineText(l, t) + " (" + l.unit + ")"}
                  value={ticks[l.key]?.value ?? ""}
                  onChange={(e) => put(l.key, { value: e.target.value })}
                />
              )}
              {l.photo && (
                <FilePick
                  {...{ actor, t }}
                  projectId={d.projectId}
                  label="Photo needed"
                  files={ticks[l.key]?.files ?? []}
                  change={(files) => put(l.key, { files })}
                />
              )}
            </li>
          ))}
        </ul>
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || ready < needed}>
            {t("Checked, send on")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// ---------- the steps ----------
const sendTo = (d, act, more = {}) => (v, send) => send(`${cardsApi}/${d.id}/${act}`, { version: d.version, ...more });
export const SendForm = ({ d, ...props }) => (
  <EntryForm {...props} title={props.t("Send for check")} press="Send for check" save={sendTo(d, "submit")}>
    <Head d={d} />
    <p className="siteNote">{props.t("The Quality Engineer checks at the element, then the Project Manager gives the pouring permission.")}</p>
  </EntryForm>
);
export const ReleaseForm = ({ d, ...props }) => (
  <EntryForm {...props} title={props.t("Give pouring permission")} press="Give pouring permission" save={(v, send) => send(`${cardsApi}/${d.id}/release`, { version: d.version, comment: v.reason || undefined })}>
    <Head d={d} />
    <ul className="siteChanges">
      {d.points.map((p) => (
        <li key={p.id}>
          {p.title}
          <small>{p.request}</small>
        </li>
      ))}
    </ul>
    {d.weather && <WeatherLine w={d.weather} t={props.t} />}
    {d.weather && !d.weather.settled && <Reason t={props.t} label="Why the pour goes on with this weather" />}
    <p className="siteNote">{props.t("Every request is read again at this moment. Then the plant may release the concrete.")}</p>
  </EntryForm>
);
export const ReturnForm = ({ d, ...props }) => (
  <EntryForm {...props} title={props.t("Send back")} press="Send back" save={(v, send) => send(`${cardsApi}/${d.id}/return`, { version: d.version, comment: v.reason })}>
    <Head d={d} />
    <Reason t={props.t} />
  </EntryForm>
);
export const StartForm = ({ d, ...props }) => (
  <EntryForm {...props} title={props.t("Start the pour")} press="Start the pour" save={(v, send) => send(`${cardsApi}/${d.id}/start`, { version: d.version, at: fromField(v.at) })}>
    <Head d={d} />
    <Moment name="at" label="Start of the pour" t={props.t} />
  </EntryForm>
);
export const FinishForm = ({ d, ...props }) => {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t("End the pour")}
      press="End the pour"
      save={(v, send) =>
        send(`${cardsApi}/${d.id}/finish`, {
          version: d.version,
          at: fromField(v.at),
          ...(v.curingAt && { curingAt: fromField(v.curingAt) }),
          ...(v.cement && { cement: v.cement }),
          ...(!d.loads && { volumeMilli: milli(v.volume) }),
        })
      }
    >
      <Head d={d} />
      <Moment name="at" label="End of the pour" t={t} />
      {d.loads ? (
        <p className="siteNote" role="note">
          {t("Volume from the tickets")}: {cubic(d.loads.acceptedMilli)}
        </p>
      ) : (
        <label>
          {t("Volume") + ", m³"}
          <input name="volume" type="number" inputMode="decimal" min="0.001" step="0.001" required />
        </label>
      )}
      {d.curingAsks && (
        <label>
          {t("Cement of this concrete")}
          <select name="cement" defaultValue="">
            <option value="">{t("Not known, the longer curing counts")}</option>
            {Object.entries(cementKinds).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!d.curingFrom && <Moment name="curingAt" label="Start of the curing, if it began" start="" needed={false} t={t} />}
      {d.cubeSetsTaken < d.cubeSetsPlanned && (
        <p className="siteWarn" role="note">
          {t("Cube sets")}: {d.cubeSetsTaken} / {d.cubeSetsPlanned}. {t("The missing sets stay in the test tracker as not cast.")}
        </p>
      )}
    </EntryForm>
  );
};
export const CuringForm = ({ d, ...props }) => (
  <EntryForm {...props} title={props.t("Start of the curing")} press="Save" save={(v, send) => send(`${cardsApi}/${d.id}/curing`, { at: fromField(v.at) })}>
    <Head d={d} />
    <Moment name="at" label="Start of the curing" t={props.t} />
  </EntryForm>
);
export function RequestForm({ d, ...props }) {
  const { t } = props,
    { data } = useServerData(true, cardsApi + "/draft", "", { projectId: d.projectId }, "", false),
    plain = (x) => x.replace(/\s/g, ""),
    rows = (data?.requests ?? []).filter((r) => plain(r.grade) === plain(d.grade));
  return (
    <EntryForm {...props} title={t("Concrete request")} press="Save" save={(v, send) => send(`${cardsApi}/${d.id}/request`, { version: d.version, requisitionId: v.request })}>
      <Head d={d} />
      <label>
        {t("Concrete request")}
        <select name="request" required defaultValue="">
          <option value="">{t("Choose")}</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {[r.reference, r.title, cubic(r.quantityMilli), shortDay(r.day)].join(" · ")}
            </option>
          ))}
        </select>
      </label>
      {data && !rows.length && <p className="siteNote">{t("No request of this grade waits for a card. Ask for the concrete first.")}</p>}
    </EntryForm>
  );
}
export function CubesForm({ d, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]),
    loads = (d.loads?.rows ?? []).filter((x) => ["ARRIVED", "RECEIVED"].includes(x.state));
  return (
    <EntryForm
      {...props}
      title={t("Cube set")}
      press="Save"
      save={async (v, send) =>
        send("qa/cubes", {
          projectId: d.projectId,
          pourCardId: d.id,
          ticketId: v.ticket || undefined,
          castAt: fromField(v.at),
          photoIds: await uploadAll(actor, files),
        })
      }
    >
      <Head d={d} />
      <p className="siteNote" role="note">
        {t("Set")} {d.cubeSetsTaken + 1} / {d.cubeSetsPlanned}
      </p>
      {loads.length > 0 && (
        <label>
          {t("Load")}
          <select name="ticket" required defaultValue={loads.at(-1).id}>
            {loads.map((x) => (
              <option key={x.id} value={x.id}>
                {[x.number, x.truck, x.slumpMilli !== null && x.slumpMilli / 1000 + " mm"].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
      )}
      <Moment name="at" label="Cast at" t={t} />
      <FilePick {...{ actor, files, t }} projectId={d.projectId} label="Photo of the cubes" change={setFiles} />
    </EntryForm>
  );
}
export const waitsFor = (d, t) =>
  d.holds.length ? t("Waits for") + " " + (d.holds.find((h) => h.request)?.request ?? holdLine(d.holds[0], t)) : "";
