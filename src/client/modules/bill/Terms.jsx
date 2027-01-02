import {
  Banknote,
  CalendarClock,
  FileCheck2,
  Flag,
  Landmark,
  Percent,
  Ruler,
  Scale,
  TrendingUp,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import {
  contractTermsPath,
  termsPath,
  termStates,
  termsType,
} from "../../../shared/billTerms";
import { typesPath } from "../../../shared/billTypes";
import { fullDate } from "../../../shared/longDate";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import Clauses from "./TermClauses";
import TermForm from "./TermForm";
import { Lines, noneOf } from "./termParts";
// The billing terms of a client contract: every value with where it comes from
// and since which version, the clauses with their controls, and the versions.
const TypeCard = lazy(() => import("./TypeCard"));
const home = "/bill/home",
  tabs = { "": "Terms", clauses: "Clauses", versions: "Versions", approval: "Approval" },
  icons = {
    CYCLE: CalendarClock,
    ADVANCES: Banknote,
    SECURITY: Landmark,
    TAX: Percent,
    PRICE: TrendingUp,
    DEVIATION: Ruler,
    DOCUMENTS: FileCheck2,
    FINAL: Flag,
  };
export const tone = (state) =>
  ({ APPROVED: "good", SUBMITTED: "wait", RETURNED: "bad" })[state];
export default function Terms({ actor, route, go, scope, hasPath }) {
  const t = (key) => say(actor.language, key),
    phone = usePhone(),
    [turn, refresh] = useState(0),
    project = scope && scope !== "all" ? scope : "",
    { data, error } = useServerData(
      true,
      "bill/terms",
      "",
      { ...(project && { projectId: project }), ...(route.id && { id: route.id }) },
      String(turn),
      true,
    ),
    d = data?.terms,
    v = d?.version,
    has = (q) => Object.hasOwn(tabs, q) && (q !== "approval" || v?.sent),
    editing = route.q === "edit" && d?.canEdit && !phone,
    tab = editing ? "edit" : has(route.q ?? "") ? (route.q ?? "") : "",
    open = (q, id = route.id) => go(termsPath, "All", id, scope, q ? { q } : {}),
    // After a write the page shows the version that was written.
    done = (next, q = "") => {
      refresh((n) => n + 1);
      open(q, next?.version?.id ?? "");
    },
    // The version that a change goes into: the open one, or a new one.
    draft = d?.versions.find((x) => ["DRAFT", "RETURNED"].includes(x.state)),
    waits = d?.versions.some((x) => x.state === "SUBMITTED"),
    canChange = !!d?.canEdit && !waits;
  return (
    <div className="billPage termPage">
      <PageHeader
        title={t("Contract billing terms")}
        parent={t("Client billing")}
        t={t}
        glyph={<Scale />}
        back={() => (editing ? open("") : go(hasPath(home) ? home : "/home", "All", "", scope))}
        project={
          !project && data?.contracts.length > 1 ? (
            <select
              aria-label={t("Client contract")}
              value={d?.contractId ?? ""}
              onChange={(e) =>
                go(
                  termsPath,
                  "All",
                  "",
                  data.contracts.find((c) => c.contractId === e.target.value).projectId,
                  tab ? { q: tab } : {},
                )
              }
            >
              {data.contracts.map((c) => (
                <option key={c.contractId} value={c.contractId}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null
        }
        primary={
          canChange && !phone && !editing ? (
            <button type="button" className="primary" onClick={() => open("edit", draft?.id ?? "")}>
              {t(draft ? "Change the draft" : v ? "New version" : "Enter the terms")}
            </button>
          ) : null
        }
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : !d ? (
        <p className="billEmpty">{t("No approved client contract in this project yet.")}</p>
      ) : editing ? (
        <TermForm key={v?.id ?? "new"} {...{ d, t, done }} fresh={!v?.open} close={() => open("")} />
      ) : (
        <>
          <DeskTabs label={t("Contract billing terms")}>
            {Object.entries(tabs)
              .filter(([q]) => has(q))
              .map(([q, label]) => (
                <button key={q} type="button" aria-pressed={tab === q} onClick={() => open(q)}>
                  {t(label)}
                </button>
              ))}
          </DeskTabs>
          <Band {...{ d, v, t, open, tab }} />
          {tab === "" && (
            <>
              {phone && canChange && (
                <p className="billEmpty">{t("The terms are changed on a computer or a tablet.")}</p>
              )}
              <Cards {...{ d, t, phone }} openContract={
                hasPath(contractTermsPath)
                  ? () => go(contractTermsPath, "All", "", d.projectId, { q: "termChecks" })
                  : null
              } />
              {hasPath(typesPath) && (
                <Suspense fallback={null}>
                  <TypeCard {...{ actor, go }} contractId={d.contractId} projectId={d.projectId} />
                </Suspense>
              )}
            </>
          )}
          {tab === "clauses" && (
            <Clauses {...{ d, t, phone, done, turn }} canChange={canChange} />
          )}
          {tab === "versions" && <Versions {...{ d, t, open }} />}
          {tab === "approval" && (
            <>
              <WhatChanges {...{ d, t }} />
              <ApprovalProtocol
                docType={termsType}
                docId={v.id}
                language={actor.language}
                summary={d.contractNo + " · " + t("Version") + " " + v.number}
                onChange={() => refresh((n) => n + 1)}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
// Which contract and which version the page shows.
function Band({ d, v, t, open, tab }) {
  return (
    <section className="billCard termBand">
      <div>
        <small>{d.project}</small>
        <b>{d.contractNo}</b>
      </div>
      {v ? (
        <>
          <div>
            <small>{t("Version")}</small>
            <span className="termVersion">
              {d.versions.length > 1 ? (
                <select
                  aria-label={t("Version")}
                  value={v.id}
                  onChange={(e) => open(tab === "approval" ? "" : tab, e.target.value)}
                >
                  {d.versions.map((x) => (
                    <option key={x.id} value={x.id}>
                      {t("Version")} {x.number} · {t(termStates[x.state])}
                    </option>
                  ))}
                </select>
              ) : (
                <b>
                  {t("Version")} {v.number}
                </b>
              )}
              <span className="billState" data-tone={tone(v.state)}>
                {t(termStates[v.state])}
              </span>
            </span>
          </div>
          <div className="termNote">
            <small>{t("Why, and where it stands")}</small>
            <span>{v.note}</span>
          </div>
          <div>
            <small>{t("Bills that follow it")}</small>
            <span>{v.bills.length ? v.bills.length + " · " + v.bills[0] : t("None yet")}</span>
          </div>
        </>
      ) : (
        <div className="termNote">
          <small>{t("Version")}</small>
          <span>{t("Only the terms of Step 11 so far. Enter the others, or load a template.")}</span>
        </div>
      )}
    </section>
  );
}
function Cards({ d, t, phone, openContract }) {
  return (
    <>
      <div className="billGrid termGrid">
        {d.cards.map((c) => (
          <section key={c.key} className="billCard" data-card={c.key}>
            <DeskSection title={t(c.title)} icon={icons[c.key]} initial={!phone || c.key === "CYCLE"}>
              <dl className="termRows">
                {c.rows.map((r) => (
                  <Row key={r.key} {...{ r, t }} />
                ))}
              </dl>
            </DeskSection>
          </section>
        ))}
      </div>
      {openContract && (
        <p className="termSource">
          <span>{t("A term of Step 11 is changed in the contract terms of the project.")}</span>
          <button type="button" onClick={openContract}>
            {t("Open the contract terms")}
          </button>
        </p>
      )}
    </>
  );
}
function sourceOf(r, t) {
  if (r.source === "SETTINGS") return t("From the billing settings");
  if (r.source === "PROJECT") return t("Step 11") + " · " + t("version") + " " + r.version;
  return r.version === null ? "" : t("Here") + " · " + t("version") + " " + (r.version + 1);
}
const Row = ({ r, t }) => (
  <div data-term={r.key} data-changed={r.before !== undefined || undefined}>
    <dt>{t(r.label)}</dt>
    <dd>
      <span className="termValue">
        <Lines kind={r.kind} value={r.value} none={noneOf(r.source)} t={t} />
      </span>
      {r.switch !== undefined && (
        <span className="billState" data-tone={r.switch ? "good" : undefined}>
          {t(r.switch ? "On" : "Off")}
        </span>
      )}
      <small>
        {[sourceOf(r, t), r.adviser && t("confirm with tax adviser")].filter(Boolean).join(" · ")}
      </small>
    </dd>
  </div>
);
// Next to the version in force: what was there, and what comes.
export function WhatChanges({ d, t }) {
  const rows = d.cards.flatMap((c) => c.rows).filter((r) => r.before !== undefined),
    c = d.clauseChanges;
  if (!rows.length && !c?.differ && c?.before === c?.now) return null;
  return (
    <section className="billCard">
      <DeskSection title={t("What changes")} icon={Scale} count={rows.length + (c?.differ ?? 0)}>
        <dl className="termRows termWas">
          {rows.map((r) => (
            <div key={r.key} data-was={r.key}>
              <dt>{t(r.label)}</dt>
              <dd>
                <small>
                  <Lines kind={r.kind} value={r.before} t={t} />
                </small>
                <span className="termValue">
                  <Lines kind={r.kind} value={r.source === "SETTINGS" ? null : r.value} t={t} />
                </span>
              </dd>
            </div>
          ))}
          {c && (c.differ > 0 || c.before !== c.now) && (
            <div>
              <dt>{t("Clauses")}</dt>
              <dd>
                <small>{c.before}</small>
                <span className="termValue">{c.now}</span>
              </dd>
            </div>
          )}
        </dl>
      </DeskSection>
    </section>
  );
}
function Versions({ d, t, open }) {
  if (!d.versions.length)
    return <p className="billEmpty">{t("No version of the billing terms yet.")}</p>;
  return (
    <ul className="billCard billValues billChanges">
      {d.versions.map((x) => (
        <li key={x.id} data-version={x.number}>
          <span>
            <b>
              {t("Version")} {x.number}
            </b>
            <small>{x.note}</small>
            <small>
              {[x.by, fullDate(x.at), x.bills ? t("Bills that follow it") + ": " + x.bills : ""]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <span className="billState" data-tone={tone(x.state)}>
            {t(termStates[x.state])}
          </span>
          <button type="button" aria-label={t("Open") + ": " + t("Version") + " " + x.number} onClick={() => open("", x.id)}>
            {t("Open")}
          </button>
        </li>
      ))}
    </ul>
  );
}
