import { BRAND } from '@/config/brand';
import { LEGAL } from '@/config/legal';
import { LegalPage, type Clause } from '@/features/legal';

const CLAUSES: Clause[] = [
  ['What stays on your device',
    `Your name, home neighborhood, picks, swipes, check-ins, rankings, tips, plans and settings are saved in this browser or phone. They aren’t sent to us, and we can’t see them.`,
    `We don’t ask for your phone’s location, contacts, photos or microphone. ${BRAND.name} has no ads, no analytics and no advertising trackers. We don’t sell your information or share it for advertising.`,
  ],
  ['What the website’s host sees',
    `The web version is hosted on GitHub Pages. Like any website host, GitHub receives your IP address, your browser type and the files you ask for. Places load one state at a time, so those requests show which states you open. GitHub’s privacy statement covers what it does with them.`,
  ],
  ['When you leave the app',
    `Opening a place or route in Google Maps sends Google that place or route. Links to a place’s own website take you to that website. Their privacy policies apply there.`,
    `Sharing a plan makes a text copy with its title, stops and times. It goes wherever you send it, and we can’t take it back.`,
  ],
  ['Sample people',
    `The friends, ratings and tips from other people are made up. Nothing you add is shown to anyone else, whatever you choose under “Who sees your map and lists”.`,
  ],
  ['Deleting it',
    `Open You, then Account, then Delete account. That clears what the demo saved on this device. Clearing this site’s data in your browser, or deleting the app, does the same.`,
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
  return <LegalPage title="Privacy" intro={`This is the demo of ${BRAND.name}, run by ${LEGAL.owner} (“we”). It has no accounts, and what you do in it stays on your device.`} clauses={CLAUSES} />;
}
