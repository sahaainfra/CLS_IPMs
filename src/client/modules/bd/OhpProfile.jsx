import { useState } from "react";
import {
  ArrowUpRight,
  BadgePercent,
  Building2,
  Calculator,
  FileText,
  History,
  Landmark,
  ListChecks,
  ListOrdered,
  Pencil,
  Percent,
  Plus,
  ReceiptText,
  Send,
} from "lucide-react";
import {
  bases,
  ohpPath,
  ohpProfilePath,
  taxKinds,
  treatments,
} from "../../../shared/ohp";
import { profileType } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Row, Step, Word } from "../ctr/labourParts";
import { recordPath } from "../mdm/ratePaths";
import { OhpForm } from "./OhpForm";
import {
  inPercent,
  nearly,
  Problem,
  State,
  Suggestion,
  tenders,
  typed,
  useSend,
  useWords,
  Waterfall,
} from "./ohpParts";
// One version of a profile: its percentages with their reasons, what ₹100.00 of
// direct cost becomes, and who said yes.
export default function OhpProfile(props) {
  const { actor, route, go, scope } = props,
    words = useWords(actor),
    { t } = words,
    [version, refresh] = useState(0),
    fresh = route.id === "new",
    { data, error } = useServerData(
      !!route.id,
      "bd/ohp/profiles/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    open = (id, q = "") => go(ohpProfilePath, "All", id, scope, q ? { q } : {}),
    list = () => go(ohpPath, "All", "", scope);
  if (!data)
    return (
      <div className="jmsPage jmsStack notePage ohpPage">
        <PageHeader
          t={t}
          title={t("Overhead and profit profile")}
          glyph={<BadgePercent />}
          parent={t("Overheads and profit")}
          back={list}
        />
        {error || !route.id ? (
          <Problem words={error?.message ?? "Profile unavailable"} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )}
      </div>
    );
  const task = fresh
    ? "new"
    : route.q === "edit" && data.canEdit
      ? "edit"
      : route.q === "version" && data.canVersion
        ? "version"
        : "";
  if (task)
    return (
      <OhpForm
        key={route.id + task + version}
        {...{ d: data, task, ...words }}
        close={() => (fresh ? list() : open(route.id))}
        done={({ id }) => {
          refresh((n) => n + 1);
          open(id);
        }}
      />
    );
  return (
    <Profile
      {...props}
      {...words}
      {...{ d: data, open, list }}
      reload={() => refresh((n) => n + 1)}
    />
  );
}
function Profile({ d, t, dates, go, scope, open, list, reload }) {
  const phone = usePhone(),
    { busy, error, send } = useSend(reload),
    actions = [
      d.canEdit && (
        <button
          key="send"
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => send("bd/ohp/profiles/" + d.id + "/submit", {})}
        >
          <Send size={16} aria-hidden="true" />
          {t("Send for approval")}
        </button>
      ),
      d.canEdit && (
        <button key="edit" type="button" onClick={() => open(d.id, "edit")}>
          <Pencil size={16} aria-hidden="true" />
          {t("Edit")}
        </button>
      ),
      d.canVersion && (
        <button
          key="version"
          type="button"
          className="primary"
          onClick={() => open(d.id, "version")}
        >
          <Plus size={16} aria-hidden="true" />
          {t("New version")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="jmsPage jmsStack notePage ohpPage">
      <PageHeader
        t={t}
        title={t("Overhead and profit profile")}
        glyph={<BadgePercent />}
        parent={t("Overheads and profit")}
        back={list}
        primary={phone ? null : actions[0]}
        secondary={phone ? null : actions[1]}
      />
      <Problem words={error} t={t} />
      <div className="noteColumns ohpColumns">
        <section className="noteCard" data-card="profile">
          <div className="noteWho">
            <span>
              <strong>
                {d.code} · {d.name}
              </strong>
              <small>
                {t("Version {n}", { n: d.revision })} ·{" "}
                {t("From {day}", { day: dates(d.effectiveFrom) })}
              </small>
            </span>
            <State status={d.status} t={t} />
          </div>
          <div className="noteBand">
            <div>
              <small>
                {t("{amount} of direct cost becomes", {
                  amount: cash(d.waterfall.directPaise),
                })}
              </small>
              <strong data-figure="total">
                {cash(d.waterfall.totalPaise)}
              </strong>
              <small>
                {t("About {percent} on direct cost, before taxes", {
                  percent: nearly(d.onDirectMilli),
                })}
              </small>
            </div>
            <span aria-hidden="true">
              <BadgePercent size={28} />
            </span>
          </div>
          <DeskSection title={t("Percentages")} icon={Percent}>
            <Lines {...{ d, t }} />
          </DeskSection>
          <DeskSection title={t("Taxes, as options")} icon={ReceiptText}>
            <p className="noteWords muted">
              {t("Not in the figure above.")} {t("Confirm with tax adviser")}
            </p>
            {!d.taxes.length && (
              <p className="noteEmpty">{t("No tax is named")}</p>
            )}
            {d.taxes.map((x) => (
              <Row
                key={x.kind}
                label={
                  <>
                    {t(taxKinds[x.kind])}
                    {(x.state || x.note) && (
                      <small>
                        {[x.state, x.note].filter(Boolean).join(" · ")}
                      </small>
                    )}
                  </>
                }
              >
                {x.pctMilli != null && typed(x.pctMilli) + " · "}
                {t(treatments[x.treatment])}
              </Row>
            ))}
          </DeskSection>
          <DeskSection title={t("About this version")} icon={FileText}>
            <Row label={t("For which tenders")}>{tenders(d.appliesTo, t)}</Row>
            <Row label={t("Used for")}>{d.usedFor}</Row>
            <Row label={t("Reason of this version")}>{d.reason}</Row>
            {d.source && <Row label={t("Source")}>{d.source}</Row>}
          </DeskSection>
        </section>
        <section className="noteCard">
          <DeskSection
            title={t("From {amount} to the rate", {
              amount: cash(d.waterfall.directPaise),
            })}
            icon={Calculator}
          >
            <Waterfall d={d.waterfall} t={t} />
          </DeskSection>
          {d.suggestion.on && (
            <DeskSection
              title={t("Head office from the books")}
              icon={Landmark}
            >
              <Suggestion
                d={d.suggestion}
                uses={d.lines.find((l) => l.kind === "HEAD_OFFICE")?.pctMilli}
                t={t}
              />
            </DeskSection>
          )}
          <DeskSection title={t("Who approves")} icon={ListChecks}>
            {d.steps.map((x) => (
              <Row
                key={x.label}
                label={
                  <>
                    {t(x.label)}
                    {x.at && <small>{dates(x.at)}</small>}
                  </>
                }
              >
                {x.people.join(", ") || t("Nobody has this role")}
                {x.state === "APPROVED" && (
                  <small className="ohpGood">{t("Approved")}</small>
                )}
              </Row>
            ))}
            {d.status !== "DRAFT" && (
              <Step
                icon={ArrowUpRight}
                title={t("Open the approval")}
                detail={d.code + " v" + d.revision}
                open={() =>
                  go("/work/approvals", "All", d.id, d.project, {
                    q: profileType,
                  })
                }
              />
            )}
          </DeskSection>
          <DeskSection
            title={t("Versions")}
            icon={History}
            count={d.versions.length}
          >
            {d.versions.map((v) => (
              <button
                key={v.id}
                type="button"
                className="workRow closingItem"
                aria-current={v.id === d.id ? "true" : undefined}
                onClick={() => open(v.id)}
              >
                <span>
                  <b>{t("Version {n}", { n: v.revision })}</b>
                  <small>
                    {dates(v.effectiveFrom)} · {v.reason}
                  </small>
                </span>
                <State status={v.status} t={t} />
              </button>
            ))}
          </DeskSection>
          <Costings {...{ rows: d.costings, t, go }} />
          <SiteHeads {...{ d, t }} />
        </section>
      </div>
      {phone && actions.length > 0 && (
        <PhoneActionBar t={t}>{actions}</PhoneActionBar>
      )}
    </div>
  );
}
const normWords = (l, t) =>
  l.norms
    .map(
      (n) =>
        n.book +
        ": " +
        typed(n.pctMilli) +
        (n.kind === l.kind ? "" : " " + t("with overheads")) +
        ", " +
        t("Page {page}", { page: n.page }),
    )
    .join(" · ");
function Lines({ d, t }) {
  const narrow = usePhone(1079);
  if (narrow)
    return d.lines.map((l) => (
      <div className="closingItem" key={l.kind} data-line={l.kind}>
        <span>
          <b>{t(l.name)}</b>
          <small>
            {t(bases[l.basis])}
            {l.workings && " · " + t("Worked from its terms")}
          </small>
          {l.note && <small>{l.note}</small>}
          {l.norms.length > 0 && (
            <small className="ohpNorm">
              {t("Books")}: {normWords(l, t)}
            </small>
          )}
        </span>
        <span className="closingState">
          <b>{inPercent(l, t)}</b>
        </span>
      </div>
    ));
  return (
    <table className="ohpTable ohpLines">
      <thead>
        <tr>
          <th scope="col">{t("Component")}</th>
          <th scope="col" className="num">
            %
          </th>
          <th scope="col">{t("Works on")}</th>
          <th scope="col">{t("Reason")}</th>
          <th scope="col">{t("The book uses")}</th>
        </tr>
      </thead>
      <tbody>
        {d.lines.map((l) => (
          <tr key={l.kind} data-line={l.kind}>
            <td>
              <b>{t(l.name)}</b>
            </td>
            <td className="num">{inPercent(l, t)}</td>
            <td>{t(bases[l.basis])}</td>
            <td>
              {l.note || "—"}
              {l.workings && <small>{t("Worked from its terms")}</small>}
            </td>
            <td className="ohpNorm">{normWords(l, t) || "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
// The open work that keeps a version of this profile.
function Costings({ rows, t, go }) {
  return (
    <DeskSection
      title={t("Open analyses and estimates")}
      icon={ListOrdered}
      count={rows.length}
    >
      {!rows.length && (
        <p className="noteEmpty">
          {t("No open work that you can see uses this profile")}
        </p>
      )}
      {rows.map((r) => (
        <button
          key={r.id}
          type="button"
          className="workRow closingItem"
          onClick={() =>
            go(
              r.kind === "ANALYSIS" ? recordPath : "/est/estimate",
              "All",
              r.id,
              r.project,
            )
          }
        >
          <span>
            <b>
              {r.code} · {r.title}
            </b>
            <small>
              {r.project} · {t("Uses version {n}", { n: r.usedRevision })}
            </small>
            {r.older && r.unitPaise != null && (
              <small>
                {t("Rate {old}, with the version in force {next}", {
                  old: cash(r.unitPaise),
                  next: cash(r.nextPaise),
                })}
              </small>
            )}
          </span>
          <Word
            t={t}
            text={r.older ? "Older version" : "Version in force"}
            good={!r.older}
          />
        </button>
      ))}
    </DeskSection>
  );
}
function SiteHeads({ d, t }) {
  return (
    <DeskSection
      title={t("Heads of the site overheads")}
      icon={Building2}
      count={d.heads.length}
      initial={false}
    >
      <p className="noteWords muted">
        {t("Tender, budget and actual cost carry these same heads.")}
      </p>
      {d.heads.map((h) => (
        <Row key={h.code} label={h.name}>
          {h.code}
        </Row>
      ))}
      <h3 className="noteWords">
        {t("Actual percentage of finished projects")}
      </h3>
      {!d.finished.length && (
        <p className="noteEmpty">{t("No completed project yet")}</p>
      )}
      {d.finished.map((p) => (
        <Row key={p.code} label={p.name}>
          {t("Not worked out yet")}
        </Row>
      ))}
    </DeskSection>
  );
}
