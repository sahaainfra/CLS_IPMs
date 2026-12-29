import { useState } from "react";
import {
  ArrowUpRight,
  FileSpreadsheet,
  GitCompare,
  History,
  Plus,
  Ruler,
  Upload,
} from "lucide-react";
import { disciplines } from "../../../shared/engg";
import {
  drawingPath,
  registerChips,
  registerPath,
  registerReport,
} from "../../../shared/enggRegister";
import { todayIST } from "../../../shared/today";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import {
  Compare,
  Notice,
  OpenFile,
  rev,
  RevisionRows,
  State,
  useWords,
} from "./drawingParts";
import { ImportRegister } from "./ImportRegister";
import { NewDrawing } from "./RevisionForms";
import "./engg.css";
import "./register.css";
// The drawing register: the list with the state of every drawing, and the
// chosen one beside it. On a phone a drawing opens on its own page.
export default function Register({ actor, go, scope, hasPath, route }) {
  const { t, dates } = useWords(actor),
    narrow = usePhone(1079),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [chip, pick] = useState("All"),
    [q, ask] = useState({ discipline: "", wbs: "", q: "" }),
    [page, turn] = useState(1),
    [chosen, choose] = useState(""),
    [sheet, open] = useState(""),
    [failed, fail] = useState(""),
    [busy, lock] = useState(false),
    query = Object.fromEntries(
      Object.entries({ ...q, status: registerChips[chip] }).filter(([, v]) => v),
    ),
    { data, error } = useServerData(
      true,
      "engg/drawings",
      "",
      { projectId: scope || "all", ...query, page: String(page) },
      String(version),
      true,
    ),
    importing = route.q === "import" && !phone && data?.canImport.length > 0;
  const change = (more) => {
      turn(1);
      ask((x) => ({ ...x, ...more }));
    },
    show = (d) => go(drawingPath, "All", d.id, d.projectId),
    list = () => go(registerPath, "All", "", scope);
  async function excel() {
    lock(true);
    fail("");
    try {
      const { blob } = await paperFile("engg/drawings/export", {
        projectId: scope || "all",
        ...query,
        format: "xlsx",
      });
      saveBlob(blob, [registerReport, todayIST()].join("-") + ".xlsx");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  if (importing)
    return (
      <ImportRegister
        {...{ data, scope, t }}
        back={list}
        done={() => {
          refresh((n) => n + 1);
          list();
        }}
      />
    );
  const add = data?.canCreate.length > 0 && (
      <button type="button" className="deskAction" onClick={() => open("new")}>
        <Plus size={16} aria-hidden="true" />
        {t("New drawing")}
      </button>
    ),
    sheetFile = (
      <button type="button" className="deskAction" disabled={busy} onClick={excel}>
        <FileSpreadsheet size={16} aria-hidden="true" />
        {t("Excel")}
      </button>
    ),
    bring = data?.canImport.length > 0 && !phone && (
      <button
        type="button"
        className="deskAction"
        onClick={() => go(registerPath, "All", "", scope, { q: "import" })}
      >
        <Upload size={16} aria-hidden="true" />
        {t("Import")}
      </button>
    ),
    selected = data?.rows.find((d) => d.id === chosen) ?? data?.rows[0];
  return (
    <div className="enggPage regPage">
      <PageHeader
        title={t("Drawing register")}
        parent={t("Drawings")}
        t={t}
        glyph={<Ruler />}
        back={() => go("/home", "All", "", scope)}
        primary={add || sheetFile}
        secondary={bring}
        more={add ? sheetFile : null}
      />
      {failed && <p role="alert">{t(failed)}</p>}
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <Toolbar
            t={t}
            filterSheet={phone}
            active={!!(q.discipline || q.wbs)}
            search={
              <input
                type="search"
                value={q.q}
                aria-label={t("Search by number or title")}
                placeholder={t("Search by number or title")}
                onChange={(e) => change({ q: e.target.value })}
              />
            }
            filters={
              <>
                <select
                  aria-label={t("Discipline")}
                  value={q.discipline}
                  onChange={(e) => change({ discipline: e.target.value })}
                >
                  <option value="">{t("All disciplines")}</option>
                  {data.disciplines.map((k) => (
                    <option key={k} value={k}>
                      {t(disciplines[k])}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("WBS code")}
                  value={q.wbs}
                  onChange={(e) => change({ wbs: e.target.value })}
                >
                  <option value="">{t("All WBS codes")}</option>
                  {data.wbs.map((w) => (
                    <option key={w.code} value={w.code}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </>
            }
          />
          <DeskTabs label={t("Drawing register")} className="regChips">
            {Object.entries(registerChips).map(([name, key]) => (
              <button
                key={name}
                type="button"
                aria-pressed={chip === name}
                onClick={() => {
                  turn(1);
                  pick(name);
                }}
              >
                {t(name)} <span>{data.counts[key || "ALL"]}</span>
              </button>
            ))}
          </DeskTabs>
          <div className="regColumns">
            <section className="enggCard regList" aria-label={t("Drawing register")}>
              {data.rows.length ? (
                <>
                  <div className="regHead" aria-hidden="true">
                    <span>{t("Drawing")}</span>
                    <span>{t("Current revision")}</span>
                    <span>{t("Copies")}</span>
                    <span>{t("Status")}</span>
                  </div>
                  <ul>
                    {data.rows.map((d) => (
                      <li key={d.id}>
                        <Row
                          {...{ d, t, dates }}
                          current={!narrow && d.id === selected?.id}
                          open={() => (narrow ? show(d) : choose(d.id))}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="enggEmpty" role="status">
                  {t("No drawings here")}
                </p>
              )}
              <Pages {...{ page: data.page, turn, t }} />
            </section>
            {!narrow && selected && (
              <Panel
                key={selected.id}
                id={selected.id}
                {...{ actor, version, hasPath }}
                show={() => show(selected)}
              />
            )}
          </div>
        </>
      )}
      {sheet === "new" && (
        <NewDrawing
          {...{ t, data, scope }}
          close={() => open("")}
          done={({ id }, projectId) => go(drawingPath, "All", id, projectId)}
        />
      )}
    </div>
  );
}
function Row({ d, current, open, t, dates }) {
  const r = d.current;
  return (
    <button type="button" className="workRow regRow" aria-current={current} onClick={open}>
      <span className="regName">
        <b>{d.number}</b>
        <small>{d.title}</small>
      </span>
      <span className="regRev">
        {r ? (
          <>
            <b>
              {rev(r.revision)} · {r.statusCode}
            </b>
            <small>{r.issuedAt ? dates(r.issuedAt) : t("Not issued yet")}</small>
          </>
        ) : (
          <small>{t("No revision yet")}</small>
        )}
      </span>
      <span className="regCopies">
        {d.copies?.total > 0
          ? t("{n} of {total}", { n: d.copies.acknowledged, total: d.copies.total })
          : "—"}
      </span>
      <span className="regState">
        <State word={d.word} t={t} />
        {d.next && (
          <small>
            {rev(d.next.revision)}: {t(d.next.word)}
            {d.next.waitingWith.length > 0 && " · " + d.next.waitingWith.join(", ")}
          </small>
        )}
      </span>
    </button>
  );
}
export function Pages({ page: p, turn, t }) {
  const last = Math.ceil(p.total / p.size);
  if (last < 2) return null;
  return (
    <div className="regPages">
      <button type="button" disabled={p.page < 2} onClick={() => turn(p.page - 1)}>
        {t("Previous")}
      </button>
      <span>
        {p.page} / {last}
      </span>
      <button type="button" disabled={p.page >= last} onClick={() => turn(p.page + 1)}>
        {t("Next")}
      </button>
    </div>
  );
}
// The chosen drawing beside the list.
function Panel({ id, actor, show, version }) {
  const { t, dates } = useWords(actor),
    [comparing, compare] = useState(false),
    { data: d, error } = useServerData(
      true,
      "engg/drawings/" + id,
      "",
      undefined,
      String(version),
      true,
    );
  if (!d)
    return (
      <section className="enggCard regPanel">
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p className="enggEmpty" role="status">
            {t("Loading")}
          </p>
        )}
      </section>
    );
  const now = d.revisions.find((r) => r.id === d.currentId) ?? d.revisions[0];
  return (
    <section className="enggCard regPanel" aria-label={d.number}>
      <div className="regTop">
        <small>
          {[t(disciplines[d.discipline]), d.size, d.originator].filter(Boolean).join(" · ")}
        </small>
        <h2>{d.number}</h2>
        <p>{d.title}</p>
      </div>
      {d.notice && <Notice>{t(d.notice)}</Notice>}
      <DeskSection title={t("Revisions")} icon={History} count={d.revisions.length}>
        <RevisionRows {...{ d, t, dates }} short />
      </DeskSection>
      <div className="regActs">
        {now && (
          <OpenFile
            main
            url={now.fileUrl}
            label={t("Open {revision}", { revision: rev(now.revision) })}
          />
        )}
        {d.can.compare && (
          <button type="button" onClick={() => compare(true)}>
            <GitCompare size={16} aria-hidden="true" />
            {t("Compare")}
          </button>
        )}
        <button type="button" onClick={show}>
          <ArrowUpRight size={16} aria-hidden="true" />
          {t("Open drawing")}
        </button>
      </div>
      {comparing && <Compare {...{ d, t, dates }} close={() => compare(false)} />}
    </section>
  );
}
