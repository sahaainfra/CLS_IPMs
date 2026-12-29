import { BarcodeFormat, EncodeHintType, QRCodeWriter } from "@zxing/library";
// The code beside the signature boxes. It opens the check page of the paper.
export const checkLink = (origin, code) => origin + "/#check?" + code;
export const checkCode = (origin, code) => ({
  words: "Scan to check this paper",
  qr: linkCode(checkLink(origin, code)),
});
// An address as the rows of its code.
export function linkCode(link) {
  const matrix = new QRCodeWriter().encode(
    link,
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map([[EncodeHintType.MARGIN, 0]]),
  );
  return Array.from({ length: matrix.getHeight() }, (_, y) =>
    Array.from({ length: matrix.getWidth() }, (_, x) =>
      matrix.get(x, y) ? "1" : "0",
    ).join(""),
  );
}
