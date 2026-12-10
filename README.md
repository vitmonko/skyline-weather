# Skyline

Skyline opens on a map of Lithuania. Choose **Temperature** to compare hourly air temperatures, or **Rain / Snow** to see hourly accumulations at the forecast locations. Both layers share a timeline. Choose any labeled city for its current conditions, 36-hour trend, 10-day forecast, and weather details.

## Run locally

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm install
npm run dev
```

Open the URL Vite prints. For the installable version and offline testing, run `npm run build && npm run preview`. Open the preview while online, wait for the forecast to load, then disconnect and reload. The service worker caches the app shell and browser storage retains the most recent successful country and city forecasts. Service workers and device location require HTTPS or localhost.

## Design review

Use `?demo=light`, `?demo=dark`, `?demo=rain`, or `?demo=night` on the local server. These options use deterministic sample forecasts and label them as sample data. Review each at 375px and 1440px.

The project source passed syntax transpilation for all 13 TypeScript and TSX modules. Fixture checks covered forecast parsing, regional requests, rain and snow units, WMO conditions, Lithuanian time, settings conversions, search, optional air quality, and API errors. Dependency installation and browser rendering were unavailable in the build environment. The production build, live API and offline reload in a browser, screenshots, and Lighthouse scores remain unverified.

## Trade-offs

- The temperature shading is interpolated from 12 forecast points. Rain and snow circles show modeled accumulation at those points. This keeps the map light and works with cached forecasts.
- The country outline is generalized for this national view. City buttons and surrounding labels provide orientation. The map uses no online tiles.
- The timeline spans 24 hours, while the city forecast includes the next 36 hours and a 10-day outlook. Map snow is measured in cm and rain in mm. Forecast times are displayed in Lithuania time.
- The free Open-Meteo endpoint is configured for non-commercial use. Check [Open-Meteo pricing](https://open-meteo.com/en/pricing) before commercial deployment.
- No remote font is required. The app uses Manrope where installed and otherwise uses a local sans-serif stack.

Forecast and AQI data are from [Open-Meteo](https://open-meteo.com/). The generalized outline is from [world.geo.json](https://github.com/johan/world.geo.json/blob/master/countries/LTU.geo.json). See [DESIGN.md](DESIGN.md) for the visual tokens.
