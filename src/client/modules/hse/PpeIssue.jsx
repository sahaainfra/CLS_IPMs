// PPE to a crew, on the phone: the crew or the cards, the kit of each trade with what
// Stores has, one press that makes the slip, and the word of each worker with the
// card or a signature. Without signal the entry waits on the phone.
import { useEffect, useState } from "react";
import { Check, HardHat, PackageCheck, Users } from "lucide-react";
import { ackWays, ppeIssuePath, ppeRegisterPath, ppeTerms } from "../../../shared/hsePpe";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Pad } from "../core/MySignature";
import { Facts, rupees, SiteQueue, useEntry } from "../site/deskParts";
import { cardCode } from "./gateList";
import { CardField, hour, indiaDay, pictureFile, useSite, useTop, Wait } from "./workerParts";
import "./hsePpe.css";
import { hseText } from "./words";
const own = "OWN",
  shownAtOnce = 40;
const nameLine = (w) => [w.code, w.name].filter(Boolean).join(" · ");
export default function PpeIssue({ actor, go, route, scope, hasPath }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t),
    { project } = site,
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(!!project && !route.id, "hse/ppe-issues/start", "", { projectId: project }, String(version), true),
    one = useServerData(!!route.id, "hse/ppe-issues/" + route.id, "", undefined, String(version), true),
    [told, tell] = useState("");
  useTop(route.id);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  const register = hasPath(ppeRegisterPath) && !phone && (
    <button type="button" className="siteView" onClick={() => go(ppeRegisterPath, "All", "", scope)}>
      {t("PPE register")}
    </button>
  );
  return (
    <div className="sitePage hsePpe">
      <PageHeader
        title={route.id ? (one.data?.reference ?? t("Issue PPE")) : t("Issue PPE")}
        parent={t(route.id ? "Issue PPE" : "Safety")}
        glyph={<PackageCheck />}
        t={t}
        back={() => (route.id ? go(ppeIssuePath, "All", "", scope) : go("/home", "All", "", scope))}
        project={route.id ? null : site.select}
        primary={register || null}
      />
      {route.id ? (
        one.data ? (
          <Slip {...{ actor, refresh, t }} d={one.data} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <>
          <SiteQueue actor={actor} project={project || "all"} />
          {told && (
            <p className="siteCard siteNote" role="status">
              {t(told)}
            </p>
          )}
          {!data ? (
            <Wait error={error ?? site.error} t={t} />
          ) : (
            <Issue
              key={project}
              {...{ actor, data, phone, project, t }}
              done={({ queued, result }) => {
                refresh();
                tell(queued ? "Kept on this phone. The slip is made when there is signal." : "");
                if (result) go(ppeIssuePath, "All", result.id, project);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
// ---------- the crew and its equipment ----------
function Issue({ actor, data, phone, project, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [crew, choose] = useState(data.firms[0]?.id ?? own),
    [order, take] = useState(""),
    [work, place] = useState(""),
    [store, from] = useState(data.stores[0]?.id ?? ""),
    [picked, pick] = useState({}),
    [open, show] = useState(null),
    [unknown, miss] = useState(""),
    [most, more] = useState(shownAtOnce),
    [warning, warn] = useState(""),
    orders = data.orders.filter((o) => o.subcontractorId === crew),
    chosen = orders.find((o) => o.id === order) ?? (orders.length === 1 ? orders[0] : null),
    here = data.workers.filter((w) => (w.subcontractorId ?? own) === crew),
    codes = Object.keys(picked),
    pieces = codes.reduce((n, c) => n + picked[c].items.length, 0);
  function change(next) {
    choose(next);
    pick({});
    take("");
    more(shownAtOnce);
  }
  function card(text) {
    const code = cardCode(text),
      w = data.workers.find((x) => x.code === code);
    miss(w ? "" : code);
    if (!w) return;
    // The first card says which crew it is.
    if ((w.subcontractorId ?? own) !== crew) {
      if (codes.length) return miss(code + " · " + t("One slip is for the workers of one firm"));
      change(w.subcontractorId ?? own);
    }
    show({ w, ack: "CARD" });
  }
  function submit() {
    const missing =
      crew !== own && !chosen
        ? "Choose the work order"
        : crew === own && !work
          ? "Choose the work"
          : "";
    warn(missing);
    if (missing) return;
    const signed = codes.filter((c) => picked[c].signature),
      at = new Date().toISOString();
    save(
      {
        path: "hse/ppe-issues",
        method: "POST",
        record: "ppe/" + project + "/" + at,
        name: `${t("Issue PPE")} · ${codes.length === 1 ? codes[0] : codes.length + " " + t("Workers")}`,
        projectId: project,
        photos: signed.map((c) => ({ file: pictureFile(picked[c].signature), facts: { projectId: project, purpose: "OTHER" } })),
        body: {
          projectId: project,
          storeId: store,
          workOrderId: chosen?.id ?? null,
          wbsCode: work || null,
          workers: codes.map((code) => ({
            code,
            items: picked[code].items,
            ...(picked[code].signature
              ? { ack: "SIGN", signature: signed.indexOf(code) }
              : picked[code].ack && { ack: picked[code].ack }),
          })),
        },
      },
      (answer) => {
        if (!answer.conflict) pick({});
        done(answer);
      },
    );
  }
  const issue = (
    <button type="button" className="primary" disabled={busy || !pieces} onClick={submit}>
      <PackageCheck size={18} aria-hidden="true" />
      {t("Issue")}
      {pieces > 0 && ` · ${pieces}`}
    </button>
  );
  if (!data.items.length)
    return (
      <p className="siteCard siteNote" role="status">
        {t("The Safety Manager first enters which items of Stores are PPE, in the PPE register.")}
      </p>
    );
  return (
    <>
      <div className="siteScroll hseStack">
        <section className="siteCard">
          <CardField receive={card} press="Add" people={here.map((worker) => ({ worker }))} t={t} />
          {unknown && (
            <p role="alert">
              {t("This card is not known at this site")}: {unknown}
            </p>
          )}
          <div className="siteForm ppeChoice">
            <div className="sitePair">
              <label>
                {t("Crew")}
                <select value={crew} onChange={(e) => change(e.target.value)}>
                  {data.firms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                  <option value={own}>{t("Our own workers")}</option>
                </select>
              </label>
              <label>
                {t("Store")}
                <select value={store} onChange={(e) => from(e.target.value)}>
                  {data.stores.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {orders.length > 1 && (
              <label>
                {t("Work order")}
                <select value={order} onChange={(e) => take(e.target.value)}>
                  <option value="">{t("Choose")}</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.reference}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {crew === own && (
              <label>
                {t("Work")}
                <select value={work} onChange={(e) => place(e.target.value)}>
                  <option value="">{t("Choose")}</option>
                  {data.works.map((x) => (
                    <option key={x.code} value={x.code}>
                      {x.code} · {x.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {chosen && (
              <p data-term={chosen.term ?? ""}>
                {chosen.reference} ·{" "}
                {t(chosen.term ? ppeTerms[chosen.term] : "The work order says nothing about PPE. Only what is lost or damaged is recovered.")}
              </p>
            )}
            {warning && <p role="alert">{t(warning)}</p>}
            {error}
          </div>
        </section>
        <section className="siteCard" data-crew={here.length}>
          <DeskSection title={t("Crew")} icon={Users} count={here.length}>
            {!here.length && <p className="siteNote">{t("No worker here")}</p>}
            <ul className="siteRows">
              {here.slice(0, most).map((w) => (
                <li key={w.id}>
                  <button type="button" className="workRow sitePick deskRow" data-worker={w.code} data-picked={!!picked[w.code]} onClick={() => show({ w })}>
                    <span>
                      <b>{nameLine(w)}</b>
                      <small>{[t(w.trade), kitLine(w, t)].filter(Boolean).join(" · ")}</small>
                    </span>
                    <CrewState w={w} pick={picked[w.code]} t={t} />
                  </button>
                </li>
              ))}
            </ul>
            {here.length > most && (
              <div className="siteButtons">
                <button type="button" onClick={() => more(most + shownAtOnce)}>
                  {t("Show more")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
        {!phone && <div className="siteActs ppeActs">{issue}</div>}
      </div>
      {phone && <PhoneActionBar t={t}>{issue}</PhoneActionBar>}
      {open && (
        <WorkerForm
          key={open.w.code}
          {...{ data, store, t }}
          w={open.w}
          from={picked[open.w.code] ?? { items: null, ack: open.ack ?? "" }}
          close={() => show(null)}
          remove={() => {
            pick(Object.fromEntries(Object.entries(picked).filter(([code]) => code !== open.w.code)));
            show(null);
          }}
          done={(x) => {
            pick({ ...picked, [open.w.code]: x });
            show(null);
          }}
        />
      )}
    </>
  );
}
const kitLine = (w, t) => {
  const missing = w.kit.filter((x) => !x.has).map((x) => t(x.ppe));
  return w.complete === null ? t("No kit is entered for this trade") : missing.length ? t("Needs") + " " + missing.join(", ") : "";
};
// The tick stands where the whole kit is there.
const CrewState = ({ w, pick, t }) =>
  pick ? (
    <span className="siteState" data-tone="good">
      {t("Gets")} {pick.items.length}
    </span>
  ) : w.complete ? (
    <span className="ppeTick">
      <Check size={18} aria-hidden="true" />
      {t("Kit complete")}
    </span>
  ) : (
    <span className="siteState">
      {t("Missing")} {w.kit.filter((x) => !x.has).length}
    </span>
  );
// ---------- one worker ----------
function WorkerForm({ data, store, w, from, close, remove, done, t }) {
  const kinds = [...new Set(data.items.map((x) => x.ppe))].map((ppe) => [ppe, data.items.filter((x) => x.ppe === ppe)]),
    state = new Map(w.kit.map((x) => [x.ppe, x])),
    // The kit first, then everything else that Stores has.
    list = [
      ...w.kit.map((x) => [x.ppe, kinds.find(([ppe]) => ppe === x.ppe)?.[1] ?? []]),
      ...kinds.filter(([ppe]) => !state.has(ppe)),
    ],
    size = (options) => (options.find((x) => x.stock[store] >= 1000) ?? options[0])?.id ?? "",
    [items, set] = useState(() =>
      Object.fromEntries(
        list.map(([ppe, options]) => {
          const old = from.items?.find((x) => options.some((o) => o.id === x.ppeItemId));
          return [
            ppe,
            {
              on: from.items ? !!old : options.length > 0 && state.has(ppe) && !state.get(ppe).has,
              id: old?.ppeItemId ?? size(options),
              reason: old?.reason ?? "",
            },
          ];
        }),
      ),
    ),
    [ack, confirm] = useState(from.ack ?? ""),
    [signature, sign] = useState(from.signature ?? ""),
    [error, fail] = useState(""),
    patch = (ppe, x) => set((all) => ({ ...all, [ppe]: { ...all[ppe], ...x } })),
    early = (ppe) => state.get(ppe)?.has && !(state.get(ppe).dueOn && state.get(ppe).dueOn <= data.day);
  return (
    <Overlay title={nameLine(w)} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const chosen = Object.entries(items).filter(([, x]) => x.on);
          if (!chosen.length) return fail("Choose the equipment");
          done({
            items: chosen.map(([, x]) => ({ ppeItemId: x.id, ...(x.reason && { reason: x.reason }) })),
            ack: signature ? "SIGN" : ack,
            signature,
          });
        }}
      >
        <p>{[t(w.trade), w.complete ? t("Kit complete") : ""].filter(Boolean).join(" · ")}</p>
        <ul className="ppeKit">
          {list.map(([ppe, options]) => {
            const x = items[ppe],
              item = options.find((o) => o.id === x.id),
              has = state.get(ppe);
            return (
              <li key={ppe} data-ppe={ppe}>
                <label className="ppeLine">
                  <input type="checkbox" checked={x.on} disabled={!options.length} onChange={(e) => patch(ppe, { on: e.target.checked })} />
                  <span>
                    <b>{t(ppe)}</b>
                    <small>
                      {[
                        has?.has && t("Has one") + (has.dueOn ? ", " + t("replace on") + " " + fullDate(has.dueOn) : ""),
                        !options.length
                          ? t("Not entered for this site")
                          : `${t("In the store")} ${(item.stock[store] ?? 0) / 1000} ${t(item.unit)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                </label>
                {x.on && options.length > 1 && (
                  <label>
                    {t("Size")}
                    <select value={x.id} onChange={(e) => patch(ppe, { id: e.target.value })}>
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.size || o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {x.on && early(ppe) && (
                  <label>
                    {t("Why before its day")}
                    <input required maxLength={300} value={x.reason} onChange={(e) => patch(ppe, { reason: e.target.value })} />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        <Confirm {...{ w, ack, confirm, sign, t }} signed={!!signature} />
        {error && <p role="alert">{t(error)}</p>}
        <div className="siteActs">
          {from.items ? (
            <button type="button" onClick={remove}>
              {t("Remove")}
            </button>
          ) : (
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
          )}
          <button className="primary">{t("Take over")}</button>
        </div>
      </form>
    </Overlay>
  );
}
// The worker says yes: the own card is read, or a signature or thumb mark.
function Confirm({ w, ack, confirm, sign, signed, t }) {
  const [code, type] = useState(""),
    [wrong, fail] = useState(false),
    [signing, open] = useState(false),
    read = () => {
      const same = cardCode(code) === w.code;
      fail(!same);
      if (same) confirm("CARD");
    };
  return (
    <fieldset className="hseQuestion" data-ack={signed ? "SIGN" : ack}>
      <legend>{t("The worker confirms")}</legend>
      {signed || ack ? (
        <p>
          <Check size={16} aria-hidden="true" /> {t(ackWays[signed ? "SIGN" : ack])}
        </p>
      ) : (
        <>
          <div className="hseCard">
            <input
              aria-label={t("Card of the worker")}
              placeholder={t("Card of the worker")}
              autoCapitalize="characters"
              autoComplete="off"
              value={code}
              onChange={(e) => type(e.target.value)}
            />
            <button type="button" disabled={!code.trim()} onClick={read}>
              {t("Check")}
            </button>
          </div>
          {wrong && <p role="alert">{t("This is another card")}</p>}
        </>
      )}
      {signing ? (
        <div className="hseSign">
          <Pad t={t} change={sign} />
        </div>
      ) : (
        !ack && (
          <button type="button" onClick={() => open(true)}>
            {t("Signature or thumb mark")}
          </button>
        )
      )}
      {!ack && !signed && !signing && <p>{t("Without it the worker confirms later, on the slip.")}</p>}
    </fieldset>
  );
}
// ---------- the slip ----------
function Slip({ actor, d, refresh, t }) {
  const [who, ask] = useState(null);
  return (
    <div className="siteList hseTwo">
      <section className="siteCard" data-slip={d.reference}>
        <DeskSection title={t("Issue slip of Stores")} icon={PackageCheck}>
          <Facts
            rows={[
              [t("Slip"), d.reference],
              [t("Date"), fullDate(d.day)],
              [t("Store"), d.store],
              [t("Crew"), d.party ?? t("Our own workers")],
              [t("Work order"), d.workOrder],
              [t("PPE of the workers"), d.term && t(ppeTerms[d.term])],
              [t("Pieces"), d.count],
              [t("Amount"), d.amountPaise === null ? null : rupees(d.amountPaise)],
              [t("Budget"), d.notInBudget ? t("Not in the approved budget") : t("Safety budget")],
              [t("Status"), t(d.confirmed ? "Confirmed by every worker" : "Waiting for the workers")],
            ]}
          />
        </DeskSection>
      </section>
      <section className="siteCard" data-workers={d.workers.length}>
        <DeskSection title={t("Workers")} icon={HardHat} count={d.workers.length}>
          <ul className="siteRows">
            {d.workers.map((w) => (
              <li key={w.id} className="hseRow" data-worker={w.code}>
                <span>
                  <b>{nameLine(w)}</b>
                  <small>{w.items.map((x) => [t(x.ppe), x.size].filter(Boolean).join(" ")).join(", ")}</small>
                  {w.confirmedAt && (
                    <small>
                      {t(ackWays[w.how])} · {fullDate(indiaDay(w.confirmedAt))}, {hour(w.confirmedAt)}
                    </small>
                  )}
                </span>
                {w.confirmedAt ? (
                  <span className="siteState" data-tone="good">
                    {t("Confirmed")}
                  </span>
                ) : d.can.issue ? (
                  <button type="button" className="siteView" onClick={() => ask(w)}>
                    {t("Confirm")}
                  </button>
                ) : (
                  <span className="siteState">{t("Waiting")}</span>
                )}
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      {who && (
        <Later
          {...{ actor, d, t }}
          w={who}
          close={() => ask(null)}
          done={() => {
            ask(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
function Later({ actor, d, w, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [ack, confirm] = useState(""),
    [signature, sign] = useState("");
  return (
    <Overlay title={nameLine(w)} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            {
              path: `hse/ppe-issues/${d.id}/confirm`,
              method: "POST",
              record: ["ppe-confirm", d.id, w.code].join("/"),
              name: t("The worker confirms") + " · " + w.code,
              projectId: d.projectId,
              photos: signature ? [{ file: pictureFile(signature), facts: { projectId: d.projectId, purpose: "OTHER" } }] : [],
              body: { code: w.code, how: signature ? "SIGN" : ack },
            },
            done,
          );
        }}
      >
        <Confirm {...{ w, ack, confirm, sign, t }} signed={!!signature} />
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !(ack || signature)}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
