import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';

// SCRUM-64: delete the signed-in player's account and everything that belongs to it.

const BUCKET = 'battle-artwork';
// Settings of the app itself, not of the player: they stay on the phone after deletion.
const KEEP_LOCAL_KEYS = new Set(['hamster-battle:language:v1', 'hamster-battle:theme-mode:v1']);

/** All file paths in the player's folder of the bucket, including subfolders (entries/, avatars/). */
async function listOwnFiles(folder: string, depth = 0): Promise<string[]> {
  const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
  if (error) {
    throw error;
  }
  const paths: string[] = [];
  for (const item of data ?? []) {
    const path = `${folder}/${item.name}`;
    // Folders come back without an id.
    if (item.id === null && depth < 3) {
      paths.push(...(await listOwnFiles(path, depth + 1)));
    } else if (item.id !== null) {
      paths.push(path);
    }
  }
  return paths;
}

async function clearLocalPlayerData() {
  const keys = await AsyncStorage.getAllKeys();
  const playerKeys = keys.filter((key) => key.startsWith('hamster-battle:') && !KEEP_LOCAL_KEYS.has(key));
  if (playerKeys.length > 0) {
    await AsyncStorage.multiRemove(playerKeys);
  }
}

export async function deleteMyAccount() {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) {
    throw new Error('Sign in to delete your account.');
  }

  // 1. Photos and videos (Supabase only allows deleting files through the Storage API).
  const files = await listOwnFiles(userId);
  for (let index = 0; index < files.length; index += 100) {
    const { error } = await supabase.storage.from(BUCKET).remove(files.slice(index, index + 100));
    if (error) {
      throw error;
    }
  }

  // 2. The account; profile, battles, entries, votes and messages go with it.
  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    throw error;
  }

  // 3. The session is no longer valid; forget it and the player's data on this phone.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  await clearLocalPlayerData().catch((clearError: unknown) => {
    console.warn('Could not clear local player data after deleting the account:', clearError);
  });
}
