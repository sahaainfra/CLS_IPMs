import { useState } from "react";
import { ArrowUpRight, ClipboardCheck, Plus } from "lucide-react";
import { say } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { debitChips, debitPath } from "../../../shared/debitNotes";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./OrderList";
import { DebitNote } from "./DebitNote";
import { DebitNoteForm } from "./DebitNoteForm";
import { PhoneDrafts } from "./PhoneDrafts";
import { statusLine, working } from "./debitWords";
import "./measurements.css";
import "./debitNotes.css";
const root = "ctr/debit-notes",
  create = debitPath + "/new";
function List({ d, t, dates, chip, choose, move, open }) {
  return (
    <>
      <DeskTabs label={t("Debit notes")}>
        {Object.entries(debitChips).map(([k, status]) => {
          const n = status ? (d.counts[status] ?? 0) : null;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === chip}
              onClick={() => choose(k)}
            >
              {t(k)}
              {n > 0 && " " + n}
            </button>
          );
        })}
      </DeskTabs>
      <section className="noteCard">
        {!d.rows.length ? (
          <p role="status" className="noteEmpty">
            {t("No debit notes here")}
          </p>
        ) : (
          <table className="noteTable">
            <thead>
              <tr>
                <th>{t("Note")}</th>
                <th>{t("Subcontractor")}</th>
                <th>{t("Kind and working")}</th>
                <th>{t("Event date")}</th>
                <th className="num">{t("Amount")} ₹</th>
                <th>{t("State")}</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((n) => (
                <tr key={n.id} onClick={() => open(n.id)}>
                  <td>
                    <button
                      type="button"
                      className="noteOpen"
                      onClick={(e) => {
                        e.stopPropagation();
                        open(n.id);
                      }}
                    >
                      {n.reference}
                    </button>
                  </td>
                  <td>{n.firm}</td>
                  <td>
                    {t(n.kindLabel)}
                    <small>{working(n.lines, t) || n.words}</small>
                  </td>
                  <td>{dates(n.day)}</td>
                  <td className="num">{money(n.amount)}</td>
                  <td>
                    <span className="noteState" data-state={n.status}>
                      {statusLine(n, t)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {(d.offset > 0 || d.total > d.offset + d.limit) && (
        <div className="jmsActions">
          <button
            type="button"
            disabled={!d.offset}
            onClick={() => move(Math.max(0, d.offset - d.limit))}
          >
            {t("Previous")}
          </button>
          <button
            type="button"
            disabled={d.offset + d.limit >= d.total}
            onClick={() => move(d.offset + d.limit)}
          >
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}
function Projects({ d, t, change }) {
  return (
    <select
      aria-label={t("Project")}
      value={d.project}
      onChange={(e) => change(e.target.value)}
    >
      {d.projects.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
export default function DebitNotes({ actor, scope, route, go, hasPath }) {
  const [rev, bump] = useState(0),
    [chip, pick] = useState("All"),
    [offset, move] = useState(0),
    [editing, edit] = useState(false),
    phone = usePhone();
  const t = (k, values = {}) => say(actor.language, k, values),
    dates = (x) => (x ? day(x.slice(0, 10), actor.language) : "—"),
    entry = route.path === create,
    id = entry ? "" : route.id;
  const { data: d, error } = useServerData(
    !entry,
    id ? root + "/" + id : root,
    id ? "" : scope || "all",
    id ? undefined : { offset, status: debitChips[chip] },
    String(rev),
  );
  const project = d?.projectId ?? d?.project ?? scope,
    open = (note) => go(debitPath, "All", note, project),
    all = !scope || scope === "all",
    common = { t, dates, actor, go, hasPath };
  if (entry || (id && editing && d))
    return (
      <DebitNoteForm
        key={d?.id ?? "new"}
        {...common}
        note={entry ? null : d}
        scope={scope}
        wanted={entry ? route.id : ""}
        hindrance={entry && route.q?.startsWith("hindrance:") ? route.q.slice(10) : ""}
        close={() => (entry ? go(debitPath, "All", "", scope) : edit(false))}
        done={(note, where) => {
          edit(false);
          bump((v) => v + 1);
          go(debitPath, "All", note, where);
        }}
      />
    );
  const drafts = (
    <PhoneDrafts
      {...{ actor, root, project, t, dates }}
      refresh={() => bump((v) => v + 1)}
    />
  );
  if (id)
    return d ? (
      <DebitNote
        key={d.id}
        {...common}
        d={d}
        drafts={drafts}
        refresh={() => bump((v) => v + 1)}
        edit={() => edit(true)}
        back={() => go(debitPath, "All", "", project)}
      />
    ) : (
      <div className="jmsPage jmsStack notePage">
        <PageHeader
          title={t("Debit notes")}
          glyph={<ClipboardCheck />}
          t={t}
          back={() => go(debitPath, "All", "", scope)}
        />
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      </div>
    );
  const waiting = d?.rows.find((n) => n.status === "Disputed");
  // On a phone the band holds one action beside the title.
  const below = phone && d?.counts.WAITING > 0 && waiting,
    make = d?.canCreate ? (
      <button
        type="button"
        className="deskAction"
        onClick={() => go(create, "All", "", project)}
      >
        <Plus size={16} aria-hidden="true" />
        {t("New note")}
      </button>
    ) : null;
  return (
    <div className="jmsPage jmsStack notePage">
      <PageHeader
        title={t("Debit notes")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => go("/ctr/sub", "All", "", project)}
        primary={
          d?.counts.WAITING > 0 && waiting ? (
            <button
              type="button"
              className="deskAction"
              onClick={() => open(waiting.id)}
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("Review dispute")}
            </button>
          ) : null
        }
        secondary={below ? null : make}
      />
      {drafts}
      {d && all && (
        <Projects
          d={d}
          t={t}
          change={(p) => {
            move(0);
            go(debitPath, "All", "", p);
          }}
        />
      )}
      {!d ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <List
          {...{ d, t, dates, chip, move, open }}
          choose={(k) => {
            move(0);
            pick(k);
          }}
        />
      )}
      {below && make && <PhoneActionBar t={t}>{make}</PhoneActionBar>}
    </div>
  );
}
