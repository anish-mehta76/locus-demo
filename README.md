# Locus

One good day in a new place, planned from your taste at home and what locals rate highest.
One Expo codebase for iPhone and web.

Website: https://anish-mehta76.github.io/locus-demo/ (updates on every push to `main` of the public `locus-demo` repository)

The website has real accounts, friends and ratings, kept in Supabase. Live Google details are off there: see `EXPO_PUBLIC_GOOGLE` in `.github/workflows/website.yml`,
and the server answers only the people listed in `GOOGLE_TESTERS`.

The US places are real: every state, 887 cities and areas, and all five boroughs of New York. Signed in, you see real people
and their ratings only. Without an account, or looking around as Sam, the people and scores are samples and the app says so. Shanghai's places are invented.
To drop the sample people, set `SAMPLE_PEOPLE` to `false` in `src/config/rules.ts`.

## Get it on your computer

You need [Git](https://git-scm.com/downloads) and [Node.js 22.18 or newer](https://nodejs.org).

```sh
git clone https://github.com/anish-mehta76/locus-demo.git
cd locus-demo
npm install
npm run demo
```

The app opens at http://localhost:8082 with a practice database on your computer. Make an account with any email you like.
`npm run web` runs it without accounts, at http://localhost:8081. To get later changes, run `git pull` in the same folder.

## Run it on your iPhone

1. Install **Expo Go** from the App Store. The project uses Expo SDK 58.
2. Put the phone and computer on the same Wi-Fi.
3. Run `npm start` and scan the QR code with the Camera app.

If Expo Go says the project is incompatible, its App Store version is on a different SDK. Expo's fix is
[`eas go`](https://expo.fyi/deploy-expo-go-testflight), which needs an Apple Developer membership.

## Connect a real Supabase project (free)

1. At [supabase.com](https://supabase.com), make an account and a new project on the **Free** plan. Keep the database password somewhere safe.
2. In the project, open **Authentication > Sign In / Providers > Email** and turn off **Confirm email**. The built-in mail service only
   writes to your own team and sends about two emails an hour. Turn it back on, with your own mail service, before real people join.
3. Copy `.env.example` to `.env.local` and fill in the project URL and **publishable** key from the project's **Connect** button.
4. Send the tables and places up. The project ref is the part of the URL before `.supabase.co`:

   ```sh
   npm run seed
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote --include-seed
   ```
5. Run `npm run web`, or `npm start` for a phone. Restart it if it was already running.

The places take about 100 MB of the free plan's 500 MB. After a map update, and before publishing it, run `npm run seed` and then `npm run seed:push`. The last command above only loads places the first time.
   An account can't save a place the database doesn't have. `npm run seed:push -- --check` only compares them.

### Keep fake accounts out

The app is ready for the first and last of these. Each stays off until you switch it on in Supabase.

**Passwords.** In Supabase, open **Authentication > Sign In / Providers > Email** and set the minimum password length to 8. The app asks for 8, but only Supabase can insist.

**A robot check** waits until the iPhone app can have one too. Supabase would ask for it there as well, and nobody could sign in.

**Confirming email addresses** (needs a mail service, and a domain of your own to send from):

1. Set up the mail service and add it in Supabase under **Authentication > Emails > SMTP Settings**. Test it with "Forgot your password?".
2. Under **Authentication > URL Configuration**, check that the website's address is the site URL and in the redirect list.
3. Turn on **Confirm email**, then make a test account. Leave the confirmation email's link as `{{ .ConfirmationURL }}`.

The link signs people in only in the browser where they made the account. Anywhere else it confirms the address and asks them to sign in, so a confirmation link sent by someone else can't put you in their account.

## Turn on live Google details (free)

"Check today's hours" on a place page asks Google for that day's hours and rating. Without a key, `npm run demo` shows made-up ones, labeled as such.

1. Get a [Maps Demo Key](https://developers.google.com/maps/demo-key) with a personal Google account. It needs no billing. If you're asked to set up billing, that's the regular key, so stop there.
2. Copy `supabase/functions/.env.example` to `supabase/functions/.env` and put the key after `GOOGLE_PLACES_KEY=`. Never put it in `.env.local`, which ends up in the app.
3. Restart `npm run demo` to try it on your computer. For a real Supabase project, send up the key and the function:

   ```sh
   npx supabase db push --remote
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy google-details --use-api
   ```

How it stays free and within Google's rules:

- One tap is one request. `GOOGLE_DAILY_LIMIT` (30) stops the rest for the day, for everyone together. The Demo Key stops at 100 a day by itself.
- If you ever switch to a regular key, set a daily quota in Google's console too, and keep the limit at 30: beyond 1,000 a month, hours and ratings cost money.
- Google's details have pages to themselves because its terms don't allow them with or near a map that isn't Google's. Only Google's place ids are saved.
- Its ratings never go into our scores or the planner, because the terms don't allow building new content from them. Locals, Friends, Everyone and trusted
  friends decide the plan. "Check the ratings and hours" on a plan then shows Google's view beside them, and the person decides what to swap.
- Only the user ids in `GOOGLE_TESTERS` can use it, and nobody can while that's empty. Copy yours from **Authentication > Users** in Supabase, then send the secrets again.
- The Demo Key is for testing, not for a public launch.

## Turn on concerts and shows (free)

Concerts and shows from Ticketmaster can go in a day the way games do. They're off until you switch them on. `npm run demo` shows made-up ones, and each name starts with "Sample".

1. At [developer.ticketmaster.com](https://developer.ticketmaster.com), make a free account. Copy the **Consumer Key** of the app it makes for you.
2. Copy `supabase/functions/.env.example` to `supabase/functions/.env`, if you haven't yet, and put the key after `TICKETMASTER_KEY=`. Never put it in `.env.local`, which ends up in the app.
3. Restart `npm run demo` to try it on your computer with real events. For a real Supabase project, send up the table, the key and the function:

   ```sh
   npx supabase db push --remote
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy events --use-api
   ```
4. Switch it on in the app: `EXPO_PUBLIC_EVENTS=on` in `.env.local`, and `EXPO_PUBLIC_EVENTS: 'on'` under `npm run preview` in `.github/workflows/website.yml` for the website. Publish again.

How it stays free and within Ticketmaster's rules:

- Only signed-in people get them, and the app sends just the city and the date. Ticketmaster sees the server, never the person.
- Each city and date is one request, shared by everyone for three hours and then deleted. `EVENTS_DAILY_LIMIT` (1,000) stops the rest for the day. Ticketmaster allows 5,000 a day.
- Its [terms](https://developer.ticketmaster.com/support/terms-of-use/) allow keeping events only for a reasonable time, and don't allow earning money from the API. A day someone saves keeps the event's name, time and link. If an owner asks for an event to come down, it has to be gone within 24 hours.
- Only events with a set start time, tickets on sale and a venue on our map show up. Lengths are estimates: see `SHOW_MINUTES` in `src/config/rules.ts`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run web` / `npm start` | Run in a browser / on a phone |
| `npm test` | Ranking, planner, scores, privacy, database, flight and data tests |
| `npm run typecheck` | TypeScript |
| `npm run export:web` | Build the website into `dist` |
| `npm run preview` | Build a copy in `dist-preview` that runs from any folder |
| `npm run demo` | Run with accounts, using a practice database on this computer |
| `npm run demo:reset` | The same, after erasing that database |
| `npm run seed` | Write every place to `supabase/seed.sql`, ready to import |
| `npm run seed:push` | Load them into your Supabase project and check they all arrived |

## Where things are

| Path | What |
| --- | --- |
| `src/config/brand.ts` | The name (also in `app.json`) |
| `src/config/rules.ts` | Every tunable number: levels, travel limits, scoring weights |
| `src/logic/` | Taste, ratings, scoring, itinerary. No UI, fully tested |
| `src/logic/ranking.ts` | Three piles, then "which would you go back to first?", only ever within one category |
| `src/data/` | Places, sample people and map shapes, behind one interface |
| `public/data/` | One file of places per state, loaded when needed |
| `src/features/flight*` | The flight across the map |
| `src/config/tags.ts` | Outing types (restaurants, drinks, shows…) and what each place is good for |
| `src/logic/find.ts` | Search, filters and sorting |
| `src/logic/options.ts` | The different days offered for one trip |
| `src/logic/learn.ts` | What saves, skips, visits and "which would you return to?" say about someone, fading with age |
| `src/logic/confidence.ts` | Whether a pick is backed by what someone told us, or a guess |
| `src/config/company.ts`, `src/config/arc.ts` | What changes for a date or a group, and the shape of a day |
| `src/logic/why.ts` | What each stop is for, and why it was picked |
| `src/data/streets.ts`, `src/logic/street-route.ts` | Streets from OpenFreeMap, and walking routes worked out on the device |
| `src/logic/hours.ts` | Whether hours are live, listed, typical or unknown |
| `src/data/photos.ts` | Free photos from Wikimedia Commons, with credit |
| `src/logic/share.ts` | Plans packed into a link |
| `src/logic/overlap.ts` | Where two people's tastes meet |
| `src/logic/live-day.ts`, `src/features/day-now.tsx` | A saved day while it's on, when to leave, reminders, and "How was it?" after |
| `src/logic/swaps.ts`, `src/logic/rain.ts` | Three places nearby to swap in, and a dry version of a wet day |
| `src/data/weather.ts` | Forecasts from the National Weather Service (api.weather.gov): free, no key, US only, about six days ahead |
| `src/data/reminders.ts` | Reminders set on the phone. The website offers a calendar file instead |
| `src/ui/look.ts`, `src/ui/theme.ts`, `src/features/appearance.tsx` | How the app looks on this device: light or dark, high contrast, text size, bold text, reduced motion. Use `t.c`, `useStill` and `useFontScale`, and every option follows |
| `src/features/friends-art.tsx`, `friends-together.tsx`, `friends-people.tsx` | The Friends page. `WAYS` names the three things to do together (pick one place, vote on a day, build a list), so they read the same everywhere |
| `src/ui/logo.json`, `src/ui/splash.tsx` | The loading screen. `assets/images/splash.png` is the same picture for the iPhone's launch screen, so change them together |
| `public/sw.js` | Offline use on the website |
| `src/logic/friend-guides.ts` | Friends' guides: public ones from real friends, made-up ones from sample friends |
| `src/store/people.ts`, `friends.ts` | Real friends, ratings and averages, held in memory, and what you can do with them |
| `supabase/migrations/0005_people.sql` | Who can see what, and how averages avoid giving a private rating away |
| `supabase/migrations/0006_history.sql` | Visit dates and answers to "which would you go back to?", private to each person |
| `supabase/migrations/0008_categories.sql` | Scores worked out within each category, to match the app |
| `src/config/sounds.json` | Swipe sounds. Run `node scripts/make-sounds.mjs` after a change |
| `src/ui/theme.ts` | Colors and type, light and dark |
| `scripts/places/` | How the place data is made |
| `src/app/` | Screens |
| `src/store/sync.ts` | Keeps the device and the account in step |
| `src/logic/merge.ts` | What happens when two devices both changed something |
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

The app always says how sure it is about hours: live (from Google, when switched on), listed (from OpenStreetMap, possibly out of date),
typical (a guess from the kind of place) or unknown. Live hours are off and `place-hours` isn't deployed. Before switching
it on, read the two rules at the top of `supabase/functions/place-hours/index.ts`. Like `google-details`, it answers only the accounts in `GOOGLE_TESTERS`, within the same daily limit.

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

Last, clean up, in this order. Each step can be run again safely:

```sh
python scripts/places/chains.py public/data     # chains, companies listed instead of the restaurant they own, twins; tidies "Sal's Pizza LLC"
python scripts/places/labels.py public/data     # kinds a place's own name contradicts, and places whose name says they closed
python scripts/places/fixes.py public/data      # corrections made by hand, from fixes.json
python scripts/places/stations.py public/data <raw>   # where a day can start
python scripts/places/catalog.py <old public/data> public/data   # keeps anything people may have saved
```

Add `list` to the first two to see the changes without making them. `labels.py` leaves well-known places and unclear names alone, so correct those in `fixes.json`:
a wrong pin, a new name, another kind, a place that's gone, or one that's missing.

Places taken out aren't deleted. They stay in the state file under `x`, where a saved place or an old plan can still find them by id. Search, maps, plans and counts leave them out.
A place whose name or pin changed gets a new id, and `moved.json` leads the old one there.

Stations come from OpenStreetMap, ranked by Wikidata, and airports from [OurAirports](https://ourairports.com/data/) (public domain). `stations.py <public/data> pull <raw>` downloads them. The biggest cities' lists are picked by hand at the top of the script.

Small towns only come in if they are listed in `cities.py`: `COLLEGE` has the ones beside a top 100 university (`tests/colleges.test.ts` checks
that every one of those schools has a town).

To add cities that are missing without touching the others, put `us_place:usplace` from the Census in `borders/` as well and run
`cities.py <public/data>`, `pull.py pl raw/boxes.json`, `build.py <public/data> add`, `borders.py borders <public/data> new`,
`outlines.py borders <public/data> new`, then the steps above from `famous_pull.py` on.

Hand corrections for the three New York areas' build live in `metro_fixes.json`: places to add, skip, rename or move to another kind. Walks and rides live
in `walks.json`, with their paths traced from OpenStreetMap.

Credits: Map tiles by OpenFreeMap, © OpenMapTiles. Photos: Wikimedia Commons, credited on each one. © OpenStreetMap contributors and the Overture Maps Foundation (places CDLA-Permissive 2.0, city and
neighborhood areas ODbL; walks and New York opening hours ODbL). Landmarks: Wikidata (CC0). Airports: OurAirports (public domain). State, town and neighborhood shapes: US Census Bureau (public domain) and NYC Open Data. World map: Natural Earth.

## Not built yet

- **Someone to read reports.** Reported tips are saved in the `reports` table, which you can open in Supabase. Nobody is alerted and nothing is taken down by itself.
- **Reset emails for everyone, and Google or Apple sign-in.** "Forgot your password?" works, but Supabase's built-in mail only goes to your own project team, about two an hour. Connect your own mail service
  under **Authentication > Emails** for everyone else. In **Authentication > URL Configuration**, the Site URL has to be the website's address, or the links open the wrong page.
- **Google photos and reviews in the app.** The free Demo Key doesn't include them, so places link to Google Maps for those.
- **Editing a day together.**
- **Transit and driving directions.** Walks follow real streets. Rides are estimates, drawn as dashed lines, with a link to Google Maps.
- **Opening shared links in the iPhone app.** They open the website for now.
- **App Store checklist.**
- **Privacy and terms details.** The text is written. Fill in the names and dates in `src/config/legal.ts`, and have a lawyer read both pages before launch.

### Restaurant coverage and sports schedules

After rebuilding the base places and walks, run `python3 scripts/places/expand.py public/data raw/pl.parquet` with the Overture Places extract from the same release, PyArrow, NumPy and Shapely 2. This regenerates the supplemental city rows and cuisine tags, preserving existing place IDs. Use `npm run seed` for the local SQL export. Cuisine choices apply to one day. Learned preferences come from the existing taste history.

The US day planner queries public ESPN scoreboards for the selected date. It sends the date and league, with no user location or preferences. The calendar asks by month, except college football, which ESPN only answers by week. "Not for me" on a game skips that game alone. Games require a matching stadium and state, scheduled status, confirmed future local start and room for an estimated duration. City time zones are in `src/data/zones.json`. A missing feed or venue match means no game recommendation. Ticket availability, actual finish times and cancellations are not guaranteed. Tour links open the venue's calendar. Only enter a tour time after confirming it with the venue.

The expansion step excludes known dining chains. Run the clean-up steps above after it, then regenerate the seed. The normalized brand list uses [Name Suggestion Index](https://github.com/osmlab/name-suggestion-index) 9.0.20261121 US dining brands and additional aliases (see `scripts/places/chain-names.LICENSE.md`). Independent fast food remains eligible.
