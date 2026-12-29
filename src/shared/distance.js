// Metres on the ground between two places, { lat, lng } in degrees. The server
// decides with it, and the page of an inspection shows it without signal too. A
// distance is rounded up, so that a limit is never passed unseen.
const rad = (d) => (d * Math.PI) / 180;
export const metresBetween = (a, b) =>
  12742000 *
  Math.asin(
    Math.sqrt(
      Math.sin(rad(a.lat - b.lat) / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(a.lng - b.lng) / 2) ** 2,
    ),
  );
/** @param {{lat:number,lng:number}|null} place @param {{lat:number,lng:number}[]} points */
export const metresTo = (place, points) =>
  place && points.length
    ? Math.ceil(Math.min(...points.map((p) => metresBetween(place, p))))
    : null;
