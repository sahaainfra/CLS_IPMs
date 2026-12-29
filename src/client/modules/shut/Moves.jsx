import { useState } from "react";
import {
  ArrowLeftRight,
  Camera,
  Check,
  FileText,
  History,
  ListChecks,
  Package,
  Plus,
  Truck,
} from "lucide-react";
import {
  homePath,
  moveKinds,
  movesPath,
  registerPath,
} from "../../../shared/shuttering";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { useServerData } from "../../platform/shell/useNavigation";
import { NewMove } from "./MoveForm";
import { Arrive, Depart } from "./Transfer";
import {
  Facts,
  Find,
  Line,
  List,
  Owner,
  Page,
  Pick,
  State,
  Tabs,
  Turn,
  paperTone,
  pieces,
  square,
  useReport,
} from "./parts";
import { shutText } from "./words";
export default function Moves(props) {
  const { route, actor } = props,
    t = shutText(actor.language),
    View = route.id ? Move : route.q.startsWith("new") ? NewMove : Register;
  return <View key={route.id + route.q} {...props} t={t} />;
}
const quantityOf = (r, t) =>
  [
    r.pieces ? pieces(r.pieces, "nos", t) : "",
    r.squareMilli ? square(r.squareMilli) : "",
  ]
    .filter(Boolean)
    .join(" · ");
