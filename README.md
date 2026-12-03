# The Brewery Bay

Tampa Bay's brewery guide. thebrewerybay.com ran from 2014 to 2018; this is a 2026 rebuild of it as a static site for GitHub Pages. It uses plain HTML, CSS and JavaScript, with no build step.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Homepage: map, filter buttons, A–Z list, footer counts |
| `contact.html` | Contact page (no form) |
| `breweries-claude.json` | Current brewery data. This is the main source. |
| `data/archive-2017.json` | The 2017 list, transcribed from `reference/` screenshots and matched to the JSON |
| `assets/` | CSS, JS, SVG placeholder and pin, vendored Leaflet 1.9.4 |
| `reference/` | 2017 Wayback Machine screenshots and saved homepage HTML |

## How the data is combined

The page loads both JSON files and merges them in the browser:

- Every brewery in `breweries-claude.json` is listed with its address, website, notes and status.
- A 2017 entry with a `json_id` adds its 2017 description to that brewery, labeled "2017 guide".
- A 2017 entry without a match is listed with the badge **Listed in 2017, not verified**. It shows its 2017 address and no website or directions link.
- Map pins appear only for JSON locations that have `lat`/`lng` (or `latitude`/`longitude`). The current JSON has none.
- Amenity icons and filters use the JSON `tags` field (`pet-friendly`, `growlers`, `live-music`, `kid-friendly`, `food`, `tours`, `guest-taps`). The current JSON has no tags.

## Known gaps in the 2017 record

The saved 2017 HTML loaded its list over AJAX, so the only record of the list is in the screenshots. They end after **Naughty Monk Brewery**. The 2017 footer reported 87 breweries (77 open, 10 coming soon). 63 of them are transcribed here.

## Run locally

The page fetches JSON, so serve the folder rather than opening the file directly:

```bash
python3 -m http.server
```

Then open http://localhost:8000.
