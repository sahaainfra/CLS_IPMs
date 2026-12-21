import { useServerData } from "../shell/useNavigation.js";
export { splitGst } from "../../../shared/gst.js";
export function useItemGst(
  itemId,
  date,
  supplierState,
  projectId = "",
  userId = "session",
  revision = "",
) {
  return useServerData(
    itemId && date ? userId : null,
    "mdm/items/" + encodeURIComponent(itemId) + "/gst",
    projectId,
    { date, ...(supplierState ? { supplierState } : {}) },
    revision,
  );
}
