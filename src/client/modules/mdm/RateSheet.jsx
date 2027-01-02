// A sheet of basic rates: its lines against what holds now, what they would move, and
// its way to the release.
import { Trash2 } from "lucide-react";
import { ownRateType } from "../../../shared/rateSchedules";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { Row, Word } from "../ctr/labourParts";
import { Failed, useSend } from "./partners/parts";
import { lineBody } from "./RateForm";
import { PaperState, Wait, useWords } from "./sorParts";
import { share, sourceWords } from "./placeParts";
export function RateSheetView({ actor, id, rev, close, done, edit, go }) {
  const { t, dates } = useWords(actor),
    { data: d, error } = useServerData(true, "mdm/resource-rates/sheets/" + id, "", {}, String(rev), true),
    { busy, error: fault, send } = useSend((answer) => done(answer)),
    remove = (code) =>
      send((key) =>
        api("mdm/resource-rates/sheets", {
          method: "POST",
          key,
          body: { id: d.id, version: d.version, note: d.note, lines: d.lines.filter((l) => l.code !== code).map(lineBody) },
        }),
      );
  return (
    <Overlay title={t("Rate sheet") + (d ? " " + d.reference : "")} close={close} t={t}>
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="jmsPage jmsStack notePage sorSheet" data-rate-sheet={d.reference}>
          <Row label={t("Place")}>{d.place.name === "Central" ? t("Central") : d.place.name}</Row>
          <Row label={t("Status")}>
            <PaperState state={d.state} t={t} />
          </Row>
          <Row label={t("Made by")}>{d.maker}</Row>
          {d.copiedFrom && <p className="noteWords muted">{t("Copied from {city}", { city: d.copiedFrom })}</p>}
          <ul className="sorFound basicLines">
            {d.lines.map((l) => (
              <li key={l.id} data-line={l.code}>
                <div>
                  {d.mine ? (
                    <button type="button" className="sorCode" onClick={() => edit({ place: d.place, line: l, sheet: d })}>
                      {l.name}
                    </button>
                  ) : (
                    <b>{l.name}</b>
                  )}
                  <b className="num">
                    {cash(l.paise)} <small>{t("per {unit}", { unit: l.unit })}</small>
                  </b>
                </div>
                <div>
                  <p>
                    {sourceWords(l, t, dates)} · {dates(l.effective)}
                    {l.now &&
                      ` · ${t("Now")} ${cash(l.now.paise)} (${t(l.now.levelWord)}, ${share(Math.round(((l.paise - l.now.paise) * 10000) / l.now.paise))})`}
                  </p>
                  {d.mine && d.lines.length > 1 && (
                    <button type="button" className="sorDrop" disabled={busy} aria-label={t("Remove") + " " + l.name} onClick={() => remove(l.code)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {!["APPROVED"].includes(d.state) && <Moves x={d.impact} t={t} dates={dates} />}
          <Failed t={t} words={fault} />
          <div className="noteActs">
            {!["DRAFT"].includes(d.state) && (
              <button type="button" onClick={() => go("/work/approvals", "All", d.id, d.project, { q: ownRateType })}>
                {t("Open approval")}
              </button>
            )}
            {d.mine && (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => send((key) => api("mdm/resource-rates/sheets/" + d.id + "/release", { method: "POST", body: {}, key }))}
              >
                {t("Send for release")}
              </button>
            )}
          </div>
        </div>
      )}
    </Overlay>
  );
}
const signedCash = (paise) => (paise > 0 ? "+" : paise < 0 ? "−" : "") + cash(Math.abs(paise));
// What the new rates would move. What a project or a nearer place has of its own stays.
function Moves({ x, t, dates }) {
  const nothing = !x.ownRates.length && !x.costings.length && !x.tenders.length;
  return (
    <section className="basicMoves" data-impact>
      <h3>{t("What these rates move")}</h3>
      {nothing && <p className="noteWords muted">{t("No own rate, open estimate or open tender uses them.")}</p>}
      <ul className="sorFound">
        {x.ownRates.map((r) => (
          <li key={r.id} data-own-rate={r.reference}>
            <div>
              <b>{r.reference}</b>
              <b className="num">{signedCash(r.differencePaise)}</b>
            </div>
            <p>
              {t("Own rate")} · {r.description} · {cash(r.oldPaise)} → {cash(r.newPaise)}
            </p>
          </li>
        ))}
        {x.costings.map((c) => (
          <li key={c.id} data-costing={c.code}>
            <div>
              <b>{c.code}</b>
              {c.keeps ? <Word t={t} text="Keeps the project's own rate" /> : <b className="num">{signedCash(c.differencePaise)}</b>}
            </div>
            <p>
              {t("Open estimate")} · {c.project} · {c.title} · {t("{n} items", { n: c.items })}
            </p>
          </li>
        ))}
        {x.tenders.map((c) => (
          <li key={c.id} data-tender={c.reference}>
            <div>
              <b>{c.reference}</b>
              {c.submissionAt && (
                <small>
                  {t("Submission")} {dates(c.submissionAt)}
                </small>
              )}
            </div>
            <p>
              {t("Open tender")} · {c.name}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
