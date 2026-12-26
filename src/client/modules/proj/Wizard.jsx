import { Sheet } from "../../platform/workdesk/RecordFiles";
import { ScheduleEditor } from "./Billing";
import { stageTree, scheduleTerms } from "./billingBasis";
import { useEffect, useState, useContext } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { StepBar } from "../../platform/workdesk/StepBar";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ApiState } from "../../platform/workdesk/ApiState";
import { projectText } from "./labels";
import { Translate, Input, Tick, cash, Terms, Payment } from "./Inputs";
import {
  usualMilestones,
  absent,
  types,
  scheduleEnd,
  bp,
  share,
  appointed,
  amountWords,
  period,
  plus,
  difference,
  synchronise,
  checkTerms,
  withTax,
  toClauses,
} from "./contractTerms";
import { PinFields } from "../calendar/PinFields";
const steps = [
  "Project",
  "Contract",
  "Payment terms",
  "Milestones",
  "Sites and team",
  "Check and send",
];
const blank = () => ({
  basics: { type: "BUILDING" },
  contract: { contractType: "ITEM_RATE", startRule: "Fixed date" },
  team: {},
  sites: [{}],
  milestones: [],
  terms: {},
  setup: { template: "Building" },
  ticked: [],
});
const partners = (items) => items.map((r) => [r.code, r.code + " · " + r.name]);
function Project({ p, change, o }) {
  const t = useContext(Translate),
    b = p.basics;
  function field(key, label, choices = null) {
    return (
      <Input
        key={key}
        {...{ label, choices }}
        name={key}
        value={b[key]}
        disabled={!!p.id && key === "code"}
        set={(v) =>
          change({
            basics: { ...b, [key]: key === "code" ? v.toUpperCase() : v },
            ...(key === "type"
              ? { setup: { ...p.setup, template: o.templates[v] } }
              : {}),
          })
        }
      />
    );
  }
  return (
    <article className="panel padBox stack">
      <h2>{t("Project")}</h2>
      <div className="projFields">
        {field("code", "Project code")}
        {field("name", "Project name")}
        {field("type", "Project type", Object.entries(o.templates))}
        {field("sector", "Sector")}
        {field("location", "Place")}
        {field("branch", "Branch", o.branches)}
        <PinFields
          value={b}
          set={(patch) => change({ basics: { ...b, ...patch } })}
          {...{ Input, language: o.language }}
        />
        {["template", "calendar", "numbering", "folders"].map((k, i) => (
          <Input
            key={k}
            name={k}
            label={["WBS template", "Calendar", "Numbering", "Folders"][i]}
            choices={i === 0 ? Object.values(o.templates) : null}
            value={p.setup[k]}
            set={(v) => change({ setup: { ...p.setup, [k]: v } })}
          />
        ))}
      </div>
      <small>
        {t("The project code starts every WBS code, for example LVR-A.03.004.")}
      </small>
    </article>
  );
}
function Contract({ p, change, o }) {
  const t = useContext(Translate),
    c = p.contract;
  function update(key, v) {
    const n = { ...c, [key]: v };
    if (key === "value") {
      n.valuePaise = bp(v);
      if (!Number.isSafeInteger(n.valuePaise) || n.valuePaise < 0)
        n.valuePaise = 0;
    }
    if (key === "contractType" && v !== c.contractType) {
      const terms = { ...p.terms };
      delete terms["By contract type"];
      for (const k of ["supportPct", "annuityYears", "maintenance", "feePct"])
        delete n[k];
      change({ contract: n, terms });
      return;
    }
    if (key === "startRule" && v === "LOA") n.startDays = 10;
    if (
      ["loaDate", "startRule", "startDays"].includes(key) &&
      n.startRule === "LOA"
    )
      n.start = appointed(n);
    if (key === "completion") Object.assign(n, period(n.start, n.completion));
    else if (
      ["months", "days", "start", "startDays", "startRule", "loaDate"].includes(
        key,
      ) &&
      n.start &&
      (n.months || n.days)
    )
      n.completion = scheduleEnd(n.start, +n.months || 0, +n.days || 0);
    change({ contract: n });
  }
  function field(key, label, type = "text", choices = null) {
    return (
      <Input
        key={key}
        {...{ label, choices, type }}
        name={key}
        value={c[key]}
        set={(v) => update(key, v)}
      />
    );
  }
  const d = c.completion && c.start ? period(c.start, c.completion) : null;
  const gap = d
    ? difference(
        scheduleEnd(c.start, +c.months || 0, +c.days || 0),
        c.completion,
      )
    : 0;
  return (
    <>
      <article className="panel padBox stack">
        <h2>{t("Contract")}</h2>
        <div className="projFields">
          {field("client", "Client", "text", partners(o.clients))}
          {field("consultant", "Consultant", "text", partners(o.consultants))}
          {field("funding", "Funding agency", "text", partners(o.partners))}
          {field("contractNo", "Contract number")}
          {field("agreementDate", "Date of agreement", "date")}
        </div>
        <strong>{t("Contract type")}</strong>
        <div className="projTypes">
          {Object.entries(types).map(([k, [title, text]]) => (
            <button
              key={k}
              aria-pressed={c.contractType === k}
              onClick={() => update("contractType", k)}
            >
              <b>{t(title)}</b>
              <small>{t(text)}</small>
            </button>
          ))}
        </div>
        <Input
          label="Contract value (sale value, without GST)"
          name="value"
          type="number"
          value={c.value ?? (c.valuePaise ? c.valuePaise / 100 : "")}
          set={(v) => update("value", v)}
        />
        {c.valuePaise > 0 && (
          <>
            <strong>{cash(c.valuePaise)}</strong>
            <p>{amountWords(c.valuePaise)}</p>
            {c.gstPct !== undefined && c.gstPct !== "" && (
              <p>
                {t("With GST")} {c.gstPct} % · {cash(withTax(c))}
              </p>
            )}
          </>
        )}
      </article>
      <article className="panel padBox stack">
        <h2>{t("Completion time")}</h2>
        <div className="projFields">
          {field("loaNo", "LOA number")}
          {field("loaDate", "LOA date", "date")}
          {field("startRule", "Start rule", "text", [
            ["LOA", "N days after LOA"],
            "Fixed date",
            "Site handover",
            "Written order",
          ])}
          {c.startRule === "LOA" &&
            field("startDays", "Days after LOA", "number")}
          {field("start", "Start date", "date")}
          {c.startRule === "LOA" &&
            appointed(c) !== c.start &&
            field("startNote", "Reason for adjusted start")}
          {field("months", "Period in months", "number")}
          {field("days", "Additional days", "number")}
          {field("completion", "Scheduled completion", "date")}
        </div>
        {d && (
          <p>
            {d.months} {t("months")} {d.days} {t("days")} ·{" "}
            {difference(c.start, c.completion)} {t("days")}
          </p>
        )}
        {!!gap && (
          <p className="projWarn">
            {t("Check")} · {gap} {t("days after start + period")}
          </p>
        )}
      </article>
    </>
  );
}
function Milestones({ p, change }) {
  const t = useContext(Translate),
    c = p.contract,
    ms = p.milestones;
  const usual = () => {
    const existing = new Set(ms.map((m) => m.code));
    change({
      milestones: [
        ...ms,
        ...usualMilestones(p).filter((m) => !existing.has(m.code)),
      ],
    });
  };
  const micro = p.terms["Micro milestones"];
  return (
    <>
      <div className="heading">
        <h2>{t("Milestones")}</h2>
        {!ms.length && (
          <button onClick={usual}>{t("Add the usual milestones")}</button>
        )}
      </div>
      {ms.map((m, i) => {
        const set = (k, v) => {
          const row = { ...m, [k]: v };
          if (["days", "months"].includes(k))
            row.planned = plus(c.start, +row.months || 0, +row.days || 0);
          if (k === "planned") Object.assign(row, period(c.start, v));
          change({ milestones: ms.map((a, j) => (i === j ? row : a)) });
        };
        const field = (k, label, type = "text", choices = null) => (
          <Input
            key={k}
            {...{ label, type, choices }}
            name={k + i}
            value={m[k]}
            set={(v) => set(k, v)}
          />
        );
        return (
          <article className="panel padBox stack" key={i}>
            <div className="heading">
              <strong>
                {t("Milestone")} {i + 1}
              </strong>
              <button
                onClick={() =>
                  change({ milestones: ms.filter((_, j) => j !== i) })
                }
              >
                {t("Remove")}
              </button>
            </div>
            <div className="projFields">
              {field("code", "Code")}
              {field("name", "Name")}
              {field("basis", "Basis", "text", [
                "Time from start",
                "Share of contract value",
                "Deliverable",
              ])}
              {field("target", "Target")}
              {field("months", "Months from start", "number")}
              {field("days", "Days", "number")}
              {field("planned", "Target date", "date")}
              {["contractual", "paymentLinked"].map((k, j) => (
                <Tick
                  key={k}
                  label={j ? "Payment-linked" : "Contractual"}
                  value={m[k]}
                  set={(v) => set(k, v)}
                />
              ))}
              {m.paymentLinked && field("plannedPct", "Planned (%)", "number")}
              <Tick
                label="Withholding · Not in contract"
                value={m.withheldPct === absent}
                set={(v) => set("withheldPct", v ? absent : "")}
              />
              {m.withheldPct !== absent && (
                <>
                  {field("withheldPct", "Withheld if missed (%)", "number")}
                  {field("release", "Release rule")}
                </>
              )}
            </div>
            {m.withheldPct !== absent && +m.withheldPct > 0 && (
              <strong>
                {m.withheldPct}% = {cash(share(c.valuePaise, m.withheldPct))}
              </strong>
            )}
            {(m.planned < c.start || m.planned > c.completion) && (
              <p className="projWarn">{t("Check milestone and dates")}</p>
            )}
          </article>
        );
      })}
      <button
        onClick={() =>
          change({
            milestones: [
              ...ms,
              {
                basis: "Time from start",
                withheldPct: absent,
                planned: c.start,
              },
            ],
          })
        }
      >
        {t("Add milestone")}
      </button>
      <Tick
        label="Fortnightly micro milestones from the programme"
        value={micro && micro !== absent}
        set={(v) =>
          change({
            terms: {
              ...p.terms,
              "Micro milestones": v
                ? { Rule: "Fortnightly, from the approved programme" }
                : absent,
            },
          })
        }
      />
      {micro && micro !== absent && (
        <Input
          label="Penalty"
          value={micro.Penalty}
          set={(Penalty) =>
            change({
              terms: { ...p.terms, "Micro milestones": { ...micro, Penalty } },
            })
          }
        />
      )}
    </>
  );
}
function Sites({ p, change, o }) {
  const t = useContext(Translate);
  const set = (i, patch) =>
    change({
      sites: p.sites.map((s, j) => (i === j ? { ...s, ...patch } : s)),
    });
  return (
    <>
      <h2>{t("Sites and team")}</h2>
      {p.sites.map((site, i) => (
        <article className="panel padBox stack" key={i}>
          <div className="projFields">
            {["name", "lat", "lng", "radius"].map((k, j) => (
              <Input
                key={k}
                name={k + i}
                type={j ? "number" : "text"}
                label={
                  ["Site", "Latitude", "Longitude", "Geofence radius (m)"][j]
                }
                value={site[k]}
                set={(v) => set(i, { [k]: v })}
              />
            ))}
            <PinFields
              value={site}
              suffix={i}
              set={(patch) => set(i, patch)}
              {...{ Input, language: o.language }}
            />
          </div>
          <div className="chips">
            <button
              onClick={() =>
                navigator.geolocation.getCurrentPosition(
                  (pos) =>
                    set(i, {
                      lat: pos.coords.latitude,
                      lng: pos.coords.longitude,
                    }),
                  () => set(i, { message: "Enter coordinates manually" }),
                )
              }
            >
              {t("Pin current location")}
            </button>
            {i > 0 && !site.id && (
              <button
                onClick={() =>
                  change({ sites: p.sites.filter((_, j) => i !== j) })
                }
              >
                {t("Remove")}
              </button>
            )}
          </div>
          {site.message && <p>{t(site.message)}</p>}
        </article>
      ))}
      <button onClick={() => change({ sites: [...p.sites, {}] })}>
        {t("Add site")}
      </button>
      <div className="projFields">
        {["manager", "director"].map((k, i) => (
          <Input
            key={k}
            name={k}
            choices={o.users
              .filter((u) =>
                u.roles.some((r) => (i ? ["DIR", "PD"] : ["PM"]).includes(r)),
              )
              .map((u) => [u.id, u.name])}
            label={i ? "Director" : "Project manager"}
            value={p.team[k]}
            set={(v) => change({ team: { ...p.team, [k]: v } })}
          />
        ))}
      </div>
    </>
  );
}
function Form({ o, initial, go, actor, candidates, hasPath, scope }) {
  const t = useContext(Translate);
  const key =
    "proj.setup." +
    actor.companyId +
    "." +
    actor.userId +
    "." +
    (initial?.id || initial?.tenderId || "new");
  const [editing, configure] = useState(false);
  const [draft, write] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && saved.p.version === initial?.version) return saved;
    } catch {}
    return { p: initial || blank(), step: 0, key: crypto.randomUUID() };
  });
  const { p, step } = draft,
    c = p.contract,
    b = p.basics;
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [checks, show] = useState(null);
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(draft));
  }, [draft, key]);
  const change = (patch) => {
    if (step !== 5) show(null);
    write({ ...draft, p: { ...p, ...patch }, key: crypto.randomUUID() });
    fail("");
  };
  function move(step) {
    write({ ...draft, step });
    fail("");
    window.scrollTo(0, 0);
  }
  const fields = { p, o: { ...o, language: actor.language }, change };
  const body = () => ({ ...p, terms: synchronise(p) });
  async function next() {
    let issue = "";
    if (
      step === 0 &&
      (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(b.code || "") ||
        ![
          b.name,
          b.type,
          b.sector,
          b.location,
          b.branch,
          p.setup.template,
        ].every(Boolean))
    )
      issue = "Check project details";
    if (step === 1) {
      if (!c.client) issue = "Choose a client";
      else if (!c.contractNo || !c.contractType || !c.valuePaise)
        issue = "Check contract type, number and sale value";
      else if (!c.start || !c.completion || c.start > c.completion)
        issue = "Completion must be on or after start";
      else if (
        c.startRule === "LOA" &&
        (!c.loaDate || (appointed(c) !== c.start && !c.startNote))
      )
        issue = "Check the LOA and start date";
    }
    if (
      step === 2 &&
      Object.entries(c).some(
        ([k, v]) =>
          k.endsWith("Pct") && v != null && v !== "" && !(+v >= 0 && +v <= 100),
      )
    )
      return fail("Percentages must be from 0 to 100");
    if (step === 2)
      issue =
        checkTerms(p.terms, p).find((x) =>
          /^(Payment stages|Parts must)/.test(x),
        ) || "";
    if (
      step === 3 &&
      p.milestones.some(
        (m) =>
          !m.name ||
          !m.code ||
          !m.planned ||
          m.planned < c.start ||
          m.planned > c.completion,
      )
    )
      issue = "Check milestone and dates";
    if (issue) return fail(issue);
    if (step === 4) {
      wait(true);
      try {
        show(await api("proj/setup-check", { method: "POST", body: body() }));
      } catch (e) {
        return fail(e.message);
      } finally {
        wait(false);
      }
    }
    move(step + 1);
  }
  async function save(submit) {
    wait(true);
    fail("");
    try {
      const b = body();
      const result = await api("proj/projects" + (p.id ? "/" + p.id : ""), {
        method: p.id ? "PATCH" : "POST",
        body: { ...b, submit },
        key: draft.key + "-" + submit,
      });
      if (o.canPack)
        await api("proj/baseline-packs", {
          method: "POST",
          body: { projectId: result.id, clauses: toClauses(b.terms) },
          key: draft.key + "-pack",
        });
      if (o.canPack) localStorage.removeItem(key);
      go(
        "/proj/project",
        "All",
        "",
        result.id,
        o.canPack ? {} : { q: "draft-clauses" },
      );
      if (!p.id) window.location.reload();
    } catch (e) {
      fail(e.message);
      wait(false);
    }
  }
  const missing = checks?.missing || checkTerms(p.terms, p);
  const contacts = o.users
    .filter((u) => Object.values(p.team).includes(u.id))
    .map((u) => u.name)
    .join(" · ");
  return (
    <div className="stack">
      <PageHeader
        t={t}
        parent={t("Projects")}
        back={() => go(p.id ? "/proj/project" : "/proj/home", "All", "", scope)}
        title={t("Project Setup Wizard")}
        status={t("Step") + " " + (step + 1) + " " + t("of") + " 6"}
      />
      {step === 0 && (
        <>
          <p>
            <b>{t("Enter the contract details")}</b> ·{" "}
            {t("Set up a project from its contract. A tender is not needed.")}
          </p>
          {candidates.length > 0 && hasPath("/proj/from-award") && (
            <button
              onClick={() =>
                go(
                  "/proj/from-award",
                  "All",
                  candidates[0].id,
                  candidates[0].projectId,
                )
              }
            >
              {t("Fill from an awarded tender")}
            </button>
          )}
        </>
      )}
      <div className="projWide">
        <StepBar steps={steps.map(t)} current={step} />
      </div>
      {step > 0 && <strong className="projNarrow">{t(steps[step])}</strong>}
      {step === 0 ? (
        <Project {...fields} />
      ) : step === 1 ? (
        <Contract {...fields} />
      ) : step === 2 ? (
        <>
          <article className="panel padBox stack">
            <h2>{t("Billing basis")}</h2>
            {stageTree(p.terms).map((r) => (
              <p key={r.name}>
                {r.name} · {t(r.basis)} · {cash(r.valuePaise)}
              </p>
            ))}
            <button onClick={() => configure(true)}>
              {t("Choose a stage template")}
            </button>
          </article>
          {editing && (
            <Sheet label={t("Billing basis")} close={() => configure(false)}>
              <ScheduleEditor
                t={t}
                value={c.valuePaise}
                signed={false}
                contractType={c.contractType}
                initial={stageTree(p.terms)}
                close={() => configure(false)}
                save={(parts) => {
                  change({ terms: { ...p.terms, ...scheduleTerms(parts) } });
                  configure(false);
                }}
              />
            </Sheet>
          )}
          <Payment {...fields} />
        </>
      ) : step === 3 ? (
        <Milestones {...fields} />
      ) : step === 4 ? (
        <Sites {...fields} />
      ) : (
        <>
          {steps.slice(0, 5).map((label, i) => (
            <article className="panel padBox stack" key={label}>
              <div className="heading">
                <strong>{t(label)}</strong>
                <button onClick={() => move(i)}>{t("Edit")}</button>
              </div>
              <p>
                {
                  [
                    b.code + " · " + b.name,
                    c.client +
                      " · " +
                      c.contractNo +
                      " · " +
                      cash(c.valuePaise) +
                      " · " +
                      c.start +
                      " – " +
                      c.completion,
                    Object.keys(p.terms).map(t).join(" · "),
                    p.milestones.map((m) => m.code + " " + m.name).join(", ") ||
                      "—",
                    p.sites.map((s) => s.name).join(", ") + " · " + contacts,
                  ][i]
                }
              </p>
            </article>
          ))}
          <article className="panel padBox stack">
            <h2>{t("To check")}</h2>
            {missing.map((text) => (
              <div className="heading" key={text}>
                <span>{t(text)}</span>
                <button
                  onClick={() =>
                    change({
                      terms: {
                        ...p.terms,
                        "Points to raise": [
                          ...(p.terms["Points to raise"] || []),
                          { item: text, Status: "Open" },
                        ],
                      },
                    })
                  }
                >
                  {t("Add point")}
                </button>
              </div>
            ))}
            <Terms {...fields} title={t("Points to raise")} />
          </article>
          <article className="panel padBox stack">
            <h2>{t("Activation checklist")}</h2>
            {o.checklists.ACTIVATE.map((label, i) => (
              <Tick
                key={label}
                label={label}
                value={p.ticked?.[i]}
                set={(v) => {
                  const ticked = [...(p.ticked || [])];
                  ticked[i] = v;
                  change({ ticked });
                }}
              />
            ))}
          </article>
          {!o.canPack && (
            <p>{t("Baseline clauses will stay in your browser draft.")}</p>
          )}
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <PhoneActionBar>
        {step > 0 && (
          <button disabled={busy} onClick={() => move(step - 1)}>
            {t("Back")}
          </button>
        )}
        {step < 5 ? (
          <button className="primary" disabled={busy} onClick={next}>
            {t("Next")}
          </button>
        ) : (
          <>
            <button disabled={busy} onClick={() => save(false)}>
              {t("Save as draft")}
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => save(true)}
            >
              {t("Send for approval")}
            </button>
          </>
        )}
      </PhoneActionBar>
    </div>
  );
}
export default function Wizard(props) {
  const { actor, scope, route } = props,
    t = projectText(actor.language),
    [rev, load] = useState(0);
  const opt = useServerData(
      true,
      "proj/project-options",
      "",
      undefined,
      String(rev),
    ),
    awards = useServerData(
      true,
      "proj/award-candidates",
      "",
      undefined,
      String(rev),
    );
  const edit = route.q === "edit",
    existing = useServerData(
      edit,
      "proj/projects/" + scope,
      "",
      undefined,
      String(rev),
    );
  const award = route.q === "award" && route.tab;
  const prefill = useServerData(
    award,
    "proj/project-prefill",
    "",
    { tenderId: route.tab },
    String(rev),
  );
  const error = opt.error || awards.error || existing.error || prefill.error;
  const initial =
    existing.data ||
    (prefill.data
      ? {
          ...blank(),
          tenderId: prefill.data.id,
          basics: { type: "BUILDING", name: prefill.data.name },
          contract: {
            ...blank().contract,
            loaNo: prefill.data.number,
            valuePaise: prefill.data.valuePaise,
          },
        }
      : undefined);
  return (
    <Translate.Provider value={t}>
      <section className="projPage projSetup stack">
        {error ? (
          <>
            <ApiState error={error} t={t} />
            <button onClick={() => load(rev + 1)}>{t("Try again")}</button>
          </>
        ) : !opt.data ||
          !awards.data ||
          (edit && !existing.data) ||
          (award && !prefill.data) ? (
          <div className="setupLoading" role="status">
            <div className="panel" />
          </div>
        ) : (
          <Form
            {...props}
            o={opt.data}
            initial={initial}
            candidates={awards.data}
          />
        )}
      </section>
    </Translate.Provider>
  );
}
