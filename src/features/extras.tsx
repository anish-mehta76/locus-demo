import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { ACCOUNTS } from '@/data/account';
import { inviteMessage } from '@/data/invite';
import { send, whole } from '@/data/send';
import { BANNERS, extra, isOpen, readBanner, readRing, RINGS, toGo, type BannerId, type ExtraId } from '@/logic/extras';
import { useStore, useWorld } from '@/store';
import { useSync } from '@/store/sync';
import { Lock } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** How many friends they have (people who follow each other), and which extras that has opened. On an account, one that has opened stays open. */
export function useExtras() {
  const real = useStore((s) => !!s.account), theirs = useStore((s) => s.friends), back = useStore((s) => s.followers), blocked = useStore((s) => s.blocked), most = useStore((s) => s.mostFriends ?? 0), sample = useWorld().friendIds.size;
  // From the saved list, which is there before their friends' details have been read.
  const n = real ? theirs.filter((f) => back.includes(f) && !blocked.includes(f)).length : sample, best = real ? Math.max(n, most) : n;
  useEffect(() => { if (real && n > most) useStore.setState({ mostFriends: n }); }, [real, n, most]);
  return { real, n, open: (id: ExtraId) => isOpen(id, best) };
}
/** Shares their invite link. Without an account there's no link to share, so it says that and goes there. */
export function InviteButton({ kind, title = 'Invite friends', style }: { kind?: 'main' | 'quiet'; title?: string; style?: object }) {
  const real = useStore((s) => !!s.account), me = useSync((s) => s.username), [said, setSaid] = useState(''), [show, setShow] = useState(false);
  if (!ACCOUNTS) return <Button kind={kind} title="Find friends" onPress={() => router.replace('/friends')} style={style} />;
  if (!real || !me) return <Button kind={kind} title={real ? 'Pick a username to invite friends' : 'Sign in to invite friends'} onPress={() => router.push('/account')} style={style} />;
  const go = async () => { const how = await send(inviteMessage(me)); setSaid({ popup: '', copied: 'Invite copied. Paste it to a friend.', failed: 'Copy it from here:' }[how]); setShow(how === 'failed'); };
  return <Col gap={8}><Button kind={kind} title={title} onPress={() => void go()} style={style} />{!!said && <T v="small" bold center>{said}</T>}{show && <T style={{ userSelect: 'text' }}>{whole(inviteMessage(me))}</T>}</Col>;
}

/** Wraps a round picture in their color. */
export function Ringed({ ring, size, children }: { ring?: string; size: number; children: ReactNode }) {
  const r = readRing(ring);
  if (!r) return children;
  const all = size + 14, rad = all / 2 - 2.5, len = 2 * Math.PI * rad, one = len / r.colors.length;
  return <View style={{ width: all, height: all, alignItems: 'center', justifyContent: 'center' }}><Svg width={all} height={all} viewBox={`0 0 ${all} ${all}`} style={{ position: 'absolute' }}>{r.colors.map((c, i) => <Circle key={c} cx={all / 2} cy={all / 2} r={rad} fill="none" stroke={c} strokeWidth={4.5} strokeDasharray={r.colors.length > 1 ? [one, len] : undefined} transform={`rotate(${-90 + (i * 360) / r.colors.length} ${all / 2} ${all / 2})`} />)}</Svg>{children}</View>;
}

