// A file that must not be used for work any more: its words stand on a red band
// at the top of every page. A file that cannot carry the band is not given out.
import sharp from "sharp";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { check } from "../../modules/eng/validators.js";
const refused = "This old file cannot be opened. Ask the Document Controller";
const share = 0.045;
async function pdf(bytes, words) {
  const doc = await PDFDocument.load(bytes),
    font = await doc.embedFont(StandardFonts.HelveticaBold),
    pages = doc.getPages();
  if (!pages.length) throw Error("No pages");
  for (const page of pages) {
    const old = page.getCropBox(),
      turn = ((page.getRotation().angle % 360) + 360) % 360,
      side = turn % 180 === 90,
      band = Math.max((side ? old.width : old.height) * share, 16),
      // The sheet grows at the edge that the reader sees on top, so the band
      // hides nothing of the drawing.
      box = {
        x: old.x - (turn === 90 ? band : 0),
        y: old.y - (turn === 180 ? band : 0),
        width: old.width + (side ? band : 0),
        height: old.height + (side ? 0 : band),
      },
      // The page as the reader sees it.
      wide = side ? box.height : box.width,
      high = side ? box.width : box.height,
      size = Math.min(
        band * 0.62,
        (wide * 0.94) / font.widthOfTextAtSize(words, 1),
      );
    // A point of the seen page, from its lower left corner, on the sheet.
    const at = (x, y) => {
      const [px, py] = {
        0: [x, y],
        90: [box.width - y, x],
        180: [box.width - x, box.height - y],
        270: [y, box.height - x],
      }[turn];
      return { x: box.x + px, y: box.y + py };
    };
    page.setMediaBox(box.x, box.y, box.width, box.height);
    page.setCropBox(box.x, box.y, box.width, box.height);
    page.drawRectangle({
      ...at(0, high - band),
      width: wide,
      height: band,
      rotate: degrees(turn),
      color: rgb(0.72, 0.09, 0.09),
    });
    page.drawText(words, {
      ...at(
        (wide - font.widthOfTextAtSize(words, size)) / 2,
        high - band / 2 - size * 0.35,
      ),
      size,
      font,
      rotate: degrees(turn),
      color: rgb(1, 1, 1),
    });
  }
  return Buffer.from(await doc.save());
}
async function picture(bytes, words) {
  const base = sharp(bytes, { limitInputPixels: 64000000 }).autoOrient(),
    { data, info } = await base.jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true }),
    band = Math.max(Math.round(info.height * share), 18),
    size = Math.min(band * 0.62, (info.width * 1.55) / words.length),
    escaped = words.replace(/[&<>]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  // The band stands above the picture and hides nothing of it.
  return sharp(data)
    .extend({ top: band, background: "#b71717" })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${band}"><text x="50%" y="${band / 2 + size * 0.35}" text-anchor="middle" fill="white" font-weight="700" font-family="sans-serif" font-size="${size}">${escaped}</text></svg>`,
        ),
        gravity: "north",
      },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}
export async function banded({ bytes, mime, name }, words) {
  try {
    return mime === "application/pdf"
      ? { bytes: await pdf(bytes, words), mime, name }
      : {
          bytes: await picture(bytes, words),
          mime: "image/jpeg",
          name: name.replace(/\.\w+$/, "") + ".jpg",
        };
  } catch {
    check(false, 409, refused);
  }
}
