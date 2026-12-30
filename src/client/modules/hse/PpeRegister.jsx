// Who has which PPE, when it is replaced, what was lost or damaged and what the bill
// of the subcontractor takes back. The kits and the items stand on a view of their own.
import { useState } from "react";
import { CalendarDays, PackageCheck, Pencil, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { ppeIssuePath, ppeLists, ppeRegisterPath, ppeStates, ppeTerms } from "../../../shared/hsePpe";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, FilePick, uploadAll } from "../qa/testParts";
import { Facts, rupees, shortDay } from "../site/deskParts";
import { Pages, useTop, Wait } from "./workerParts";
import "./hsePpe.css";
import { hseText } from "./words";
const tones = { Overdue: "bad", "Returned damaged": "bad", Lost: "bad", "In use": "good" };
const Word = ({ x, t }) => (
  <span className="siteState" data-tone={tones[x.word]}>
    {t(x.word)}
  </span>
);
const who = (x) => [x.code, x.worker].filter(Boolean).join(" · ");
const recovery = (x, t) => (x.recovery ? [t(x.recovery.word), x.recovery.bill].filter(Boolean).join(" · ") : "—");
export default function PpeRegister({ actor, go, route, scope, hasPath }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    kits = route.q === "kits",
    show = (q) => go(ppeRegisterPath, "All", "", project, q ? { q } : {}),
    issue = hasPath(ppeIssuePath) && !kits && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => go(ppeIssuePath, "All", "", project)}>
        <PackageCheck size={16} aria-hidden="true" />
        {t("Issue PPE")}
      </button>
    ),
    other = !kits && (
      <button type="button" className={phone ? "" : "siteView"} onClick={() => show("kits")}>
        {t("Kits and items")}
      </button>
    );
  useTop(route.q);
  return (
    <div className="sitePage hsePpe">
      <PageHeader
        title={t(kits ? "Kits and items" : "PPE register")}
        parent={t(kits ? "PPE register" : "Safety")}
        glyph={<ShieldCheck />}
        t={t}
        back={() => (kits ? show("") : go("/home", "All", "", scope))}
        primary={phone ? null : issue || null}
        secondary={phone ? null : other || null}
      />
      {kits ? <Kits {...{ project, t }} /> : <Register {...{ actor, go, hasPath, project, t }} />}
      {phone && (issue || other) && (
        <PhoneActionBar t={t}>
          {issue}
          {other}
        </PhoneActionBar>
      )}
    </div>
  );
}
function Register({ actor, go, hasPath, project, t }) {
  const [list, pick] = useState("all"),
    [search, find] = useState(""),
    [party, narrow] = useState(""),
    [page, turn] = useState(1),
    [version, bump] = useState(0),
    [open, show] = useState(null),
    rowsOnly = usePhone(1023),
    { data, error } = useServerData(
      true,
      "hse/ppe-register",
      "",
      {
        projectId: project,
        list,
        ...(search && { q: search }),
        ...(party && { subcontractorId: party }),
        ...(page > 1 && { page }),
      },
      String(version),
      true,
    ),
    both = data?.projects.length > 1,
    first = (fn) => (value) => {
      turn(1);
      fn(value);
    };
  return (
    <div className="siteScroll hseStack">
      {data?.projects.map((p) => <Figures key={p.code} {...{ p, both, t }} />)}
      <Toolbar
        t={t}
        filterSheet
        active={!!party}
        search={
          <input
            type="search"
            placeholder={t("Search PPE")}
            aria-label={t("Search PPE")}
            value={search}
            onChange={(e) => first(find)(e.target.value)}
          />
        }
        filters={
          <div className="siteForm">
            <label>
              {t("Subcontractor")}
              <select value={party} onChange={(e) => first(narrow)(e.target.value)}>
                <option value="">{t("All")}</option>
                <option value="OWN">{t("Our own workers")}</option>
                {(data?.parties ?? []).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={() => first(narrow)("")}>
              {t("Clear")}
            </button>
          </div>
        }
        tabs={
          <DeskTabs label={t("Filters")}>
            {Object.entries(ppeLists).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={list === k} data-list={k} onClick={() => first(pick)(k)}>
                {t(label)} {data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && <ApiState error={error} t={t} />}
      {!data ? (
        !error && <p role="status">{t("Loading")}</p>
      ) : (
        <>
          <section className="siteCard" data-total={data.total}>
            {!data.rows.length ? (
              <p className="siteNote" role="status">
                {t("No PPE here")}
              </p>
            ) : rowsOnly ? (
              <ul className="siteRows">
                {data.rows.map((x) => (
                  <li key={x.id}>
                    <button type="button" className="workRow sitePick deskRow" data-piece={x.id} onClick={() => show(x)}>
                      <span>
                        <small>{[both && x.projectId, who(x), x.party ?? t("Our own worker")].filter(Boolean).join(" · ")}</small>
                        <b>{[t(x.ppe), x.size].filter(Boolean).join(" · ")}</b>
                        <small>
                          {[
                            t("Issued") + " " + shortDay(x.day),
                            x.dueOn && t("replace on") + " " + shortDay(x.dueOn),
                            x.recovery && recovery(x, t),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <Word x={x} t={t} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="hseTable">
                <table>
                  <thead>
                    <tr>
                      {["Worker", "Equipment", "Subcontractor", "Issued", "Replace on", "Status", "Recovery"].map((h) => (
                        <th key={h}>{t(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((x) => (
                      <tr key={x.id} data-piece={x.id}>
                        <th scope="row">
                          <button type="button" className="hseOpen" onClick={() => show(x)}>
                            {x.code}
                          </button>
                          <small>{[both && x.projectId, x.worker, t(x.trade)].filter(Boolean).join(" · ")}</small>
                        </th>
                        <td>{[t(x.ppe), x.size].filter(Boolean).join(" · ")}</td>
                        <td>{x.party ?? t("Our own worker")}</td>
                        <td>
                          {fullDate(x.day)}
                          <small>{x.slip}</small>
                        </td>
                        <td>{x.dueOn ? fullDate(x.dueOn) : "—"}</td>
                        <td>
                          <Word x={x} t={t} />
                        </td>
                        <td>{recovery(x, t)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pages {...{ data, page, turn, t }} />
          </section>
          <div className="siteList hseTwo">
            {data.projects.map((p) => (
              <Month key={p.code} {...{ p, both, t }} />
            ))}
            {data.projects.map((p) => (
              <Without key={p.code} {...{ p, both, t }} />
            ))}
          </div>
        </>
      )}
      {open && (
        <Piece
          {...{ actor, t }}
          x={open}
          slip={hasPath(ppeIssuePath) ? () => go(ppeIssuePath, "All", open.slipId, open.projectId) : null}
          close={() => show(null)}
          done={() => {
            show(null);
            bump((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
const Figures = ({ p, both, t }) => (
  <dl className="stats qaCounts hseCounts" aria-label={p.name} data-project={p.code}>
    {[
      ["issued", "Issued this month", p.issued + (p.amountPaise === null ? "" : " · " + rupees(p.amountPaise))],
      ["due", "Due this week", p.due],
      ["overdue", "Overdue", p.overdue],
      ["without", "Here without the whole kit", p.withoutKit.count],
    ].map(([key, label, value]) => (
      <div key={key} data-count={key} data-tone={key !== "issued" && key !== "due" && value ? "bad" : undefined}>
        <dt>{(both ? p.code + " · " : "") + t(label)}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
const Month = ({ p, both, t }) => (
  <section className="siteCard siteTable" data-month={p.code}>
    <DeskSection title={t("Issued this month") + (both ? " · " + p.code : "")} icon={CalendarDays} count={p.month.length} initial={!both}>
      {!p.month.length ? (
        <p className="siteNote">{t("Nothing was issued this month")}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{t("Equipment")}</th>
              <th>{t("Subcontractor")}</th>
              <th className="num">{t("Pieces")}</th>
              {p.amountPaise !== null && <th className="num">{t("Amount")}</th>}
            </tr>
          </thead>
          <tbody>
            {p.month.map((x) => (
              <tr key={x.ppe + x.party}>
                <th scope="row">{t(x.ppe)}</th>
                <td data-name={t("Subcontractor")}>{x.party ?? t("Our own workers")}</td>
                <td data-name={t("Pieces")} className="num">
                  {x.count}
                </td>
                {p.amountPaise !== null && (
                  <td data-name={t("Amount")} className="num">
                    {rupees(x.amountPaise)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DeskSection>
  </section>
);
const Without = ({ p, both, t }) => (
  <section className="siteCard" data-without={p.withoutKit.count}>
    <DeskSection title={t("Here without the whole kit") + (both ? " · " + p.code : "")} icon={ShieldAlert} count={p.withoutKit.count} initial={!both}>
      {!p.withoutKit.count && <p className="siteNote">{t("Everyone who came in today has the kit")}</p>}
      <ul className="siteRows">
        {p.withoutKit.rows.map((w) => (
          <li key={w.code} className="hseRow" data-worker={w.code}>
            <span>
              <b>{w.code}</b>
              <small>{[t(w.trade), w.party ?? t("Our own worker")].join(" · ")}</small>
              <small>
                {t("Needs")} {w.missing.map((x) => t(x)).join(", ")}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </DeskSection>
  </section>
);
// ---------- one piece ----------
function Piece({ actor, x, slip, close, done, t }) {
  const [state, choose] = useState(""),
    [files, change] = useState([]);
  if (state)
    return (
      <EntryForm
        title={t(ppeStates[state]) + " · " + t(x.ppe)}
        {...{ close, done, t }}
        save={async (v, send) => {
          if (state !== "RETURNED" && !files.length) throw Error("Add a photo");
          const photoIds = await uploadAll(
            actor,
            files.map((f) => ({ ...f, photo: { ...f.photo, facts: { ...f.photo.facts, projectId: x.projectId, purpose: "OTHER" } } })),
          );
          return send(`hse/ppe-register/${x.id}/close`, { version: x.version, state, reason: v.reason || null, photoIds });
        }}
      >
        <p>
          {t(
            state === "RETURNED"
              ? "It goes back into stock with the return note of Stores on the same slip."
              : x.party
                ? "The next bill of the subcontractor takes it back at the issue rate, unless that is done already."
                : "It is not on any bill.",
          )}
        </p>
        <label>
          {t("Reason")}
          <textarea name="reason" maxLength={300} required={state !== "RETURNED"} />
        </label>
        <FilePick {...{ actor, files, change, t }} projectId={x.projectId} label="Photo" many={false} />
      </EntryForm>
    );
  return (
    <Overlay title={t(x.ppe) + " · " + x.code} close={close} t={t}>
      <Facts
        rows={[
          [t("Worker"), [x.worker, t(x.trade)].filter(Boolean).join(" · ")],
          [t("Subcontractor"), x.party ?? t("Our own worker")],
          [t("Item"), [x.item, x.size].filter(Boolean).join(" · ")],
          [t("Slip"), x.slip],
          [t("Issued"), fullDate(x.day)],
          [t("Replace on"), x.dueOn && fullDate(x.dueOn)],
          [t("Status"), t(x.word)],
          [t("Reason"), x.reason],
          [t("The worker confirms"), t(x.confirmed ? "Confirmed" : "Waiting")],
          [t("Work order"), x.workOrder],
          [t("PPE of the workers"), x.term && t(ppeTerms[x.term])],
          [t("Recovery"), x.recovery && recovery(x, t)],
          [t("Amount"), x.valuePaise === null ? null : rupees(x.valuePaise)],
        ]}
      />
      <div className="siteButtons">
        {x.canClose &&
          ["RETURNED", "DAMAGED", "LOST"].map((k) => (
            <button key={k} type="button" onClick={() => choose(k)}>
              {t(ppeStates[k])}
            </button>
          ))}
        {slip && (
          <button type="button" onClick={slip}>
            {t("Open the slip")}
          </button>
        )}
      </div>
    </Overlay>
  );
}
// ---------- kits and items ----------
function Kits({ project, t }) {
  const [chosen, choose] = useState(""),
    sites = useServerData(project === "all", "hse/ppe-register", "", { projectId: "all", size: 1 }).data?.projects ?? [],
    one = project === "all" ? chosen || sites[0]?.code || "" : project,
    [version, bump] = useState(0),
    [form, open] = useState(null),
    { data, error } = useServerData(!!one, "hse/ppe-kits", "", { projectId: one }, String(version), true),
    close = () => open(null),
    done = () => {
      close();
      bump((n) => n + 1);
    };
  if (!data) return <Wait error={error} t={t} />;
  const { edit } = data.can;
  return (
    <>
      {sites.length > 1 && (
        <label className="siteForm ppeSite">
          {t("Project")}
          <select value={one} onChange={(e) => choose(e.target.value)}>
            {sites.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="siteList hseTwo">
        <section className="siteCard" data-items={data.items.length}>
          <DeskSection title={t("Items of Stores")} icon={PackageCheck} count={data.items.length}>
            {edit && (
              <div className="siteButtons">
                <button type="button" onClick={() => open({ item: {} })}>
                  <Plus size={15} aria-hidden="true" />
                  {t("Add item")}
                </button>
              </div>
            )}
            {!data.items.length && <p className="siteNote">{t("No item is entered yet")}</p>}
            <ul className="siteRows">
              {data.items.map((x) => (
                <li key={x.id} className="hseRow" data-item={x.code}>
                  <span>
                    <b>{[t(x.ppe), x.size].filter(Boolean).join(" · ")}</b>
                    <small>
                      {x.code} · {x.name}
                    </small>
                    <small>
                      {[
                        x.replaceDays ? `${t("Replaced after days")} ${x.replaceDays}` : t("No fixed life"),
                        ...data.stores.filter((p) => x.stock[p.id] > 0).map((p) => `${p.name} ${x.stock[p.id] / 1000} ${t(x.unit)}`),
                      ].join(" · ")}
                    </small>
                  </span>
                  {edit && (
                    <button type="button" className="siteView" onClick={() => open({ item: x })}>
                      <Pencil size={15} aria-hidden="true" />
                      {t("Change")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
        <section className="siteCard" data-kits={data.kits.length}>
          <DeskSection title={t("Kit of each trade")} icon={ShieldCheck} count={data.kits.length}>
            {edit && (
              <div className="siteButtons">
                <button type="button" onClick={() => open({ kit: {} })}>
                  <Plus size={15} aria-hidden="true" />
                  {t("Add kit")}
                </button>
              </div>
            )}
            {!data.kits.length && <p className="siteNote">{t("No kit is entered yet")}</p>}
            <ul className="siteRows">
              {data.kits.map((x) => (
                <li key={x.id} className="hseRow" data-kit={x.trade || "ALL"}>
                  <span>
                    <b>{x.trade ? t(x.trade) : t("Every other trade")}</b>
                    <small>{x.ppe.map((p) => t(p)).join(", ")}</small>
                    {x.clausePpe.length > 0 && (
                      <small>
                        {x.clausePpe.map((p) => t(p)).join(", ")} · {x.clause ?? t("The clause is not there now")}
                      </small>
                    )}
                  </span>
                  {edit && (
                    <button type="button" className="siteView" onClick={() => open({ kit: x })}>
                      <Pencil size={15} aria-hidden="true" />
                      {t("Change")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
        <section className="siteCard" data-permits={data.permits.length}>
          <DeskSection title={t("Asked for by a permit")} icon={ShieldAlert} count={data.permits.length}>
            <p className="siteNote">{t("A worker without it comes off the permit when it is issued.")}</p>
            <ul className="siteRows">
              {data.permits.map((x) => (
                <li key={x.code} className="hseRow">
                  <span>
                    <b>{t(x.title)}</b>
                    <small>{x.ppe.map((p) => t(p)).join(", ") || "—"}</small>
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      </div>
      {form?.item && <ItemForm {...{ close, data, done, t }} x={form.item} />}
      {form?.kit && <KitForm {...{ close, data, done, t }} x={form.kit} />}
    </>
  );
}
const ItemForm = ({ x, data, close, done, t }) => (
  <EntryForm
    title={t(x.id ? "Change item" : "Add item")}
    {...{ close, done, t }}
    save={(v, send) =>
      send(
        "hse/ppe-items",
        {
          projectId: data.projectId,
          version: x.version,
          itemId: x.itemId ?? v.itemId,
          ppe: v.ppe,
          size: v.size || null,
          replaceDays: v.days ? Number(v.days) : null,
          stopped: !!v.stopped,
        },
        { method: "PUT" },
      )
    }
  >
    {x.id ? (
      <p>
        {x.code} · {x.name}
      </p>
    ) : (
      <label>
        {t("Item of Stores")}
        <select name="itemId" required defaultValue="">
          <option value="" disabled>
            {t("Choose")}
          </option>
          {data.stockItems
            .filter((i) => !data.items.some((y) => y.itemId === i.id))
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.code} · {i.name}
              </option>
            ))}
        </select>
      </label>
    )}
    <label>
      {t("Equipment")}
      <select name="ppe" required defaultValue={x.ppe ?? ""}>
        <option value="" disabled>
          {t("Choose")}
        </option>
        {data.names.map((n) => (
          <option key={n} value={n}>
            {t(n)}
          </option>
        ))}
      </select>
    </label>
    <div className="sitePair">
      <label>
        {t("Size")}
        <input name="size" maxLength={20} defaultValue={x.size ?? ""} />
      </label>
      <label>
        {t("Replaced after days")}
        <input name="days" type="number" inputMode="numeric" min={1} max={3650} defaultValue={x.replaceDays ?? ""} />
      </label>
    </div>
    {x.id && (
      <label className="ppeLine">
        <input name="stopped" type="checkbox" />
        <span>{t("Not issued any more")}</span>
      </label>
    )}
  </EntryForm>
);
function Picks({ name, list, on, t }) {
  return (
    <>
      {list.map((n) => (
        <label key={n}>
          <input type="checkbox" name={name + n} defaultChecked={on.includes(n)} /> {t(n)}
        </label>
      ))}
    </>
  );
}
const KitForm = ({ x, data, close, done, t }) => (
  <EntryForm
    title={t(x.id ? "Change kit" : "Add kit")}
    {...{ close, done, t }}
    save={(v, send) =>
      send(
        "hse/ppe-kits",
        {
          projectId: data.projectId,
          version: x.version,
          trade: x.id ? x.trade : v.trade,
          ppe: data.names.filter((n) => v["ppe-" + n]),
          clausePpe: v.clauseId ? data.names.filter((n) => v["more-" + n]) : [],
          clauseId: v.clauseId || null,
        },
        { method: "PUT" },
      )
    }
  >
    {x.id ? (
      <p>{x.trade ? t(x.trade) : t("Every other trade")}</p>
    ) : (
      <label>
        {t("Trade")}
        <select name="trade" defaultValue="">
          <option value="">{t("Every other trade")}</option>
          {data.trades.map((n) => (
            <option key={n} value={n}>
              {t(n)}
            </option>
          ))}
        </select>
      </label>
    )}
    <fieldset className="optPicks">
      <legend>{t("Equipment")}</legend>
      <Picks name="ppe-" list={data.names} on={x.ppe ?? []} t={t} />
    </fieldset>
    {data.clauses.length > 0 && (
      <>
        <label>
          {t("Clause of the contract that asks for more")}
          <select name="clauseId" defaultValue={x.clauseId ?? ""}>
            <option value="">{t("None")}</option>
            {data.clauses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="optPicks">
          <legend>{t("Only with that clause")}</legend>
          <Picks name="more-" list={data.names} on={x.clausePpe ?? []} t={t} />
        </fieldset>
      </>
    )}
  </EntryForm>
);
