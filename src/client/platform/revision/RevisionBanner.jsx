import { revLabel, bannerText } from "./labels";
export function RevisionBanner({
  live,
  open,
  planning = false,
  edition = 0,
  children,
  t = (text) => text,
}) {
  if (!planning)
    return (
      <section className="panel padBox revLine">
        <div>
          <strong>{t("Revision mode · Rev 0 baseline")}</strong>
          <p>
            {[
              live && live.reference + " · " + revLabel(live) + t(" in force"),
              open &&
                [
                  revLabel(open) + " · " + open.label,
                  open.protocol?.waitingWith?.names.join(", "),
                ]
                  .filter(Boolean)
                  .join(" "),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {children}
      </section>
    );
  const pending = open?.state === "SUBMITTED";
  return (
    <section className={"panel padBox revBanner" + (pending ? " pending" : "")}>
      <div>
        <strong>{t(bannerText({ live, open }))}</strong>
        <div>
          {t("Schedule v" + edition + " (weekly update)")}
          {live && t(" · Baseline " + revLabel(live) + " (approved plan)")}
        </div>
      </div>
      {children}
    </section>
  );
}
