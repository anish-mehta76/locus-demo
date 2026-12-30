import { passingStop } from './walks';
import type { Hood, Place } from '@/types';
import { km } from './geo';

/** What it's called in a sentence, and what a visit is usually like. Used for places nobody has written up yet. */
const KIND: Record<string, [noun: string, expect: string, tip: string]> = {
  pizza: ['pizza place', 'Expect slices or whole pies, quick service and no fuss.', 'If you see squares in the window, try a corner piece.'],
  tacos: ['taqueria', 'Good for a fast, cheap meal where you can try a few things.', 'Three tacos make a meal. Start with whatever comes off the spit.'],
  noodles: ['Asian restaurant', 'Good for sharing: order a few dishes and pass them around.', 'Ask what the kitchen is known for, and get that.'],
  ramen: ['ramen shop', 'Hot bowls come out fast, which makes it a good stop between bigger plans.', 'Eat it while it’s hot.'],
  sushi: ['sushi restaurant', 'Plan on a slower meal, and a better one if you sit where you can watch.', 'Ask what’s good today before you open the menu.'],
  curry: ['curry house', 'Best shared: a few dishes, plenty of bread and rice.', 'Lunch specials are often the best deal.'],
  dumplings: ['dumpling house', 'Small plates that are meant to go around the table.', 'Order in rounds so everything arrives hot.'],
  dinner: ['restaurant', 'A proper sit-down meal, worth an hour or more.', 'Weekend evenings fill up, so book or come early.'],
  seafood: ['seafood restaurant', 'Come for the fish, and give it time.', 'Ask what came in today.'],
  steak: ['steakhouse', 'A big, slow dinner. Sides are usually made for sharing.', 'Lunch can cost a lot less than dinner.'],
  barbecue: ['barbecue place', 'Smoky, filling and better with a few people to share.', 'The best cuts can sell out, so go early.'],
  burger: ['burger place', 'Casual, filling and quick.', 'Ask for extra napkins now.'],
  sandwich: ['sandwich shop', 'Easy to eat in or carry to a park.', 'Noon to one is the crush. Come just outside it.'],
  brunch: ['brunch spot', 'Eggs, coffee and a table that’s hard to give up.', 'Weekday mornings have no line.'],
  'soul food': ['soul food kitchen', 'Comfort cooking with sides that matter as much as the main.', 'Ask what runs out first, and order that.'],
  veggie: ['vegetarian restaurant', 'Meat-free cooking that works for everyone at the table.', 'Tell them about allergies up front.'],
  coffee: ['coffee shop', 'A short break, a warm drink and a seat if you’re lucky.', 'Mid-afternoon has the most free tables.'],
  bakery: ['bakery', 'Come for something fresh to eat now, and something for later.', 'The best things go before noon.'],
  dessert: ['dessert shop', 'A sweet stop that fits after nearly anything.', 'Ask for a taste first.'],
  bar: ['bar', 'A neighborhood place for a drink before or after dinner.', 'Early evening is when you can hear each other.'],
  'wine bar': ['wine bar', 'Good for two people, a couple of glasses and a small plate.', 'Say what you usually like and let them choose.'],
  brewery: ['brewery', 'Fresh beer, big tables and usually room for a group.', 'Get a flight first, then a full glass of your favorite.'],
  club: ['nightclub', 'Loud, late and better with friends.', 'Bring ID. Tickets bought ahead are often cheaper.'],
  museum: ['museum', 'Give it an hour or two, and don’t try to see everything.', 'Many museums have a free or pay-what-you-wish time. Check theirs.'],
  gallery: ['art gallery', 'Usually free, and quick to walk through. Shows change often.', 'You can just walk in. Nobody expects you to buy.'],
  'cultural center': ['cultural center', 'What’s on changes by the week, from exhibitions to performances.', 'Look at the calendar before you go.'],
  aquarium: ['aquarium', 'Explore underwater habitats and see marine animals up close.', 'Check the schedule for keeper talks before you go.'],
  zoo: ['zoo', 'A half day outdoors, more with children.', 'Animals are most active first thing in the morning.'],
  landmark: ['landmark', 'A good stop to see up close, and to photograph.', 'Early light means fewer people in your picture.'],
  bridge: ['bridge', 'Worth seeing from the middle as well as from below.', 'It’s always windier up there than you think.'],
  'historic site': ['historic site', 'A look at how people here used to live.', 'Tours can be seasonal, so check the dates.'],
  stadium: ['stadium', 'Best on a game or show day.', 'Check the bag rules before you leave home.'],
  'amusement park': ['amusement park', 'Rides, snacks and a few hours gone.', 'Opening time on a weekday has the shortest lines.'],
  'market hall': ['food hall', 'Lots of kitchens under one roof, so nobody has to agree.', 'Walk all the way around before you order.'],
  park: ['park', 'Somewhere to walk, sit or eat what you just bought nearby.', 'Bring lunch from a place around the corner.'],
  garden: ['garden', 'Calm paths and something in bloom for much of the year.', 'Mornings are quiet and the light is better.'],
  trail: ['nature trail', 'A real walk with trees or water for company.', 'Check for ticks afterward in the warm months.'],
  beach: ['beach', 'Sand, water and as much of the day as you’ve got.', 'Parking and lifeguards are seasonal, so check both.'],
  cinema: ['movie theater', 'A good plan for tired feet or bad weather.', 'Weekday matinees are the cheap ones.'],
  music: ['live music venue', 'Different every night, so go by who’s playing.', 'The doors time isn’t the show time. Check both.'],
  theater: ['theater', 'What it’s like depends on what’s on, so check the program.', 'Ask about rush or same-day tickets.'],
  comedy: ['comedy club', 'An easy night out, with several comics in one show.', 'Sit at the back if you’d rather not be part of it.'],
  'opera house': ['opera house', 'A grand night out, even from the cheap seats.', 'The top balcony often sounds the best.'],
  books: ['bookstore', 'A slow browse, with staff who’ve read the books.', 'Look for the staff picks.'],
  records: ['record store', 'Crates to dig through and someone who knows what’s in them.', 'New arrivals are usually near the front.'],
  'music shop': ['music shop', 'Instruments on the wall and people who play them behind the counter.', 'Most will let you try something if you ask.'],
  vintage: ['vintage shop', 'Every visit turns up something different.', 'Try it on. Old sizes run small.'],
  market: ['market', 'Good for snacks, gifts and looking around.', 'Bring a bag and some cash.'],
  boutique: ['boutique', 'A small shop with a point of view.', 'Good for a quick look between other stops.'],
  gifts: ['gift shop', 'Small things that are easy to carry home.', 'Ask for a gift receipt while you’re there.'],
  'department store': ['department store', 'Everything in one place, and dry when it rains.', 'Start at the top and work down.'],
  walk: ['walk', 'Take it at your own pace.', 'Comfortable shoes matter more than the weather.'],
  'bike ride': ['bike ride', 'Mostly gentle, with places to stop.', 'Check your brakes before you set out.'],
  'shopping street': ['shopping street', 'Good for wandering without a list.', 'Side streets are where the smaller shops are.'],
};
const of = (p: Place) => (p.kind === 'noodles' && (p.more?.cuisine?.includes('Ramen') || /\bramen\b/i.test(p.name)) ? KIND.ramen : p.kind === 'steak' && /\bb\.?b\.?q\b|\bbar-?b-?q|barbe[cq]ue|smokehouse/i.test(p.name) ? KIND.barbecue : KIND[p.kind] ?? KIND.landmark);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const an = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
/** People say "in the East Village" but "in Astoria". */
const area = (name: string) => (/^((Upper|Lower) (East|West) Side|(East|West) Village|.+ District)$/.test(name) ? `the ${name}` : name);
const PLAIN = ['dinner', 'brunch', 'noodles', 'curry', 'soul food', 'veggie'];
/** "Italian restaurant", "Record store". The short answer to what a place is. */
export function whatItIs(p: Place) {
  const c = p.more?.cuisine?.[0];
  if (c && p.category === 'food' && PLAIN.includes(p.kind) && !['Diner', 'Steakhouse', 'Bagels', 'Bubble tea', 'Ice cream', 'Donuts'].includes(c)) return `${c} restaurant`;
  return cap(of(p)[0]);
}
/** The same, for the middle of a sentence: "restaurant", but still "Italian restaurant". */
const noun = (p: Place) => { const w = whatItIs(p); return w === cap(of(p)[0]) ? of(p)[0] : w; };
/** "27 West 24th Street" to "West 24th Street", when there is a street name worth saying. */
const street = (address: string) => { const m = /^\d[\d-]*[a-z]?\s+(.{4,40})$/i.exec(address.split(',')[0].replace(/\s+/g, ' ').trim()); return m && !/\b(ste|suite|fl|floor|unit|apt|fr?nt)\b|#/i.test(m[1]) ? m[1] : ''; };
const minutesOnFoot = (d: number) => Math.max(1, Math.round((d * 1.25) / 0.08));
/** The best-known place within a short walk, to help someone picture where this is. */
export function nearestKnown(p: Place, around: Place[]) {
  return around.filter((x) => x !== p && x.fame >= 2 && !x.path && x.name !== p.name).map((x) => ({ x, d: km(p, x) })).filter((x) => x.d < 1.1).sort((a, b) => a.d - b.d)[0];
}
export function describe(p: Place, hood: Hood, around: Place[] = []): { text: string; tip: string; written: boolean } {
  const [, expect, tip] = of(p), m = p.more;
  if (m?.about) return { text: m.about, tip: m.tip ?? tip, written: true };
  if (p.demo || p.path) return { text: `${p.blurb} ${expect}`, tip, written: false };
  const st = street(p.address), what = noun(p), known = nearestKnown(p, around);
  const also = m?.cuisine && m.cuisine.length > 1 ? ` The menu also leans ${m.cuisine.slice(1).join(' and ')}.` : '';
  const where = `${st ? `on ${st} ` : ''}in ${area(hood.name)}${hood.borough && !hood.name.includes(hood.borough) ? `, ${hood.borough}` : ''}`;
  return { text: [`${p.name} is ${an(what)} ${where}${m?.year ? `, dating from ${m.year}` : ''}.${also}`, expect, known ? `It’s about ${minutesOnFoot(known.d)} minutes on foot from ${/^(the|a) /i.test(known.x.name) ? known.x.name.replace(/^The /, 'the ') : known.x.name}.` : ''].filter(Boolean).join(' '), tip, written: false };
}
/** One or two sentences for a card. */
export function summary(p: Place, hood: Hood) {
  if (p.path && p.blurb) return p.blurb;
  if (p.more?.about) { const s = p.more.about.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [p.more.about]; return (s[0].length < 70 && s[1] ? s[0] + s[1] : s[0]).trim(); }
  if (p.demo || p.path) return p.blurb;
  return `${cap(an(noun(p)))} in ${area(hood.name)}. ${of(p)[1]}`;
}
/** Two or three things close by of a different sort, to turn one stop into an outing. */
export function pairings(p: Place, around: Place[], tag: (p: Place) => string, n = 4) {
  const from = p.end ?? p, used = new Set([tag(p)]);
  return around.filter(x => x !== p && !x.path && !p.waypoints?.includes(x.id))
    .map(x => {
      const pause = passingStop(p, x);
      const distance = km(pause?.point ?? from, x);
      return { x, distance, along: !!pause, v: distance - x.fame * .12 - (x.more?.about ? .15 : 0) - (pause ? .3 : 0) };
    }).filter(x => x.distance < 1.2).sort((a, b) => a.v - b.v)
    .flatMap(({ x, distance, along }) => (used.has(tag(x)) || used.size > n ? [] : (used.add(tag(x)), [{ place: x, minutes: minutesOnFoot(distance), along }])));
}
