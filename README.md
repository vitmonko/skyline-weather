# Skyline

Skyline is a map-first weather app for Lithuania. The map fills the first screen; layer controls sit above it and one shared timeline below it.

- **Layers.** *Live → Stations* shows observed temperature from 52 LHMT stations over the past 24 hours. *Forecast → Temperature, Rain & snow, Wind* cover the next 48 hours. Each layer has its own legend with units. The selected time is shared: switching between forecast layers keeps the hour, and the live layer snaps to the nearest observation.
- **Wind** is drawn as moving particles that follow the interpolated wind over a speed field, with 20/40/60 km/h contours. With reduced motion (system setting or *Map options → Animation*) it becomes a static arrow grid.
- **Point forecast.** Tap or click anywhere in Lithuania for a forecast at that point ("12 km NW of Kaunas"), shown in a compact card with the layer's value at the selected time, the next 24 hours and a link to the full forecast below. Cities can be selected from the map, the search, or the readings table.
- **Timeline.** Swipe, drag, scroll the wheel or use the keyboard (←/→ one hour, Page Up/Down six hours, Home/End, Space to play). The strip doubles as a graph of temperature and precipitation for the selected place, with a large timestamp and a Forecast/Observed badge.
- **Map options** (secondary control): values on the map, contour labels, animation.

Below the map the forecast is grouped into labelled sections:

