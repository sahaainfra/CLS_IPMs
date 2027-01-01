import { lazy, Suspense } from "react";
import { fullDate } from "../../../../shared/longDate";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { FigureTile } from "../../../platform/workdesk/HomeWidgets";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { useModuleHome } from "../../../platform/workdesk/useModuleHome";
import { metric, notes, phoneNotes } from "./homeConfig";
import "../bill.css";
import "./home.css";
const Overview = lazy(() =>
  import("../../updates/Dashboard").then((m) => ({ default: m.Overview })),
);
export const Card = ({ title, icon, count = null, children }) => (
  <section className="billCard">
    <DeskSection {...{ title, icon, count }}>{children}</DeskSection>
  </section>
);
export const State = ({ tone = undefined, children }) => (
  <span className="billState" data-tone={tone}>
    {children}
  </span>
);
// A line of a list: what, the words under it, and the figure or the state. It is a
// button only where it opens something.
export function Line({ title, note = null, side = null, open = null, name = undefined }) {
  const body = (
    <>
      <span>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      {side && <span className="billSide">{side}</span>}
    </>
  );
  return (
    <li data-row={name}>
      {open ? (
        <button type="button" className="billLine workRow" onClick={open}>
          {body}
        </button>
      ) : (
        <div className="billLine">{body}</div>
      )}
    </li>
  );
}
export const opener = (hasPath) => (link) =>
  link && hasPath(link.split("?")[0])
    ? () => {
        location.hash = "#" + link;
      }
    : null;
// What both dashboards share: the head, the alerts, the tiles, and under the page
// how each figure is made, the approvals by age and the snapshot.
export function Dashboard({ module, config, t, route, go, press, head, actions = null, scope, children, prefix = "" }) {
  const phone = usePhone(),
    { data, error, offline, retry } = useModuleHome(module, scope || "all");
  const shared = {
    ...config,
    text: t,
    formatMetric: metric,
  };
  return (
    <div className="billPage billHome">
      <PageHeader title={t(config.titleKey)} back={() => go("/home")} t={t} secondary={head} />
      {!data ? (
        error || offline ? (
          <>
            <ApiState error={error || { state: "offline" }} t={t} />
            <button type="button" onClick={retry}>
              {t("Try again")}
            </button>
          </>
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : (
        <>
          <Suspense fallback={null}>
            <Overview data={data} {...{ config: shared, route }} top />
          </Suspense>
          <div className="stats">
            {(phone ? config.phone : config.shown).map((key) => {
              const tile = data.tiles.find((x) => x.key === key),
                { labelKey, shortKey } = config.tiles.find((x) => x.key === key),
                note = tile && (phone ? phoneNotes : notes)[prefix + key]?.(tile, t),
                next = key === "nextBill";
              return (
                tile && (
                  <FigureTile
                    key={key}
                    data-tile={key}
                    label={t(labelKey)}
                    shortLabel={shortKey && t(shortKey)}
                    paise={tile.unit === "paise" && !next ? tile.value : null}
                    value={
                      next
                        ? tile.reference
                          ? tile.reference.split("/").at(-1) + " · " + fullDate(tile.cutOffOn)
                          : fullDate(tile.cutOffOn)
                        : tile.value.toLocaleString("en-IN")
                    }
                    tone={tile.tone}
                    onClick={() => press(tile)}
                  >
                    {note && <small>{note}</small>}
                  </FigureTile>
                )
              );
            })}
          </div>
          {children(data, phone)}
          <Suspense fallback={null}>
            <Overview data={data} {...{ config: shared, route }} />
          </Suspense>
          {phone && actions && <PhoneActionBar t={t}>{actions}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
