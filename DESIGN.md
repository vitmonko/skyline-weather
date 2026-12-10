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
