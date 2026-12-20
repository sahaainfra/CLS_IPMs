import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { homeConfig } from "./homeConfig";
import { hrText } from "./labels";
import { hr } from "../index";

const categories = [
  ["staff", "Staff documents", 4],
  ["worker","Worker documents",39],
  ["contractor", "Contractor licences", 41],
  ["certificate", "Certifications", 51],
];
function Expiries({ data, t, go }) {
  const date = (day) =>
    new Date(day).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  const days = [...new Set(Object.values(data.byProject).map((p) => p.day))];
  return (
    <>
      <p className="muted">
        {t("Attendance date")} · {days.map(date).join(", ")}
      </p>
      {!!data.alerts.length && (
        <section className="panel padBox expiry">
          <h2>{t("Ending in 30 days")}</h2>
          <p>{t("Includes expired records")}</p>
          <div className="hrGrid">
            {categories.map(([category, title, index]) => {
              const entries = data.alerts.filter(
                (a) => a.category === category,
              );
              return entries.length ? (
                <div key={category}>
                  <h3>{t(title)}</h3>
                  {entries.map((a) => (
                    <button
                      key={a.expiryId}
                      className="workRow"
                      onClick={() =>
                        go(
                          hr[index].path,
                          "All",
                          index === 4 || index === 39
                            ? a.person
                            : index === 41 || index === 51
                              ? a.expiryId
                              : "",
                          a.project,
                        )
                      }
                    >
                      <span>
                        <b>{a.name}</b>
                        {a.document}
                        <small>{date(a.expires)}</small>
                      </span>
                      <span
                        className={
                          "status " + (a.state === "Expired" ? "Late" : "")
                        }
                      >
                        {t(a.state)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null;
            })}
          </div>
        </section>
      )}
    </>
  );
}
export function HrHomePage(props) {
  const t = hrText(props.language);
  return (
    <ScopedHome
      {...props}
      module="hr"
      homeConfig={homeConfig}
      t={t}
      after={(data) => <Expiries data={data} go={props.go} t={t} />}
    />
  );
}
