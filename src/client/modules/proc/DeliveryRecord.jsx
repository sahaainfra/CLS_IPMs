import { useServerData } from "../../platform/shell/useNavigation";
// How the vendor delivered in the last six months, in one line. It stays empty
// for a person who may not see receipts.
export function DeliveryRecord({ vendorId, name = "", t }) {
  const { data } = useServerData(!!vendorId, "inv/vendor-record", "", {
    partnerId: vendorId,
    months: 6,
  });
  if (!data) return null;
  const few = data.word === "Too few receipts";
  return (
    <small className="procDelivery">
      {name && name + ": "}
      {data.receipts} {t(data.receipts === 1 ? "receipt" : "receipts")}
      {", "}
      <span
        className={{ Poor: "procLate", Watch: "procWatch" }[data.word] ?? ""}
      >
        {t(data.word)}
      </span>
      {data.receipts > 0 && (
        <>
          {"; "}
          {!few && t("on time") + " " + data.onTimePercent + " %, "}
          {t("short")} {data.shortPercent} %
          {data.rejectedPercent > 0 &&
            ", " + t("rejected") + " " + data.rejectedPercent + " %"}
        </>
      )}
    </small>
  );
}
