// Everything lives on this phone: text and photos in IndexedDB, plus a copy in Documents/LifeHub after every change.
import { EMPTY, exportFile, photoIds, upgrade } from './core.js';
import { native, isNative } from './phone.js';

const open = new Promise((ok, no) => {
  const r = indexedDB.open('lifehub', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
async function run(store, mode, fn) {
  const idb = await open;
  return new Promise((ok, no) => {
    const tx = idb.transaction(store, mode, { durability: 'strict' });
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

export async function load() {
  navigator.storage?.persist?.();
  const saved = await run('kv', 'readonly', (s) => s.get('db'));
  const fresh = EMPTY();
  if (!saved) return fresh;
  // The data exactly as the older version left it, kept once, before anything new is saved over it.
  if (!saved.movies) await run('kv', 'readwrite', (s) => s.put(saved, 'before-across')).catch(() => {});
  return upgrade({ ...fresh, ...saved, settings: { ...fresh.settings, ...saved.settings } });
}
export const save = (db) => run('kv', 'readwrite', (s) => s.put(db, 'db'));
export const getPhoto = (id) => run('photos', 'readonly', (s) => s.get(id));
export const putPhoto = (id, blob) => run('photos', 'readwrite', (s) => s.put(blob, id));
export async function dropPhoto(id) {
  await run('photos', 'readwrite', (s) => s.delete(id));
  if (isNative()) await native('Filesystem').deleteFile({ path: `LifeHub/photos/${id}.jpg`, directory: 'DOCUMENTS' }).catch(() => {});
}

// 1400px is plenty for a phone and the wrap, and keeps a year of photos around 100 MB.
export async function shrink(file, square) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  if (square) { // a face for a circle: the middle of the picture, a little towards the top
    const side = Math.min(img.width, img.height);
    c.width = c.height = Math.min(480, side);
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) * 0.3, side, side, 0, 0, c.width, c.height);
  } else {
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read that picture'))), 'image/jpeg', 0.82));
}

const base64 = (blob) => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});

// The install id keeps a reinstalled app from colliding with files it is no longer allowed to overwrite.
export const backupName = (db) => `lifehub-${db.install}.json`;
const FOLDER = 'LifeHub/';
export async function backup(db) {
  if (!isNative()) return;
  await native('Filesystem').writeFile({ path: FOLDER + backupName(db), data: exportFile(db), directory: 'DOCUMENTS', encoding: 'utf8', recursive: true });
  const kept = new Set(JSON.parse(localStorage.getItem('lh.backedUp') ?? '[]'));
  for (const photo of photoIds(db)) {
    if (kept.has(photo)) continue;
    const blob = await getPhoto(photo);
    if (!blob) continue;
    await native('Filesystem').writeFile({ path: `${FOLDER}photos/${photo}.jpg`, data: await base64(blob), directory: 'DOCUMENTS', recursive: true });
    kept.add(photo);
    localStorage.setItem('lh.backedUp', JSON.stringify([...kept]));
  }
}

export async function shareBackup(db) {
  if (!isNative()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportFile(db)], { type: 'application/json' }));
    a.download = backupName(db);
    a.click();
    return;
  }
  await backup(db);
  const fs = native('Filesystem');
  // The share sheet can only read the app's own cache folder, so copy the files there first.
  await fs.rmdir({ path: 'share', directory: 'CACHE', recursive: true }).catch(() => {});
  const files = [(await fs.writeFile({ path: 'share/' + backupName(db), data: exportFile(db), directory: 'CACHE', encoding: 'utf8', recursive: true })).uri];
  for (const photo of photoIds(db)) {
    const blob = await getPhoto(photo);
    if (blob) files.push((await fs.writeFile({ path: `share/${photo}.jpg`, data: await base64(blob), directory: 'CACHE', recursive: true })).uri);
  }
  await native('Share').share({ title: 'LifeHub backup', files });
}
