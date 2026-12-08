import { createClient } from '@supabase/supabase-js';

const confirmation = '--confirm-delete-all-battle-data';
if (!process.argv.includes(confirmation)) {
  throw new Error(`Pass ${confirmation} to permanently delete all battles and battle photos.`);
}

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const bucket = supabase.storage.from('battle-artwork');

async function listBattlePhotos(prefix = '') {
  const paths = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await bucket.list(prefix, { limit, offset });
    if (error) {
      throw error;
    }

    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (path.split('/').includes('avatars')) {
        continue;
      }
      if (item.id === null) {
        paths.push(...(await listBattlePhotos(path)));
      } else {
        paths.push(path);
      }
    }

    if (!data || data.length < limit) {
      return paths;
    }
  }
}

const paths = await listBattlePhotos();
for (let index = 0; index < paths.length; index += 100) {
  const { error } = await bucket.remove(paths.slice(index, index + 100));
  if (error) {
    throw error;
  }
}

const { error } = await supabase.from('battles').delete().not('id', 'is', null);
if (error) {
  throw error;
}

console.log(`Deleted all database battles and ${paths.length} battle photos. Avatar files were kept.`);
