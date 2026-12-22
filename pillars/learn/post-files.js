/*
 * Learn Pillar — Post files
 * What it does: Opens photos, videos and sounds that belong to a post, online or from this device.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./post-viewer.js, ../create/composer.js, ../shared/offline-sync.js, /api/uploads
 */
import { keepWork, savedWork, supportsSync } from './offline-sync.js';

export const COVER_NAME = 'cover.webp';
const MIB = 1024 * 1024;
export const MAX_SAVE_BYTES = 3 * MIB;
export const MAX_POST_BYTES = 12 * MIB;
export const MAX_FILES = 12;

const TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', wav: 'audio/wav', mp3: 'audio/mpeg',
  ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
};
export const fileType = (file) => file.mediaType || file.blob?.type || TYPES[file.name.split('.').pop().toLowerCase()] || '';
export const fileFamily = (file) => fileType(file).split('/')[0];

/* The file itself. Files of your own posts are kept on this device for offline use. */
export async function fileBlob(file, { owned = false } = {}) {
  if (file.blob) return file.blob;
  const saved = await Promise.resolve(savedWork('file:' + file.id)).catch(() => null);
  if (saved) return new Blob([saved], { type: fileType(file) });
  const response = await fetch('./api/uploads/media/' + encodeURIComponent(file.id)).then((answer) => (answer.ok ? answer : fetch('./api/uploads/files/' + encodeURIComponent(file.id))));
  if (!response.ok) throw new Error('This file is unavailable.');
  const blob = await response.blob();
  if (supportsSync && owned) await Promise.resolve(keepWork('file:' + file.id, blob)).catch(() => {});
  return new Blob([blob], { type: fileType(file) });
}

/* An address an <img>, <video> or <audio> can use. */
export async function fileAddress(file) {
  if (!file.blob && !file.local && navigator.onLine) return './api/uploads/media/' + encodeURIComponent(file.id);
  return URL.createObjectURL(await fileBlob(file));
}

export function saveBlob(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

/* Text form of a file for saving through the site. */
export function asBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, content: reader.result.split(',')[1] });
    reader.onerror = () => reject(new Error('A file could not be read.'));
    reader.readAsDataURL(file);
  });
}
