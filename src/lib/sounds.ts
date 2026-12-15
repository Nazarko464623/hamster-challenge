import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
} from 'expo-audio';

import { getPlayerPreferences } from '@/lib/player-settings';

type SoundName = 'button' | 'bell';

const sources: Record<SoundName, AudioSource> = {
  button: require('../../sounds/button.mp3'),
  bell: require('../../sounds/bell.mp3'),
};

const loadedSounds = new Map<SoundName, AudioPlayer>();
let audioModeReady: Promise<void> | null = null;

function prepareAudioMode() {
  if (!audioModeReady) {
    audioModeReady = setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'duckOthers',
    }).catch((error: unknown) => {
      audioModeReady = null;
      throw error;
    });
  }
  return audioModeReady;
}

function loadSound(name: SoundName) {
  const existing = loadedSounds.get(name);
  if (existing) {
    return existing;
  }

  const player = createAudioPlayer(sources[name]);
  loadedSounds.set(name, player);
  return player;
}

export async function playSound(name: SoundName) {
  try {
    const preferences = await getPlayerPreferences();
    if (!preferences.soundEnabled) {
      return;
    }

    await prepareAudioMode();
    const sound = await loadSound(name);
    await sound.seekTo(0);
    sound.play();
  } catch (error) {
    console.warn(`Could not play ${name} sound:`, error);
  }
}
