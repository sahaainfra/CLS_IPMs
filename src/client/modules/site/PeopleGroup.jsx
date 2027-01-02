// The group of the people of a project: one thread, with the numbers of records as links.
// Nothing is decided here. Site work and Quality each have their own.
import { useServerData } from "../../platform/shell/useNavigation";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import "./approvals.css";
/**
 * entity: the record of the group. choose: opens the group of one project.
 * @param {{actor:any,t:any,project:string,projects:{code:string,name:string}[],entity:string,title:string,hint:string,choose:(code:string)=>void}} props
 */
export function PeopleGroup({ actor, t, project, projects, entity, title, hint, choose }) {
  const code =
    project !== "all" ? project : projects.length === 1 ? projects[0].code : "";
  if (!code)
    return (
      <section className="siteCard">
        <p className="siteNote">{t("Choose the project of the group")}</p>
        <div className="siteButtons">
          {projects.map((p) => (
            <button key={p.code} type="button" onClick={() => choose(p.code)}>
              {p.name}
            </button>
          ))}
        </div>
      </section>
    );
  return <GroupThread {...{ actor, t, code, entity, title, hint }} />;
}
function GroupThread({ actor, t, code, entity, title, hint }) {
  const { data } = useServerData(true, "ui/comments/people", "", {
    entityType: entity,
    entityId: code,
  });
  return (
    <section className="siteCard" data-group={code}>
      <div className="siteHead">
        <h3>
          {t(title)} · {code}
        </h3>
      </div>
      <p className="siteNote">
        {t(hint)}{" "}
        {t("Nothing is approved here. A decision is taken in the approval.")}
      </p>
      {data?.length > 0 && (
        <details className="apprPeople">
          <summary>{t("{n} people", { n: data.length + 1 })}</summary>
          <p>
            {[actor, ...data]
              .map((p) => p.name + " · " + p.designation)
              .join(", ")}
          </p>
        </details>
      )}
      <RecordThread actor={actor} projectId={code} entityType={entity} entityId={code} />
    </section>
  );
}
