import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Fragment, useState } from "react";
import {
  comparisonsPath,
  indentsPath,
  landedRate,
  rfqsPath,
  rfqStates,
  threeVendorsAbovePaise,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles, Sheet } from "../../platform/workdesk/RecordFiles";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { Shell, tones, useSend } from "./parts";
import { AskedTerms, ExceptionFields, TemplateChoice } from "./RfqTerms";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
export default function Rfqs(props) {
  const t = procText(props.actor.language),
    { route } = props;
  if (route.id) return <Rfq key={route.id} {...props} t={t} />;
  if (route.q === "new") return <NewRfq {...props} t={t} />;
  return <List {...props} t={t} />;
}
const status = (r, t) => (
  <span className={"status " + (tones[r.state] ?? "")}>{t(r.label)}</span>
);
function List({ route, go, scope, t }) {
  const phone = usePhone(),
    title = t("Requests for quotation"),
    state = Object.hasOwn(rfqStates, route.q) ? route.q : "";
  const { data, error } = useServerData(
    true,
    "proc/rfqs",
    "",
    { projectId: scope || "all" },
    "",
    true,
  );
  if (!data) return <Shell {...{ title, error, t }} back={() => go("/proc")} />;
  const name = (code) => data.projects.find((p) => p.code === code)?.name,
    show = (q) => go(rfqsPath, "All", "", scope, q ? { q } : {}),
    rows = data.rows.filter((r) => !state || r.state === state),
    start = data.canCreate && (
      <button className="primary" onClick={() => show("new")}>
        {t("New request")}
      </button>
    );
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Procurement")}
        back={() => go("/proc", "All", "", scope)}
        primary={start}
        phoneAction
      />
      <DeskTabs>
        {data.workEnabled && (
          <button
            onClick={() =>
              go("/ctr/work-rfqs", "All", "", scope, { q: "rfqs" })
            }
          >
            {t("Work")}
          </button>
        )}
        {["", ...Object.keys(rfqStates)].map((key) => (
          <button
            key={key}
            aria-pressed={state === key}
            className={state === key ? "active" : ""}
            onClick={() => show(key)}
          >
            {t(key ? rfqStates[key] : "All")}{" "}
            {key
              ? data.rows.filter((r) => r.state === key).length
              : data.rows.length}
          </button>
        ))}
      </DeskTabs>
      {rows.length ? (
        <TreeTable
          columns={[
            "RFQ no.",
            "Project",
            "Vendors",
            "Due date",
            "Quotes in",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(rfqsPath, "All", id, scope)}
          groups={[
            {
              id: "rfqs",
              label: "",
              flat: true,
              items: rows.map((r) => ({
                id: r.id,
                title: r.reference + " · " + r.items.join(", "),
                detail: [
                  name(r.project),
                  t("Due date") + " " + fullDate(r.closesOn),
                  t("Quotes in") + " " + r.quotes + " / " + r.vendors.length,
                ].join(" · "),
                status: t(r.label),
                tone: tones[r.state],
                cells: [
                  name(r.project),
                  r.vendors.join(", "),
                  fullDate(r.closesOn),
                  r.quotes + " / " + r.vendors.length,
                  <Fragment key="status">{status(r, t)}</Fragment>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No requests here")}</p>
      )}
      {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
    </div>
  );
}
const flip = (list, id) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
function NewRfq({ go, scope, t }) {
  const phone = usePhone(),
    [project, choose] = useState(scope || "all"),
    [picked, pick] = useState([]),
    [asked, ask] = useState([]),
    { busy, send, error: refused } = useSend("proc/rfqs", t);
  const { data, error } = useServerData(true, "proc/rfqs/start", "", {
    projectId: project,
  });
  const back = () => go(rfqsPath, "All", "", scope),
    title = t("New request");
  if (!data) return <Shell {...{ title, back, error, t }} />;
  const lines = data.lines.filter((l) => picked.includes(l.id)),
    kind = lines[0]?.kind,
    categories = lines.map((l) => l.category),
    vendors = [
      ...new Map(
        data.vendors
          .filter(
            (v) =>
              lines.length &&
              (categories.includes("") || categories.includes(v.category)),
          )
          .map((v) => [v.id, v]),
      ).values(),
    ],
    chosen = vendors.filter((v) => asked.includes(v.id)),
    amount = lines.reduce((n, l) => n + l.amountPaise, 0),
    needsReason =
      kind === "MATERIAL" &&
      amount > threeVendorsAbovePaise &&
      chosen.length < 3;
  const buttons = [
    <button key="close" type="button" onClick={back}>
      {t("Cancel")}
    </button>,
    <button
      key="save"
      form="rfq"
      className="primary"
      disabled={busy || !lines.length || !chosen.length}
    >
      {t("Save")}
    </button>,
  ];
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Requests for quotation")}
        back={back}
      />
      <form
        id="rfq"
        className="procForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          send(
            "",
            "POST",
            {
              projectId: data.project,
              lines: picked,
              vendors: chosen.map((v) => v.id),
              closesOn: f.closesOn,
              terms: f.terms,
              templateId: f.templateId || undefined,
              reason: needsReason ? f.reason : undefined,
            },
            (r) => go(rfqsPath, "All", r.id, scope),
          );
        }}
      >
        {data.projects.length > 1 && (
          <div className="panel padBox fields finForm">
            <label>
              {t("Project")}
              <select
                value={data.project}
                onChange={(e) => {
                  choose(e.target.value);
                  pick([]);
                  ask([]);
                }}
              >
                {data.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <fieldset className="panel padBox procPick">
          <legend>{t("Approved indent lines")}</legend>
          {!data.lines.length && (
            <p>{t("Every approved indent line has a request")}</p>
          )}
          {data.lines.map((l) => (
            <label key={l.id}>
              <input
                type="checkbox"
                checked={picked.includes(l.id)}
                disabled={!!kind && l.kind !== kind}
                onChange={() => pick(flip(picked, l.id))}
              />
              <span>
                {l.item}
                <small>
                  {l.indent} · {quantity(l.quantityMilli, l.unit)} ·{" "}
                  {cash(l.amountPaise)} · {fullDate(l.needBy)}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        {lines.length > 0 && (
          <fieldset className="panel padBox procPick">
            <legend>{t("Approved vendors")}</legend>
            {!vendors.length && <p>{t("No approved vendors yet")}</p>}
            {vendors.map((v) => (
              <label key={v.id}>
                <input
                  type="checkbox"
                  checked={asked.includes(v.id)}
                  disabled={v.state !== "APPROVED"}
                  onChange={() => ask(flip(asked, v.id))}
                />
                <span>
                  {v.name}
                  {v.state !== "APPROVED" && (
                    <small>
                      {[t(v.label), v.hold && t(v.hold)]
                        .filter(Boolean)
                        .join(": ")}
                    </small>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="panel padBox fields finForm">
          <label>
            {t("Due date")}
            <input type="date" name="closesOn" required />
          </label>
          <label>
            {t("Terms asked")}
            <input name="terms" maxLength={500} />
          </label>
          {kind && (
            <TemplateChoice
              key={kind}
              templates={data.templates}
              {...{ kind, t }}
            />
          )}
          {needsReason && chosen.length > 0 && (
            <label className="wide">
              {t("Why fewer than three vendors")}
              <input name="reason" required minLength={10} maxLength={300} />
            </label>
          )}
          {refused && <div className="wide">{refused}</div>}
          {!phone && <div className="wide finButtons">{buttons}</div>}
        </div>
        {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      </form>
    </div>
  );
}
const tabs = ["Lines", "Vendors", "Quotes", "Terms", "Files"];
function Rfq({ actor, route, go, scope, hasPath, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [chosen, open] = useState(""),
    [entering, enter] = useState(null),
    { busy, send, error: refused } = useSend("proc/rfqs", t);
  const { data, error } = useServerData(
    true,
    "proc/rfqs/" + route.id,
    "",
    undefined,
    String(version),
    true,
  );
  const back = () => go(rfqsPath, "All", "", scope);
  if (!data)
    return (
      <Shell title={t("Requests for quotation")} {...{ back, error, t }} />
    );
  const reload = () => {
    enter(null);
    refresh((n) => n + 1);
  };
  const tab = chosen || (data.quoteRows.length ? "Quotes" : "Lines"),
    missing = data.vendorRows.filter((v) => !v.quoted),
    act = (name, word, look) => (
      <button
        key={name}
        className={look}
        disabled={busy}
        onClick={() => send("/" + data.id + "/" + name, "POST", {}, reload)}
      >
        {t(word)}
      </button>
    );
  const quote = data.canQuote && missing.length > 0 && (
    <button
      key="quote"
      className="primary"
      onClick={() => enter({ vendorId: missing[0].id })}
    >
      {t("Enter a quote")}
    </button>
  );
  const compare = data.canCompare && (
    <button
      key="compare"
      className="primary"
      disabled={busy}
      onClick={() =>
        send("/" + data.id + "/comparison", "POST", {}, (c) =>
          go(comparisonsPath, "All", c.id, data.project),
        )
      }
    >
      {t("Compare quotes")}
    </button>
  );
  const primary = data.canSend
      ? act("send", "Send", "primary")
      : quote || (data.canClose && act("close", "Close request", "primary")),
    secondary = quote && data.canClose && act("close", "Close request", "");
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={data.reference}
        parent={t("Requests for quotation")}
        back={back}
        status={t(data.label)}
        primary={primary}
        secondary={!phone && secondary}
        phoneAction
      />
      {refused}
      <dl className="panel padBox finDimensions">
        {[
          ["Due date", fullDate(data.closesOn)],
          ["Sent on", data.sentOn && fullDate(data.sentOn)],
          ["Closed on", data.closedOn && fullDate(data.closedOn)],
          ["Terms asked", data.terms],
          ["Why fewer than three vendors", data.reason],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        {data.comparison && (
          <div>
            <dt>{t("Comparative statement")}</dt>
            <dd>
              <button
                type="button"
                className="finLink"
                onClick={() =>
                  go(comparisonsPath, "All", data.comparison.id, data.project)
                }
              >
                {data.comparison.reference}
              </button>
            </dd>
          </div>
        )}
      </dl>
      <DeskTabs>
        {tabs
          .filter((name) => name !== "Terms" || data.orderTerms)
          .map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            className={tab === name ? "active" : ""}
            onClick={() => open(name)}
          >
            {t(name)}
          </button>
        ))}
      </DeskTabs>
      {tab === "Lines" && <Lines {...{ data, go, hasPath, t }} />}
      {tab === "Vendors" && (
        <Asked {...{ data, t }} language={actor.language} />
      )}
      {tab === "Quotes" && (
        <Quotes {...{ data, phone, t }} change={(q) => enter(q)} />
      )}
      {tab === "Terms" && data.orderTerms && <AskedTerms {...{ data, t }} />}
      {tab === "Files" && <Files {...{ data, actor, t }} />}
      {entering && (
        <QuoteSheet
          key={entering.id ?? "new"}
          {...{ data, missing, t }}
          quote={entering}
          close={() => enter(null)}
          done={() => {
            open("Quotes");
            reload();
          }}
        />
      )}
      {phone && (primary || secondary) && (
        <PhoneActionBar t={t}>
          {secondary}
          {primary}
        </PhoneActionBar>
      )}
    </div>
  );
}
function Lines({ data, go, hasPath, t }) {
  return data.lines.map((l) => (
    <section className="panel padBox procLine" key={l.id}>
      <header>
        <b>{l.item}</b>
        <span>{quantity(l.quantityMilli, l.unit)}</span>
      </header>
      <small>
        {l.itemCode} · {t("Amount at budget rate")} {cash(l.budgetPaise)}
      </small>
      <div className="procPapers">
        {l.indents.map((i) =>
          hasPath(indentsPath) ? (
            <button
              key={i.reference}
              type="button"
              className="finLink"
              onClick={() => go(indentsPath, "All", i.id, data.project)}
            >
              {i.reference}
            </button>
          ) : (
            <span key={i.reference}>{i.reference}</span>
          ),
        )}
        <small>
          {[...new Set(l.indents.map((i) => i.wbsCode))].join(", ")}
        </small>
      </div>
    </section>
  ));
}
function Asked({ data, t, language }) {
  const [vendor, print] = useState(null);
  return (
    <>
      <ul className="panel procCards">
        {data.vendorRows.map((v) => (
          <li key={v.id}>
            <div>
              <b>{v.name}</b>
              <span className={"status " + (v.quoted ? "Done" : "Waiting")}>
                {t(v.quoted ? "Quote in" : "No quote yet")}
              </span>
            </div>
            <div>
              <small>
                {[
                  v.sentOn && t("Sent on") + " " + fullDate(v.sentOn),
                  v.hold && t("On hold") + ": " + t(v.hold),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {data.canPrint && (
                <button
                  type="button"
                  aria-label={t("Request PDF") + " " + v.name}
                  onClick={() => print(v)}
                >
                  {t("Request PDF")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {vendor && (
        <PrintSheet
          path={`proc/rfqs/${data.id}/vendors/${encodeURIComponent(vendor.id)}/pdf`}
          fileName={data.reference + " " + vendor.name + ".pdf"}
          close={() => print(null)}
          {...{ language, t }}
        />
      )}
      {data.canPrint && (
        <p className="panel padBox">
          {t("Download the request of each vendor and send it to them.")}
        </p>
      )}
    </>
  );
}
function Quotes({ data, phone, change, t }) {
  if (!data.quoteRows.length)
    return <p className="panel padBox">{t("No quotations yet")}</p>;
  const cost = (paise) => (paise ? cash(paise) : t("Included")),
    gst = (l) =>
      l.gstCode
        ? l.gstCode.replace("GST", "") +
          "%" +
          (l.gstRate === null
            ? ""
            : " · " + cash(Math.round((l.landedPaise * l.gstRate) / 100)))
        : "—",
    credit = (q) => (
      <>
        {q.creditDays} {t("days")}
        {q.shorterCredit && <small>{t("Shorter credit")}</small>}
      </>
    ),
    edit = (q) =>
      data.canQuote && (
        <button
          type="button"
          aria-label={t("Change") + " " + q.vendor}
          onClick={() => change(q)}
        >
          {t("Change")}
        </button>
      ),
    lowest = (l) =>
      l.lowest && <span className="status Done">{t("Lowest")}</span>;
  const of = (line) =>
    data.quoteRows.flatMap((q) => {
      const l = q.lines.find((x) => x.lineId === line.id);
      return l ? [{ q, l }] : [];
    });
  return data.lines.map((line) => (
    <section className="panel procQuotes" key={line.id}>
      <h2>
        {line.item} · {quantity(line.quantityMilli, line.unit)}
      </h2>
      {phone ? (
        <ul className="procCards">
          {of(line).map(({ q, l }) => (
            <li key={q.id}>
              <div>
                <b>{q.vendor}</b>
                {lowest(l)}
              </div>
              <div>
                <span>
                  {t("Landed rate")} <b>{cash(l.landedPaise)}</b> / {line.unit}
                </span>
                {edit(q)}
              </div>
              <small>
                {t("Rate")} {cash(l.ratePaise)} · {t("Freight")}{" "}
                {cost(l.freightPaise)}
                {l.otherPaise > 0 &&
                  " · " + t("Other charges") + " " + cash(l.otherPaise)}
              </small>
              <small>
                {t("Credit")} {q.creditDays} {t("days")}
                {q.shorterCredit && " · " + t("Shorter credit")} ·{" "}
                {t("Delivery")} {q.deliveryDays} {t("days")} · {t("GST")}{" "}
                {gst(l)}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <div className="finRates procLines">
          <table>
            <thead>
              <tr>
                {[
                  "Vendor",
                  "Rate",
                  "Freight",
                  "Other charges",
                  "Landed rate",
                  "GST",
                  "Credit",
                  "Delivery",
                  "Valid to",
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className={
                      ["Vendor", "Valid to"].includes(label)
                        ? undefined
                        : "num"
                    }
                  >
                    {t(label)}
                  </th>
                ))}
                {data.canQuote && <th aria-label={t("Action")} />}
              </tr>
            </thead>
            <tbody>
              {of(line).map(({ q, l }) => (
                <tr key={q.id}>
                  <th scope="row">{q.vendor}</th>
                  <td className="num procFigures">{cash(l.ratePaise)}</td>
                  <td className="num procFigures">{cost(l.freightPaise)}</td>
                  <td className="num procFigures">
                    {l.otherPaise ? cash(l.otherPaise) : "—"}
                  </td>
                  <td className="num procFigures">
                    <b>{cash(l.landedPaise)}</b> {lowest(l)}
                  </td>
                  <td className="num procFigures">{gst(l)}</td>
                  <td className="num">{credit(q)}</td>
                  <td className="num">
                    {q.deliveryDays} {t("days")}
                  </td>
                  <td className="procDate">
                    {q.validTo ? fullDate(q.validTo) : "—"}
                  </td>
                  {data.canQuote && <td>{edit(q)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  ));
}
const paise = (text) => Math.round(Number(text || 0) * 100);
function QuoteSheet({ data, quote, missing, close, done, t }) {
  const { busy, send, error } = useSend("proc", t),
    [vendorId, choose] = useState(quote.vendorId),
    [lines, change] = useState(() =>
      data.lines.map((line) => {
        const l = quote.lines?.find((x) => x.lineId === line.id);
        const text = (n) => (n ? String(n / 100) : "");
        return {
          line,
          rate: text(l?.ratePaise),
          freight: text(l?.freightPaise),
          other: text(l?.otherPaise),
          gst: l ? (l.gstCode ?? "") : line.gstCode,
        };
      }),
    );
  const [exceptions, except] = useState(() =>
    (quote.exceptions ?? []).map(({ code, words }) => ({ code, words })),
  );
  const priced = lines.filter((l) => Number(l.rate) > 0),
    set = (id, key) => (e) =>
      change((all) =>
        all.map((l) =>
          l.line.id === id ? { ...l, [key]: e.target.value } : l,
        ),
      ),
    figures = (l) => ({
      ratePaise: paise(l.rate),
      freightPaise: paise(l.freight),
      otherPaise: paise(l.other),
    });
  function save(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      body = {
        quotedOn: f.quotedOn,
        validTo: f.validTo || null,
        creditDays: Number(f.creditDays),
        deliveryDays: Number(f.deliveryDays),
        note: f.note,
        ...(data.orderTerms && { exceptions }),
        lines: priced.map((l) => ({
          lineId: l.line.id,
          ...figures(l),
          gstCode: l.gst || undefined,
        })),
      };
    if (quote.id)
      send(
        "/quotes/" + quote.id,
        "PUT",
        { ...body, version: quote.version },
        done,
      );
    else
      send("/rfqs/" + data.id + "/quotes", "POST", { ...body, vendorId }, done);
  }
  const number = (label, l, key) => (
    <label>
      {t(label)}
      <input
        inputMode="decimal"
        type="number"
        min="0"
        step="0.01"
        value={l[key]}
        onChange={set(l.line.id, key)}
      />
    </label>
  );
  return (
    <Sheet close={close} busy={busy} label={quote.vendor ?? t("Enter a quote")}>
      <form className="fields finForm procQuoteForm" onSubmit={save}>
        {!quote.id && (
          <label className="wide">
            {t("Vendor")}
            <select value={vendorId} onChange={(e) => choose(e.target.value)}>
              {missing.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {lines.map((l) => (
          <fieldset key={l.line.id} className="wide">
            <legend>
              {l.line.item} · {quantity(l.line.quantityMilli, l.line.unit)}
            </legend>
            {number(t("Rate") + " / " + l.line.unit, l, "rate")}
            {number(t("Freight") + " / " + l.line.unit, l, "freight")}
            {number("Other charges", l, "other")}
            <label>
              {t("GST")}
              <select value={l.gst} onChange={set(l.line.id, "gst")}>
                <option value="">{t("No GST")}</option>
                {data.gst.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.rate}%
                  </option>
                ))}
              </select>
            </label>
            <p role="status">
              {t("Landed rate")}: <b>{cash(landedRate(figures(l)))}</b>
            </p>
          </fieldset>
        ))}
        <label>
          {t("Credit days")}
          <input
            type="number"
            name="creditDays"
            min="0"
            max="365"
            required
            defaultValue={quote.creditDays}
          />
        </label>
        <label>
          {t("Delivery days")}
          <input
            type="number"
            name="deliveryDays"
            min="0"
            max="1000"
            required
            defaultValue={quote.deliveryDays}
          />
        </label>
        <label>
          {t("Quote date")}
          <input
            type="date"
            name="quotedOn"
            required
            max={data.today}
            defaultValue={quote.quotedOn ?? data.today}
          />
        </label>
        <label>
          {t("Valid to")}
          <input
            type="date"
            name="validTo"
            defaultValue={quote.validTo ?? undefined}
          />
        </label>
        <label className="wide">
          {t("Note")}
          <input name="note" maxLength={500} defaultValue={quote.note ?? ""} />
        </label>
        {data.orderTerms && (
          <ExceptionFields
            terms={data.orderTerms}
            rows={exceptions}
            set={except}
            t={t}
          />
        )}
        {error && <div className="wide">{error}</div>}
        <div className="wide finButtons">
          <button type="button" disabled={busy} onClick={close}>
            {t("Cancel")}
          </button>
          <button className="primary" disabled={busy || !priced.length}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
function Files({ data, actor, t }) {
  if (!actor.permissions.includes("core.file.view"))
    return <p className="panel padBox">{t("No files yet")}</p>;
  const panel = (title, entityType, entityId, canAttach) => (
    <section className="panel padBox" key={entityId}>
      <h2>{title}</h2>
      <RecordFiles
        {...{ actor, entityType, entityId, canAttach }}
        projectId={data.project}
        language={actor.language}
      />
    </section>
  );
  return (
    <>
      {panel(t("Request"), "proc_rfqs", data.id, data.canAttach)}
      {data.quoteRows.map((q) =>
        panel(q.vendor, "proc_quotes", q.id, data.canQuote),
      )}
    </>
  );
}