function Register({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    [open, only] = useState(false),
    [kind, pick] = useState(""),
    // The page of a place or of a set opens its own movements.
    [placeId, stand] = useState(route.tab === "place" ? route.q : ""),
    setId = route.tab === "set" ? route.q : "",
    [q, find] = useState(""),
    [page, turn] = useState(1),
    query = {
      projectId: scope || "all",
      open: String(open),
      kind,
      placeId,
      setId,
      q,
    },
    { data, error } = useServerData(
      true,
      "shut/moves",
      "",
      { ...query, page: String(page) },
      "",
      true,
    ),
    report = useReport(
      "moves",
      { ...query, open: undefined },
      t,
      actor.language,
    ),
    first = (set) => (v) => {
      set(v);
      turn(1);
    },
    start = data?.canCreate && (
      <button
        type="button"
        className="primary"
        onClick={() => go(movesPath, "All", "", scope, { q: "new" })}
      >
        <Plus size={16} aria-hidden="true" />
        {t("New movement")}
      </button>
    );
  return (
    <Page
      title={t("Shuttering movements")}
      parent={t("Shuttering")}
      glyph={<ArrowLeftRight />}
      back={() => go(homePath, "All", "", scope)}
      primary={start || null}
      phoneAction
      more={report.actions}
      {...{ t, data, error }}
    >
      {data && (
        <>
          {report.sheet}
          <Tabs
            list={{ all: "All", open: "Waiting" }}
            at={open ? "open" : "all"}
            label="Show"
            t={t}
            pick={first((k) => only(k === "open"))}
          />
          <div className="shutBar">
            <Pick
              label={t("Kind")}
              value={kind}
              change={first(pick)}
              empty={t("All kinds")}
              options={Object.entries(moveKinds).map(([k, w]) => [k, t(w)])}
            />
            <Pick
              label={t("Place")}
              value={placeId}
              change={first(stand)}
              empty={t("All places")}
              options={data.places.map((p) => [p.id, p.name])}
            />
            <Find label={t("Search")} value={q} change={first(find)} />
          </div>
          <List
            t={t}
            empty="No movements here"
            heads={[
              ["Movement"],
              ["Date"],
              ["Kind"],
              ["Item"],
              ["From"],
              ["To"],
              ["Quantity", 1],
              ["Status"],
            ]}
            rows={data.rows.map((r) => {
              const state = (
                <State tone={paperTone(r.state)}>{t(r.label)}</State>
              );
              return {
                id: r.id,
                open: () => go(movesPath, "All", r.id, r.project),
                line: {
                  title: r.reference + " · " + t(r.kindLabel),
                  facts: [
                    r.what,
                    [fullDate(r.day), [r.from, r.to].filter(Boolean).join(" → ")]
                      .filter(Boolean)
                      .join(" · "),
                  ],
                  figure: quantityOf(r, t),
                  state,
                },
                cells: [
                  r.reference,
                  <span key="d" className="shutDay">{fullDate(r.day)}</span>,
                  t(r.kindLabel),
                  r.what,
                  r.from ?? "—",
                  r.to ?? "—",
                  quantityOf(r, t),
                  state,
                ],
              };
            })}
          />
          <Turn page={data.page} turn={turn} t={t} />
          {phone && start && <PhoneActionBar t={t}>{start}</PhoneActionBar>}
        </>
      )}
    </Page>
  );
}
function Move({ actor, route, go, scope, t }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [sheet, show] = useState(""),
    { data: d, error } = useServerData(
      true,
      "shut/moves/" + route.id,
      "",
      undefined,
      String(version),
      true,
    ),
    again = () => {
      show("");
      refresh((n) => n + 1);
    },
    action =
      d &&
      (d.canDispatch ? (
        <button type="button" className="primary" onClick={() => show("out")}>
          <Truck size={16} aria-hidden="true" />
          {t("Dispatch")}
        </button>
      ) : d.canReceive ? (
        <button type="button" className="primary" onClick={() => show("in")}>
          <Check size={16} aria-hidden="true" />
          {t("Receive")}
        </button>
      ) : null);
  return (
    <Page
      title={d?.reference ?? t("Movement")}
      parent={t("Shuttering movements")}
      glyph={<ArrowLeftRight />}
      back={() => go(movesPath, "All", "", scope)}
      primary={action || null}
      phoneAction
      data={d}
      {...{ t, error }}
    >
      {d && (
        <div className="shutRecord">
          <div>
            <section className="enggCard">
              <div className="shutBig">
                <span>
                  <small>{fullDate(d.day)}</small>
                  <strong>{t(d.kindLabel)}</strong>
                </span>
                <State tone={paperTone(d.state)}>{t(d.label)}</State>
              </div>
              {d.waitingWith.length > 0 && (
                <p className="enggNote shutEmpty">
                  {t("Waiting with")} {d.waitingWith.join(", ")}
                </p>
              )}
              <Facts
                t={t}
                rows={[
                  ["From", d.from ?? (d.toProject && d.project)],
                  ["To", d.to ?? d.toProject],
                  ["Formwork set", d.set],
                  ["Comes from", d.source && t(d.source)],
                  ["Store", d.store],
                  [
                    d.kind === "RECEIVE" || d.kind === "RETURN"
                      ? "Hirer"
                      : "Subcontractor",
                    d.partner,
                  ],
                  ["Who answers for it", d.responsible],
                  ["Reason", d.reason],
                  ["Challan number", d.challanNo],
                  ["Vehicle number", d.vehicleNo],
                  ["E-way bill number", d.ewayNo],
                  ["Value", d.amountPaise > 0 && cash(d.amountPaise)],
                  ["Dispatched", d.dispatchedOn && fullDate(d.dispatchedOn) + " · " + d.dispatchedBy],
                  ["Received", d.receivedOn && fullDate(d.receivedOn) + " · " + d.receivedBy],
                  ["Made by", d.madeBy],
                ].filter(([, v]) => v !== false)}
              />
              {d.noRate && (
                <p className="enggNote shutEmpty" role="status">
                  {t("An item has no cost or rate yet, so the value is not complete")}
                </p>
              )}
            </section>
            <section className="enggCard">
              <DeskSection title={t("Pieces")} icon={Package} count={d.lines.length}>
                <div className="shutLines">
                  {d.lines.map((l) => (
                    <Line
                      key={l.id}
                      title={l.item}
                      facts={[
                        <Owner key="o" of={l.ownership} t={t} />,
                        l.component,
                        l.stateLabel && !l.outcome && t(l.stateLabel),
                        l.valuePaise > 0 && cash(l.valuePaise),
                      ]}
                      figure={pieces(l.milli, l.unitLabel, t)}
                      small={l.squareMilli ? square(l.squareMilli) : ""}
                      state={
                        l.outcome && (
                          <State
                            tone={l.outcome === "Good" ? "good" : "bad"}
                          >
                            {t(l.outcome)}
                          </State>
                        )
                      }
                      open={() =>
                        go(registerPath, "All", l.itemId, scope, {
                          tab: "items",
                        })
                      }
                    />
                  ))}
                </div>
              </DeskSection>
            </section>
          </div>
          <div>
            {d.papers.length > 0 && (
              <section className="enggCard">
                <DeskSection title={t("Papers that belong to it")} icon={FileText}>
                  <div className="shutLines">
                    {d.papers.map((p) => (
                      <Line
                        key={p.id}
                        title={p.reference}
                        facts={[]}
                        state={<State>{t(p.label)}</State>}
                        open={() => go(movesPath, "All", p.id, scope)}
                      />
                    ))}
                  </div>
                </DeskSection>
              </section>
            )}
            {d.photos.length > 0 && (
              <section className="enggCard">
                <DeskSection
                  title={t("Photos")}
                  icon={Camera}
                  count={d.photos.length}
                >
                  <div className="shutPhotos">
                    {d.photos.map((p) => (
                      <a
                        key={p.id}
                        href={p.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img src={p.previewUrl} alt={t(p.label)} />
                        <small>
                          {t(p.label)} · {p.by}
                        </small>
                      </a>
                    ))}
                  </div>
                </DeskSection>
              </section>
            )}
            {d.docType ? (
              <section className="enggCard">
                <DeskSection title={t("Approval")} icon={ListChecks}>
                  <div className="shutApproval">
                    <ApprovalProtocol
                      key={version}
                      docType={d.docType}
                      docId={d.id}
                      language={actor.language}
                      onChange={again}
                    />
                  </div>
                </DeskSection>
              </section>
            ) : (
              <section className="enggCard">
                <DeskSection title={t("Approval")} icon={History}>
                  <p className="enggNote shutEmpty">
                    {t("Posted at once. Only a damage, a loss and a transfer to another project wait for approval.")}
                  </p>
                </DeskSection>
              </section>
            )}
          </div>
          {phone && action && <PhoneActionBar t={t}>{action}</PhoneActionBar>}
          {sheet === "out" && (
            <Depart {...{ d, t }} close={() => show("")} done={again} />
          )}
          {sheet === "in" && (
            <Arrive {...{ d, t, actor }} close={() => show("")} done={again} />
          )}
        </div>
      )}
    </Page>
  );
}
