import {
  ArrowUpRight,
  BookOpenText,
  ChevronRight,
  History,
  Landmark,
  Layers,
  ListChecks,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useRef, useState } from "react";
import { setupPath } from "../../../shared/bd";
import { optionGroups } from "../../../shared/bdOptions";
import { fullDate } from "../../../shared/longDate.js";
import { say as word } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { AddMaster, ChangeOption } from "./RateSetupSheet";
import { inWords } from "./optionWords";
import "./rateSetup.css";
// The settings of tenders and rate schedules: who publishes the schedules, the
// disciplines, the options, and who approves each paper. Nothing on this page
// changes at once: a change counts from its approval.
const groupIcons = {
  RATES: SlidersHorizontal,
  ENHANCED: Sparkles,
  TENDER: ListChecks,
};
const stateWords = {
  SUBMITTED: "In approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export default function RateSetup({ actor, route, go, scope }) {
  const t = (key) => word(actor.language, key),
    [version, refresh] = useState(0),
    [sheet, open] = useState(null),
    options = useRef(null),
    { data, error } = useServerData(
      true,
      "bd/settings/rate-schedules",
      "",
      undefined,
      String(version),
      true,
    ),
    view = route.q === "changes" ? "changes" : "",
    tab = (q) => go(setupPath, "All", "", scope, { q });
  const paper = (change) =>
      go("/work/approvals", "All", change.id, data.changes[0]?.project, {
        q: "BD_OPTION",
      }),
    show = () => {
      tab("");
      // The options stand on the first tab, which may not be open yet.
      setTimeout(() => {
        const at = options.current?.querySelector(".deskToggle");
        at?.scrollIntoView({ block: "start" });
        at?.focus({ preventScroll: true });
      });
    };
  return (
    <div className="ratePage">
      <PageHeader
        t={t}
        title={t("Rate setup")}
        glyph={<SlidersHorizontal />}
        parent={t("Tenders")}
        back={() => go("/tenders", "All", "", scope)}
        primary={
          data && (
            <button type="button" className="rateView" onClick={show}>
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("View options")}
            </button>
          )
        }
      />
      {!data ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <>
          <DeskTabs label={t("Rate setup")}>
            {[
              ["", t("Settings")],
              ["changes", t("Changes")],
            ].map(([q, label]) => (
              <button
                key={q}
                type="button"
                aria-pressed={view === q}
                onClick={() => tab(q)}
              >
                {label}
              </button>
            ))}
          </DeskTabs>
          {view ? (
            <Changes rows={data.changes} paper={paper} t={t} />
          ) : (
            <Setup {...{ data, open, paper, options, t }} />
          )}
        </>
      )}
      {sheet && (
        <Sheet
          {...{ sheet, data, t }}
          close={() => open(null)}
          done={() => {
            open(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
const Sheet = (props) =>
  props.sheet.option ? <ChangeOption {...props} /> : <AddMaster {...props} />;
const Waiting = ({ change, paper, t }) => (
  <button
    type="button"
    className="rateState waits"
    onClick={() => paper(change)}
  >
    {t(stateWords[change.state])}
    <ChevronRight size={14} aria-hidden="true" />
  </button>
);
function Setup({ data, open, paper, options, t }) {
  const wait = { paper, t },
    // The long lists start folded on a phone.
    phone = usePhone();
  return (
    <div className="rateGrid">
      <div className="rateSide">
        <Masters
          {...wait}
          name="authorities"
          title={t("Authority library")}
          icon={Landmark}
          rows={data.authorities}
          about={(r) => [r.code, t(r.kindName)]}
          add={() => open({ add: "AUTHORITY" })}
          label={t("Add authority")}
        />
        <Masters
          {...wait}
          name="disciplines"
          title={t("Disciplines")}
          icon={Layers}
          rows={data.disciplines}
          about={(r) => [r.code]}
          add={() => open({ add: "DISCIPLINE" })}
          label={t("Add discipline")}
        />
        <Chains data={data} open={!phone} t={t} />
      </div>
      <div className="rateSide" ref={options}>
        {Object.entries(optionGroups).map(([group, title]) => {
          const rows = data.options.filter((o) => o.group === group);
          return (
            <section className="rateCard" key={group} data-card={group}>
              <DeskSection
                title={t(title)}
                icon={groupIcons[group]}
                count={rows.length}
                initial={!phone || group === "RATES"}
              >
                {group !== "RATES" && (
                  <p className="rateNote">
                    {t("Some options wait for pages that are not built yet.")}
                  </p>
                )}
                <ul className="rateRows">
                  {rows.map((o) => (
                    <Option key={o.key} o={o} open={open} {...wait} />
                  ))}
                </ul>
              </DeskSection>
            </section>
          );
        })}
      </div>
    </div>
  );
}
function Masters({ name, title, icon, rows, about, add, label, paper, t }) {
  return (
    <section className="rateCard" data-card={name}>
      <DeskSection title={title} icon={icon} count={rows.length}>
        <ul className="rateRows">
          {rows.map((r) => (
            <li key={r.code}>
              <span>
                <b>{t(r.name)}</b>
                <small>
                  {[
                    ...about(r),
                    ...r.books.map((b) => b.code + " " + b.year),
                  ].join(" · ")}
                </small>
              </span>
              {r.waiting ? (
                <Waiting change={r.waiting} paper={paper} t={t} />
              ) : (
                <span className="rateState">
                  <BookOpenText size={14} aria-hidden="true" />
                  {t("Books")}: {r.books.length}
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="rateFoot">
          <button type="button" className="rateAdd" onClick={add}>
            <Plus size={16} aria-hidden="true" />
            {label}
          </button>
        </div>
      </DeskSection>
    </section>
  );
}
function Option({ o, open, paper, t }) {
  const isSwitch = o.unit === "SWITCH",
    ask = () => open({ option: o });
  return (
    <li data-option={o.key}>
      <span>
        <b>{t(o.label)}</b>
        <small>{t(o.help)}</small>
        {o.changedBy && (
          <small>
            {o.changedBy} · {fullDate(o.changedAt)} · {o.reason}
          </small>
        )}
        {o.waiting && (
          <small className="rateNext">
            {t("Asked for")}: {inWords(o, o.waiting.value, t)}
          </small>
        )}
      </span>
      {o.waiting ? (
        <Waiting change={o.waiting} paper={paper} t={t} />
      ) : (
        <button
          type="button"
          className="rateSwitch"
          {...(isSwitch && { role: "switch", "aria-checked": o.value })}
          aria-label={t(o.label) + ", " + inWords(o, o.value, t)}
          onClick={ask}
        >
          {inWords(o, o.value, t)}
        </button>
      )}
    </li>
  );
}
function Chains({ data, open, t }) {
  return (
    <section className="rateCard rateChains" data-card="chains">
      <DeskSection
        title={t("Who approves")}
        icon={ListChecks}
        count={data.chains.length}
        initial={open}
      >
        <p className="rateNote">
          {t("The maker never checks or approves their own paper.")}{" "}
          {data.gaps.length > 0
            ? t("Papers without steps") + ": " + data.gaps.length
            : t("Every paper has its steps.")}
        </p>
        {data.chains.map((c) => (
          <div className="rateChain" key={c.docType} data-chain={c.docType}>
            <h3>{t(c.title)}</h3>
            <ol>
              <li>
                <span>{t("Made by")}</span>
                <b>{t(c.makers)}</b>
              </li>
              {c.steps.map((x) => (
                <li key={x.role}>
                  <span>
                    {t(x.label)}
                    {x.unless && (
                      <small>
                        {t("Skipped when")}: {t(x.unless)}
                      </small>
                    )}
                  </span>
                  <b className={x.people.length ? "" : "vacant"}>
                    {x.people.join(", ") || t("Nobody has this role")}
                  </b>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </DeskSection>
    </section>
  );
}
function Changes({ rows, paper, t }) {
  return (
    <section className="rateCard" data-card="changes">
      <DeskSection title={t("Changes")} icon={History} count={rows.length}>
        {!rows.length && <p className="rateNote">{t("No changes yet")}</p>}
        <ul className="rateRows">
          {rows.map((c) => (
            <li key={c.id}>
              <span>
                <b>{t(c.name)}</b>
                <small>
                  {c.reference}
                  {c.kind === "OPTION"
                    ? " · " +
                      inWords(c, c.old, t) +
                      " → " +
                      inWords(c, c.new, t)
                    : " · " + c.key}
                </small>
                <small>
                  {c.maker} · {fullDate(c.at)} · {c.reason}
                </small>
              </span>
              <button
                type="button"
                className={
                  "rateState " + (c.state === "APPROVED" ? "good" : "waits")
                }
                onClick={() => paper(c)}
              >
                {t(stateWords[c.state])}
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
