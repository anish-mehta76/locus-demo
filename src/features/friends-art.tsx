import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

const INK = '#0F1720', PAPER = '#FFFDF7';
/** One card comes out on top of the others, with everyone's yes on it. */
const Pick = () => <Svg width={92} height={84} viewBox="0 0 92 84">
  <G transform="rotate(-16 34 46)"><Rect x={12} y={16} width={42} height={56} rx={8} fill="#FFE6D3" /></G><G transform="rotate(15 60 46)"><Rect x={38} y={16} width={42} height={56} rx={8} fill="#D9EFFA" /></G>
  <Rect x={24} y={8} width={46} height={62} rx={9} fill={PAPER} /><Rect x={30} y={14} width={34} height={28} rx={5} fill="#4FA38F" /><Path d="M30 36L40 25L48 33L54 28L64 37V37Q64 42 59 42H35Q30 42 30 37Z" fill="#1D4252" />
  <Path d="M47 62C40 57 38 53.5 38 51A4.6 4.6 0 0 1 47 49A4.6 4.6 0 0 1 56 51C56 53.5 54 57 47 62Z" fill="#FF5A36" />
</Svg>;
/** A route with a yes, a yes and a no along it. */
const Vote = () => <Svg width={92} height={84} viewBox="0 0 92 84">
  <Path d="M16 68C14 42 46 60 46 40S78 40 76 16" stroke={INK} strokeWidth={4.5} strokeDasharray="1 8" strokeLinecap="round" fill="none" />
  {([[16, 66, '#3FAE73', 1], [46, 42, '#3FAE73', 1], [76, 18, '#FF5A36', 0]] as const).map(([x, y, c, yes]) => <G key={x}><Circle cx={x} cy={y} r={14} fill={PAPER} /><Circle cx={x} cy={y} r={10.5} fill={c} /><Path d={yes ? `M${x - 4.5} ${y + 0.5}L${x - 1.2} ${y + 3.8}L${x + 5} ${y - 3.5}` : `M${x - 3.6} ${y - 3.6}L${x + 3.6} ${y + 3.6}M${x + 3.6} ${y - 3.6}L${x - 3.6} ${y + 3.6}`} stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" /></G>)}
</Svg>;
/** One list, with lines from different people. */
const List = () => <Svg width={92} height={84} viewBox="0 0 92 84">
  <Rect x={14} y={6} width={64} height={72} rx={10} fill={PAPER} />
  {([['#FF7F5E', 62], ['#4FA38F', 56], ['#8E6BE0', 65]] as const).map(([c, x], i) => <G key={c}><Circle cx={28} cy={23 + i * 19} r={6.5} fill={c} /><Path d={`M41 ${23 + i * 19}H${x}`} stroke={INK} strokeOpacity={0.3} strokeWidth={4.5} strokeLinecap="round" /></G>)}
  <Circle cx={76} cy={70} r={12} fill={INK} /><Path d="M76 64.5V75.5M70.5 70H81.5" stroke="#CDF24E" strokeWidth={3} strokeLinecap="round" />
</Svg>;
const ART = { pick: Pick, vote: Vote, list: List };
export type WayId = keyof typeof ART;
/** Told apart by what you end up with, and when you'd want it. Used wherever one of them is named. */
export const WAYS: Record<WayId, { title: string; when: string; line: string; bg: string }> = {
  pick: { title: 'Pick one place', when: 'For right now', line: 'Everyone swipes the same places. Go where you all said yes.', bg: '#FFC9A8' },
  vote: { title: 'Vote on a day', when: 'For a day you’ve planned', line: 'Friends say yes or no to each stop. You make the changes.', bg: '#A9DDEB' },
  list: { title: 'Build a list', when: 'For a trip or someday', line: 'Everyone adds places. Sort them into days when you’re ready.', bg: '#D9CCF7' },
};
export const WayArt = ({ id }: { id: WayId }) => { const Art = ART[id]; return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Art /></View>; };
