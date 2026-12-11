'use client';

import { openDB, type IDBPDatabase } from 'idb';

export type PhotoKind = 'about_screen' | 'power_screen' | 'product';

export interface PhotoUploadInput {
  id: string;
  unitId: string;
  kind: PhotoKind;
  fileName: string;
  mimeType: string;
  blob: Blob;
  originalBytes: number;
  sortOrder: number;
  isCover: boolean;
}

/**
 * Stored form of a queued upload. Bytes are kept as an ArrayBuffer, not a Blob:
 * iOS Safari often hands back unreadable Blobs from IndexedDB, which made every
 * queued upload arrive as a broken multipart body.
 */
export interface QueuedUploadItem extends Omit<PhotoUploadInput, 'blob'> {
  data?: ArrayBuffer;
  blob?: Blob; // legacy items written before the ArrayBuffer change
  createdAt: number;
  attempts: number;
  lastError?: string;
}

export type UploadResult =
  | { ok: true; photo: { id: string; kind: PhotoKind } }
  | { ok: false; offline: boolean; error: string };

const DB_NAME = 'macintake-offline-db';
const STORE_UPLOADS = 'queued_uploads';
const MAX_ATTEMPTS = 3;

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_UPLOADS)) {
        db.createObjectStore(STORE_UPLOADS, { keyPath: 'id' });
      }
    },
  });
}

/** Upload one photo now. Network failures report offline: true so the caller can queue it. */
export async function uploadPhoto(input: PhotoUploadInput): Promise<UploadResult> {
  const form = new FormData();
  form.append('file', input.blob, input.fileName || `${input.kind}.jpg`);
  form.append('kind', input.kind);
  form.append('sortOrder', String(input.sortOrder));
  form.append('isCover', String(input.isCover));
  form.append('originalBytes', String(input.originalBytes));

  let res: Response;
  try {
    res = await fetch(`/api/intake/${input.unitId}/photos`, { method: 'POST', body: form });
  } catch {
    return { ok: false, offline: true, error: 'No connection' };
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return {
      ok: false,
      offline: false,
      error: body.error || `Upload failed (HTTP ${res.status})`,
    };
  }
  const body = await res.json();
  return { ok: true, photo: body.photo };
}

/** Upload now; if the phone is offline, keep it in IndexedDB for later. */
export async function uploadOrQueuePhoto(
  input: PhotoUploadInput,
): Promise<UploadResult & { queued?: boolean }> {
  const result = await uploadPhoto(input);
  if (result.ok || !result.offline) return result;
  await enqueuePhotoUpload(input);
  return { ...result, queued: true };
}

export async function enqueuePhotoUpload(input: PhotoUploadInput): Promise<void> {
  const { blob, ...rest } = input;
  const data = await blob.arrayBuffer();
  const db = await getDb();
  const item: QueuedUploadItem = { ...rest, data, createdAt: Date.now(), attempts: 0 };
  await db.put(STORE_UPLOADS, item);
}

export async function listQueuedUploads(): Promise<QueuedUploadItem[]> {
  const db = await getDb();
  const all = (await db.getAll(STORE_UPLOADS)) as QueuedUploadItem[];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function removeQueuedUpload(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_UPLOADS, id);
}

async function toBlob(item: QueuedUploadItem): Promise<Blob | null> {
  try {
    if (item.data) return new Blob([item.data], { type: item.mimeType || 'image/jpeg' });
    if (item.blob) {
      // Re-read legacy Blobs into memory; throws if iOS lost the underlying file
      const buf = await item.blob.arrayBuffer();
      return new Blob([buf], { type: item.mimeType || 'image/jpeg' });
    }
  } catch {
    // fall through
  }
  return null;
}

let flushing: Promise<{ synced: number; remaining: number; failed: string[] }> | null = null;

/**
 * Upload everything waiting in the offline queue. Only one flush runs at a time
 * (the 15s background timer and the page used to race and double-upload).
 * Items the server keeps rejecting are dropped after MAX_ATTEMPTS.
 */
export function flushOfflineQueue(): Promise<{
  synced: number;
  remaining: number;
  failed: string[];
}> {
  if (!flushing) {
    flushing = doFlush().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function doFlush() {
  const failed: string[] = [];
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, remaining: (await listQueuedUploads()).length, failed };
  }

  const db = await getDb();
  let synced = 0;

  for (const item of await listQueuedUploads()) {
    const blob = await toBlob(item);
    if (!blob) {
      await removeQueuedUpload(item.id);
      failed.push(`${item.kind}: saved photo could not be read, please retake it`);
      continue;
    }

    const result = await uploadPhoto({ ...item, blob });
    if (result.ok) {
      await removeQueuedUpload(item.id);
      synced++;
    } else if (result.offline) {
      break; // still offline, try again later
    } else {
      const attempts = item.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await removeQueuedUpload(item.id);
        failed.push(`${item.kind}: ${result.error}`);
      } else {
        await db.put(STORE_UPLOADS, { ...item, attempts, lastError: result.error });
      }
    }
  }

  return { synced, remaining: (await listQueuedUploads()).length, failed };
}
