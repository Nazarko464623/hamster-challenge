import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';

import type { BattleMediaType } from '@/components/battle-media';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export type PickedMediaAsset = Pick<
  ImagePickerAsset,
  'uri' | 'base64' | 'mimeType' | 'fileName'
> & {
  file?: File;
};

export type UploadableMediaPayload = {
  bodyBuffer: ArrayBuffer;
  bytes: Uint8Array;
  contentType: string;
  extension: string;
  dataUrl?: string;
};

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLength = Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  const bytes = new Uint8Array(byteLength);

  let byteIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = BASE64_CHARS.indexOf(clean[i + 3]);

    const chunk =
      ((c0 === -1 ? 0 : c0) << 18) |
      ((c1 === -1 ? 0 : c1) << 12) |
      ((c2 === -1 ? 0 : c2) << 6) |
      (c3 === -1 ? 0 : c3);
    if (byteIndex < byteLength) bytes[byteIndex++] = (chunk >> 16) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = (chunk >> 8) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = chunk & 0xff;
  }

  return bytes;
}

export function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function getAssetMimeAndExtension(
  asset: {
    uri: string;
    mimeType?: string | null;
    fileName?: string | null;
    file?: { type?: string; name?: string } | null;
  },
  fallbackMediaType: BattleMediaType = 'image'
): { contentType: string; extension: string } {
  const mime = (asset.mimeType ?? asset.file?.type)?.toLowerCase().trim();
  if (mime === 'image/png') return { contentType: 'image/png', extension: 'png' };
  if (mime === 'image/webp') return { contentType: 'image/webp', extension: 'webp' };
  if (mime === 'image/gif') return { contentType: 'image/gif', extension: 'gif' };
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (mime === 'video/mp4') return { contentType: 'video/mp4', extension: 'mp4' };
  if (mime === 'video/quicktime') return { contentType: 'video/quicktime', extension: 'mov' };
  if (mime === 'video/webm') return { contentType: 'video/webm', extension: 'webm' };
  if (mime && (mime.startsWith('image/') || mime.startsWith('video/'))) {
    const sub = mime.split('/')[1]?.replace(/[^a-z0-9]/g, '') || '';
    const fallbackExt = fallbackMediaType === 'video' ? 'mp4' : 'jpg';
    return {
      contentType: mime,
      extension: sub === 'jpeg' ? 'jpg' : sub || fallbackExt,
    };
  }

  const sourceName = asset.fileName || asset.file?.name || asset.uri;
  if (!sourceName.startsWith('data:') && !sourceName.startsWith('blob:')) {
    const ext = sourceName.split('?')[0].split('.').pop()?.toLowerCase();
    if (ext === 'png') return { contentType: 'image/png', extension: 'png' };
    if (ext === 'webp') return { contentType: 'image/webp', extension: 'webp' };
    if (ext === 'gif') return { contentType: 'image/gif', extension: 'gif' };
    if (ext === 'jpg' || ext === 'jpeg') return { contentType: 'image/jpeg', extension: 'jpg' };
    if (ext === 'mp4') return { contentType: 'video/mp4', extension: 'mp4' };
    if (ext === 'mov') return { contentType: 'video/quicktime', extension: 'mov' };
    if (ext === 'webm') return { contentType: 'video/webm', extension: 'webm' };
  }

  return fallbackMediaType === 'video'
    ? { contentType: 'video/mp4', extension: 'mp4' }
    : { contentType: 'image/jpeg', extension: 'jpg' };
}

export function parseDataUrl(
  dataUrl: string
): { bytes: Uint8Array; contentType: string; extension: string } | null {
  const match = /^data:((?:image|video)\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    return null;
  }
  const contentType = match[1].toLowerCase();
  const base64 = match[2];
  const { extension } = getAssetMimeAndExtension(
    { uri: dataUrl, mimeType: contentType },
    contentType.startsWith('video/') ? 'video' : 'image'
  );
  return {
    bytes: decodeBase64ToBytes(base64),
    contentType,
    extension,
  };
}

