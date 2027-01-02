// What the safety plan, the HIRA and the JSA share: one page with its list and the paper
// beside it, the steps of a paper, and the small words.
import { useEffect, useState } from "react";
import { permitCodes } from "../../../shared/hse";
import { jsaPath, jsaWord, paperStates, riskTone, riskWord } from "../../../shared/hseRisk";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { DecisionForm } from "../qa/contractParts";
import { EntryForm } from "../qa/testParts";
import { Pages, Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
export const TypeChips = ({ types, t }) => (
  <span className="hseChips">
    {types.length ? (
      types.map((code) => (
        <span key={code} className="siteState riskType" data-type={code}>
          {code} · {t(permitCodes[code])}
        </span>
      ))
    ) : (
      <span className="siteState">{t("No permit needed")}</span>
    )}
  </span>
);
// A risk is said with its word and its score, never with the colour alone.
export const Risk = ({ score, t }) => (
  <span className="siteState riskScore" data-tone={riskTone(score)} data-risk={riskWord(score)}>
    {t(riskWord(score))} {score}
  </span>
);
export const PaperWord = ({ x, released = false, t }) => (
  <span className="siteState" data-tone={x.state === "APPROVED" ? "good" : x.sentBack ? "bad" : undefined} data-state={x.state}>
    {t(x.sentBack && x.state === "DRAFT" ? "Sent back" : released ? jsaWord(x.state) : paperStates[x.state])}
  </span>
);
// Who made it, who has it and who approved it: the same three lines on every paper.
export const stepFacts = (d, t) => [
  [t("Written by"), d.by],
  [t("With"), d.waitingWith.join(", ")],
  [t(d.steps ? "Released by" : "Approved by"), d.approvedBy && `${d.approvedBy} · ${fullDate(d.approvedAt)}`],
];
/**
 * The page of one kind of paper. `Row` is the small line of the list, `Paper` the whole
 * record, `Form` the pop-up that makes or changes it ({old, revises}). `more(d)` gives the
 * own buttons of a page: [label, shown, press].
 * @param {any} props
 */
export function PaperPage({ actor, go, route, scope, path, heading: title, one: single, newLabel, glyph, Row, Paper, Form, more = () => [], note = null, begin = null, begun = undefined }) {
  const t = hseText(actor.language),
    phone = usePhone(699),
    api = path.slice(1),
    released = path === jsaPath,
    [version, bump] = useState(0),
    [page, turn] = useState(1),
    [state, pick] = useState(""),
    [search, find] = useState(""),
    // A page that opens its form at once, as from the work desk.
    [doing, act] = useState(/** @type {any} */ (begin ? { form: begin } : null)),
    id = /^[\w-]+$/.test(route.id ?? "") ? route.id : "",
    open = (x) => go(path, "All", x, scope),
    { data, error } = useServerData(
      true,
      api,
      "",
      { projectId: scope || "all", page, ...(state && { state }), ...(search && { search }) },
      String(version),
      true,
    ),
    one = useServerData(!!id, `${api}/${id}`, "", undefined, String(version), true),
    makers = data?.projects.filter((p) => p.canMake) ?? [],
    shared = {
      t,
      actor,
      close: () => {
        act(null);
        begun?.();
      },
      done: (x) => {
        act(null);
        begun?.();
        bump((n) => n + 1);
        if (x?.id && x.id !== id) open(x.id);
      },
    },
    lone = phone && id,
    d = one.data;
  useEffect(() => {
    if (phone) scrollTo(0, 0);
  }, [id, phone]);
  const buttons = d
      ? [
          [released ? "Release" : "Approve", d.can.decide, () => act({ decide: d, ok: true })],
          ["Send back", d.can.decide, () => act({ decide: d, ok: false })],
          ...more(d),
          [released ? "Send for release" : "Send for approval", d.can.edit, () => act({ send: d })],
          ["Change draft", d.can.edit, () => act({ form: { old: d } })],
          ["New revision", d.can.revise, () => act({ form: { old: d, revises: true } })],
        ]
          .filter(([, on]) => on)
          .map(([label, , press], i) => (
            <button key={label} type="button" className={i ? undefined : "primary"} onClick={press}>
              {t(label)}
            </button>
          ))
      : [],
    detail =
      id &&
      (d ? (
        <div className="siteList siteScroll" key={d.id} data-paper={d.reference}>
          <Paper d={d} {...{ actor, go, t }} buttons={!phone && buttons.length > 0 ? <div className="siteButtons">{buttons}</div> : null} />
        </div>
      ) : (
        <Wait error={one.error} t={t} />
      )),
    make = makers.length > 0 && !lone && (
      <button type="button" className="primary" onClick={() => act({ form: {} })}>
        {t(newLabel)}
      </button>
    );
  return (
    <div className="sitePage hseRisk">
      <PageHeader
        title={lone ? (d?.reference ?? t(single)) : t(title)}
        parent={t("Safety")}
        glyph={glyph}
        primary={make || null}
        phoneAction
        t={t}
        back={() => (lone ? open("") : go("/home", "All", "", scope))}
      />
      {lone ? (
        <>
          {detail}
          {buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
        </>
      ) : (
        <>
          <div className="kitToolbar">
            <input
              type="search"
              aria-label={t("Search")}
              placeholder={t("Search")}
              value={search}
              onChange={(e) => {
                turn(1);
                find(e.target.value);
              }}
            />
            <select
              aria-label={t("Status")}
              value={state}
              onChange={(e) => {
                turn(1);
                pick(e.target.value);
              }}
            >
              <option value="">{t("All in use")}</option>
              {Object.keys(paperStates).map((k) => (
                <option key={k} value={k}>
                  {t(released ? jsaWord(k) : paperStates[k])}
                </option>
              ))}
            </select>
          </div>
          {!data ? (
            <Wait error={error} t={t} />
          ) : (
            <div className={"siteSplit" + (!phone && detail ? "" : " siteLone")}>
              <section className="siteCard" data-papers={data.total}>
                <DeskSection title={t(title)} icon={glyph.type} count={data.total}>
                  {note && <p className="siteNote">{t(note)}</p>}
                  {data.rows.length ? (
                    <ul className="siteRows">
                      {data.rows.map((x) => (
                        <li key={x.id}>
                          <button
                            type="button"
                            className="workRow sitePick deskRow"
                            data-row={x.reference}
                            aria-current={!phone && x.id === id ? "true" : undefined}
                            onClick={() => open(x.id)}
                          >
                            <Row x={x} t={t} />
                            <PaperWord {...{ x, released, t }} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote" role="status">
                      {t("Nothing here yet")}
                    </p>
                  )}
                  <Pages {...{ data, page, turn, t }} />
                </DeskSection>
              </section>
              {!phone && detail}
            </div>
          )}
          {phone && make && <PhoneActionBar t={t}>{make}</PhoneActionBar>}
        </>
      )}
      {doing?.form && data && <Form {...shared} {...doing.form} projects={makers} project={scope} />}
      {doing?.send && (
        <EntryForm
          {...shared}
          title={t(released ? "Send for release" : "Send for approval")}
          press="Send"
          save={(_, send) => send(`${api}/${doing.send.id}/send`, {})}
        >
          <p>
            <b>{doing.send.reference}</b> · {doing.send.title}
          </p>
        </EntryForm>
      )}
      {doing?.decide && (
        <DecisionForm
          {...shared}
          ok={doing.ok}
          yes={released ? "Release" : "Approve"}
          title={doing.decide.reference + " · " + doing.decide.title}
          save={({ ok, note: comment }, send) => send(`${api}/${doing.decide.id}/decide`, { action: ok ? "approve" : "return", comment })}
        />
      )}
    </div>
  );
}
// Rows that a person adds and takes off: contacts, hazards, steps.
export function MoreRows({ rows, change, empty, add, legend, children, t, least = 0 }) {
  const set = (i, more) => change(rows.map((r, n) => (n === i ? { ...r, ...more } : r)));
  return (
    <fieldset className="riskRows">
      <legend>{t(legend)}</legend>
      {rows.map((r, i) => (
        <div key={r.key} className="riskRowEdit" data-edit={i}>
          {children(r, (more) => set(i, more), i)}
          {rows.length > least && (
            <button type="button" aria-label={`${t("Remove")} ${i + 1}`} onClick={() => change(rows.filter((_, n) => n !== i))}>
              {t("Remove")}
            </button>
          )}
        </div>
      ))}
      <button type="button" className="riskAdd" onClick={() => change([...rows, { key: crypto.randomUUID(), ...empty }])}>
        {t(add)}
      </button>
    </fieldset>
  );
}
export const keyed = (list) => (list ?? []).map((x) => ({ key: crypto.randomUUID(), ...x }));
export const PermitPicks = ({ picked, change, t }) => (
  <fieldset className="contractPick">
    <legend>{t("Permits that this work needs")}</legend>
    {Object.entries(permitCodes).map(([code, name]) => (
      <label key={code} className="qaCheck">
        <input
          type="checkbox"
          checked={picked.includes(code)}
          onChange={(e) => change(e.target.checked ? [...picked, code] : picked.filter((x) => x !== code))}
        />
        {code} · {t(name)}
      </label>
    ))}
  </fieldset>
);
