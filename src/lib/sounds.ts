import { Audio, type AVPlaybackSource } from 'expo-av';

import { getPlayerPreferences } from '@/lib/player-settings';

type SoundName = 'button' | 'bell';

const sources: Record<SoundName, AVPlaybackSource> = {
  button: require('../../sounds/button.mp3'),
  bell: require('../../sounds/bell.mp3'),
};

const loadedSounds = new Map<SoundName, Promise<Audio.Sound>>();
let audioModeReady: Promise<void> | null = null;

function prepareAudioMode() {
  if (!audioModeReady) {
    audioModeReady = Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
    }).catch((error) => {
      audioModeReady = null;
      throw error;
    });
  }
  return audioModeReady;
}

async function loadSound(name: SoundName) {
  const existing = loadedSounds.get(name);
  if (existing) {
    return existing;
  }

  const loading = Audio.Sound.createAsync(sources[name], { shouldPlay: false }).then(
    ({ sound }) => sound
  );
  loadedSounds.set(name, loading);
  return loading;
}

export async function playSound(name: SoundName) {
  try {
    const preferences = await getPlayerPreferences();
    if (!preferences.soundEnabled) {
      return;
    }

    await prepareAudioMode();
    const sound = await loadSound(name);
    await sound.replayAsync();
  } catch (error) {
    console.warn(`Could not play ${name} sound:`, error);
  }
}
