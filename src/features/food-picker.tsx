import { useMemo, useState } from 'react';
import { cityCuisines, cuisineKey, cuisinesOf, searchCuisines, suggestCuisines } from '@/logic/cuisine';
import { learnKinds } from '@/logic/learn';
import { canSee } from '@/logic/ratings';
import { useKinds, useWorld } from '@/store';
import type { Place } from '@/types';
import { Chip, Col, Muted, Row, T } from '@/ui/kit';
import { useTyping } from '@/ui/use-typing';
import { SearchBox } from './shared';

const NONE: string[] = [], GREAT = 7.5, FEW = 12;
/** Cuisines the friends coming have rated highly here, from ratings they let us see. Sample friends only have a taste by category, so nothing is claimed for them. */
function useTheirs(places: Place[], party: string[]) {
  const w = useWorld(), key = party.join();
  return useMemo(() => {
    const ids = key ? key.split(',').filter((id) => canSee(w, id)) : [];
    if (!w.crowd || !ids.length) return NONE;
    const rows = places.filter((p) => cuisinesOf(p).length).flatMap((p) => w.ratings(p.id).filter((r) => ids.includes(r.userId)).map((r) => ({ cuisines: cuisinesOf(p), pull: r.score >= GREAT ? 1 : r.score < 5 ? -1 : 0 })));
    const kinds = learnKinds(rows);
    return Object.keys(kinds).filter((k) => kinds[k] >= 0.6 /* more than one place */).sort((a, b) => kinds[b] - kinds[a]);
  }, [w, places, key]);
}

/** What they're in the mood to eat: a few to start with, and a search over everything the city has. */
export function FoodPicker({ places, value, change, name, party = NONE, bare }: {
  places: Place[]; value: string[]; change: (v: string[]) => void; /** The city's name. */ name: string; /** Friends coming, by id. */ party?: string[]; /** The page has already asked. */ bare?: boolean;
}) {
  const [q, setQ] = useState(''), typing = useTyping(), /** The suggestions step aside, so what's found stays above the keyboard. */ searching = !!q.trim() || (typing && !!bare), kinds = useKinds(), all = useMemo(() => cityCuisines(places), [places]);
  // Kept as they were when this opened, so picking one doesn't move the others.
  const { mine, popular } = useMemo(() => suggestCuisines(all, kinds), [all, kinds]), liked = useTheirs(places, party);
  const theirs = useMemo(() => liked.flatMap((k) => all.find((c) => cuisineKey(c) === k) ?? []).filter((c) => !mine.includes(c)).slice(0, 3), [liked, all, mine]);
  const [had] = useState(value), found = searchCuisines(all, q);
  if (!all.length) return bare ? <Muted>We don’t know the cuisines in {name} yet, so you can skip this one.</Muted> : null;
  const rest = popular.filter((c) => !theirs.includes(c)), offered = [...mine, ...theirs, ...rest], extra = [...new Set([...had, ...value])].filter((c) => !offered.includes(c) && all.includes(c));
  const chips = (list: string[]) => <Row wrap>{list.map((c) => <Chip key={c} role="checkbox" title={c} on={value.includes(c)} onPress={() => change(value.includes(c) ? value.filter((x) => x !== c) : [...value, c])} />)}</Row>;
  return (
    <Col gap={14}>
      {!bare && <Col gap={2}><T v="item">What are you in the mood to eat?</T><Muted>You’ll see more of these in your cards and plans for this day.</Muted></Col>}
      {searching ? !!value.length && chips(value) : !!extra.length && chips(extra)}
      {!searching && !!mine.length && <Col gap={6}><Muted>Picked for your taste</Muted>{chips(mine)}</Col>}
      {!searching && !!theirs.length && <Col gap={6}><Muted>{party.length === 1 ? 'Rated highly by who’s coming' : 'Rated highly by your friends'}</Muted>{chips(theirs)}</Col>}
      {!searching && !!rest.length && <Col gap={6}><Muted>Popular in {name}</Muted>{chips(rest)}</Col>}
      {all.length > offered.length && <Col gap={10}>
        <SearchBox label="Search cuisines" placeholder="Search cuisines" value={q} onChange={setQ} />
        {!!found.length && chips(found.filter((c) => !value.includes(c)).slice(0, FEW))}
        {!!q.trim() && !found.length && <Muted>We don’t know any “{q.trim()}” spots in {name} yet. Try something close to it, or skip this and we’ll find you good food.</Muted>}
      </Col>}
    </Col>
  );
}
