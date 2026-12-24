# Localist

One good day in a new place, planned from your taste at home and what locals rate highest.
One Expo codebase for iPhone and web. Every place, person, rating and tip in it is made-up demo data.

## Get it on your computer

You need [Git](https://git-scm.com/downloads) and [Node.js 22 or newer](https://nodejs.org).

```sh
git clone -b claude/festive-curie-75d6hi https://github.com/anish-mehta76/locals-demo.git
cd locals-demo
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
| `npm test` | Planner, ratings, privacy, trust and status tests |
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
| `src/data/` | Demo places and people, behind one interface |
| `src/ui/theme.ts` | Both visual directions, light and dark |
| `src/app/` | Screens |
| `supabase/` | Database schema, access rules and their test |

## Not built yet

- **Accounts and sync.** The app saves on the device. The Supabase schema is written and tested, but not connected.
- **Real maps.** `src/ui/city-map.tsx` draws a sketch map with real coordinates and no streets. Apple Maps and MapLibre go behind the same component.
- **Real places.** None are included, because opening hours and details need checking first.
- **Share links.** Sharing sends the plan as text. Links need the accounts work.
- **Location, offline check, landing-page scroll animation, photo-expand transition, App Store checklist, privacy and terms text.**
