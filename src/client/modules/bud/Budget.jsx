import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { currency } from "./home/homeConfig";
import { Pending, translate, Chain, Switch } from "./common";
function Summary({ margin: m, t }) {
  return (
    <div>
      {[
        ["Sale value before GST", m.salePaise],
        ["Cost budget", m.costPaise],
        ["Margin", m.marginPaise],
        ["After reserve", m.afterReservePaise],
        ["Contingency", m.contingency],
      ].map(([k, v]) => (
        <p key={k}>
          {t(k)} · {currency(v)}
        </p>
      ))}
      <p>
        {t("Margin")} {m.marginPct} % · {t("Target")} {m.targetPct} %
      </p>
      <p>
        {t("Head office share")} · — (3 % {t("planned")})
      </p>
    </div>
  );
}
export default function Budget({ scope, route, actor, go, choose }) {
  const t = translate(actor.language);
  const [rev, set] = useState(0),
    [err, fail] = useState(""),
    [busy, lock] = useState(false);
  const change = route.path === "/bud/change",
    make = route.path === "/bud/generate",
    creating = make || change;
  const waiting = route.q === "waiting";
  const result = useServerData(
      true,
      "bud/budgets",
      scope,
      undefined,
      String(rev),
    ),
    rows = result.data?.rows || [];
  const changes = useServerData(
    waiting,
    "bud/changes",
    scope,
    undefined,
    String(rev),
  );
  const current = rows.find((d) => d.state === "APPROVED");
  const id = route.id || (creating && scope !== "all" ? current?.id : "");
  const record = useServerData(
      id,
      "bud/budgets/" + id,
      scope,
      undefined,
      String(rev),
    ),
    d = record.data;
  const compare = route.q === "compare" && d?.parentId;
  const other = useServerData(
    compare,
    "bud/budgets/" + compare,
    scope,
    undefined,
    String(rev),
  );
  const retry = () => set(rev + 1);
  const problem = result.error || changes.error || record.error || other.error;
  if (problem || !result.data || (id && !d) || (compare && !other.data))
    return <Pending error={problem} retry={retry} t={t} />;
  const open = (row, q = "") =>
    go("/bud/budgets", "All", row.id, row.projectId, { q });
  async function post(path, body) {
    return api("bud/" + path, {
      method: "POST",
      body: { ...body, projectId: scope },
    });
  }
  async function save(e) {
    e.preventDefault();
    lock(true);
    fail("");
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const body = change
        ? {
            ...fields,
            kind: "TRANSFER",
            amountPaise: Math.round(Number(fields.amount) * 100),
          }
        : { ...fields, version: d?.version };
      const doc = await post(
        change ? "changes" : d ? "budgets/" + d.id + "/amend" : "generate",
        body,
      );
      open(doc);
    } catch (e) {
      fail(e.message || "Check the fields and try again");
    } finally {
      lock(false);
    }
  }
  async function submit() {
    lock(true);
    try {
      if (d.margin && !d.phases.length)
        await post("budgets/" + id + "/phasing/generate", {
          profile: "SCURVE",
          version: d.version,
        });
      await post("documents/" + id + "/submit", { version: d.version });
      retry();
    } catch (e) {
      fail(e.message || "Try again");
    } finally {
      lock(false);
    }
  }
  const items = waiting
    ? [...rows, ...(changes.data?.rows || [])].filter(
        (r) => r.state === "SUBMITTED",
      )
    : rows;
  return (
    <div className="budPage stack">
      <header className="heading">
        <h1>
          {t(
            change
              ? "Budget change"
              : make
                ? "Make budget from baseline"
                : waiting
                  ? "Waiting for approval"
                  : "Budgets",
          )}
        </h1>
        <button onClick={() => go("/bud/home", "All", "", scope)}>
          {t("Budget")}
        </button>
      </header>
      {!route.id && (
        <Switch
          t={t}
          all={!creating}
          projects={result.data.projects}
          scope={scope}
          choose={choose}
        />
      )}
      {creating ? (
        scope === "all" ? (
          <p>{t("Choose a project")}</p>
        ) : change && !d ? (
          <p>{t("Approved budget required")}</p>
        ) : (
          <form className="panel padBox stack" onSubmit={save}>
            {d && (
              <p>
                {d.reference} · {currency(d.amountPaise)}
              </p>
            )}
            {change && (
              <>
                {["from", "to"].map((k) => (
                  <label key={k}>
                    {t(k === "from" ? "From" : "To")}
                    <select name={k} required>
                      {d.margin.lines
                        .filter((l) => l.wbs_code)
                        .map((l) => (
                          <option value={l.id} key={l.id}>
                            {l.wbs_code} · {l.resource}
                          </option>
                        ))}
                    </select>
                  </label>
                ))}
                <label>
                  {t("Amount")} (₹)
                  <input
                    required
                    type="number"
                    step=".01"
                    min=".01"
                    name="amount"
                  />
                </label>
              </>
            )}
            <label>
              {t("Reason")}
              <input name="reason" required />
            </label>
            <label>
              {t("Due")}
              <input name="due" type="date" required />
            </label>
            <button className="primary" disabled={busy}>
              {t(
                change
                  ? "Create transfer"
                  : d
                    ? "Create revision"
                    : "Generate budget",
              )}
            </button>
          </form>
        )
      ) : d ? (
        <article className="panel padBox stack">
          <h2>
            {d.reference} · {d.state}
          </h2>
          <p>
            {d.reason} · {currency(d.amountPaise)}
          </p>
          {d.margin && (
            <>
              <p>
                {d.details.pack} · {d.details.estimate} · Rev {d.revision}
              </p>
              <Summary t={t} margin={d.margin} />
              {other.data && (
                <div>
                  <h2>{other.data.reference}</h2>
                  <Summary t={t} margin={other.data.margin} />
                </div>
              )}
              {d.margin.nodes.map((n) => (
                <p key={n.code}>
                  <strong>{n.code}</strong> · {n.title} ·{" "}
                  {currency(n.costPaise)} · {n.pct} %{" "}
                  {other.data &&
                    currency(
                      n.costPaise -
                        (other.data.margin.nodes.find((x) => x.code === n.code)
                          ?.costPaise ?? 0),
                    )}
                </p>
              ))}
            </>
          )}
          {d.details.source && (
            <p>
              {d.details.source} → {d.details.target}
            </p>
          )}
          <Chain protocol={d.protocol} t={t} />
          {d.canSubmit && (
            <button disabled={busy} onClick={submit}>
              {t(
                d.margin ? "Phase and send for approval" : "Send for approval",
              )}
            </button>
          )}
        </article>
      ) : (
        <>
          {!items.length && <p>{t("No matching records")}</p>}
          {items.map((item) => (
            <article className="panel padBox stack" key={item.id}>
              <h2>
                {item.reference} · {item.projectId} · {item.state}
              </h2>
              <p>
                {currency(item.amountPaise)} · {item.reason}
              </p>
              {item.details.withGst && (
                <p>
                  {t("Sale value with GST")} · {currency(item.details.withGst)}
                </p>
              )}
              {item.margin && <Summary t={t} margin={item.margin} />}
              <button onClick={() => open(item)}>{t("Open")}</button>
            </article>
          ))}
        </>
      )}
      {err && (
        <p role="alert">
          {err} · {t("Try again")}
        </p>
      )}
    </div>
  );
}
