import sharp from "sharp";

// Synthetic site delivery used by the HTTP walk and the offline upload test.
export function sitePhoto() {
  return sharp(
    Buffer.from(
      `<svg width="800" height="600" xmlns="http://www.w3.org/2000/svg"><path fill="#aad3ed" d="M0 0h800v600H0z"/><path fill="#b39771" d="M0 400h800v200H0z"/><path fill="#7d8084" d="M0 220h300v200H0z"/><path stroke="#d9d1c3" stroke-width="18" d="M0 220h310M0 310h310M100 220v200m110 0V220"/><path fill="#e39e33" d="M120 290h380v130H160zM520 260h110l75 80v80H520z"/><path fill="#244458" d="M540 280h80l55 60H540zM160 420h540v30H160z"/><g fill="#273444"><circle cx="250" cy="445" r="55"/><circle cx="590" cy="445" r="55"/></g></svg>`,
    ),
  )
    .jpeg()
    .toBuffer();
}
