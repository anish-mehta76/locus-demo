# Locus

One good day in a new place, planned from your taste at home and what locals rate highest.
One Expo codebase for iPhone and web.

Website: https://anish-mehta76.github.io/locus-demo/ (updates on every push to `main`)

The US places are real: every state, 887 cities and areas, and all five boroughs of New York. The people and their scores are samples,
and Shanghai's places are invented; the app says so. To drop the sample people, set `SAMPLE_PEOPLE` to `false` in `src/config/rules.ts`.

## Get it on your computer

You need [Git](https://git-scm.com/downloads) and [Node.js 22 or newer](https://nodejs.org).

```sh
git clone https://github.com/anish-mehta76/locus-demo.git
cd locus-demo
npm install
npm run web
```

The app opens at http://localhost:8081. To get later changes, run `git pull` in the same folder.

## Run it on your iPhone

1. Install **Expo Go** from the App Store. The project uses Expo SDK 58.
2. Put the phone and computer on the same Wi-Fi.
3. Run `npm start` and scan the QR code with the Camera app.

If Expo Go says the project is incompatible, its App Store version is on a different SDK. Expo's fix is
[`eas go`](https://expo.fyi/deploy-expo-go-testflight), which needs an Apple Developer membership.

## Commands

| Command | What it does |
| --- | --- |
| `npm run web` / `npm start` | Run in a browser / on a phone |
| `npm test` | Ranking, planner, scores, privacy, flight and data tests |
| `npm run typecheck` | TypeScript |
| `npm run export:web` | Build the website into `dist` |
| `npm run preview` | Build a copy in `dist-preview` that runs from any folder |
| `npm run test:db` | Check the database privacy rules. Set `TEST_DATABASE_URL` to an empty scratch Postgres |

## Where things are

| Path | What |
| --- | --- |
| `src/config/brand.ts` | The name (also in `app.json`) |
| `src/config/rules.ts` | Every tunable number: levels, travel limits, scoring weights |
| `src/logic/` | Taste, ratings, scoring, itinerary. No UI, fully tested |
| `src/logic/ranking.ts` | Three piles, then "which would you go back to first?" |
| `src/data/` | Places, sample people and map shapes, behind one interface |
| `public/data/` | One file of places per state, loaded when needed |
| `src/features/flight*` | The flight across the map |
| `src/config/tags.ts` | Outing types (restaurants, drinks, shows…) and what each place is good for |
| `src/logic/find.ts` | Search, filters and sorting |
| `src/logic/options.ts` | The different days offered for one trip |
| `src/logic/friend-guides.ts` | Friends' guides, made from sample ratings for now |
| `src/config/sounds.json` | Swipe sounds. Run `node scripts/make-sounds.mjs` after a change |
| `src/ui/theme.ts` | Colors and type, light and dark |
| `scripts/places/` | How the place data is made |
| `src/app/` | Screens |
| `supabase/` | Database schema, access rules and their test |

## The place data

Places come from [Overture Maps](https://overturemaps.org), an open map dataset. New York City, Westchester and
Long Island go deeper: they're checked against OpenStreetMap and Wikidata, carry real opening hours where
OpenStreetMap has them, know which places are famous, and include walks, bike rides and shopping streets.

The New York area also has written guides in `scripts/places/guide/`: what a place is like, what not to miss and a tip, plus
a line on each neighborhood. `about.py` joins them with websites, phone numbers and cuisines from OpenStreetMap into
`public/data/about-*.json`. Run it after `metro.py` with `python about.py <folder with the OpenStreetMap download> <public/data>`.
Places nobody has written up get a description made from what the data says about them (`src/logic/describe.ts`).

Google's terms don't allow storing its place database, so each place links to Google Maps for hours, photos, reviews and directions instead.

Everywhere else, opening hours are typical values for that kind of place. Prices and visit lengths always are.
Both are set in `src/config/kinds.ts`.
Neighborhood borders are our best guess, since most cities have no official ones. Each neighborhood is made of small
Census pieces that follow streets and shorelines, each given to the closest neighborhood center. In New York City they
also stay inside the city's own neighborhood areas, and in Westchester and Long Island inside each town.
`scripts/places/borders.py` builds them, as the last step after the scripts below.

To rebuild with a newer release (Python with `pandas`, `pyarrow`, `scipy`, `shapely`), run these from an empty folder.
Set the release name in `overture.py` first.

```sh
python ../locus-demo/scripts/places/pull_areas.py
python ../locus-demo/scripts/places/pull.py
python ../locus-demo/scripts/places/pull_fame.py
python ../locus-demo/scripts/places/build.py ../locus-demo/public/data
```

Then the three New York areas, which replace that build's version of them (keep the old files to carry saved places over):

```sh
for x in places towns wikidata openstreetmap counties; do python ../locus-demo/scripts/places/metro_pull.py $x; done
python ../locus-demo/scripts/places/metro.py . ../locus-demo/public/data
python ../locus-demo/scripts/places/moved.py <old public/data> ../locus-demo/public/data
```

Last, the neighborhood shapes, for every city (this one also needs `pyshp`):

```sh
mkdir borders && cd borders
census=https://www2.census.gov/geo/tiger
for x in us_bg:usbg us_county:county 36_place:place; do curl -L $census/GENZ2023/shp/cb_2023_${x%:*}_500k.zip -o ${x#*:}.zip; done
for c in 36059 36103 36119; do curl -L $census/TIGER2020PL/STATE/36_NEW_YORK/$c/tl_2020_${c}_tabblock20.zip -o b$c.zip; done
curl -L 'https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson?$limit=500' -o nta.json
curl -L 'https://data.cityofnewyork.us/resource/wmsu-5muw.geojson?$limit=60000' -o nycb.json
cd .. && python ../locus-demo/scripts/places/borders.py borders ../locus-demo/public/data
python ../locus-demo/scripts/places/outlines.py borders ../locus-demo/public/data   # city edges and finer states, for the US map up close
```

Then the sights people travel for, in every city outside the New York area (from Wikidata, ranked by how many languages have
an article on them):

```sh
python ../locus-demo/scripts/places/famous_pull.py ../locus-demo/public/data
python ../locus-demo/scripts/places/famous.py ../locus-demo/public/data
```

Small towns only come in if they are listed in `cities.py`: `COLLEGE` has the ones beside a top 100 university (`tests/colleges.test.ts` checks
that every one of those schools has a town).

To add cities that are missing without touching the others, put `us_place:usplace` from the Census in `borders/` as well and run
`cities.py <public/data>`, `pull.py pl raw/boxes.json`, `build.py <public/data> add`, `borders.py borders <public/data> new`,
`outlines.py borders <public/data> new`, then the two above.

Hand corrections live in `metro_fixes.json`: places to add, skip, rename or move to another kind. Walks and rides live
in `walks.json`, with their paths traced from OpenStreetMap.

Credits: © OpenStreetMap contributors and the Overture Maps Foundation (places CDLA-Permissive 2.0, city and
neighborhood areas ODbL; walks and New York opening hours ODbL). Landmarks: Wikidata (CC0). State, town and neighborhood shapes: US Census Bureau (public domain) and NYC Open Data. World map: Natural Earth.

## Not built yet

- **Accounts and sync.** The app saves on the device. The Supabase schema is written and tested, but not connected.
- **Streets on the map.** `src/ui/city-map.tsx` draws real borders and coordinates without streets. Apple Maps or Google Maps can go behind the same component.
- **Live Google details in the app** (photos, today's hours). This needs your own Google Places API key, kept on a server.
- **Share links.** Sharing sends the plan as text. Links need the accounts work.
- **Location, offline check, landing-page scroll animation, photo-expand transition, App Store checklist.**
- **Privacy and terms details.** The text is written. Fill in the names and dates in `src/config/legal.ts`, and have a lawyer read both pages before launch.
