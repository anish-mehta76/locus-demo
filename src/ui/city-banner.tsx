import { memo, useId } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { city, stateName } from '@/data';
import { hash01 } from '@/data/hash';
import { landmarks } from './landmarks';
import { T } from './kit';

// Sky, horizon, distant buildings, towers, water, glints, sun.
const palettes = [
  ['#23579A','#90E3E4','#408CB0','#102F55','#156B94','#8BE6E7','#FFF2B5'],
  ['#38235F','#F8909B','#975081','#291D49','#562E69','#FFAAA3','#FFCA86'],
  ['#90402E','#FFC679','#CE7351','#412437','#753849','#FFD18F','#FFE5A0'],
  ['#175958','#B7DBAA','#519780','#113C42','#236963','#A2E3BF','#FFF3B1'],
  ['#873D68','#FFAD83','#BB6272','#3C224B','#376585','#FFD596','#FFF1B9'],
  ['#9B422B','#FFD07F','#D57C46','#592938','#9A4430','#FFD79F','#FFF5CB'],
  ['#374785','#F3ACC3','#857AB3','#25254B','#45598E','#BCE6FF','#FFF3CA'],
  ['#3C4567','#F6BC78','#A86968','#24283D','#42566B','#F3C275','#FFF7DC'],
];
const icons: Record<string, number> = { 'chicago-il': 0, shanghai: 1, 'new-york-ny': 2 };

