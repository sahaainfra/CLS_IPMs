import { usePhone } from "../../platform/workdesk/PageHeader";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Copy } from "lucide-react";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Sheet } from "../../platform/workdesk/RecordFiles";
import { cash, Input, Translate } from "./Inputs";
import { fmtDate } from "../est/common";
export function ImportSource({ project: p, t, go, open, children }) {
  const [source, choose] = useState("paste");
  return (
    <>
      <DeskTabs>
        {[
          ["paste", "Paste or file"],
          ...(p.hasAward ? [["award", "From the award"]] : []),
          ...(p.canEstimate ? [["estimate", "From an approved estimate"]] : []),
        ].map(([k, label]) => (
          <button
            key={k}
            aria-pressed={source === k}
            onClick={() =>
              k === "award"
                ? go("/proj/from-award", "All", "", p.projectId)
                : choose(k)
            }
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {source === "paste" ? (
        children
      ) : (
        <Translate.Provider value={t}>
          <Estimate {...{ p, t, open }} />
        </Translate.Provider>
      )}
    </>
  );
}
function Estimate({ p, t, open }) {
  const projectId = p.projectId;
  const { data, error } = useServerData(true, "est/estimates", projectId);
  const estimates =
    data?.rows.filter(
      (r) =>
        r.kind === "ESTIMATE" && ["APPROVED", "RELEASED"].includes(r.state),
    ) || [];
  const [id, pick] = useState(""),
    [vtype, type] = useState("CONTRACT"),
    [name, rename] = useState(""),
    [preview, show] = useState(null),
    [busy, wait] = useState(false),
    [message, fail] = useState(""),
    [step, move] = useState(0),
    [exclusionNote, note] = useState("");
  const estimateId = id || estimates[0]?.id;
  const { data: details, error: problem } = useServerData(
    !!estimateId,
    "est/estimates/" + estimateId,
    projectId,
  );
  const title =
    name ||
    (vtype === "TENDER" ? "Tender" : "Contract") +
      " BOQ from " +
      details?.code +
      " v" +
      details?.revision;
  const ready =
    preview &&
    !preview.differencePaise &&
    preview.rows.every(
      (r) => !r.problem || (r.problem === "Not priced" && exclusionNote.trim()),
    );
  async function next() {
    wait(true);
    fail("");
    try {
      const body = { estimateId, projectId, vtype, name: title };
      if (!step) {
        let result;
        for (let i = 0; i < details.rows.length; i += 300) {
          const rows = details.rows
            .slice(i, i + 300)
            .map(({ source_item_id }) => ({ source_item_id }));
          result = await api("proj/versions/import", {
            method: "POST",
            body: { ...body, rows, stageId: result?.stageId, commit: false },
          });
        }
        if (!result) throw Error(t("No matching records"));
        show(result);
        move(1);
      } else if (step === 1) move(2);
      else {
        const result = await api("proj/versions/import-from-estimate", {
          method: "POST",
          body: {
            ...body,
            stageId: preview.stageId,
            exclusionNote,
            commit: true,
          },
        });
        open(result.id, projectId);
      }
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const action = (
    <button
      className="primary"
      disabled={busy || !details || (!!step && !ready)}
      onClick={next}
    >
      {t(["Check rows", "Continue", "Add BOQ"][step])}
    </button>
  );
  return (
    <article className="panel padBox stack commercial">
      <StepBar steps={["Choose", "Check", "Add"].map(t)} current={step} />
      {data && !estimates.length && (
        <p>{t("No approved estimates for this project")}</p>
      )}
      {estimates.length > 0 &&
        (!step ? (
          <>
            <Input
              label="Approved estimate"
              choices={estimates.map((r) => [
                r.id,
                r.code +
                  " v" +
                  r.revision +
                  " · " +
                  r.itemCount +
                  " " +
                  t("items"),
              ])}
              value={estimateId}
              set={pick}
            />
            {details && (
              <p>
                {cash(details.sellingPaise)} · {t("Approved")}{" "}
                {fmtDate(details.approvedOn)}
              </p>
            )}
            <Input
              label="Version type"
              value={vtype}
              set={type}
              choices={[
                ["CONTRACT", "Contract"],
                ["TENDER", "Tender"],
              ]}
            />
            <Input label="Version name" value={title} set={rename} />
          </>
        ) : (
          <>
            <h2>{title}</h2>
            <strong>
              {t("Total")} · {cash(preview.totalPaise)} · {t(preview.word)}{" "}
              {cash(Math.abs(preview.differencePaise))}
            </strong>
            <p>
              {preview.sections.length} {t("sections")} · {preview.rows.length}{" "}
              {t("items")}
            </p>
            {preview.rows.some((r) => r.problem === "Not priced") && (
              <Input
                label="Reason for leaving out unpriced items"
                set={note}
                value={exclusionNote}
              />
            )}
            {step === 1 &&
              preview.rows.map((r) => (
                <div key={r.source_item_id} className="commercialBlock">
                  <b>
                    {r.item_code} · {r.title}
                  </b>
                  <p>
                    {r.wbs_code} · {r.quantity_milli / 1000} {r.unit} ×{" "}
                    {cash(r.rate_paise)}
                  </p>
                  <strong className={r.problem ? "projWarn" : ""}>
                    {r.problem ? t(r.problem) : cash(r.amountPaise)}
                  </strong>
                </div>
              ))}
            <button onClick={() => move(step - 1)}>{t("Back")}</button>
          </>
        ))}
      {(message || problem || error) && (
        <p role="alert">{message || t("Try again")}</p>
      )}
      {details && <div className="projWide">{action}</div>}
      {details && <PhoneActionBar>{action}</PhoneActionBar>}
    </article>
  );
}
export function WbsActions({
  project: p,
  t,
  refresh,
  search = null,
  children = null,
}) {
  const phone = usePhone();
  const [sheet, open] = useState(false),
    [version, select] = useState(""),
    [layout, choose] = useState("sections"),
    [parents, set] = useState({}),
    [preview, show] = useState(null),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const versions = p.versions.filter((v) =>
      ["DRAFT", "RETURNED"].includes(v.state),
    ),
    versionId = version || versions[0]?.id;
  const { data } = useServerData(
    sheet && !!versionId,
    "proj/versions/" + versionId + "/unmapped",
    p.projectId,
  );
  const sections = [
    ...new Map(
      (data?.rows || []).map((r) => [r.section, r.section_name]),
    ).entries(),
  ];
  const submit = async (path, body, check = false) => {
    wait(true);
    say("");
    try {
      const r = await api("proj/" + path, {
        method: "POST",
        body: { projectId: p.projectId, ...body },
      });
      if (check) show(r);
      else {
        open(false);
        say(t(r.requests ? "Waiting for approval" : "Saved"));
        refresh();
      }
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  };
  return (
    <Translate.Provider value={t}>
      <div className="wbsTools">
        {search}
        {p.canManageWbs && (
          <button
            className="primary"
            aria-label={t("Make the WBS from the BOQ")}
            onClick={() => {
              show(null);
              open(true);
            }}
          >
            {phone ? "BOQ → WBS" : t("Make the WBS from the BOQ")}
          </button>
        )}
        {p.canManageWbs && p.versions.length > 0 && !p.baselined && (
          <button
            aria-label={t("Baseline WBS")}
            disabled={busy}
            onClick={() => submit("wbs/baseline", { versionId })}
          >
            {t(phone ? "Baseline" : "Baseline WBS")}
          </button>
        )}
      </div>
      {children}
      {p.versions
        .filter((v) => v.state === "APPROVED" && p.canPack != null)
        .map((v) => (
          <div className="stack" key={v.id}>
            <strong>{t("Commercial baseline")}</strong>
            <p>
              {t("BOQ version, WBS, payment terms")} · {v.title} ·{" "}
              {t(v.pack || "Not set")}
            </p>
            {p.canPack && !v.pack && (
              <button
                disabled={busy}
                onClick={() => submit("baseline-packs", { versionId: v.id })}
              >
                {t("Make the baseline pack")}
              </button>
            )}
          </div>
        ))}
      {message && <p role="status">{t(message)}</p>}
      {sheet && (
        <Sheet
          label={t("Make the WBS from the BOQ")}
          busy={busy}
          close={() => open(false)}
        >
          <div className="stack">
            {!versions.length ? (
              <p>{t("Import a BOQ first")}</p>
            ) : (
              <>
                <Input
                  label="BOQ version"
                  choices={versions.map((r) => [r.id, r.title])}
                  value={versionId}
                  set={(v) => {
                    select(v);
                    show(null);
                    set({});
                  }}
                />
                <Input
                  label="Layout"
                  choices={[
                    ["sections", "BOQ sections and items"],
                    ["template", "Under the template levels"],
                  ]}
                  value={layout}
                  set={(k) => {
                    choose(k);
                    show(null);
                  }}
                />
                {layout === "template" &&
                  sections.map(([s, label]) => (
                    <Input
                      key={s}
                      label={label}
                      value={parents[s]}
                      set={(v) => {
                        set({ ...parents, [s]: v });
                        show(null);
                      }}
                      choices={p.wbs.map((r) => [r.id, r.title])}
                    />
                  ))}
                {preview && (
                  <>
                    <b>
                      {preview.skipped.length} {t("codes exist already")}
                    </b>
                    <p>{preview.skipped.join(", ")}</p>
                    {preview.requests > 0 && (
                      <p>
                        {preview.requests} {t("requests, each needs approval")}
                      </p>
                    )}
                    <p>
                      {preview.ops.length} {t("New")} ·{" "}
                      {t(
                        p.canMap
                          ? "Map matching items"
                          : "Mapping permission required",
                      )}
                    </p>
                    {preview.ops.map((r) => (
                      <p key={r.code}>
                        {r.code} · {r.title}
                      </p>
                    ))}
                  </>
                )}
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    submit(
                      "projects/" + p.projectId + "/wbs/from-boq",
                      {
                        layout,
                        versionId,
                        templateParents: layout === "template" ? parents : {},
                        preview: !preview,
                      },
                      !preview,
                    )
                  }
                >
                  {t(preview ? "Create WBS" : "Check")}
                </button>
              </>
            )}
            {message && <p role="alert">{message}</p>}
            <button onClick={() => open(false)}>{t("Close")}</button>
          </div>
        </Sheet>
      )}
    </Translate.Provider>
  );
}
export function WbsTree({ project: p, t, route, go, refresh }) {
  const [query, search] = useState(route.q || ""),
    [parent, drill] = useState(""),
    [copied, notice] = useState("");
  const current = p.wbs.find((n) => n.id === parent);
  const matches = p.wbs.filter((n) =>
    query
      ? (n.reference + " " + n.title)
          .toLowerCase()
          .includes(query.toLowerCase())
      : (n.parentId || "") === parent,
  );
  return (
    <section className="panel padBox stack commercial">
      <h2>{p.name}</h2>
      <WbsActions
        project={p}
        {...{ t, refresh }}
        search={
          <input
            type="search"
            aria-label={t("Search by code")}
            placeholder={t("Search")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        }
      >
        {current && (
          <button onClick={() => drill(current.parentId || "")}>
            ← {current.reference} · {current.title}
          </button>
        )}
        {copied && <p role="status">{copied}</p>}
        {!matches.length && <p>{t("No matching records")}</p>}
        <div>
          {matches.map((r) => {
            const items = p.wbs.filter((n) => n.parentId === r.id).length;
            return (
              <div className="wbsRow" key={r.id}>
                <button
                  className="workRow"
                  onClick={() => go("/proj/wbs", "All", r.id, p.projectId)}
                >
                  <span>
                    <b>{r.title}</b>
                    <span className="muted">
                      {r.reference}
                      {r.amountPaise != null &&
                        " · " + cash(r.amountPaise) + " · " + r.share + " %"}
                    </span>
                  </span>
                </button>
                {items > 0 && (
                  <button
                    onClick={() => {
                      search("");
                      drill(r.id);
                    }}
                  >
                    {items} {t("items")} →
                  </button>
                )}
                <button
                  aria-label={t("Copy code") + " " + r.reference}
                  title={t("Copy code")}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(r.reference);
                      notice(t("Copied") + " · " + r.reference);
                    } catch {
                      notice(r.reference);
                    }
                  }}
                >
                  <Copy size={16} />
                </button>
              </div>
            );
          })}
        </div>
      </WbsActions>
    </section>
  );
}
export function MappingFix({ r, p, t, open }) {
  const [error, fail] = useState(""),
    [ids, select] = useState({});
  async function fix(line = null) {
    try {
      await api(
        line
          ? "proj/boq-lines/" + line.id + "/mapping"
          : "proj/versions/" + r.id + "/mapping/bulk",
        {
          method: line ? "PUT" : "POST",
          body: { projectId: p.projectId, wbsId: line && ids[line.id] },
        },
      );
      open(r.id, p.projectId);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <article className="panel padBox stack">
      <h2>{t("Mapping")}</h2>
      {p.canMap && r.state === "DRAFT" && (
        <button onClick={() => fix()}>{t("Map matching items")}</button>
      )}
      {r.lines.map((l) => (
        <div className="commercialBlock" key={l.id}>
          <b>
            {l.wbsCode} · {l.title}
          </b>
          <p>
            {p.wbs.find((w) => w.id === l.wbsId)?.title || t("No WBS code")}
          </p>
          {!l.wbsId && p.canMap && (
            <>
              <Input
                label="WBS item"
                choices={p.wbs.map((w) => [w.id, w.title])}
                value={ids[l.id]}
                set={(v) => select({ ...ids, [l.id]: v })}
              />
              <button disabled={!ids[l.id]} onClick={() => fix(l)}>
                {t("Fix")}
              </button>
            </>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
