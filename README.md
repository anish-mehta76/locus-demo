# Locus

One good day in a new place, planned from your taste at home and what locals rate highest.
One Expo codebase for iPhone and web.

Website: https://anish-mehta76.github.io/locus-demo/ (updates on every push to `main`)

The US places are real: every state, 789 cities, and all five boroughs of New York. The people and their scores are samples,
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
| `src/ui/theme.ts` | Colors and type, light and dark |
| `scripts/places/` | How the place data is made |
| `src/app/` | Screens |
| `supabase/` | Database schema, access rules and their test |

## The place data

Places come from [Overture Maps](https://overturemaps.org), an open map dataset. Google's terms don't allow
storing its place database, so each place links to Google Maps for hours, photos, reviews and directions instead.

Opening hours, prices and visit lengths are typical values for that kind of place, set in `src/config/kinds.ts`.
Neighborhood borders are approximate: each point belongs to the nearest neighborhood center.

To rebuild with a newer release (Python with `pandas`, `pyarrow`, `scipy`, `shapely`), run these from an empty folder.
Set the release name in `overture.py` first.

```sh
python ../locus-demo/scripts/places/pull_areas.py
python ../locus-demo/scripts/places/pull.py
python ../locus-demo/scripts/places/pull_fame.py
python ../locus-demo/scripts/places/build.py ../locus-demo/public/data
```

Credits: © OpenStreetMap contributors and the Overture Maps Foundation (places CDLA-Permissive 2.0, city and
neighborhood areas ODbL). State shapes: US Census Bureau. World map: Natural Earth.

## Not built yet

- **Accounts and sync.** The app saves on the device. The Supabase schema is written and tested, but not connected.
- **Streets on the map.** `src/ui/city-map.tsx` draws real borders and coordinates without streets. Apple Maps or Google Maps can go behind the same component.
- **Live Google details in the app** (photos, today's hours). This needs your own Google Places API key, kept on a server.
- **Share links.** Sharing sends the plan as text. Links need the accounts work.
- **Location, offline check, landing-page scroll animation, photo-expand transition, App Store checklist, privacy and terms text.**
