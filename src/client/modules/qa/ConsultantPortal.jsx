// The page of the client's consultant: the requests of the own project that ask for a
// witness, one request with the work, the drawings, our checklist, the photos and our
// decision, and the signature. This person has no other page of the ERP.
import { useEffect, useState } from "react";
import {
  Check,
  ClipboardCheck,
  FileText,
  HardHat,
  Image,
  LogOut,
  Signature,
  X,
} from "lucide-react";
import { pointTypes, rejectReasons, requestStates } from "../../../shared/qa";
import { fullDate } from "../../../shared/longDate";
import { api } from "../../platform/api/client";
import { position } from "../../platform/device/camera";
import { LanguagePicker } from "../../platform/LanguagePicker";
import { ProductName } from "../../platform/ProductName";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ClientTests } from "./ClientTests";
import { kilometres } from "./lookParts";
import { Checklist, Facts, moment, Photos, purposeNames, purposeWords, StateWord, useLargePhoto } from "./rfiParts";
import { qaText } from "./words";
import "./portal.css";
const path = "/portal/qa/rfis",
  root = path.slice(1);
const asked = () => /^#\/portal\/qa\/rfis\?id=([\w-]+)$/.exec(location.hash)?.[1] ?? "";
// A concession has its own address, so that a link to a request stays as it was.
const askedConcession = () =>
  /^#\/portal\/qa\/rfis\?concession=([\w-]+)$/.exec(location.hash)?.[1] ?? "";
const tone = (r) =>
  ({ SIGNED: "APPROVED", WITNESSED: "REJECTED" })[r.consultantState] ?? r.state;
