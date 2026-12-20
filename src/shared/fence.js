// Coordinates are integer microdegrees, in the same units as file metadata.
export function boundary(site, point) {
  const rad = Math.PI / 180000000;
  const dy = (point.lat - site.lat) * rad,
    dx = (point.lng - site.lng) * rad;
  const a =
    Math.sin(dy / 2) ** 2 +
    Math.cos(site.lat * rad) *
      Math.cos(point.lat * rad) *
      Math.sin(dx / 2) ** 2;
  const metres = 12742000 * Math.asin(Math.min(1, Math.sqrt(a)));
  return {
    inside: metres <= site.radius,
    metres: Math.round(metres),
    angle: Math.atan2(-dy, dx * Math.cos(site.lat * rad)),
  };
}
