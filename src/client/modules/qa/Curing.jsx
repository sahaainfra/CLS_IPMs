// The curing log: the elements that are kept wet with their days, and the entry of today
// with its photo. Without signal the entry waits on this phone with its time.
import { useEffect, useState } from "react";
import { Camera, Droplets, ListChecks } from "lucide-react";
import { cementKinds, curingMethods, curingPath } from "../../../shared/qaAdditions";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, PhotoPick, SiteQueue, useEntry } from "../site/deskParts";
import { moment, shortDay } from "./rfiParts";
import { EntryForm } from "./testParts";
import { qaText } from "./words";
import "./additions.css";
const lists = { all: "All", running: "Running", missed: "Missed", done: "Done" };
// Missed comes first: it never goes away again.
export const CuringWord = ({ x, t }) => (
  <span className="siteState" data-curing={x.state} data-tone={x.missed ? "bad" : x.over ? "good" : undefined}>
    {x.missed ? `${t("Missed")} ${x.missed}` : t(x.over ? "Done" : "Running")}
  </span>
);
const dayWords = (x, t) => `${t("Day")} ${x.now} / ${x.of}`;
const Days = ({ x, t }) => (
  <span className="curingDays" role="img" aria-label={x.days.map((d) => `${d.no}: ${t(d.word)}`).join(", ")}>
    {x.days.map((d) => (
      <i key={d.no} data-day={d.state} />
    ))}
  </span>
);
const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
export default function Curing({ actor, go, route, scope }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    project = scope || "all",
    [version, bump] = useState(0),
    [list, pick] = useState("all"),
    refresh = () => bump((n) => n + 1),
    all = useServerData(!route.id, "qa/curing", "", { projectId: project, list }, String(version), true),
    one = useServerData(!!route.id, "qa/curing/" + route.id, "", undefined, String(version), true);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id]);
  return (
    <div className="sitePage curingPage">
      <PageHeader
        title={route.id ? (one.data?.title ?? t("Curing")) : t("Curing")}
        parent={t(route.id ? "Curing" : "Quality")}
        glyph={<Droplets />}
        t={t}
        back={() => (route.id ? go(curingPath, "All", "", project) : go("/home", "All", "", scope))}
      />
      <SiteQueue actor={actor} project={scope} />
      {route.id ? (
        one.data ? (
          <Element key={one.data.id} x={one.data} {...{ actor, phone, refresh, t }} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : (
        <div className="siteScroll siteList">
          <DeskTabs label={t("Filters")}>
            {Object.entries(lists).map(([k, label]) => (
              <button key={k} type="button" data-list={k} aria-pressed={list === k} onClick={() => pick(k)}>
                {t(label)} {all.data?.counts[k] ?? ""}
              </button>
            ))}
          </DeskTabs>
          {all.data ? <List data={all.data} open={(x) => go(curingPath, "All", x.id, x.projectId)} t={t} /> : <Wait error={all.error} t={t} />}
        </div>
      )}
    </div>
  );
}
const List = ({ data, open, t }) => (
  <section className="siteCard">
    <DeskSection title={t("Elements curing")} icon={Droplets} count={data.rows.length}>
      {data.rows.length ? (
        <ul className="siteRows">
          {data.rows.map((x) => (
            <li key={x.id}>
              <button type="button" className="workRow sitePick deskRow" data-card={x.reference} onClick={() => open(x)}>
                <span>
                  <small>{[x.projectId, x.reference, x.cementWord ? t(x.cementWord) : t("Cement not known")].join(" · ")}</small>
                  <b>
                    {x.title} · {dayWords(x, t)}
                  </b>
                  <Days x={x} t={t} />
                  <small>{[x.lastMethod && t(x.lastMethod), `${t("until")} ${shortDay(x.until)}`, x.today === "TODAY" && t("No photo of today yet")].filter(Boolean).join(" · ")}</small>
                  {x.missed > 0 && (
                    <small className="siteGap">
                      {t("Missed")}: {x.missedDays.map(shortDay).join(", ")}
                    </small>
                  )}
                </span>
                <CuringWord x={x} t={t} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="siteNote" role="status">
          {t("No element is curing here")}
        </p>
      )}
      {data.next.map((n) => (
        <p key={n.reference} className="siteNote">
          {[n.projectId, n.reference, n.title].join(" · ")}: {t("The curing days begin when the pour is over")}
        </p>
      ))}
    </DeskSection>
  </section>
);
function Element({ x, actor, phone, refresh, t }) {
  const [doing, act] = useState(""),
    buttons = [
      x.can.record && (
        <button key="day" type="button" className="primary" data-act="day" onClick={() => act("day")}>
          <Camera size={16} aria-hidden="true" />
          {t("Photo of today")}
        </button>
      ),
      x.can.cement && (
        <button key="cement" type="button" data-act="cement" onClick={() => act("cement")}>
          {t("Cement of this concrete")}
        </button>
      ),
    ].filter(Boolean),
    done = () => {
      act("");
      refresh();
    };
  return (
    <>
      <div className="siteScroll siteList" data-curing={x.reference}>
        <section className="siteCard">
          <div className="siteHead">
            <h3>
              {dayWords(x, t)}
              <small>{[x.projectId, x.reference, x.location, x.grade].join(" · ")}</small>
            </h3>
            <CuringWord x={x} t={t} />
          </div>
          <Facts
            rows={[
              [t("Cement"), x.cementWord ? t(x.cementWord) : t("Not known, the longer time counts")],
              [t("Curing"), `${fullDate(x.first)} – ${fullDate(x.until)}`],
              [t("Days entered"), `${x.recorded} / ${x.of}`],
            ]}
          />
          {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
        </section>
        <section className="siteCard">
          <DeskSection title={t("Days")} icon={ListChecks} count={x.of}>
            <ul className="siteLevels">
              {x.days.map((d) => (
                <li key={d.day} data-day={d.day}>
                  <span>
                    <b>
                      {d.no} · {shortDay(d.day)}
                    </b>
                    {(d.methodWord || d.by) && <small>{[d.methodWord && t(d.methodWord), d.by, d.at && moment(d.at), d.offline && t("Without signal")].filter(Boolean).join(" · ")}</small>}
                    {d.note && <small>{d.note}</small>}
                    {d.state === "MISSED" && <small className="siteGap">{[t("No photo on this day"), d.toldTo && `${t("Told")}: ${d.toldTo}`].filter(Boolean).join(" · ")}</small>}
                    {d.photos.length > 0 && (
                      <span className="sitePhotos">
                        {d.photos.map((p) => (
                          <a key={p.id} className="qaPhoto" href={p.url} target="_blank" rel="noreferrer">
                            <img src={p.preview} alt={`${t("Photo of the curing")}, ${shortDay(d.day)}`} />
                          </a>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="siteState" data-tone={{ RECORDED: "good", MISSED: "bad" }[d.state]}>
                    {t(d.word)}
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {doing === "day" && <DayForm {...{ x, actor, done, t }} close={() => act("")} />}
      {doing === "cement" && (
        <EntryForm
          title={t("Cement of this concrete")}
          close={() => act("")}
          done={done}
          t={t}
          save={(v, send) => send(`qa/curing/${x.id}/cement`, { version: x.version, cement: v.cement })}
        >
          <label>
            {t("Cement of this concrete")}
            <select name="cement" required defaultValue={x.cement ?? ""}>
              <option value="">{t("Choose")}</option>
              {Object.entries(cementKinds).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
        </EntryForm>
      )}
    </>
  );
}
function DayForm({ x, actor, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [photos, add] = useState([]),
    [gap, warn] = useState("");
  return (
    <Overlay title={t("Photo of the curing")} close={close} t={t}>
      <form
        className="siteForm qaForm"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.currentTarget));
          if (!photos.length) return warn("Add a photo of the curing");
          warn("");
          save(
            {
              path: `qa/curing/${x.id}/days`,
              method: "POST",
              body: { method: v.method, note: v.note || null },
              record: `curing/${x.id}/${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}`,
              name: `${t("Photo of the curing")} · ${x.title}`,
              projectId: x.projectId,
              photos,
            },
            done,
          );
        }}
      >
        <p>
          <b>{x.title}</b> · {dayWords(x, t)}
        </p>
        <label>
          {t("How it is cured")}
          <select name="method" required defaultValue={x.days.findLast((d) => d.method)?.method ?? ""}>
            <option value="">{t("Choose")}</option>
            {Object.entries(curingMethods).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <PhotoPick {...{ actor, photos, t }} projectId={x.projectId} change={add} />
        <label>
          {t("Remark, if any")}
          <input name="note" maxLength={500} />
        </label>
        {gap ? <p role="alert">{t(gap)}</p> : error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