function Rows({ rows, heading, icon, open, empty, t }) {
  return (
    <section className="siteCard" data-list={heading}>
      <DeskSection title={t(heading)} icon={icon} count={rows.length}>
        {rows.length ? (
          <ul className="siteRows">
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" className="workRow sitePick deskRow" data-rfi={r.reference} onClick={() => open(r.id)}>
                  <span>
                    <small>{[r.reference, r.location].join(" · ")}</small>
                    <b>{r.title}</b>
                    <small>
                      {[r.purpose && t(purposeNames[r.purpose]), t(pointTypes[r.pointType])].filter(Boolean).join(" · ")}
                    </small>
                    <small>
                      {r.consultantAt
                        ? [t(r.consultantWord), moment(r.consultantAt), r.consultantBy].filter(Boolean).join(" · ")
                        : t("Asked for") + " " + moment(r.requestedFor)}
                    </small>
                  </span>
                  {/* The heading of the list says what waits for the signature. */}
                  {!r.toSign && <StateWord state={tone(r)} word={r.stateWord} t={t} />}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="siteNote" role="status">
            {t(empty)}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
// Work of a structural element that stays as it is: the client signs for it.
function Concessions({ rows, open, t }) {
  return (
    <section className="siteCard" data-list="Concessions">
      <DeskSection title={t("Work that may stay as it is")} icon={Signature} count={rows.filter((r) => r.toSign).length}>
        <ul className="siteRows">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" className="workRow sitePick deskRow" data-concession={r.reference} onClick={() => open(r.id)}>
                <span>
                  <small>{[r.reference, r.location].join(" · ")}</small>
                  <b>{r.title}</b>
                  {r.signedAt && <small>{[moment(r.signedAt), r.signedBy].filter(Boolean).join(" · ")}</small>}
                </span>
                <StateWord state={r.toSign ? "" : "APPROVED"} word={r.toSign ? "Waiting for your signature" : "Signed"} t={t} />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function Concession({ id, phone, t }) {
  const [signed, show] = useState(null),
    [busy, lock] = useState(false),
    [failed, fail] = useState(""),
    { data, error } = useServerData(true, "portal/qa/concessions/" + id, "", undefined, "", true),
    { look, large } = useLargePhoto(t),
    d = signed ?? data;
  if (!d) return error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
  async function sign() {
    lock(true);
    fail("");
    try {
      show(await api("portal/qa/concessions/" + id + "/sign", { method: "POST", body: { version: d.version } }));
    } catch (x) {
      fail(x.message);
    }
    lock(false);
  }
  const photos = Object.fromEntries(Object.entries(d.photos).map(([key, x]) => [key, { ...x, by: t("Photo") }])),
    button = d.toSign && (
      <button type="button" className="primary" data-sign disabled={busy} onClick={sign}>
        {!phone && <Signature size={16} aria-hidden="true" />}
        {t("Sign")}
      </button>
    );
  return (
    <>
      <div className="siteScroll siteList" data-conceded={d.reference}>
        <section className="siteCard">
          <DeskSection title={t("Work")} icon={HardHat} summary={fullDate(d.foundOn)}>
            <div className="siteHead">
              <h3>{d.title}</h3>
              <StateWord state={d.toSign ? "" : "APPROVED"} word={d.toSign ? "Waiting for your signature" : "Signed"} t={t} />
            </div>
            <Facts
              rows={[
                [t("Project"), d.project],
                [t("Place"), d.location],
                [t("Reason of the concession"), d.reason],
                [t("Name"), d.toSign ? d.me.name : d.signedBy],
                [t("Time"), d.signedAt && moment(d.signedAt) + " IST"],
              ]}
            />
            {d.toSign && <p className="siteNote">{t("With your signature the work stays as it is, for the reason above")}</p>}
            {failed && <p role="alert">{t(failed)}</p>}
            {!phone && button && <div className="siteButtons portalSign">{button}</div>}
          </DeskSection>
        </section>
        <section className="siteCard">
          <DeskSection title={t("Photos")} icon={Image} count={d.photoIds.length}>
            <Photos ids={d.photoIds} photos={photos} look={look} t={t} />
            {!d.photoIds.length && <p className="siteNote">{t("No photo")}</p>}
          </DeskSection>
        </section>
      </div>
      {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
      {large}
    </>
  );
}
function List({ open, openConcession, t }) {
  const [page, turn] = useState(1),
    { data, error } = useServerData(true, root, "", { page }, "", true);
  if (!data)
    return error?.status === 404 ? (
      <p className="siteCard siteNote" role="status">
        {t("No request asks for your signature on this project")}
      </p>
    ) : error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading")}</p>
    );
  const waiting = data.waiting.filter((r) => r.toSign),
    invited = data.waiting.filter((r) => !r.toSign);
  return (
    <>
      <Rows heading="Waiting for your signature" icon={Signature} rows={waiting} empty="Nothing waits for your signature" {...{ open, t }} />
      {data.concessions.length > 0 && (
        <Concessions rows={data.concessions} open={openConcession} t={t} />
      )}
      {invited.length > 0 && (
        <Rows heading="You are invited" icon={HardHat} rows={invited} empty="" {...{ open, t }} />
      )}
      <Rows heading="Signed and decided" icon={Check} rows={data.done} empty="Nothing signed yet" {...{ open, t }} />
      {data.total > data.size && (
        <div className="siteActs">
          <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
            {t("Previous")}
          </button>
          <button type="button" disabled={page * data.size >= data.total} onClick={() => turn(page + 1)}>
            {t("Next")}
          </button>
        </div>
      )}
    </>
  );
}
// The sheet as the site uses it now, to look at only.
function Sheet({ sheet, close, t }) {
  const [shown, show] = useState(null),
    [failed, fail] = useState("");
  useEffect(() => {
    let url = "",
      active = true;
    fetch(sheet.fileUrl, { credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) throw Error("This drawing cannot be opened now");
        const file = await r.blob();
        if (!active) return;
        url = URL.createObjectURL(file);
        show({ url, picture: file.type.startsWith("image/") });
      })
      .catch(() => active && fail("This drawing cannot be opened now"));
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [sheet]);
  return (
    <Overlay title={sheet.drawingNo + " Rev " + sheet.revision} close={close} t={t}>
      <p className="siteNote">
        {t("View only")} · {sheet.title}
      </p>
      {failed && <p role="alert">{t(failed)}</p>}
      {!shown && !failed && <p role="status">{t("Loading")}</p>}
      {shown?.picture && <img className="siteLarge" src={shown.url} alt={sheet.title} />}
      {shown && !shown.picture && (
        <iframe className="portalSheet" title={sheet.drawingNo} src={shown.url + "#toolbar=0&navpanes=0&view=Fit"} />
      )}
    </Overlay>
  );
}
function Sign({ d, result, close, done, t }) {
  const no = result === "NOT_SATISFIED",
    [f, set] = useState({ designation: d.me.designation, organisation: d.me.organisation, note: "" }),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    put = (k) => (e) => set({ ...f, [k]: e.target.value });
  async function send(e) {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      const at = /** @type {any} */ (await position({ fresh: true }));
      done(
        await api(root + "/" + d.id + "/sign", {
          method: "POST",
          body: {
            version: d.version,
            result,
            ...f,
            ...(at.lat !== undefined && { place: { lat: at.lat / 1e6, lng: at.lng / 1e6 } }),
          },
        }),
      );
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={t(no ? "Not satisfied" : "Witness and sign")} close={close} t={t}>
      <form className="siteForm" onSubmit={send}>
        <p className="siteNote">
          {d.reference} · {d.title} · {d.location}
        </p>
        <Facts rows={[[t("Name"), d.me.name]]} />
        <label>
          {t("Designation")}
          <input required maxLength={100} value={f.designation} onChange={put("designation")} />
        </label>
        <label>
          {t("Organisation")}
          <input required maxLength={150} value={f.organisation} onChange={put("organisation")} />
        </label>
        <label>
          {t(no ? "What is not right" : "Remark")}
          <textarea rows={3} required={no} minLength={no ? 10 : undefined} maxLength={500} value={f.note} onChange={put("note")} />
        </label>
        <p className="siteNote">
          {t(
            no
              ? "The request goes back to the site as rejected with this remark"
              : "Your name, the time and your place go on the request with your signature",
          )}
        </p>
        {error && <p role="alert">{t(error)}</p>}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(no ? "Send back" : "Sign")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
function One({ d, phone, show, t }) {
  const { look, large } = useLargePhoto(t),
    [sheet, open] = useState(null),
    [result, choose] = useState(""),
    photos = Object.fromEntries(Object.entries(d.photos).map(([id, x]) => [id, { ...x, by: t("Photo") }])),
    buttons = d.toSign
      ? [
          <button key="no" type="button" data-witness="NOT_SATISFIED" onClick={() => choose("NOT_SATISFIED")}>
            {!phone && <X size={16} aria-hidden="true" />}
            {t("Not satisfied")}
          </button>,
          <button key="yes" type="button" className="primary" data-witness="SIGNED" onClick={() => choose("SIGNED")}>
            {!phone && <Signature size={16} aria-hidden="true" />}
            {t("Witness and sign")}
          </button>,
        ]
      : [];
  return (
    <>
      <div className="siteScroll rfiGrid" data-request={d.reference}>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection title={t("Work")} icon={HardHat} summary={fullDate(d.issuedOn)}>
              <div className="siteHead">
                <h3>
                  {d.title}
                  <small>{purposeWords(d, t)}</small>
                </h3>
                <StateWord state={d.toSign ? "" : tone(d)} word={d.stateWord} t={t} />
              </div>
              <Facts
                rows={[
                  [t("Project"), d.project],
                  [t("Place"), d.location],
                  [t("Asked for"), moment(d.requestedFor) + " IST"],
                  [t("Attempt"), d.attempt > 1 ? d.attempt : null],
                  [t("Elements"), d.elements.map((e) => e.element).join(", ")],
                  [t("Remark"), d.description],
                ]}
              />
              {!phone && buttons.length > 0 && <div className="siteButtons portalSign">{buttons}</div>}
              {!d.toSign && d.consultantState === "INVITED" && (
                <p className="siteNote" role="note">
                  {t("You can sign when our Quality Engineer has decided")}
                </p>
              )}
            </DeskSection>
          </section>
          {d.signature && (
            <section className="siteCard" data-signature={d.consultantState}>
              <DeskSection title={t(d.consultantWord)} icon={Signature}>
                <Facts
                  rows={[
                    [t("Name"), d.signature.name],
                    [t("Designation"), d.signature.designation],
                    [t("Organisation"), d.signature.organisation],
                    [t("Time"), moment(d.signature.at) + " IST"],
                    [t("Distance from the site"), d.signature.distanceM === null ? null : kilometres(d.signature.distanceM)],
                    [t("Remark"), d.signature.note],
                  ]}
                />
              </DeskSection>
            </section>
          )}
          <section className="siteCard">
            <DeskSection title={t("Drawings")} icon={FileText} count={d.drawings.length}>
              {d.drawings.length ? (
                <ul className="siteRows">
                  {d.drawings.map((x) => (
                    <li key={x.revisionId}>
                      <button type="button" className="workRow sitePick deskRow" data-drawing={x.drawingNo} disabled={!x.fileUrl} onClick={() => open(x)}>
                        <span>
                          <b>{x.drawingNo + " Rev " + x.revision}</b>
                          <small>{x.title}</small>
                        </span>
                        <StateWord word={x.fileUrl ? "View only" : "No file"} t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote">{t("No drawing")}</p>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Photos")} icon={Image} count={d.photoIds.length}>
              <Photos ids={d.photoIds} photos={photos} look={look} t={t} />
              {!d.photoIds.length && <p className="siteNote">{t("No photo")}</p>}
            </DeskSection>
          </section>
        </div>
        <div className="siteList">
          {d.decisions.map((x) => (
            <section className="siteCard" key={x.id} data-decision={x.no}>
              <DeskSection title={t("Our decision")} icon={ClipboardCheck} summary={x.elements.join(", ")}>
                <div className="siteHead">
                  <h3>
                    {x.by}
                    <small>{t(x.role === "PM" ? "Project Manager" : "Quality Engineer")}</small>
                  </h3>
                  <StateWord state={x.result} word={requestStates[x.result]} t={t} />
                </div>
                <Facts
                  rows={[
                    [t("Decided"), moment(x.decidedAt) + " IST"],
                    [t("Reason"), x.reasonCode && t(rejectReasons[x.reasonCode])],
                    [t("Remark of the inspection"), x.remark],
                  ]}
                />
                <Photos ids={x.photoIds} photos={photos} look={look} t={t} />
              </DeskSection>
              <Checklist lines={x.lines} photos={photos} look={look} t={t} bare />
            </section>
          ))}
          {!d.decisions.length && <Checklist lines={d.checklist} t={t} />}
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {large}
      {sheet && <Sheet sheet={sheet} close={() => open(null)} t={t} />}
      {result && (
        <Sign
          {...{ d, result, t }}
          close={() => choose("")}
          done={(answer) => {
            choose("");
            show(answer);
          }}
        />
      )}
    </>
  );
}
export default function ConsultantPortal({ actor, signOut }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    [id, pick] = useState(asked),
    [conceded, concede] = useState(askedConcession),
    [signed, show] = useState(null),
    { data, error } = useServerData(!!id, root + "/" + id, "", undefined, String(signed?.version ?? 0), true),
    d = signed?.id === id && signed.version > (data?.version ?? 0) ? signed : data,
    go = (next, name = "id") => {
      history.pushState(null, "", "#" + path + (next ? "?" + name + "=" + next : ""));
      pick(asked());
      concede(askedConcession());
      scrollTo(0, 0);
    },
    open = (next) => go(next),
    openConcession = (next) => go(next, "concession");
  useEffect(() => {
    if (!location.hash.startsWith("#" + path)) history.replaceState(null, "", "#" + path);
    const back = () => {
      pick(asked());
      concede(askedConcession());
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  return (
    <div className="frame portalFrame">
      <main className="content portalOutside">
        <header className="portalTop">
          <ProductName />
          <span>{actor.name}</span>
          <button type="button" className="siteView" onClick={signOut}>
            <LogOut size={15} aria-hidden="true" />
            {t("Sign out")}
          </button>
        </header>
        <div className="sitePage portalPage">
          <PageHeader
            title={id ? (d?.reference ?? t("RFI")) : conceded ? t("Concession") : t("Inspections to witness")}
            parent={t("Quality")}
            glyph={<Signature />}
            t={t}
            back={id || conceded ? () => open("") : null}
          />
          {conceded ? (
            <Concession key={conceded} id={conceded} {...{ phone, t }} />
          ) : !id ? (
            <>
              <List {...{ open, openConcession, t }} />
              <ClientTests t={t} />
            </>
          ) : d ? (
            <One key={d.id + d.version} {...{ d, phone, show, t }} />
          ) : error ? (
            <ApiState error={error} t={t} />
          ) : (
            <p role="status">{t("Loading")}</p>
          )}
        </div>
        <LanguagePicker />
      </main>
    </div>
  );
}
