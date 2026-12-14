# Literary Lifespans

An interactive timeline of writers' lives and works. No dependencies, no build step,
no account, no event limit — three files served as static HTML.

**Live:** https://camscampbell.github.io/literary-timeline/

## What it does

- Lifespan bars, colour-coded by category, sorted by birth year
- Hatching and marker shape for the art form, so categories survive in greyscale
- Publication markers on each bar (hollow = posthumous)
- Era bands (reigns, wars) and dated moments behind the bars
- Hover for dates, age and a works list; click a writer to isolate them
- Filter by tradition, search by writer or title, zoom and pan
- Light and dark themes
- **Export to SVG or PNG** — for dropping straight into a Substack post
- Table view for accessibility and for checking the data

## Adding to it

Everything lives in `data.json`. Nothing else needs touching.

```json
{
  "name": "Lev Tolstoy",
  "group": "russian",
  "birth": 1828,
  "death": 1910,
  "works": [
    { "title": "Anna Karenina", "year": 1878 },
    { "title": "The Master and Margarita", "year": 1967, "posthumous": true }
  ]
}
```

- `group` must match one of the ids in the `groups` list at the top of the file.
Each person carries two categories, and each is drawn a different way:

- `group` is nationality and sets the **colour** — `russian`, `british`,
  `elsewhere`. Add one to `groups` and give it a `--series-<id>` variable in
  both `:root` blocks of `index.html`.
- `discipline` is the art form and sets the **hatching and marker shape** —
  `writer`, `composer`, `painter`. Add one to `disciplines`:

```json
{ "id": "painter", "label": "Painters", "short": "Painters",
  "texture": "hatch", "angle": 135, "marker": "square" }
```

  `angle` is the hatch direction in degrees; composers run at 45 and painters
  at 135, so the two are told apart at a glance. `marker` is `circle`,
  `diamond` or `square`. Leave `texture` out for a solid bar.

  `"on": false` starts a category switched off. Composers and painters do, so
  the chart opens at the twenty writers rather than all forty-nine rows; a line
  above the chart names whatever is hidden and disappears once everything is on.
  The same flag works on a `groups` entry.

  Keeping the two apart is what lets a German composer and a Russian one share
  the hatching while keeping their own colours.

Three colours is the hard maximum. A fourth hue cannot be separated from these
three for colourblind readers — a neutral grey was tested too and fails as
well. That is the reason for the two-dimensional scheme: colour carries
nationality, which has three values, and everything else is carried by texture
and marker shape.
- `eras` draw shaded bands with a bracketed label; `moments` draw a dashed line.

### Reign ribbons

`ribbons` holds the strips of consecutive rulers above the chart. Each segment:

```json
{ "label": "Catherine the Great", "short": "Catherine II",
  "start": 1762, "end": 1796, "note": "shown on hover" }
```

- `short` is used when the bar is too narrow for the full name.
- `lane` puts a segment on a second row within the same ribbon, for a period
  nested inside a reign — that is how the Regency sits under George III.
- `accent` gives a segment the warm tint, to mark it out from the alternating greys.
- The Russian ribbon runs unbroken from Michael I (1613) to Gorbachev, with a second
  row beneath marking the Romanov dynasty, the Civil War and the Soviet Union.
  The whole line is in the file. By default the chart
  only draws as far back as the writers reach; the **To 1613** button
  stretches it to the whole dynasty.

## Running it locally

The page loads `data.json` over HTTP, so open it through a server rather than
double-clicking the file:

```sh
python3 -m http.server
# then visit http://localhost:8000
```

## Publishing

This is served as a folder inside the Slow Read Almanac repo, so it sits on the
same domain at a path of its own:

```
slow-read-almanac/
├── index.html          the almanac
├── app.js
├── reads.json
├── CNAME
└── lifespans/          this project
    ├── index.html
    ├── app.js
    └── data.json
```

Commit the folder and it is live at `https://slowreadalmanac.com/lifespans/`.
No DNS change, no second Pages site, no new CNAME — the existing one covers the
whole domain. Visiting `/lifespans` without the trailing slash redirects to it.

Everything the page loads is relative (`app.js`, `data.json`), so the folder can
be renamed or moved without editing anything. The favicon links point at the
almanac's icons at the domain root.

The `home` block in `data.json` draws the back-link above the title:

```json
"home": { "label": "The Slow Read Almanac", "url": "/" }
```

Remove it and the link disappears.

## Styling

The page is styled to match the almanac rather than standing on its own:

- it links `/styles.css`, so the almanac's tokens, buttons, masthead and panel
  styles apply here too, and a change there flows through automatically;
- a fallback copy of the tokens sits in a `<style>` block above that link, so the
  page still looks right if it is ever opened outside the site;
- the theme control writes the same `almanac-theme` key in `localStorage` as the
  almanac, so a reader's Auto/Light/Dark choice carries between the two pages;
- `#scroller` overrides the 640px cap `styles.css` puts on `.tl-scroll` — the
  calendar wants a capped scroll box, this chart wants all its rows at once.

### Series colours

`--series-russian`, `--series-british` and `--series-european` hold the hue
angles of the almanac's `--lang-1`, `--lang-4` and `--lang-10` (slate blue,
ochre, emerald), stepped up in chroma. The almanac's own values are tuned for
10px legend dots and fail colourblind separation at bar size — every three-colour
combination of them tested below the Delta E floor. These steps hold the same
hues and pass in both light and dark.

Three is the practical maximum. A fourth hue cannot be separated from these,
which is why the composers reuse the Russian blue with a hatch.

## Licence

Code: MIT. The dates and titles in `data.json` are facts, freely reusable.
