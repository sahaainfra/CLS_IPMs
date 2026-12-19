import tokens from "./design/design-tokens.json" with { type: "json" };
export const standard = {
  background: tokens.light.paper,
  paper: "A4",
  large: "A3",
  margin: 15,
  line: tokens.light["brand.primary"],
  fill: tokens.light["brand.primary-tint"],
  ink: tokens.light["text.on-primary"],
  font: "Noto Sans",
  register: "landscape",
  form: "portrait",
};
export const printDefaults = {
  paper: standard.paper,
  margins: standard.margin,
  font: standard.font,
  headerColour: standard.line,
  footerText: "",
  showGstin: true,
  showPan: true,
  showCin: true,
  logoFileId: null,
  teluguLabels: false,
};
