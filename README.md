# flight_status

One flight, followed end to end: scheduled and actual departure, estimated and
actual arrival, gate, terminal, baggage belt, and a progress bar running between
the two airports.

![QF1 en route from Sydney to Singapore](screenshots/lg.png)

## What it does

Set a flight number — `QF1`, `BA15`, `UAL100`, IATA or ICAO — and the widget
follows that flight on its own. It picks whichever departure matters right now:
the one in the air, else the next to leave, else the one that just landed. Pin
it to a date instead if you are tracking a specific booking.

The board changes with the flight. Before departure it counts down to push-back
and shows the estimate against the schedule. In the air it fills the bar, shows
the percentage flown and the time left. Once down it replaces the estimates with
the actual times, states how late or early each end ran, and adds the baggage
belt. A destination in the next day carries a `+1` on its airport code.

Times are shown in each airport's own local clock by default, which is what a
traveller wants — or in the device's zone, or UTC.

![QF1 arrived at London Heathrow](screenshots/extra-1.png)

## Built for e-ink

Designed on a mono 800×480 panel first. Flown and remaining differ by
**thickness**, not by tone: two greys dither into the same texture on a 1-bit
display and a progress bar drawn that way stops reading. Type is heavy and
large, the palette is ink on paper, and nothing animates.

It carries a second layout for portrait panels. Rather than squeezing three
columns into a narrow width, the route rotates: origin above, destination below,
and the bar runs down the middle — the axis that actually has room. The times
fall into a 2×2 grid.

Icons are optional. They are inlined [Phosphor](https://phosphoricons.com)
paths, not the icon font, because a font can lose its race with the render
inside a shadow root and leave silent blank boxes. Turn them off for a purely
typographic board.

![BA15 scheduled to leave Singapore](screenshots/extra-2.png)

## Setup

1. Get an [AeroAPI](https://www.flightaware.com/aeroapi/) key from FlightAware —
   AeroAPI → My Keys. Read-only is all this uses.
2. Paste it into **Settings → Widgets → Flight Status**. It is stored as a
   secret and never leaves your Tesserae.
3. Drop the widget on a dashboard and set **Flight number** on the cell.

Everything else is optional: which departure, a pinned date, time zone,
24-hour clock, icons, the detail bar, and the refresh rate.

## Cost

Each refresh is one AeroAPI call. At the default 15 minutes that is about 96
calls a day; at 2 minutes it is about 720. AeroAPI is metered, so check the rate
against your plan before turning it up.

The plate redraws independently of the fetch — re-rendering recomputes the
countdown client-side from the cached payload, so a dashboard on a 5-minute
schedule keeps a live "2H 55M LEFT" without paying for a call every 5 minutes.

## Options

| Option | Notes |
| --- | --- |
| Flight number | The only one you need. IATA or ICAO. |
| Which departure | Auto (airborne, else next), next scheduled, only when airborne, most recent completed. |
| Pin to a date | `YYYY-MM-DD`, the scheduled local departure date at the origin. |
| Show times in | Each airport's local time, the device's zone, or UTC. |
| 24-hour clock | |
| Use icons | |
| Show gate, terminal, aircraft and baggage | |
| Refresh | 2, 5, 15 or 60 minutes. |

## Fragments

`full` is the whole board. `strip` is a one-line status suitable for a narrow
cell: flight, origin and departure time, destination and arrival time.

## Data

[FlightAware AeroAPI](https://www.flightaware.com/aeroapi/). Not affiliated with
FlightAware. You supply your own key and your own quota.

## Licence

AGPL-3.0. See [LICENSE](LICENSE).
