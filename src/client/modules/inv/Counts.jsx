import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { countChips, countsPath, scrapPhotos } from "../../../shared/stores";
import { longDateTime } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fullDate } from "../fin/words";
import { milli, Shell, useSend } from "../proc/parts";
import { Count } from "./Count";
import { PhotoRow, usePhotos } from "./Documents";
import { Pages } from "./Issues";
import { Fields, Sheet } from "./Receipt";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
export const countTone = (label) =>
  ({
    Posted: "Done",
    "No difference": "Done",
    "Sent back": "Late",
    Rejected: "Late",
    Withdrawn: "Late",
  })[label] ?? "Waiting";
export default function Counts(props) {
  const { actor, route } = props,
    t = storesText(actor.language),
    scrap = route.chip === "Scrap";
  return route.id && !scrap ? (
    <Count key={route.id} {...props} t={t} />
  ) : (
    <Register {...props} scrap={scrap} t={t} />
  );
}
function Register({ actor, route, go, scope, scrap, t }) {
  const phone = usePhone(),
    chip = countChips.includes(route.chip) ? route.chip : "",
    [at, turn] = useState({ chip: route.chip, page: 1 }),
    // A reconciliation opens a count of its item: new~store~item~quantity.
    [asked, , askedItem, found] = (route.q ?? "").split("~"),
    [sheet, show] = useState(asked === "new" ? "count" : ""),
    [version, refresh] = useState(0),
    title = t("Stock counts"),
    back = () => go("/inv", "All", "", scope);
  const query = {
      projectId: scope || "all",
      page: String(at.chip === route.chip ? at.page : 1),
    },
    counts = useServerData(
      true,
      "inv/counts",
      "",
      { ...query, chip },
      String(version),
      true,
    ),
    scraps = useServerData(true, "inv/scrap", "", query, String(version), true),
    { data } = counts,
    error = counts.error ?? scraps.error;
  if (!data || !scraps.data) return <Shell {...{ title, back, error, t }} />;
  const shown = scrap ? scraps.data : data,
    all = Object.values(data.counts).reduce((n, x) => n + x, 0),
    chips = [
      ["All", all],
      ...countChips.map((x) => [x, data.counts[x]]),
      ["Scrap", scraps.data.page.total],
    ],
    at0 = scrap ? "Scrap" : chip || "All",
    buttons = data.canCreate && [
      <button key="count" className="primary" onClick={() => show("count")}>
        {t("Start a count")}
      </button>,
      <button key="scrap" onClick={() => show("scrap")}>
        {t("Record scrap")}
      </button>,
    ];
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={title}
        parent={t("Stores")}
        back={back}
        primary={buttons && buttons[0]}
        secondary={buttons && buttons[1]}
        phoneAction
      />
      <div className="storesBar">
        <DeskTabs>
          {chips.map(([label, n]) => (
            <button
              key={label}
              aria-pressed={at0 === label}
              className={at0 === label ? "active" : ""}
              onClick={() => go(countsPath, label, "", scope)}
            >
              {t(label)} {n}
            </button>
          ))}
        </DeskTabs>
      </div>
      {!shown.rows.length ? (
        <p className="panel padBox">
          {t(scrap ? "No scrap here" : "No counts here")}
        </p>
      ) : scrap ? (
        <Scraps
          rows={shown.rows}
          again={() => refresh((n) => n + 1)}
          {...{ route, t }}
        />
      ) : (
        <TreeTable
          columns={[
            "Count",
            "Items",
            "Store",
            "Counted at",
            "Counted by",
            "Adjustment",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(countsPath, route.chip || "All", id, data.project)}
          groups={[
            {
              id: "counts",
              label: "",
              flat: true,
              items: shown.rows.map((r) => ({
                id: r.id,
                title: phone ? r.reference + " · " + r.title : r.reference,
                detail: [r.store, longDateTime(r.countedAt)].join(" · "),
                status: t(r.label),
                tone: countTone(r.label),
                cells: [
                  r.title,
                  r.store,
                  <span key="at">
                    {longDateTime(r.countedAt)}
                    <small>{t(r.blind ? "Blind" : "Books shown")}</small>
                  </span>,
                  r.by,
                  r.adjustment?.reference ?? "—",
                  <span key="status" className={"status " + countTone(r.label)}>
                    {t(r.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      )}
      <Pages
        page={shown.page}
        turn={(page) => turn({ chip: route.chip, page })}
        t={t}
      />
      {phone && buttons && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {sheet === "count" && (
        <Start
          stores={data.stores}
          first={asked === "new" ? route.q.split("~").slice(1, 3) : []}
          close={() => show("")}
          done={(c) =>
            go(
              countsPath,
              "All",
              c.id,
              data.project,
              askedItem && { q: "counted~" + found },
            )
          }
          t={t}
        />
      )}
      {sheet === "scrap" && (
        <Record
          {...{ actor, t }}
          project={data.project}
          start={scraps.data.start}
          close={() => show("")}
          done={() => {
            show("");
            refresh((n) => n + 1);
            go(countsPath, "Scrap", "", scope);
          }}
        />
      )}
    </div>
  );
}
function Start({ stores, first, close, done, t }) {
  const [storeId, choose] = useState(first[0] ?? ""),
    [all, pick] = useState(!first[1]),
    [items, take] = useState(first[1] ? [first[1]] : []),
    { busy, send, error } = useSend("inv/counts", t),
    store = stores.find((s) => s.id === storeId);
  return (
    <Sheet label={t("Start a count")} {...{ close, t }}>
      <Fields
        {...{ busy, error, t }}
        label="Start a count"
        disabled={!store || (!all && !items.length)}
        submit={() =>
          send("", "POST", { storeId, items: all ? "ALL" : items }, done)
        }
      >
        <label>
          {t("Store")}
          <select
            required
            value={storeId}
            onChange={(e) => {
              choose(e.target.value);
              if (!first[1]) take([]);
            }}
          >
            <option value="">{t("Choose a store")}</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <DeskTabs>
          {[true, false].map((x) => (
            <button
              key={String(x)}
              type="button"
              aria-pressed={all === x}
              className={all === x ? "active" : ""}
              onClick={() => pick(x)}
            >
              {t(x ? "All items in stock" : "Chosen items")}
            </button>
          ))}
        </DeskTabs>
        {!all &&
          store?.items.map((i) => (
            <label key={i.id} className="storesTick">
              <input
                type="checkbox"
                checked={items.includes(i.id)}
                onChange={() =>
                  take(
                    items.includes(i.id)
                      ? items.filter((x) => x !== i.id)
                      : [...items, i.id],
                  )
                }
              />
              {i.name}
            </label>
          ))}
        <p>
          {t(
            "Blind count: the book quantity stays hidden until you send. Only the Project Manager can show it.",
          )}
        </p>
      </Fields>
    </Sheet>
  );
}
function Record({ actor, project, start, close, done, t }) {
  const { busy, send, error } = useSend("inv/scrap", t),
    [itemId, choose] = useState(
      start.items.length === 1 ? start.items[0].id : "",
    ),
    [failed, fail] = useState(""),
    taken = usePhotos(),
    item = start.items.find((i) => i.id === itemId);
  return (
    <Sheet label={t("Record scrap")} {...{ close, t }}>
      <Fields
        {...{ busy, t }}
        error={error || (failed && <p role="alert">{t(failed)}</p>)}
        label="Record scrap"
        disabled={!item?.issues.length}
        submit={async (f) => {
          fail("");
          try {
            const photos = await taken.send();
            await send(
              "",
              "POST",
              {
                storeId: f.storeId,
                itemId,
                quantityMilli: milli(f.quantity),
                fromIssueId: f.issue,
                note: f.note,
                photos,
              },
              done,
            );
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        <label>
          {t("Item")}
          <select
            required
            value={itemId}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{t("Choose an item")}</option>
            {start.items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("From issue")}
          <select key={itemId} name="issue" required disabled={!item}>
            {item?.issues.map((i) => (
              <option key={i.id} value={i.id}>
                {[
                  i.reference,
                  fullDate(i.on),
                  i.wbsCode,
                  quantity(i.restMilli, t(item.unit)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </select>
        </label>
        {item && !item.issues.length && (
          <p>{t("Nothing of it was issued yet")}</p>
        )}
        <label>
          {t("Quantity")}
          {item ? " (" + t(item.unit) + ")" : ""}
          <input
            name="quantity"
            type="number"
            inputMode="decimal"
            min="0.001"
            step="0.001"
            required
          />
        </label>
        <label>
          {t("Store")}
          <select name="storeId" required>
            {start.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Note")}
          <input name="note" maxLength={300} />
        </label>
        <PhotoRow
          {...{ actor, project, taken, t }}
          purposes={Object.entries(scrapPhotos)}
        />
        <p>
          {t(
            "Scrap comes into the store at no value. Its cost stays on the work. Finance sells it.",
          )}
        </p>
      </Fields>
    </Sheet>
  );
}
// Scrap by issue, with the share of what the work was given.
function Scraps({ rows, route, again, t }) {
  const { busy, send, error } = useSend("inv/scrap/", t);
  return (
    <>
      {error}
      <ul className="panel procCards storesLines">
        {rows.map((r) => (
          <li key={r.id} aria-current={r.id === route.id || undefined}>
            <div>
              <b>{r.scrapItem}</b>
              <span>{quantity(r.quantityMilli, t(r.unit))}</span>
            </div>
            <small>
              {[
                r.issue.reference,
                r.item,
                r.wbsCode,
                fullDate(r.on),
                r.by,
                r.note,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <small className={r.share.over ? "procLate" : ""}>
              {r.wbsCode}: {quantity(r.share.scrapMilli, t(r.unit))} /{" "}
              {quantity(r.share.issuedMilli, t(r.unit))} ={" "}
              {r.share.percent.toFixed(2)} %.{" "}
              {t(r.share.over ? "Over the limit" : "Under the limit")}{" "}
              {r.share.limitPercent} %
              {r.seenBy && " · " + t("Read by") + " " + r.seenBy}
            </small>
            <Shots photos={r.photos} t={t} />
            {r.canSee && (
              <div className="finButtons procStart">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => send(r.id + "/seen", "POST", {}, again)}
                >
                  {t("I have read it")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
export const Shots = ({ photos, t }) =>
  photos.length > 0 && (
    <div className="storesShots">
      {photos.map((p) => (
        <a key={p.id} href={p.downloadUrl} target="_blank" rel="noreferrer">
          <img src={p.previewUrl} alt={t("Photo") + " · " + (p.by ?? "")} />
        </a>
      ))}
    </div>
  );
