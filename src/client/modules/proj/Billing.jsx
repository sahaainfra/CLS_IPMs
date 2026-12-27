import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import {
  discard,
  enqueue,
  ownerKey,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { Pending, fmtDate } from "../est/common";
import { Input, cash } from "./Inputs";
import {
  bases,
  checkSchedule,
  building,
  bridge,
  electrical,
  stageTree,
  repeatStages,
} from "./billingBasis";
import { Chart, Tiles } from "./Money";
const pct = (n, v) => Number(((100 * n) / v).toFixed(2)) + " %";
const val = (n) => (n == null ? "—" : cash(n));
export function ScheduleEditor({
  initial,
  value,
  t,
  save,
  close,
  signed = true,
  busy = false,
  error = "",
  contractType,
}) {
  const [parts, set] = useState(
    initial.length
      ? initial
      : [
          {
            name: t("Whole project"),
            basis: ["EPC", "LUMP_SUM"].includes(contractType) ? "STAGE" : "BOQ",
            valuePaise: value,
            stages: [],
          },
        ],
  );
  const [index, pick] = useState(0),
    [reason, explain] = useState(""),
    [count, num] = useState(12),
    [focus, select] = useState(0);
  const p = parts[index],
    report = checkSchedule(parts, value),
    r = p.stages[focus];
  const update = (patch) =>
    set(parts.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  const change = (patch) =>
    update({
      stages: p.stages.map((s, i) => (i === focus ? { ...s, ...patch } : s)),
    });
  const choose = (i) => {
    pick(i);
    select(0);
  };
  const scheduled = ["MILESTONE", "STAGE"].includes(p.basis);
  function template(k) {
    const supports = [
      "A1",
      ...Array.from(
        { length: Math.max(0, count - 2) },
        (_, i) => "P" + (i + 1),
      ),
      "A2",
    ];
    update({
      template: k,
      stages:
        k === "Building"
          ? building("A", count)
          : k === "Bridge"
            ? bridge(supports)
            : k === "E&M package"
              ? electrical()
              : [],
    });
    select(0);
  }
  const repeat = (kind) => {
    const numbers = Array.from({ length: count }, (_, i) => String(i + 1));
    const labels =
      kind === "supports"
        ? numbers.map((k, i) =>
            i === 0 ? "A1" : i === count - 1 ? "A2" : "P" + i,
          )
        : numbers;
    update({ stages: [...p.stages, ...repeatStages(r, labels)] });
  };
  return (
    <div className="stack commercial">
      <DeskTabs>
        {parts.map((part, i) => (
          <button key={i} aria-pressed={i === index} onClick={() => choose(i)}>
            {part.name || t("Part") + " " + (i + 1)}
          </button>
        ))}
        <button
          onClick={() => {
            set([
              ...parts,
              {
                name: "",
                basis: "BOQ",
                valuePaise: Math.max(0, -report.differencePaise),
                stages: [],
              },
            ]);
            choose(parts.length);
          }}
        >
          {t("Add part")}
        </button>
        {parts.length > 1 && (
          <button
            onClick={() => {
              set(parts.filter((_, i) => i !== index));
              choose(0);
            }}
          >
            {t("Remove part")}
          </button>
        )}
      </DeskTabs>
      <div className="projFields">
        <Input label="Part" value={p.name} set={(name) => update({ name })} />
        <Input
          label="Value (₹)"
          type="number"
          value={String(p.valuePaise / 100)}
          set={(v) => update({ valuePaise: Math.round(+v * 100) })}
        />
        <Input
          label="Billing basis"
          choices={Object.entries(bases)}
          value={p.basis}
          set={(basis) => update({ basis })}
        />
        {p.basis === "AREA" && (
          <>
            <Input
              label="Area"
              type="number"
              value={String((p.areaMilli || 0) / 1000)}
              set={(v) => update({ areaMilli: Math.round(+v * 1000) })}
            />
            <Input
              label="Rate (₹)"
              type="number"
              value={String((p.ratePaise || 0) / 100)}
              set={(v) => update({ ratePaise: Math.round(+v * 100) })}
            />
          </>
        )}
      </div>
      {scheduled && (
        <>
          <small>{t("Example weights, change them to the contract’s")}</small>
          <Input
            label="Floors, supports or spans"
            type="number"
            value={String(count)}
            set={(v) => num(Math.min(100, Math.max(1, Math.floor(+v))))}
          />
          <Input
            label="Choose a stage template"
            choices={["Building", "Bridge", "E&M package"]}
            value={p.template}
            set={template}
          />
          <Input
            label="Stage"
            choices={p.stages.map((s, i) => [
              String(i),
              s.code + " · " + s.name + " · " + s.weight + " %",
            ])}
            value={String(focus)}
            set={(v) => select(+v)}
          />
          {r && (
            <>
              <div className="projFields">
                {["code", "name", "parent", "weight", "proof", "target"].map(
                  (k, i) => (
                    <Input
                      key={k}
                      label={
                        [
                          "Stage code",
                          "Name",
                          "Parent code",
                          "Weight",
                          "Proof",
                          "Target date",
                        ][i]
                      }
                      value={r[k]}
                      type={
                        k === "target"
                          ? "date"
                          : k === "weight"
                            ? "number"
                            : "text"
                      }
                      set={(v) =>
                        change(
                          k === "weight"
                            ? { weight: +v, units: 0 }
                            : { [k]: v },
                        )
                      }
                    />
                  ),
                )}
                <Input
                  label="WBS codes"
                  value={r.wbs.join(",")}
                  set={(v) =>
                    change({
                      wbs: v
                        .split(",")
                        .map((k) => k.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
              <div className="chips">
                <button onClick={() => repeat("floors")}>
                  {t("Repeat for floors or spans")}
                </button>
                <button onClick={() => repeat("supports")}>
                  {t("Repeat for supports")}
                </button>
                <button
                  onClick={() => {
                    update({ stages: p.stages.filter((_, i) => i !== focus) });
                    select(0);
                  }}
                >
                  {t("Remove stage")}
                </button>
              </div>
            </>
          )}
          <button
            onClick={() => {
              select(p.stages.length);
              update({
                stages: [
                  ...p.stages,
                  {
                    code: "",
                    name: "",
                    weight: 0,
                    proof: "Photo",
                    parent: "",
                    wbs: [],
                  },
                ],
              });
            }}
          >
            {t("Add stage")}
          </button>
        </>
      )}
      <p>
        {t("Parts")} · {cash(value + report.differencePaise)} / {cash(value)}
      </p>
      {[...new Set(report.errors)].slice(0, 5).map((m) => (
        <p className="projWarn" key={m}>
          {t(m)}
        </p>
      ))}
      {report.missing.length > 0 && (
        <small>
          {t("No WBS code")} · {report.missing.length}
        </small>
      )}
      {signed && (
        <Input label="Amendment reason" value={reason} set={explain} />
      )}
      {error && <p role="alert">{t(error)}</p>}
      <div className="chips">
        <button disabled={busy} onClick={close}>
          {t("Cancel")}
        </button>
        <button
          className="primary"
          disabled={
            busy ||
            !!report.errors.length ||
            (signed && reason.trim().length < 5)
          }
          onClick={() => save(parts, reason)}
        >
          {t(signed ? "Send amendment" : "Save")}
        </button>
      </div>
    </div>
  );
}
function StageProof({ stage, actor, t, scope, data, done, close }) {
  const [note, write] = useState(""),
    [actual, setDate] = useState(data.today),
    [percent, set] = useState(100),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function mark() {
    wait(true);
    const body = {
      version: stage.version,
      actual,
      note,
      achievedPct: percent,
      status: "ACHIEVED",
    };
    const item = {
      key: crypto.randomUUID(),
      owner: ownerKey(actor),
      milestone: {
        id: stage.milestoneId,
        code: "S-" + stage.code,
        scope,
        body,
      },
    };
    try {
      await enqueue(item);
      const { queued } = await syncItem(item, sendFile);
      done(queued ? "Waiting to send" : "Saved");
    } catch (e) {
      await discard(item);
      fail(e.message);
      wait(false);
    }
  }
  const canMark = stage.achievedPct < 100 && data.canMark;
  return (
    <Sheet
      label={"S-" + stage.code + " · " + stage.name}
      close={close}
      busy={busy}
    >
      <div className="stack stageProof">
        <RecordFiles
          actor={actor}
          projectId={scope}
          language={actor.language}
          entityType="proj_milestones"
          entityId={stage.milestoneId}
          kind="MILESTONE"
          canAttach={canMark}
          addLabel={t("Add photo proof")}
        />
        {canMark && (
          <>
            <Input
              label="Actual date"
              type="date"
              value={actual}
              set={setDate}
            />
            <Input label="Note" value={note} set={write} />
            <Input
              label="Achieved (%)"
              type="number"
              value={String(percent)}
              set={(v) => set(+v)}
            />
          </>
        )}
        {error && <p role="alert">{t(error)}</p>}
        <button onClick={close}>{t("Close")}</button>
        {canMark && (
          <button
            className="primary"
            disabled={busy || !note.trim()}
            onClick={mark}
          >
            {t("Mark done")}
          </button>
        )}
      </div>
    </Sheet>
  );
}
export default function Billing({ actor, p, t }) {
  const scope = p.basics.code,
    path = "proj/projects/" + scope + "/billing-basis";
  const [rev, load] = useState(0),
    [filter, choose] = useState("All"),
    [expanded, show] = useState([]),
    [dialog, open] = useState(""),
    [stage, select] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notice, say] = useState("");
  const { data, error: problem } = useServerData(
    true,
    path,
    "",
    undefined,
    String(rev),
  );
  const refresh = () => load(rev + 1);
  if (!data) return <Pending t={t} error={problem} reload={refresh} />;
  const all = data.parts.flatMap((part) => part.stages),
    leaves = all.filter((s) => s.leaf),
    next = leaves
      .filter((s) => s.achievedPct < 100)
      .sort((a, b) => (a.left ?? Infinity) - (b.left ?? Infinity));
  const close = () => {
    open("");
    select(null);
    fail("");
  };
  const done = (msg) => {
    close();
    say(msg);
    refresh();
  };
  async function run(fn) {
    wait(true);
    fail("");
    say("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function proof(s) {
    run(async () => {
      const m = s.milestoneId
        ? { id: s.milestoneId, version: s.version }
        : await api("proj/payment-stages/" + s.id + "/proof", {
            method: "POST",
            body: { projectId: scope },
          });
      select({ ...s, milestoneId: m.id, version: m.version });
    });
  }
  const send = () =>
    run(async () => {
      for (const r of leaves)
        await api("ctr/contracts/" + data.contractId + "/milestones", {
          method: "POST",
          body: { projectId: scope, stageId: r.id },
        });
      done("Saved");
    });
  const save = (parts, reason) =>
    run(async () => {
      const result = await api(path, {
        method: "PUT",
        body: { parts, version: data.version, reason },
      });
      done(result.state === "SUBMITTED" ? "Waiting for approval" : "Saved");
    });
  const filters = [
    "All",
    "Achieved",
    "Ready to mark",
    "Next 30 days",
    "No WBS code",
  ];
  const visible = (s) => {
    if (filter === "All") {
      let parent = s.parent;
      while (parent) {
        if (!expanded.includes(parent)) return false;
        parent = all.find((r) => r.code === parent)?.parent;
      }
      return true;
    }
    return (
      s.leaf &&
      (filter === "Achieved"
        ? s.achievedPct === 100
        : filter === "Ready to mark"
          ? s.ready
          : filter === "Next 30 days"
            ? s.achievedPct < 100 &&
              s.left != null &&
              s.left >= 0 &&
              s.left <= 30
            : !s.wbs.length)
    );
  };
  const row = (s) => (
    <div key={s.code} className="stageLine">
      <div
        className="stageTitle"
        style={{ paddingInlineStart: Math.min(s.depth, 3) * 8 }}
      >
        {s.leaf ? (
          <b>
            {s.code} · {s.name}
          </b>
        ) : (
          <button
            aria-expanded={expanded.includes(s.code)}
            onClick={() =>
              show(
                expanded.includes(s.code)
                  ? expanded.filter((k) => k !== s.code)
                  : [...expanded, s.code],
              )
            }
          >
            {expanded.includes(s.code) ? "−" : "+"} {s.code} · {s.name} ·{" "}
            {s.childrenPct} %
          </button>
        )}
        <small>
          {s.weight} % · {t("Effective")} {+s.effectivePct.toFixed(4)} %
        </small>
        {s.leaf && (
          <small>
            {s.wbs.join(", ") || t("No WBS code")} · {t(s.proof)}
          </small>
        )}
      </div>
      <div className="stageValue">
        <strong>{cash(s.amountPaise)}</strong>
        <span>
          {s.achievedPct === 100 ? t("Achieved") : s.achievedPct + " %"}{" "}
          {fmtDate(s.achievedOn || s.target)}
        </span>
      </div>
      {s.leaf && s.achievedPct < 100 && data.canMark ? (
        <button disabled={busy} onClick={() => proof(s)}>
          {t("Mark done")}
        </button>
      ) : s.proofFile ? (
        <button onClick={() => proof(s)}>{t("Photo")}</button>
      ) : null}
      {s.leaf &&
        s.contractId &&
        data.canAchieveClient &&
        !s.contractBilled &&
        !s.contractAchieved &&
        s.achievedPct === 100 && (
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api("ctr/milestones/" + s.contractId + "/achieve", {
                  method: "POST",
                  body: {
                    projectId: scope,
                    evidence: s.note || "S-" + s.code + " · " + s.achievedOn,
                  },
                });
                done("Saved");
              })
            }
          >
            {t("Achieve on the contract")}
          </button>
        )}
    </div>
  );
  const n = next[0],
    v = p.contract.valuePaise;
  return (
    <section className="stack commercial billingBoard">
      {notice && <p role="status">{t(notice)}</p>}
      {error && <p role="alert">{t(error)}</p>}
      <Tiles
        t={t}
        items={[
          ["Achieved value", data.achievedPaise, pct(data.achievedPaise, v)],
          [
            "Claimed",
            data.hasBills ? data.claimedPaise : data.canBill ? "—" : null,
          ],
          ["Claimable now", data.claimablePaise],
          [
            "Next stage",
            n?.amountPaise ?? "—",
            n && n.name + " · " + fmtDate(n.target),
          ],
        ]}
      />
      <article className="panel padBox stack">
        <div className="heading">
          <h2>{t("Parts")}</h2>
          {data.canEdit && (
            <button onClick={() => open("edit")}>
              {t("Edit billing basis")}
            </button>
          )}
        </div>
        {data.parts.map((part) => (
          <section className="commercialBlock stack" key={part.name}>
            <div className="commercialLine">
              <b>{part.name}</b>
              <span className="status">{t(bases[part.basis])}</span>
              <strong>
                {cash(part.valuePaise)} · {pct(part.valuePaise, v)}
              </strong>
            </div>
            <small>
              {t("Achieved")} {cash(part.achievedPaise)} · {t("Claimed")}{" "}
              {data.hasBills ? val(part.claimedPaise) : "—"} ·{" "}
              {t("Claimable now")} {val(part.claimablePaise)}
            </small>
          </section>
        ))}
        <strong>
          {data.report.differencePaise
            ? cash(Math.abs(data.report.differencePaise)) +
              " " +
              t(data.report.differencePaise < 0 ? "short" : "over")
            : t("Parts add up to") + " " + cash(v)}
        </strong>
      </article>
      <article className="panel padBox stack">
        <h2>{t("Next stages")}</h2>
        {next.slice(0, 2).map(row)}
      </article>
      <article className="panel padBox stack">
        <h2>{t("Stage schedule")}</h2>
        {data.canSend && leaves.length > 0 ? (
          <button disabled={busy} onClick={() => open("send")}>
            {t("Send stages to the contract")}
          </button>
        ) : (
          <small>
            {t(
              "The client contract is made in Contracts from the signed baseline.",
            )}
          </small>
        )}
        <DeskTabs>
          {filters.map((k) => (
            <button
              key={k}
              aria-pressed={k === filter}
              onClick={() => choose(k)}
            >
              {t(k)}
            </button>
          ))}
        </DeskTabs>
        <details>
          <summary>
            {t("To check")} ·{" "}
            {data.report.errors.length +
              data.report.missing.length +
              data.report.warnings.length}
          </summary>
          {[
            ...data.report.errors,
            ...data.report.warnings,
            ...data.report.missing,
          ].map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </details>
        {all.filter(visible).map(row)}
        {!all.some(visible) && <small>{t("No matching records")}</small>}
      </article>
      <article className="panel padBox stack">
        <h2>{t("Claim pattern")}</h2>
        <Chart rows={data.months} claim t={t} />
        <details>
          <summary>
            {t("These stages can go in the next bill")} ·{" "}
            {val(data.claimablePaise)}
          </summary>
          {leaves
            .filter((r) => r.claimablePaise > 0)
            .map((r) => (
              <p key={r.code}>
                {r.code} · {r.name} · {cash(r.claimablePaise)}
              </p>
            ))}
        </details>
      </article>
      {stage && (
        <StageProof {...{ stage, t, actor, data, scope, done, close }} />
      )}
      {dialog === "edit" && (
        <Sheet label={t("Billing basis")} close={close} busy={busy}>
          <ScheduleEditor
            initial={stageTree(p.terms)}
            value={v}
            signed={p.approval === "APPROVED"}
            {...{ t, save, close, error, busy }}
            contractType={p.contract.contractType}
          />
        </Sheet>
      )}
      {dialog === "send" && (
        <Sheet
          label={t("Send stages to the contract")}
          close={close}
          busy={busy}
        >
          <div className="stack">
            <strong>
              {t("Payment-linked")} · {leaves.length}
            </strong>
            {leaves.map((s) => (
              <p key={s.code}>
                {t(s.contractId ? "Update" : "Create")} · {t("S-")}{s.code} · {s.name}{" "}
                · {cash(s.amountPaise)}
              </p>
            ))}
            {error && <p role="alert">{t(error)}</p>}
            <button onClick={close} disabled={busy}>
              {t("Cancel")}
            </button>
            <button className="primary" disabled={busy} onClick={send}>
              {t("Confirm and send")}
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