export async function prepareWebImage(
  uri: string,
  maxSide = 1280
): Promise<{ dataUrl: string; bytes: Uint8Array; contentType: string; extension: string } | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  return await new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width || maxSide;
        const naturalH = img.naturalHeight || img.height || maxSide;
        const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        const width = Math.max(1, Math.round(naturalW * scale));
        const height = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64 = dataUrl.split(',')[1] ?? '';
        if (!base64) {
          resolve(null);
          return;
        }
        resolve({
          dataUrl,
          bytes: decodeBase64ToBytes(base64),
          contentType: 'image/jpeg',
          extension: 'jpg',
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

function readLocalUriViaXhr(uri: string): Promise<Uint8Array | null> {
  if (typeof XMLHttpRequest === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      if ((xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) && xhr.response instanceof ArrayBuffer) {
        resolve(new Uint8Array(xhr.response));
      } else {
        resolve(null);
      }
    };
    xhr.onerror = () => resolve(null);
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

/** Rejects error text / HTML payloads (e.g. "File not found") masquerading as binary media. */
function assertValidMediaBytes(bytes: Uint8Array | null, contentType: string): asserts bytes is Uint8Array {
  if (!bytes || bytes.byteLength < 64) {
    throw new Error('Could not read the selected media file.');
  }
  const head = Array.from(bytes.subarray(0, 32))
    .map((b) => String.fromCharCode(b))
    .join('')
    .trimStart()
    .toLowerCase();

  if (
    head.startsWith('file not found') ||
    head.startsWith('not found') ||
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('{')
  ) {
    throw new Error('Selected media file is unavailable or corrupted.');
  }

  if (contentType.startsWith('text/') || contentType.includes('json') || contentType.includes('html')) {
    throw new Error('Selected file did not return valid image or video data.');
  }
}

export async function resolveMediaUploadPayload(
  media: string | PickedMediaAsset,
  mediaType: BattleMediaType
): Promise<UploadableMediaPayload> {
  const asset: PickedMediaAsset = typeof media === 'string' ? { uri: media } : media;
  let { contentType, extension } = getAssetMimeAndExtension(asset, mediaType);
  let bytes: Uint8Array | null = null;
  let dataUrl: string | undefined;

  if (typeof File !== 'undefined' && asset.file instanceof File) {
    bytes = new Uint8Array(await asset.file.arrayBuffer());
  } else if (asset.base64) {
    bytes = decodeBase64ToBytes(asset.base64);
    if (mediaType === 'image' && asset.base64.length <= 1_500_000) {
      dataUrl = `data:${contentType};base64,${asset.base64}`;
    }
  } else if (asset.uri.startsWith('data:')) {
    const parsed = parseDataUrl(asset.uri);
    if (parsed) {
      bytes = parsed.bytes;
      contentType = parsed.contentType;
      extension = parsed.extension;
      dataUrl = asset.uri;
    }
  }

  if (!bytes || bytes.byteLength < 64) {
    if (mediaType === 'image' && Platform.OS === 'web') {
      const prepared = await prepareWebImage(asset.uri, 1600);
      if (prepared) {
        bytes = prepared.bytes;
        contentType = prepared.contentType;
        extension = prepared.extension;
        dataUrl = prepared.dataUrl;
      }
    }
  }

  if (!bytes || bytes.byteLength < 64) {
    try {
      const response = await fetch(asset.uri);
      if (response.ok) {
        const fetchedType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
        if (fetchedType && !fetchedType.startsWith('text/') && !fetchedType.includes('json')) {
          contentType = fetchedType;
        }
        bytes = new Uint8Array(await response.arrayBuffer());
      }
    } catch {
      // Fall back to XHR below for native file:// or content:// URIs.
    }
  }

  if ((!bytes || bytes.byteLength < 64) && !asset.uri.startsWith('http')) {
    const xhrBytes = await readLocalUriViaXhr(asset.uri);
    if (xhrBytes) {
      bytes = xhrBytes;
    }
  }

  assertValidMediaBytes(bytes, contentType);

  return {
    bodyBuffer: bytesToArrayBuffer(bytes),
    bytes,
    contentType,
    extension,
    dataUrl,
  };
}
