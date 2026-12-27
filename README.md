# Yearwake

**See the trail your year leaves.** Yearwake turns a Google Maps Timeline export into an interactive map and a short film of your year, entirely in your browser. No account, no API key, no upload.

**Try it: [yearwake.pages.dev](https://yearwake.pages.dev)**

![Yearwake replaying a fictional sample year](src/app/opengraph-image.jpg)

- **Year Replay:** a cinematic run through your year, ending on your totals
- **Map:** routes by transport mode, clustered places, heatmap, dark and standard styles
- **Timeline:** filter by year, month, day or any range, then play it at your own pace
- **Stats:** distance, transport, cities, countries and most visited places

No export handy? Choose "Explore sample data" to try it with a fictional year.

## Get your Timeline file

Google keeps Timeline on your phone, so that is where you export it from.

### iPhone or iPad

1. Open the **Google Maps** app and tap your **profile picture**.
2. Tap **Settings**, then **Location & Privacy**.
3. Tap **Export Timeline data**.
4. Tap **Save to Files**, pick a folder, then tap **Save**.

The file is called `location-history.json`. To use it on a computer, AirDrop it to your Mac or save it to iCloud Drive.

### Android

1. Open your phone's **Settings** app (not Google Maps).
2. Tap **Location**, then **Location services**, then **Timeline**.
3. Tap **Export Timeline data**, then **Continue**.
4. Pick a folder such as Downloads, then tap **Save**. Wait for "Export complete".

The file is usually called `Timeline.json`. To use it on a computer, send it with Quick Share or a USB cable.

### Then

Open Yearwake and drop the file on the page, or click to choose it. This also works in your phone's browser.

### Can't find it?

- Update Google Maps. Menu names vary a little between versions; [Google's help page](https://support.google.com/maps/answer/6258979) has the latest.
- Timeline is stored on each phone separately. Export from the phone you carried, signed in to the account you used.
- If Timeline was never turned on, there is no history to export.
- Older Google Takeout files work too. Unzip them first.

Your export contains your home address and daily movements. Treat it like a password: don't post it or attach it to an issue.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
```

For the fastest version: `npm run build && npm start`.

## Files it reads

| Export | Shape |
| --- | --- |
| Android, `Timeline.json` | `semanticSegments` |
| iPhone, `location-history.json` | list of segments with `geo:` coordinates |
| Google Takeout, Semantic Location History | `timelineObjects` (select many months at once) |
| Google Takeout, Records.json (up to 500 MB) | `locations`; stops are derived and labelled as such |

## Privacy

- Files are parsed in a Web Worker in the tab. There is no backend and no upload.
- A Content-Security-Policy in `public/_headers` lets the page contact only itself and the map tile server.
- The tile server (OpenFreeMap) sees which map areas you view, as with any online map.
- Nothing is stored unless you tick "Keep a copy in this browser". Names you give places are kept in local storage. "Clear data" removes both.

## How numbers are decided

- **Distance** uses Google's recorded figure. It is left out when missing, when it implies an impossible speed, or when it contradicts the GPS trace. The app shows how many journeys were left out.
- **GPS glitches** (impossible jumps) appear as gaps, not lines.
- **Dashed lines** mean only the start and end were recorded.
- **Cities and countries** come from an offline GeoNames table (nearest settlement, rolled up to its metropolis within the same state). Places near a boundary can be off.
- **Place names** are missing from Google's on-device exports. The app never guesses: name places yourself, or open one in Google Maps.
- **Times** are local to where you were, including daylight saving.

## Put it online

Yearwake builds to plain files in `out/`, with no server and no secrets. The live site runs on Cloudflare Pages:

1. In Cloudflare, create a Pages project from this GitHub repository.
2. Framework preset: None. Build command: `npm run build`. Build output directory: `out`.
3. Add a variable `NEXT_PUBLIC_SITE_URL` with your site's full address. Link previews need it.

It also deploys as a Cloudflare Worker with `npm run deploy`. On another host, serve `out/` and make sure it sends the headers in `public/_headers`: they are what stops the page contacting anywhere else.

Never commit your own export. `.gitignore` covers the usual file names, but not renamed ones.

## Limits

iPhone and Takeout files are tested against small examples of each format, not full personal exports. If yours fails, open an issue describing the error, and do not attach the file: it contains your home address.

## Tests

```bash
npm test
TIMELINE_FILE=~/Downloads/Timeline.json npm test   # also checks your own export
```

`public/sample/sample-timeline.json` is fictional; rebuild it with `npm run build:sample`. `npm run record` renders the demo video from it.

Built with Claude. MIT licensed. Not affiliated with Google.

Map data © OpenStreetMap contributors, tiles by OpenFreeMap / OpenMapTiles. City data © GeoNames (CC BY 4.0).
