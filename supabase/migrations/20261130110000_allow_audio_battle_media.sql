-- Allow MP3 battle entries in the existing battle-artwork bucket.
-- Safe to run after the video storage migration.

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/3gpp',
  'audio/mpeg',
  'application/octet-stream'
]
where id = 'battle-artwork';
