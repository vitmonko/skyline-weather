# Skyline design

The Lithuania map is the main surface. A weather summary sits alongside it on desktop and follows it on mobile. Two map layers share one timeline and city selection. Temperature uses local readings and interpolated color. Rain and snow use separate colors with proportional markers for forecast hourly accumulation.

| Token | Value |
| --- | --- |
| Type | Manrope where installed, then system sans |
| Temperature display | 96–112px, 250 weight, tabular figures |
| Body | 14–16px |
| Labels | 11px, uppercase, 0.1em spacing |
| Spacing | 4px grid with 12, 16, 24 and 32px steps |
| Surfaces | 22px radius, hairline border, 20px blur |
| Layout | Desktop map and current conditions, mobile single column |

Daylight uses cool blue-grey, golden hour uses sand, overcast uses slate, rain uses blue-grey, snow uses ice blue, storm uses deep slate, and night uses ink blue. The central map has a stable dark base to keep labels legible through theme changes. Layer controls use accent color and position to indicate selection. Ambient weather changes crossfade over 1.2 seconds. Reduced motion removes ambient movement and transitions.

## Map fields

| Layer | Encoding |
| --- | --- |
| Temperature | Fixed scale −25 to 35 °C, violet → blue → cyan | green → yellow → orange → crimson, stops densest between −8 and 9 °C so each 1° step differs by ΔE ≥ 5; terraced bands per isotherm step (1, 2 or 5° by spread); isotherm labels; 0 °C line in white |
| Rain | mm in the hour, log scale 0.1 → 10: light cyan, blue, indigo, violet, magenta; falling streaks |
| Snow | cm in the hour, pale ice wash under rain, drifting flecks, dashed 0.1 cm edge |

Rain and snow differ by texture and motion as well as colour. The legend sits inside the map on desktop and below it on phones so it never covers the country.

## Colour review (December 2026)

- Text contrast (WCAG 2.2 AA) passes in every atmosphere: ink 7–13:1, muted 5.2–6.9:1, accent 5.1–7.6:1. Dark muted text was raised to `#c3d2da` (the storm palette had 4.4:1).
- Hourly precipitation bars use `--bar` per theme (3.6–5.2:1 against panels; the old single colour fell to 2.2:1 in dark themes).
- The old temperature scale was palest exactly where Lithuanian winters sit (−3…+3 °C), so the map washed out; the new scale keeps saturation there.
- Climate anomalies use warm orange `#d9783f` and cool blue `#3f86c4`; model-confidence uses the accent (high), amber (medium) and rust (low) as a left rule plus the word, never colour alone.
