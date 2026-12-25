import { BarcodeFormat, EncodeHintType, QRCodeWriter } from "@zxing/library";
// The code beside the signature boxes. It opens the check page of the paper.
export const checkLink = (origin, code) => origin + "/#check?" + code;
export function checkCode(origin, code) {
  const matrix = new QRCodeWriter().encode(
    checkLink(origin, code),
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map([[EncodeHintType.MARGIN, 0]]),
  );
  return {
    words: "Scan to check this paper",
    qr: Array.from({ length: matrix.getHeight() }, (_, y) =>
      Array.from({ length: matrix.getWidth() }, (_, x) =>
        matrix.get(x, y) ? "1" : "0",
      ).join(""),
    ),
  };
}