export const CityBanner = memo(function CityBanner({ id, title }: { id: string; title?: string }) {
  const c = city(id), chicago = id === 'chicago-il', ny = id === 'new-york-ny', sh = id === 'shanghai';
  const art = landmarks[id];
  const [sky, horizon, far, ink, water, light, sun] = palettes[art?.palette ?? icons[id] ?? Math.floor(hash01(id) * palettes.length)];
  const gradient = 'sky' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const random = (i: number) => hash01(id + '/' + i);
  const label = title ?? c.name;
  const blocks = (offset: number, base: number, scale: number) => Array.from({ length: 38 }, (_, i) => {
    const x = i * 22, y = base - Math.round((12 + random(i + offset) * 72) * scale * Math.min(1, Math.max(.16, (x - 280) / 140)));
    return `M${x} ${base}V${y}h16v5h7V${base}Z`;
  }).join('');
  const windows = (x: number, y: number, cols: number) => Array.from({ length: Math.floor((164 - y) / 7) * cols }, (_, i) =>
    random(x + i) > .48 ? `M${x + i % cols * 6} ${y + Math.floor(i / cols) * 7}h3` : '').join('');
  return <View style={{ width: '100%', aspectRatio: 4, minHeight: 108, maxHeight: 220, overflow: 'hidden', borderRadius: 22, backgroundColor: sky }}>
    <Svg width="100%" height="100%" viewBox="0 0 800 200" preserveAspectRatio="none">
      <Defs><LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={sky}/><Stop offset="0.85" stopColor={horizon}/>
      </LinearGradient></Defs>
      <Rect width={800} height={200} fill={`url(#${gradient})`}/>
      <Circle cx={sh ? 548 : 621} cy={98} r={56} fill={sun}/>
      <Path d="M324 77h80m-42-8h62m264-22h83m-52-7h43M260 126h113" stroke={sun} strokeWidth={3} opacity={.52} strokeLinecap="round"/>
      {art?.ridge && <Path d={art.ridge + 'V173H270Z'} fill={far} opacity={.72}/>}
      <Path d={blocks(0, 169, art ? .65 : 1.12)} fill={far}/>
      <G fill={ink}>
        {art && <>
          <Path d={art.silhouette}/>
          {art.detail && <Path d={art.detail} fill="none" stroke={light} strokeWidth={2.5} strokeLinejoin="round"/>}
          {art.palms && [0, 1].map(i => <Path key={i} transform={i ? 'translate(229 54) scale(.78)' : undefined}
            d="M675 173Q704 110 682 59Q655 61 642 87Q640 56 668 50Q645 40 627 51Q643 24 676 42Q672 22 650 16Q674 9 686 39Q704 9 730 25Q707 23 697 44Q731 30 742 62Q721 47 701 53Q728 63 719 90Q712 67 690 59Q712 112 689 173Z"/>)}
        </>}
        {chicago && <>
          {/* Willis Tower and the tapered, cross-braced Hancock Center */}
          <Path d="M437 171V100h12V63h12V36h29v41h12v47h9v47ZM642 171l10-102h29l10 102Z"/>
          <Path d="M466 37V10m18 27V13M656 71V43m21 28V40" stroke={ink} strokeWidth={3}/>
          <Path d="M462 39v120m29-81v84M450 66v93M654 74l28 29h-32l35 33h-38l39 30m-7-92-29 29 35 33-38 30" stroke={light} strokeWidth={2} fill="none" opacity={.7}/>
          <Path d={windows(466, 44, 4)} stroke={sun} strokeWidth={2}/>
          <Path d="M553 171V91h8V79h21v12h8v80Z"/>
          <Path d="M565 88v75m8-75v75m8-75v75" stroke={far} strokeWidth={3}/>
        </>}
        {sh && <>
          {/* Oriental Pearl, World Financial Center, and the twisting Shanghai Tower */}
          <Path d="M464 170l25-59 25 59m-25-59V23" stroke={ink} strokeWidth={6} fill="none"/>
          <Path d="M483 170V58h12v112M574 170l9-116h33l10 116Z"/>
          <Path d="M588 61h23l-3 15h-17Z" fill={horizon}/>
          <Circle cx={489} cy={114} r={22}/><Circle cx={489} cy={65} r={13}/><Circle cx={489} cy={33} r={5}/>
          <Path d="M472 111q17-7 34 0m-33 8q16-6 32 0m-25-54h18" fill="none" stroke={light} strokeWidth={3}/>
          <Path d="M635 170Q659 88 646 29q16-10 34-6 12 57 11 147Z"/>
          <Path d="M646 164Q685 78 677 26M655 37l23-7" fill="none" stroke={light} strokeWidth={3}/>
          <Path d={windows(587, 85, 5)} stroke={light} strokeWidth={2}/>
        </>}
        {ny && <>
          {/* Empire State, Chrysler crown and the Brooklyn Bridge */}
          <Path d="M420 170v-63h9V78h8V58h8V42h8v16h8v20h8v29h10v63ZM535 170V92l6-8q0-13 11-24 11 11 11 24l6 8v78Z"/>
          <Path d="M449 47V12m103 50V40" stroke={ink} strokeWidth={3}/>
          <Path d="M542 87l10-9 10 9m-22 9 12-9 12 9m-19-18 7-8 7 8" stroke={sun} strokeWidth={2} fill="none"/>
          <Path d={windows(436, 82, 5) + windows(542, 104, 4)} stroke={sun} strokeWidth={2}/>
        </>}
        <Path d={blocks(100, 173, art ? .32 : chicago || sh || ny ? .55 : .86)}/>
        <Path d="M0 167H800v9H0Z"/>
      </G>
      <Rect y={175} width={800} height={25} fill={water}/>
      {art?.dry ? <Path d="M0 175H800V200H0Z" fill={ink}/> : <Path d={Array.from({length: 52}, (_,i) => `M${Math.round(random(200+i)*800)} ${178+i%7*3}h${6+i%9*3}`).join('')} stroke={light} strokeWidth={2} opacity={.52}/>}
      {ny && <G stroke={ink} fill="none">
        <Path d="M560 163L800 144" strokeWidth={7}/>
        <Path d="M654 176V104h22v72m72 0V86h18v90" strokeWidth={7}/>
        <Path d="M550 159Q629 145 654 101Q715 171 749 83Q773 119 810 123" strokeWidth={3}/>
      </G>}
      {chicago && <Path d="M315 171h48l-8 7h-33ZM340 168v-32l-20 32Zm4 0v-24l13 24Z" fill={sun}/>}
      <Path d="M0 0H322L265 200H0Z" fill={sky} opacity={.8}/>
    </Svg>
    <View pointerEvents="none" style={{ position: 'absolute', left: '4%', width: '34%', top: 0, bottom: 0, justifyContent: 'center' }}>
      <T v="small" bold color="#FFFFFF" style={{ letterSpacing: 1.4, fontSize: 11 }} lines={1}>{(sh ? 'China' : title ? c.name : stateName(c.state)).toUpperCase()}</T>
      <T v="heading" color="#FFFFFF" style={{ fontSize: label.length > 10 ? 17 : 23, lineHeight: 26 }} lines={2}>{label}</T>
    </View>
  </View>;
});
