import { assetsPath, assetsView } from "../../../shared/finAssets";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
// The asset of an own machine on its page, for a person who may see the register
// of fixed assets. The machine and its asset are one record.
export function MachineAsset({ actor, go, machine }) {
  const shown = !machine.hired && actor.permissions.includes(assetsView),
    { data } = useServerData(shown, "fin/assets/of-machine", "", {
      machineId: machine.id,
    }),
    t = (key) => say(actor.language, key),
    x = data?.asset;
  if (!shown || !x) return null;
  return (
    <article className="panel padBox detail" data-asset={x.number}>
      <h2>{t("Fixed asset")}</h2>
      <dl className="facts">
        {[
          ["Asset", x.number + " · " + x.name],
          ["Cost", cash(x.costPaise)],
          ["Value in the books", cash(x.bookPaise)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={() => go(assetsPath, "All", x.id, x.project)}>
        {t("Open the asset")}
      </button>
    </article>
  );
}
