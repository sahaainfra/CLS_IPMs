import { ClipboardList, Plus } from "lucide-react";
import {
  bidTypes,
  costingWords,
  newTenderPath,
  paperStates,
  portals,
  stageWords,
  tenderChips,
  tendersPath,
  tenderSorts,
} from "../../../../shared/tenders";
import { todayIST } from "../../../../shared/today";
import { api } from "../../../platform/api/client";
import { DownloadButtons } from "../../../platform/print/DownloadButtons";
import { reportDocument } from "../../../platform/print/reportDocument";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../../platform/workdesk/PageHeader";
import { None, StageWord, StateWord, Word } from "../tenderParts";
import { Pages, timeLeft, useDesk, useTyped, Wait } from "./desk";
// The register of the tenders that a person may see. Chips, search words, order and page
// stand in the address, so a way back finds the same list.
const size = 25,
  emdWords = { ...paperStates, PAID: "Paid", TO_PAY: "To pay" };
export default function Register({ actor, route, go, scope }) {
  const { t, moment, money, openTender } = useDesk({ actor, go, scope }),
    phone = usePhone(),
    { status, search = "", sort = "", page = "1" } = route.listParams,
    chip = Object.hasOwn(tenderChips, status) ? status : "live",
    show = (part) => {
      const next = { status: chip, search, sort, page: "1", ...part };
      go(tendersPath, "All", "", scope, Object.fromEntries(Object.entries(next).filter(([k, v]) => v && !(k === "page" && v === "1") && !(k === "status" && v === "live"))));
    },
    [typed, type] = useTyped(search, (words) => show({ search: words })),
    query = { chip, q: search.trim(), sort, page, size: String(size), counts: "1" },
    { data, error } = useServerData(true, "bd/tenders", "", query, "", true),
    books = (r) => r.schedules.map((x) => (typeof x === "string" ? x : t("Own rates") + " · " + x.own)).join(", ") || t("No schedule yet"),
    add = data?.canCreate && (
      <button type="button" className="primary" onClick={() => go(newTenderPath, "All", "", scope)} aria-label={t("New tender")}>
        <Plus size={16} aria-hidden="true" />
        {!phone && t("New tender")}
      </button>
    );
  return (
    <div className="ratePage tdrPage">
      <PageHeader
        t={t}
        title={t("Tender register")}
        glyph={<ClipboardList />}
        parent={t("Tenders")}
        back={() => go("/tenders", "All", "", scope)}
        icon={phone ? add : null}
        primary={phone ? null : add}
      />
      <Toolbar
        t={t}
        filterSheet={false}
        active={chip !== "live"}
        search={
          <input type="search" value={typed} maxLength={100} aria-label={t("Find a tender")} placeholder={t("Number, work or client")} onChange={(e) => type(e.target.value)} />
        }
        tabs={
          <DeskTabs label={t("Tenders")}>
            {Object.entries(tenderChips).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={chip === key} onClick={() => show({ status: key })}>
                {t(label)}
                {data?.chips && <span className="tdrCount">{data.chips[key]}</span>}
              </button>
            ))}
          </DeskTabs>
        }
      />
      <label className="tdrSort">
        {t("Order")}
        <select value={sort || "closes"} onChange={(e) => show({ sort: e.target.value === "closes" ? "" : e.target.value })}>
          {Object.entries(tenderSorts).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <section className="rateCard tdrRegister">
          {!data.rows.length && <None>{t(search ? "No tender like this" : "You are on no tender here")}</None>}
          <ul>
            {data.rows.map((r) => {
              const left = ["SUBMITTED", "OPENED", "WON", "LOST", "CANCELLED", "NO_BID"].includes(r.stage) ? null : timeLeft(r.submissionAt, data.now, t),
                checks = [
                  ["YES", "Passed"],
                  ["NO", "Not met"],
                  ["CHECK", "To check"],
                  ["WAIVED", "Not applicable"],
                ].filter(([k]) => r.eligibility[k]);
              return (
                <li key={r.id} data-tender={r.reference}>
                  <button type="button" className="workRow tdrRow" onClick={() => openTender(r.id)}>
                    <span className="tdrRowMain">
                      <b>
                        {r.reference} <small>{r.nitNo}</small>
                      </b>
                      <span className="tdrRowName">{r.name}</span>
                      <small>{[r.client, t(portals[r.portal]), t(bidTypes[r.bidType])].join(" · ")}</small>
                    </span>
                    <span className="tdrRowEnd">
                      <StageWord stage={r.stage} t={t} />
                      {left && <Word tone={left.soon ? "bad" : ""}>{left.words}</Word>}
                    </span>
                    <span className="tdrRowFacts">
                      <span>
                        <small>{t("Bids close")}</small>
                        {moment(r.submissionAt)}
                      </span>
                      <span>
                        <small>{t("Estimated cost")}</small>
                        {money(r.estimatedPaise)}
                      </span>
                      <span>
                        <small>{t("Schedule of rates")}</small>
                        {books(r)}
                      </span>
                      <span>
                        <small>{t("Costing")}</small>
                        {t(costingWords[r.costing])}
                      </span>
                      <span>
                        <small>{t("What the NIT asks of us")}</small>
                        {checks.map(([k, word]) => t(word) + " " + r.eligibility[k]).join(" · ") || "—"}
                      </span>
                      {r.decision && (
                        <span>
                          <small>{t("Go or no-go")}</small>
                          {t(r.decision.decision === "GO" ? "Go" : "No-go")}
                          {r.decision.score !== null && " · " + t("{n} of 100", { n: r.decision.score })}
                        </span>
                      )}
                      {r.emd && (
                        <span>
                          <small>{t("EMD")}</small>
                          {t(emdWords[r.emd])}
                        </span>
                      )}
                      {r.state !== "APPROVED" && (
                        <span>
                          <small>{t("Approval")}</small>
                          <StateWord state={r.state} t={t} />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Pages page={data.page} turn={(n) => show({ page: String(n) })} t={t} />
        </section>
      )}
      {data?.rows.length > 0 && actor.permissions.includes("bd.tender.export") && <RegisterFiles {...{ actor, query, t }} />}
    </div>
  );
}
const columns = [
  { key: "reference", label: "Tender", width: 12 },
  { key: "nit", label: "NIT number", width: 20 },
  { key: "name", label: "Name of work", width: 44 },
  { key: "client", label: "Client", width: 26 },
  { key: "bidType", label: "Bid type", width: 16 },
  { key: "cost", label: "Estimated cost", type: "money", width: 20 },
  { key: "closes", label: "Bids close", type: "date", width: 14 },
  { key: "schedules", label: "Schedule of rates", width: 28 },
  { key: "stage", label: "Stage", width: 18 },
  { key: "owner", label: "In charge", width: 18 },
];
function RegisterFiles({ actor, query, t }) {
  async function load() {
    const rows = [];
    let d;
    do {
      d = await api("bd/tenders", { query: { ...query, counts: "", page: String(rows.length / 100 + 1), size: "100" } });
      rows.push(...d.rows);
    } while (d.rows.length && rows.length < d.page.total);
    return reportDocument({
      key: "bd-tenders",
      chain: "projects",
      title: "Tender register",
      project: "All",
      period: todayIST(),
      filters: [tenderChips[query.chip].split("|")[0], query.q].filter(Boolean).join(" · "),
      query: {},
      user: actor,
      approved: false,
      columns,
      rows: rows.map((r) => ({
        reference: r.reference,
        nit: r.nitNo ?? "",
        name: r.name,
        client: r.client,
        bidType: bidTypes[r.bidType],
        cost: r.estimatedPaise === null ? null : r.estimatedPaise / 100,
        closes: r.submissionAt ? new Date(Date.parse(r.submissionAt) + 19800000).toISOString().slice(0, 10) : null,
        schedules: r.schedules.map((x) => (typeof x === "string" ? x : "Own rates · " + x.own)).join(", "),
        stage: stageWords[r.stage].split("|")[0],
        owner: r.owner,
      })),
      totals: null,
    });
  }
  return <DownloadButtons report={load} t={t} />;
}
