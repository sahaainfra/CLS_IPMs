import { marks, designations, groupByDesignation } from "./people";
export function Designations({ list, t }) {
  const groups = groupByDesignation(list.filter((p) => p.kind === "Staff"));
  return (
    <div className="hrGrid">
      {designations.map((d) => (
        <section className="panel padBox" key={d.code}>
          <h2>{d.name}</h2>
          {d.code} · {d.grade} · {t("Level")} {d.level}
          <p>{t("Active · {count} staff", {count: groups.get(d.name)?.length || 0})}</p>
        </section>
      ))}
    </div>
  );
}
export function Checklist({ person, open, t = (s) => s }) {
  return (
    <div className="checks">
      {marks(person).map(({ type, state }) => (
        <button
          key={type}
          disabled={
            state !== "Missing" ||
            (type === "Bank account"
              ? !person.canAddBank
              : person.canAttach === false)
          }
          className={state}
          onClick={() =>
            open({
              person,
              type: type === "Bank account" ? "BANK_PROOF" : type,
            })
          }
        >
          <span>{t(type)}</span>
          <small>
            {state === "Verified" ? "✓ " : state === "Missing" ? "+ " : ""}
            {t(state)}
          </small>
        </button>
      ))}
    </div>
  );
}
