import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import {
  coaView,
  dimensions,
  masterTypes,
  rules,
  setupPath,
} from "../../../shared/finance";
import { RecordChanges } from "./Changes";
import { ProposeForm } from "./ProposeForm";
import { masters, pageOf } from "./masters";
import { finText, fullDate } from "./words";
import "./finance.css";
const tone = (r) =>
  r.waiting || r.state === "PROPOSED"
    ? "Waiting"
    : r.state === "BLOCKED"
      ? "Late"
      : "Done";
const Status = ({ row, t }) => (
  <span className={"status " + tone(row)}>{t(row.label)}</span>
);
export default function MasterPage({ actor, route, go, scope }) {
  const t = finText(actor.language),
    page = pageOf(route.path),
    config = masters[page.key],
    needs = (key) => (config.refs ?? []).includes(key);
  const [version, refresh] = useState(0);
  const { data, error } = useServerData(
      true,
      config.api,
      "",
      config.query,
      String(version),
      true,
    ),
    { data: accounts } = useServerData(needs("accounts"), "fin/accounts"),
    { data: codes } = useServerData(needs("codes"), "fin/cost-codes");
  const refs = { list: data, accounts, codes, projects: data?.projects ?? [] };
  const back = () => go(page.path, "All", "", scope),
    home = () => go(actor.permissions.includes(coaView) ? setupPath : "/");
  if (error)
    return (
      <>
        <PageHeader t={t} title={t(page.label)} back={home} />
        <ApiState error={error} t={t} />
        <button onClick={() => refresh((n) => n + 1)}>{t("Try again")}</button>
      </>
    );
  if (!data)
    return (
      <div className="panel padBox" role="status">
        {t("Loading")}
      </div>
    );
  const form = data.canPropose && config.forms.find((f) => f.key === route.q),
    row = route.id && data.rows.find((r) => r[config.idKey] === route.id);
  const props = { home, actor, t, config, page, refs, data, scope, go, back };
  if (form && (form.alone || row))
    return (
      <div className="finMaster">
        <PageHeader
          t={t}
          title={t(form.label)}
          parent={row ? config.title(row, t) : t(page.label)}
          back={() =>
            row
              ? go(config.recordPath ?? page.path, "All", route.id, scope)
              : back()
          }
        />
        <ProposeForm
          {...{ form, row, refs, t }}
          start={form.start?.(route.id)}
          cancel={back}
          done={(change, key) =>
            form.key === "head"
              ? go(setupPath, "All", change.id)
              : go(
                  config.recordPath ?? page.path,
                  "All",
                  row ? row[config.idKey] : key,
                  scope,
                  { q: "sent" },
                )
          }
        />
      </div>
    );
  if (route.q === "import" && data.canPropose && config.Import)
    return (
      <div className="finMaster">
        <PageHeader
          t={t}
          title={t("Import accounts")}
          parent={t(page.label)}
          back={back}
        />
        <config.Import t={t} go={go} back={back} />
      </div>
    );
  if (route.id)
    return row ? (
      <Record
        {...props}
        row={row}
        sent={route.q === "sent"}
        version={version}
        reload={() => refresh((n) => n + 1)}
      />
    ) : (
      <>
        <PageHeader t={t} title={t(page.label)} back={back} />
        <p role="alert">{t("Not found")}</p>
      </>
    );
  return <List {...props} />;
}
function List({ home, t, config, page, refs, data, scope, go }) {
  const phone = usePhone();
  const [query, search] = useState(""),
    [waiting, only] = useState(false);
  const words = query.trim().toLowerCase();
  const match = (r) =>
    (!waiting || r.waiting) &&
    (!words ||
      (r[config.idKey] + " " + config.title(r, t) + " " + (r.ifsc ?? ""))
        .toLowerCase()
        .includes(words));
  const groups = (
    config.groups?.(data, t, match) ?? [
      { id: "all", label: "", flat: true, items: data.rows.filter(match) },
    ]
  ).filter((g) => g.items.length || (g.keep && !words && !waiting));
  const create = config.forms.find((f) => f.key === "new");
  const propose = data.canPropose &&
    create &&
    (create.ready?.(data) ?? true) && (
      <button
        className="primary"
        onClick={() => go(page.path, "All", "", scope, { q: create.key })}
      >
        {t(create.label)}
      </button>
    );
  const second = config.Import
    ? ["import", "Import"]
    : config.forms.some((f) => f.key === "head") && [
        "head",
        "Propose cost head",
      ];
  const load = data.canPropose && second && (
    <button onClick={() => go(page.path, "All", "", scope, { q: second[0] })}>
      {t(second[1])}
    </button>
  );
  return (
    <div className="finMaster" data-master={page.key}>
      <PageHeader
        t={t}
        title={t(page.label)}
        parent={t("Finance set-up")}
        back={home}
        primary={propose}
        secondary={phone ? null : load}
        phoneAction
      />
      <Toolbar
        t={t}
        active={waiting}
        search={
          <input
            type="search"
            value={query}
            maxLength={80}
            aria-label={t(config.search ?? "Search by code or name")}
            placeholder={t(config.search ?? "Search by code or name")}
            onChange={(e) => search(e.target.value)}
          />
        }
        filters={
          <button aria-pressed={waiting} onClick={() => only(!waiting)}>
            {t("Waiting only")} {data.rows.filter((r) => r.waiting).length}
          </button>
        }
      />
      {config.note && <p className="muted">{t(config.note)}</p>}
      {data.note && <p className="muted">{t(data.note)}</p>}
      {config.Before && (
        <config.Before
          data={data}
          t={t}
          open={(id) => go(page.path, "All", id, scope, { q: "map" })}
        />
      )}
      {config.cards && groups.length ? (
        <div className="finCards">
          {groups[0].items.map((r) => (
            <article key={r[config.idKey]} className="panel padBox">
              <div className="finCardTop">
                <button
                  onClick={() =>
                    go(
                      config.recordPath ?? page.path,
                      "All",
                      r[config.idKey],
                      scope,
                    )
                  }
                >
                  {config.title(r, t)}
                </button>
                <Status row={r} t={t} />
              </div>
              <dl className="facts">
                {config.facts(r, t, refs).map(([label, value, type]) => (
                  <div key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{type === "date" ? fullDate(value) : value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      ) : groups.length ? (
        <TreeTable
          asTable={config.wide}
          columns={config.columns.map(t)}
          selected=""
          select={(id) => go(config.recordPath ?? page.path, "All", id, scope)}
          groups={groups.map((g) => ({
            ...g,
            items: g.items.map((r) => ({
              id: r[config.idKey],
              title: config.title(r, t),
              detail: config.detail(r, t, refs),
              status: t(r.label),
              tone: tone(r),
              cells: [
                ...config.cells(r, t, refs),
                <Status key="status" row={r} t={t} />,
              ],
            })),
          }))}
        />
      ) : (
        <p className="panel padBox">{t("No matching records")}</p>
      )}
      {config.After && <config.After data={data} t={t} />}
      <PhoneActionBar t={t}>
        {propose}
        {load}
      </PhoneActionBar>
    </div>
  );
}
function Record(props) {
  const { actor, t, config, page, refs, data, scope, go, back, row } = props;
  const { sent, version, reload } = props;
  const phone = usePhone();
  const { data: own } = useServerData(
    !!config.record && row.state !== "PROPOSED",
    config.record + row[config.idKey],
  );
  const { data: changes } = useServerData(
    actor.permissions.includes(coaView),
    "fin/changes",
    "",
    { key: row[config.idKey] },
    String(version),
    true,
  );
  const type = Object.keys(masterTypes).find((k) =>
    masterTypes[k].kinds.includes(config.kinds[0]),
  );
  const { data: revisions } = useServerData(
    actor.permissions.includes(coaView) && row.state !== "PROPOSED",
    "fin/masters/" +
      type +
      "/" +
      encodeURIComponent(row[config.idKey]) +
      "/revisions",
    "",
    {},
    String(version),
    true,
  );
  const shown = { ...row, ...own },
    reference = row.waiting?.reference ?? row.waitingRates?.at(-1)?.reference;
  const history = changes?.rows.filter((c) =>
    c.items.some((i) => config.kinds.includes(i.kind)),
  );
  const reason = config.forms
    .map((f) => (f.when?.(row) ?? true) && f.blocked?.(row))
    .find(Boolean);
  const buttons =
    data.canPropose &&
    !row.waiting &&
    config.forms
      .filter((f) => !f.alone && (f.when?.(row) ?? true))
      .map((f, i) => (
        <button
          key={f.key}
          className={i ? "" : "primary"}
          disabled={!!f.blocked?.(row)}
          title={t(f.blocked?.(row) || "")}
          onClick={() =>
            go(
              config.recordPath ?? page.path,
              "All",
              row[config.idKey],
              scope,
              { q: f.key },
            )
          }
        >
          {t(f.label)}
        </button>
      ));
  return (
    <div className="finMaster">
      <PageHeader
        t={t}
        title={config.title(row, t)}
        parent={t(page.label)}
        back={back}
        status={t(row.label)}
        primary={buttons && buttons[0]}
        secondary={phone ? null : buttons && buttons[1]}
        phoneAction
      />
      {sent && reference && (
        <p role="status" className="panel padBox finSent">
          {t("Sent for approval")} · {reference}
        </p>
      )}
      <section className="panel padBox">
        <dl className="facts">
          {config.facts(shown, t, refs).map(([label, value, type]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{type === "date" ? fullDate(value) : value}</dd>
            </div>
          ))}
        </dl>
        {row.dimensions && <Dimensions row={row} t={t} />}
        {data.canPropose && reason && (
          <p className="muted">
            {t(reason)}. {t("It cannot be blocked.")}
          </p>
        )}
        {data.note && <p className="muted">{t(data.note)}</p>}
      </section>
      {config.history && (
        <History
          title={t(config.history.title)}
          columns={config.history.columns.map(t)}
          rows={config.history.rows(row, t)}
        />
      )}
      {config.Extras && row.state !== "PROPOSED" && (
        <config.Extras row={row} t={t} refs={refs} actor={actor} go={go} />
      )}
      <RecordChanges
        key={row[config.idKey] + (revisions?.revisions.length ?? "")}
        rows={history}
        revisions={revisions}
        t={t}
        language={actor.language}
        reload={reload}
      />
      <PhoneActionBar t={t}>{buttons || null}</PhoneActionBar>
    </div>
  );
}
function Dimensions({ row, t }) {
  return (
    <>
      <h2>{t("Dimension rules")}</h2>
      <dl className="finDimensions">
        {dimensions.map(([key, label]) => {
          const rule = row.dimensions[key] ?? "OPTIONAL";
          return (
            <div key={key}>
              <dt>{t(label)}</dt>
              <dd data-rule={rule}>
                {Object.entries(rules).map(([value, word]) => (
                  <span
                    key={value}
                    className="ruleChoice"
                    aria-current={value === rule || undefined}
                  >
                    {t(word)}
                  </span>
                ))}
              </dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}
function History({ title, columns, rows }) {
  if (!rows.length) return null;
  const figures = figureColumns(rows);
  return (
    <section className="panel padBox">
      <h2>{title}</h2>
      <div className="finRates">
        <table>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c} scope="col" className={num(figures[i])}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((cells) => (
              <tr key={cells.join()}>
                {cells.map((cell, i) => (
                  <td key={columns[i]} className={num(figures[i])}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
