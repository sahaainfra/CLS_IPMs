// The forecast for a place and a time, from the weather service that the company has in
// its connector settings: WEATHER_PROVIDER, WEATHER_API_URL and WEATHER_API_KEY. The
// address and the key never stand in the code. With none set nobody is asked, and the
// pages use the weather of the site report or what a person enters.
const day = (at) => at.slice(0, 10);
// Each provider: the address of a question, and the hours of its answer as
// [{ at, rainPercent, milli }].
const providers = {
  "open-meteo": {
    question: (base, key, { lat, lng, from, to }) => {
      const url = new URL(base);
      for (const [k, v] of Object.entries({
        latitude: lat,
        longitude: lng,
        hourly: "temperature_2m,precipitation_probability",
        timezone: "UTC",
        start_date: day(from),
        end_date: day(to),
        ...(key && { apikey: key }),
      }))
        url.searchParams.set(k, String(v));
      return url;
    },
    hours: ({ hourly }) =>
      hourly.time.map((t, i) => ({
        at: new Date(t + "Z").toISOString(),
        rainPercent: hourly.precipitation_probability[i],
        milli: Math.round(hourly.temperature_2m[i] * 1000),
      })),
  },
};
export const weatherSet = ({ config }) => !!(config.weatherUrl && providers[config.weatherProvider]);
/** @returns {Promise<{rainPercent:number|null,rainFrom:string|null,rainTo:string|null,leastMilli:number|null,mostMilli:number|null}|null>} */
export async function forecast(deps, place, limits) {
  if (!weatherSet(deps)) return null;
  const { weatherUrl, weatherKey, weatherProvider } = deps.config,
    provider = providers[weatherProvider],
    response = await (deps.fetch ?? fetch)(provider.question(weatherUrl, weatherKey, place), {
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
  if (!response.ok) throw Error("The weather service answered " + response.status);
  const next = new Date(Date.parse(place.to) + 3600000).toISOString(),
    hours = provider
      .hours(await response.json())
      .filter((h) => Number.isFinite(h.rainPercent) && Number.isFinite(h.milli) && h.at < next && new Date(Date.parse(h.at) + 3600000).toISOString() > place.from);
  if (!hours.length) return null;
  const most = Math.round(Math.max(...hours.map((h) => h.rainPercent))),
    wet = hours.filter((h) => h.rainPercent >= limits.rain);
  return {
    rainPercent: Math.min(100, Math.max(0, most)),
    rainFrom: wet[0]?.at ?? null,
    rainTo: wet.length ? new Date(Date.parse(wet.at(-1).at) + 3600000).toISOString() : null,
    leastMilli: Math.min(...hours.map((h) => h.milli)),
    mostMilli: Math.max(...hours.map((h) => h.milli)),
  };
}