| Section | Widgets |
| --- | --- |
| Right now | Current conditions · Observed now (nearest LHMT station vs forecast) · Across Lithuania (every station's temperature on one scale, median, extremes) |
| Next 48 hours | Hourly forecast with the four-model range |
| Coming days | 10-day forecast · Model agreement · Climate context |
| Baltic coast | Water temperature, waves (height, direction, period, sea state), sea level and 48 h wave chart for Palanga, Klaipėda and Nida offshore and the Curonian Lagoon; coastal wind and air vs water. A badge on the map shows water temperature and waves off Klaipėda at the selected time. |
| All details | Wind, gusts, humidity and dew point, precipitation, cloud and sunshine, snow, pressure trend, visibility, UV, air quality, daylight |

## Run locally

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open the URL Vite prints. For the installable version and offline testing, run `npm run build && npm run preview`. Open the preview while online, wait for the forecast to load, then disconnect and reload. The service worker caches the app shell and browser storage retains the most recent successful country and city forecasts. Service workers and device location require HTTPS or localhost.

## Data sources

Skyline combines three independent sources, each labelled where it appears:

| Source | What it adds | How it is fetched |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) forecast, best-match blend | Map, hourly, 10-day and detail values | Browser, on load and refresh |
| Open-Meteo per-model forecasts: ECMWF IFS, DWD ICON-EU, NOAA GFS, MET Norway Nordic | **Model agreement**: confidence (mean spread across models), how many expect precipitation, per-model 24 h low/high/total, and the shaded range in the hourly chart | Browser, per selected place |
| [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api) | **Baltic coast**: waves, water temperature and sea level at four coastal points | Browser, on load and refresh |
| ERA5 reanalysis via the [Open-Meteo historical API](https://open-meteo.com/en/docs/historical-weather-api), 1995–2024 | **Climate context**: normal high/low (±7-day window), records for the calendar date, 10-day anomaly bars, normal precipitation | Browser, once per place; the 366-day summary is kept in local storage |
| [LHMT](https://www.meteo.lt/) automatic weather stations (52), CC BY-SA 4.0 | **Observed now**: nearest station's latest reading vs the forecast for that hour, 24 h range/precipitation/max gust, snow depth, 3 h pressure trend, and national extremes | `scripts/fetch-lhmt.mjs` in the Pages workflow, hourly and on every push, published as `data/lhmt-observations.json` |
| [Lietuvos oro uostai](https://ltou.lt/) flight board API | **Airports**: next departures and arrivals at Vilnius, Kaunas and Palanga (times, gates, belts, status), refreshed every minute while the popup is open | Browser, when an airport is opened |
| [NOAA Aviation Weather Center](https://aviationweather.gov/) METAR/TAF | **Airports**: observed wind, visibility, cloud base, QNH and flight category (EYVI, EYKA, EYPA) | `scripts/fetch-metar.mjs` in the Pages workflow, published as `data/metar.json` |
| [MeteoAlarm](https://meteoalarm.org/) (warnings issued by LHMT) | **Today** and map: yellow/orange/red warnings per county and for the Baltic Sea, warning areas on the map, caps the recommendation levels | `scripts/fetch-warnings.mjs` in the Pages workflow, published as `data/warnings.json` |
| [Open-Meteo](https://open-meteo.com/) 15-minute forecast | **Today**: rain or snow in the next 2 hours | Browser, for the selected place |
| [RainViewer](https://www.rainviewer.com/) radar (free tier, personal/educational use, attribution shown in the legend) | **Live → Radar**: observed precipitation for the last hour in 10-minute steps, reprojected from map tiles (zoom 7) onto the map | Browser, when the layer is opened |
| [eismoinfo.lt](https://eismoinfo.lt/) road weather stations (Lithuanian Transport Administration) | **Live → Roads**: surface condition and temperature, grip; nearby icy/snowy roads also feed the Driving recommendation | `scripts/fetch-roads.mjs` in the Pages workflow, published as `data/roads.json` |

api.meteo.lt does not send CORS headers, so browsers cannot call it directly; the scheduled build is what makes the official observations usable on a static site. If that fetch fails, the deploy still goes ahead and the panel says observations are unavailable. The service worker loads `data/` network-first so the snapshot is never served stale while online.

## Languages

English and Lithuanian. Switch with **EN | LT** in the header or in Settings; the choice is saved, defaults to the browser language, and `?lang=lt` opens a link in Lithuanian. Strings live in `src/i18n-lt.ts`, keyed by the English text (`t('Hourly forecast')`); `Word|context` keys separate words that translate differently (a UV "High" vs a "High" column). Dates and numbers use `lt-LT` formats, compass points use Š/R/P/V, Lithuanian counts use the three plural forms, and city names take the genitive where the grammar needs it ("12 km į ŠV nuo Kauno"). In development, `window.__skylineMissing` lists any key without a translation.

## Seasons

Two countdown widgets: days until calendar spring (1 March) and summer (1 June), as seasons are usually counted in Lithuania, with the astronomical equinox and solstice (Meeus' algorithm, within about a minute) and how much longer the day will be at the selected place by then. During a season the widget shows which day of it it is.

## Map geography

Borders, coastline, the Curonian Spit and Lagoon, lakes (including Kaunas Reservoir) and the surrounding countries come from [Natural Earth](https://www.naturalearthdata.com/) 1:10m (public domain). `scripts/make-geo.py` simplifies them (about 100 m for Lithuania, 0.5–2 km for neighbours), clips them to the map frame and writes `src/api/geo.ts`. The map uses an equirectangular projection true to scale at 55.3°N.

## Links and state

The selected place and map layer are kept in the URL, so a view can be shared or bookmarked: `?city=kaunas&layer=wind` (layers: `live`, `temperature`, `precipitation`, `wind`). Searched and tapped places add `name`, `lat` and `lon`. A link overrides the saved city for that visit only.

## Data freshness

The status line shows when the forecast was last fetched. After 3 hours without a successful refresh, the status turns amber, a notice explains that the data may be out of date, and current conditions are labelled "Last reported conditions" with their observation time. The map timeline and hourly strip always start at the real current hour, so an old cached forecast never shows a past hour as "Now".

## Design review

Use `?demo=light`, `?demo=dark`, `?demo=rain`, or `?demo=night` on the local server. These options use deterministic sample forecasts and label them as sample data. Review each at 375px and 1440px.

Verified on 10 December 2026: `npm run build` (type-check and production build) passes. In headless Chromium at 375px and 1440px the demo scenes render without console errors, the page has no horizontal overflow on phones, the layer toggle fits the map panel, choosing a city from the map table updates the forecast and the URL, and a 5-hour-old cached forecast with the API unreachable shows the stale notice and starts the timeline at the current hour. Map fields, same environment: at a 4× CPU slowdown the timeline responds in 72 ms median / 150 ms worst case (INP target 200 ms). The rain and snow animation is capped at 30 fps and stops completely when the map is off screen, the tab is hidden, the temperature layer is shown, or reduced motion is requested; reduced motion also turns the hour morph into an instant change. Map-first redesign, same environment: swipe, keyboard (arrows, Page Up/Down, Home/End, Space), layer switching with the shared time, tap-to-point with URL update, and map options were exercised in headless Chromium at 390 and 1440 px with no console errors or horizontal overflow. At 4× CPU slowdown a timeline step paints in 38–133 ms median depending on layer (worst cases up to ~240 ms on the wind layer while its animation runs); rebuilds without animation are deferred until after the interaction's paint. The 30-year archive request was timed from the live site: 294 KB in 0.6 s, no gaps. The LHMT fetch script was tested against a mocked API, including a failing station; its first real run happens in GitHub Actions. Screen-reader passes, Lighthouse and field Core Web Vitals remain unverified.

## Trade-offs

- The map draws continuous fields on a canvas from 12 forecast points. Temperature uses inverse-distance weighting over a 200×150 grid, rendered as terraced bands with labelled isotherms and a white 0 °C freezing line. Rain and snow use a decaying kernel so cells form only around wet locations and fall to dry between them; rain is a blue-to-magenta intensity scale (mm in the hour) with falling streaks, snow a pale wash with drifting flecks and a dashed edge (cm in the hour). A fixed ±10 km coordinate warp gives the fields flowing edges instead of rings, so treat the shapes between cities as illustrative. Changing hour morphs the field over 0.5 s. Below the map, a one-line summary and an expandable table give the same readings as text, and every location in the table can be selected. Biržai and Rokiškis are labelled on wider screens; on phones they are reached through the table.
- The country outline is generalized for this national view. City buttons and surrounding labels provide orientation. The map uses no online tiles.
- The timeline spans 24 hours, while the city forecast includes the next 36 hours and a 10-day outlook. Map snow is measured in cm and rain in mm. Forecast times are displayed in Lithuania time.
- The free Open-Meteo endpoint is configured for non-commercial use. Check [Open-Meteo pricing](https://open-meteo.com/en/pricing) before commercial deployment.
- No remote font is required. The app uses Manrope where installed and otherwise uses a local sans-serif stack.

Forecast and AQI data are from [Open-Meteo](https://open-meteo.com/). The generalized outline is from [world.geo.json](https://github.com/johan/world.geo.json/blob/master/countries/LTU.geo.json). See [DESIGN.md](DESIGN.md) for the visual tokens.

## Credits

Designed and developed by **Opus Meum**.