const bush = (x: number, y: number, c: string, s = 1) => <Path key={`${x}`} d={`M${x - 26 * s} ${y}q-4 -${22 * s} ${14 * s} -${24 * s}q${10 * s} -${16 * s} ${24 * s} -${2 * s}q${18 * s} 0 ${14 * s} ${26 * s}z`} fill={c} />;
const SCENES: Record<BannerId, [bg: string, art: ReactNode]> = {
  hills: ['#D9EFFA', <G key="a"><Circle cx={318} cy={34} r={18} fill="#FFCB57" /><Path d="M0 78Q70 30 150 64T290 50T400 66V130H0Z" fill="#A5CEDD" /><Path d="M0 100Q90 58 190 92T400 80V130H0Z" fill="#4FA38F" /><Path d="M0 120Q130 88 250 112T400 104V130H0Z" fill="#1D4252" /></G>],
  dusk: ['#FFB79E', <G key="a"><Circle cx={92} cy={70} r={30} fill="#FFE08A" /><Path d="M0 130V74H30V56H58V84H84V48H112V78H146V62H160V28H166V14H170V28H176V62H196V84H226V52H258V74H284V40H314V80H342V58H372V76H400V130Z" fill="#8E4F7A" /><Path d="M0 130V98H44V84H70V104H120V90H152V108H210V88H240V102H296V86H330V106H366V92H400V130Z" fill="#3A2450" />{[[52, 94], [130, 100], [222, 98], [306, 96], [312, 110], [140, 114], [376, 104], [20, 110]].map(([x, y]) => <Rect key={x} x={x} y={y} width={6} height={8} fill="#FFCB57" />)}</G>],
  harbor: ['#BFE6EE', <G key="a"><Path d="M250 74V22L292 74Z" fill="#FFFDF7" /><Path d="M244 74V34L214 74Z" fill="#FF7F5E" /><Path d="M204 80H300Q294 98 280 98H226Q210 98 204 80Z" fill="#1D4252" /><Path d="M72 82V54L82 46L92 54V82Z" fill="#FF7F5E" /><Path d="M68 82H96V94H68Z" fill="#FFFDF7" /><Path d="M78 46V38H86V46Z" fill="#FFCB57" /><Path d="M0 92Q20 82 40 92T80 92T120 92T160 92T200 92T240 92T280 92T320 92T360 92T400 92V130H0Z" fill="#4FB4D8" /><Path d="M0 110Q20 100 40 110T80 110T120 110T160 110T200 110T240 110T280 110T320 110T360 110T400 110V130H0Z" fill="#2B86AC" /></G>],
  garden: ['#F1FAD3', <G key="a">{[[20, 104, '#A8E0C4', 1.6], [120, 104, '#7CCB9C', 1.9], [246, 106, '#A8E0C4', 2.1], [356, 104, '#7CCB9C', 1.8]].map(([x, y, c, s]) => bush(x as number, y as number, c as string, s as number))}{[[42, 78, '#FF5A36'], [96, 60, '#8E6BE0'], [152, 76, '#FFB931'], [212, 58, '#FF7FA5'], [270, 74, '#FF5A36'], [326, 60, '#FFB931'], [374, 78, '#8E6BE0']].map(([x, y, c]) => <G key={`f${x}`}><Path d={`M${x} ${y}V130`} stroke="#2F9A72" strokeWidth={4} />{[0, 72, 144, 216, 288].map((d) => <Circle key={d} cx={+x + 9 * Math.cos((d * Math.PI) / 180)} cy={+y + 9 * Math.sin((d * Math.PI) / 180)} r={7} fill={c as string} />)}<Circle cx={+x} cy={+y} r={5.5} fill="#FFFDF7" /></G>)}<Rect y={112} width={400} height={18} fill="#3FAE73" /></G>],
  map: ['#F4EFE2', <G key="a"><Path d="M0 30Q80 60 150 34T310 58T400 30V0H0Z" fill="#BFE6EE" /><Path d="M250 78H334V130H250Z" fill="#BFE3A8" /><Path d="M0 84H400M60 40V130M130 38V130M210 52V130M350 50V130M0 112H400" stroke="#FFFDF7" strokeWidth={9} /><Path d="M28 112H130V84H210V62H300" stroke="#FF5A36" strokeWidth={5} strokeDasharray={[1, 11]} strokeLinecap="round" fill="none" /><Circle cx={28} cy={112} r={8} fill="#4FA38F" stroke="#FFFDF7" strokeWidth={4} /><Path d="M302 66C302 66 320 48 320 35A18 18 0 1 0 284 35C284 48 302 66 302 66Z" fill="#FF5A36" /><Circle cx={302} cy={35} r={7} fill="#FFFDF7" /></G>],
  party: ['#CDF24E', <G key="a">{[[18, 24], [58, 70], [84, 18], [122, 96], [146, 44], [186, 78], [206, 20], [244, 54], [270, 100], [292, 26], [330, 68], [352, 18], [380, 92], [30, 108], [224, 110], [390, 46]].map(([x, y], i) => (i % 3 ? <Rect key={x} x={x} y={y} width={i % 2 ? 9 : 20} height={9} rx={i % 2 ? 2 : 4.5} fill={['#FF5A36', '#1D4252', '#FFFDF7', '#8E6BE0', '#4FA38F'][i % 5]} transform={`rotate(${(i * 47) % 180} ${x + 5} ${y + 5})`} /> : <Circle key={x} cx={x} cy={y} r={6} fill={['#4FB4D8', '#FF7FA5', '#FF5A36'][i % 2]} />))}</G>],
};
export function BannerArt({ id, height, radius }: { id: string; height: number; radius: number }) {
  const b = readBanner(id);
  if (!b) return null;
  return <View style={{ height, borderRadius: radius, overflow: 'hidden', backgroundColor: SCENES[b.id][0], pointerEvents: 'none' }}><Svg width="100%" height={height} viewBox="0 0 400 130" preserveAspectRatio="xMidYMax slice">{SCENES[b.id][1]}</Svg></View>;
}

