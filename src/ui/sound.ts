import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
/* eslint-disable @typescript-eslint/no-require-imports */
const FILES = {
  tick: require('../../assets/sounds/tick.wav'), like: require('../../assets/sounds/like.wav'), dislike: require('../../assets/sounds/dislike.wav'),
  unseen: require('../../assets/sounds/unseen.wav'), undo: require('../../assets/sounds/undo.wav'), done: require('../../assets/sounds/done.wav'),
};
export type Sound = keyof typeof FILES;
const players = new Map<Sound, AudioPlayer>();
let ready = false;
/** iPhone: plays over music without stopping it, and stays quiet when the phone is on silent. */
export function play(name: Sound) {
  try {
    if (!ready) { ready = true; setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {}); }
    let p = players.get(name);
    if (!p) players.set(name, (p = createAudioPlayer(FILES[name])));
    p.seekTo(0).catch(() => {});
    p.play();
  } catch { /* a missing sound should never stop a swipe */ }
}
