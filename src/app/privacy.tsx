import { BRAND } from '@/config/brand';
import { LEGAL } from '@/config/legal';
import { LIVE_HOURS_ON } from '@/data/live-hours';
import { LegalPage, type Clause } from '@/features/legal';

const CLAUSES: Clause[] = [
  ['What stays on your device',
    `Your name, home neighborhood, picks, swipes, check-ins, rankings, tips, plans and settings are saved in this browser or phone. They aren’t sent to us, and we can’t see them.`,
    `We don’t ask for your contacts, photos or microphone. ${BRAND.name} has no ads, no analytics and no advertising trackers. We don’t sell your information or share it for advertising.`,
  ],
  ['What the website’s host sees',
    `The web version is hosted on GitHub Pages. Like any website host, GitHub receives your IP address, your browser type and the files you ask for. Places load one state at a time, so those requests show which states you open. GitHub’s privacy statement covers what it does with them.`,
    `So it works without a connection, the website also keeps a copy of itself, the places you’ve opened and some map tiles in your browser.`,
  ],
  ['Your location',
    `If you tap “Use my location” or choose to start a day where you are, your browser or phone asks you first. We use the answer on your device to find places close by. It isn’t saved, and it isn’t sent to us or to the services below. Your browser or phone may use its own maker’s service to work out where you are.`,
    `If you start a day from where you are, the plan keeps the closest place on our map as its starting point, not your position. The app works the same without location.`,
  ],
  ['Maps and photos',
    `Street maps come from OpenFreeMap. To draw one, the app asks it for the map squares you’re looking at, so it can see that area, your IP address and your browser type.`,
    `Photos of places come from Wikipedia and Wikimedia Commons. To find one, the app sends the place’s position on the map, and sometimes its name. Wikimedia sees that along with your IP address and browser type. It never gets your own location from us.`,
  ],
  ...(LIVE_HOURS_ON ? [['Live opening hours',
    `When you open a place, the app sends its name and position through our server to Google Maps to get today’s hours. Google sees our server, not you. Our server sees your IP address for a moment to stop overuse, and we don’t keep a record of what you looked up. Our server is run by Supabase, which may keep short technical logs.`,
  ] as Clause] : []),
  ['When you leave the app',
    `Opening a place or route in Google Maps sends Google that place or route. Links to a place’s own website take you to that website. Their privacy policies apply there.`,
    `Sharing a plan makes a link or a text copy. The link itself holds the plan: its name, city, stops, times and settings, and your first name only if you add it. It leaves out where you start and end, your taste and your friends. Browsers don’t send that part of a link to the website’s host, so we never receive it. Anyone who has the link can read it, and we can’t take it back.`,
  ],
  ['Sample people',
    `The friends, ratings and tips from other people are made up. Nothing you add is shown to anyone else, whatever you choose under “Who sees your map and lists”.`,
  ],
  ['Deleting it',
    `Open You, then Account, then Delete account. That clears what you saved in the demo on this device. The offline copy of the website and map stays until you clear this site’s data. Clearing this site’s data in your browser, or deleting the app, removes everything.`,
    `We don’t have a copy, so we can’t bring it back.`,
  ],
  ['Children',
    `${BRAND.name} isn’t for children under 13.`,
  ],
  ['Changes and contact',
    `If we change this policy, we’ll update the date at the top. A version with accounts would collect more, and would have its own policy.`,
    `Questions go to ${LEGAL.owner} at ${LEGAL.email}.`,
  ],
];
export default function Privacy() {
  return <LegalPage title="Privacy" intro={`This is the demo of ${BRAND.name}, run by ${LEGAL.owner} (“we”). It has no accounts, and what you save in it stays on your device unless you share it.`} clauses={CLAUSES} />;
}