/** Ring and banner, in the Edit profile sheet. Anything locked says what opens it, and a choice already made is never taken back. */
export function ChooseExtras() {
  const x = useExtras(), ring = useStore((s) => s.ring), banner = useStore((s) => s.banner), set = useStore((s) => s.set);
  return (
    <>
      <Choice id="ring" x={x} has={!!readRing(ring)}>
        <Swatch title="No ring" on={!readRing(ring)} onPress={() => set({ ring: '' })} round><View style={{ width: 31, height: 31, borderRadius: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: '#9FACB5' }} /></Swatch>
        {RINGS.map((r) => <Swatch key={r.id} title={`${r.title} ring`} on={ring === r.id} locked={!x.open('ring') && ring !== r.id} onPress={() => set({ ring: r.id })} round><Ringed ring={r.id} size={20}><View /></Ringed></Swatch>)}
      </Choice>
      <Choice id="banner" x={x} has={!!readBanner(banner)}>
        <Swatch title="No banner" on={!readBanner(banner)} onPress={() => set({ banner: '' })}><Muted>None</Muted></Swatch>
        {BANNERS.map((b) => <Swatch key={b.id} title={`${b.title} banner`} on={banner === b.id} locked={!x.open('banner') && banner !== b.id} onPress={() => set({ banner: b.id })}><View style={{ width: '100%' }}><BannerArt id={b.id} height={43} radius={10} /></View></Swatch>)}
      </Choice>
    </>
  );
}
function Choice({ id, x, has, children }: { id: 'ring' | 'banner'; /** Picked one while it was open. */ has: boolean; x: ReturnType<typeof useExtras>; children: ReactNode }) {
  const t = useTheme(), open = x.open(id);
  return <Col gap={8}><Row gap={6}><T v="small" bold>{extra(id).title}</T>{!open && <Lock size={13} color={t.c.muted} strokeWidth={2.4} />}</Row><Muted>{open ? 'Shows on your page, to anyone who can see your photo.' : `${toGo(id, x.n)}${has ? ' The one you picked is yours to keep.' : ''}`}</Muted><Row wrap gap={id === 'ring' ? 6 : 8}>{children}</Row></Col>;
}
function Swatch({ title, on, locked, round, onPress, children }: { title: string; on: boolean; locked?: boolean; round?: boolean; onPress: () => void; children: ReactNode }) {
  const t = useTheme();
  return <Press role="radio" selected={on} disabled={locked} label={locked ? `${title}, locked` : title} onPress={onPress} style={{ width: round ? 44 : 80, height: round ? 44 : 54, borderRadius: round ? 22 : 15, borderWidth: 2.5, borderColor: on ? t.c.ink : 'transparent', backgroundColor: round ? 'transparent' : t.c.surface, padding: round ? 0 : 3, alignItems: 'center' }}>{children}</Press>;
}

