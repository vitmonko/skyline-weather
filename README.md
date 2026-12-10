# Skyline

Skyline opens on a map of Lithuania. Choose **Temperature** to compare hourly air temperatures, or **Rain / Snow** to see hourly accumulations at the forecast locations. Both layers share a timeline. Choose any labeled city for its current conditions, 36-hour trend, 10-day forecast, and weather details.

## Run locally

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open the URL Vite prints. For the installable version and offline testing, run `npm run build && npm run preview`. Open the preview while online, wait for the forecast to load, then disconnect and reload. The service worker caches the app shell and browser storage retains the most recent successful country and city forecasts. Service workers and device location require HTTPS or localhost.

## Links and state

The selected city and map layer are kept in the URL, so a view can be shared or bookmarked: `?city=kaunas&layer=precipitation`. Searched places add `name`, `lat` and `lon`. A link overrides the saved city for that visit only.

## Data freshness

The status line shows when the forecast was last fetched. After 3 hours without a successful refresh, the status turns amber, a notice explains that the data may be out of date, and current conditions are labelled "Last reported conditions" with their observation time. The map timeline and hourly strip always start at the real current hour, so an old cached forecast never shows a past hour as "Now".

## Design review

Use `?demo=light`, `?demo=dark`, `?demo=rain`, or `?demo=night` on the local server. These options use deterministic sample forecasts and label them as sample data. Review each at 375px and 1440px.

Verified on 10 December 2026: `npm run build` (type-check and production build) passes. In headless Chromium at 375px and 1440px the demo scenes render without console errors, the page has no horizontal overflow on phones, the layer toggle fits the map panel, choosing a city from the map table updates the forecast and the URL, and a 5-hour-old cached forecast with the API unreachable shows the stale notice and starts the timeline at the current hour. Map fields, same environment: at a 4× CPU slowdown the timeline responds in 72 ms median / 150 ms worst case (INP target 200 ms). The rain and snow animation is capped at 30 fps and stops completely when the map is off screen, the tab is hidden, the temperature layer is shown, or reduced motion is requested; reduced motion also turns the hour morph into an instant change. Screen-reader passes, Lighthouse and field Core Web Vitals remain unverified.

## Trade-offs

- The map draws continuous fields on a canvas from 12 forecast points. Temperature uses inverse-distance weighting over a 200×150 grid, rendered as terraced bands with labelled isotherms and a white 0 °C freezing line. Rain and snow use a decaying kernel so cells form only around wet locations and fall to dry between them; rain is a blue-to-magenta intensity scale (mm in the hour) with falling streaks, snow a pale wash with drifting flecks and a dashed edge (cm in the hour). A fixed ±10 km coordinate warp gives the fields flowing edges instead of rings, so treat the shapes between cities as illustrative. Changing hour morphs the field over 0.5 s. Below the map, a one-line summary and an expandable table give the same readings as text, and every location in the table can be selected. Biržai and Rokiškis are labelled on wider screens; on phones they are reached through the table.
- The country outline is generalized for this national view. City buttons and surrounding labels provide orientation. The map uses no online tiles.
- The timeline spans 24 hours, while the city forecast includes the next 36 hours and a 10-day outlook. Map snow is measured in cm and rain in mm. Forecast times are displayed in Lithuania time.
- The free Open-Meteo endpoint is configured for non-commercial use. Check [Open-Meteo pricing](https://open-meteo.com/en/pricing) before commercial deployment.
- No remote font is required. The app uses Manrope where installed and otherwise uses a local sans-serif stack.

Forecast and AQI data are from [Open-Meteo](https://open-meteo.com/). The generalized outline is from [world.geo.json](https://github.com/johan/world.geo.json/blob/master/countries/LTU.geo.json). See [DESIGN.md](DESIGN.md) for the visual tokens.
