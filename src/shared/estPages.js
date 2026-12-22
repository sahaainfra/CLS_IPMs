export const pages = [
  ["/est/import", "Import Client BOQ", "est.estimate.import", "ff.est.p0901"],
  ["/est/compare", "Version comparison", "est.estimate.view", "ff.est.p0901"],
  ["/est/resources", "Resource summary", "est.estimate.view", "ff.est.p0901"],
  ["/est/takeoffs", "Take-off sheets", "est.takeoff.view", "ff.est.p0902"],
  ["/est/takeoff", "Take-off sheet", "est.takeoff.view", "ff.est.p0902"],
  ["/est/bbs", "Bar bending schedules", "est.bb.view", "ff.est.p0902"],
  ["/est/bbs/sheet", "BBS editor", "est.bb.view", "ff.est.p0902"],
  [
    "/est/bbs-summary",
    "BBS summary by diameter",
    "est.bb.view",
    "ff.est.p0902",
  ],
  [
    "/est/mto-delta",
    "Revision delta report",
    "est.takeoff.view",
    "ff.est.p0902",
  ],
  [
    "/est/mto-explosion",
    "Material requirement explosion",
    "est.takeoff.view",
    "ff.est.p0902",
  ],
  ["/est/review", "Estimate review", "est.review.view", "ff.est.p0903"],
  [
    "/est/bid-price",
    "Bid price finalisation",
    "est.review.view",
    "ff.est.p0903",
  ],
];
export const diameters = [8, 10, 12, 16, 20, 25, 32];
export const shapes = { Straight: 1, L: 2, U: 3, Stirrup: 4 };
// Dimensions are millimetres on the centre line. Allowance includes hooks less bend deductions.
export function bendPreview({
  shape,
  a,
  b,
  c,
  allowance = 0,
  count,
  diameter,
}) {
  const cutMm =
    { Straight: a, L: a + b, U: a + b + c, Stirrup: 2 * (a + b) }[shape] +
    allowance;
  const totalMm = cutMm * count;
  return {
    cutMm,
    totalMm,
    grams: Math.round((totalMm * diameter * diameter) / 162),
  };
}
export function bidPreview(cost, selling, discountMilli, gstMilli) {
  const discount = Math.round((selling * discountMilli) / 100000);
  const net = selling - discount,
    gst = Math.round((net * gstMilli) / 100000);
  return { cost, selling, discount, net, gst, bid: net + gst };
}
