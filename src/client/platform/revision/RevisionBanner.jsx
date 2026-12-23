import { revLabel, bannerText } from "./labels";
export function RevisionBanner({
  live,
  open,
  planning = false,
  edition = 0,
  children,
}) {
  if (!planning)
    return (
      <section className="panel padBox stack">
        <strong>Revision mode · Rev 0 baseline</strong>
        {live && (
          <span>
            {live.reference} · {revLabel(live)} in force
          </span>
        )}
        {open && (
          <p>
            {revLabel(open)} · {open.label}{" "}
            {open.protocol?.waitingWith?.names.join(", ")}
          </p>
        )}
        {children}
      </section>
    );
  const pending = open?.state === "SUBMITTED";
  return (
    <section className={"panel padBox revBanner" + (pending ? " pending" : "")}>
      <div>
        <strong>{bannerText({ live, open })}</strong>
        <div>
          Schedule v{edition} (weekly update)
          {live && " · Baseline " + revLabel(live) + " (approved plan)"}
        </div>
      </div>
      {children}
    </section>
  );
}
