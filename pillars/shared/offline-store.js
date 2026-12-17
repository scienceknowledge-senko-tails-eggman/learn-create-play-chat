/*
 * Shared Pillar — Offline storage
 * What it does: Small IndexedDB wrapper that keeps saved work in this browser.
 * Branch: main
 * Connects to: ./offline-sync.js
 */
let database;

function open() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('lcpc-work', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('saved');
      request.result.createObjectStore('queue', { keyPath: 'sequence', autoIncrement: true });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { database = undefined; reject(request.error); };
  });
  return database;
}

async function transaction(store, method, ...args) {
  const db = await open();
  const storeTransaction = db.transaction(store, ['get', 'getAll'].includes(method) ? 'readonly' : 'readwrite');
  const request = storeTransaction.objectStore(store)[method](...args);
  return new Promise((resolve, reject) => {
    storeTransaction.oncomplete = () => resolve(request.result);
    storeTransaction.onabort = () => reject(storeTransaction.error || request.error);
  });
}

export const readSaved = key => transaction('saved', 'get', key);
export const writeSaved = (key, value) => transaction('saved', 'put', value, key);
export const removeSaved = key => transaction('saved', 'delete', key);
export const readQueue = () => transaction('queue', 'getAll');
export const writeQueue = value => transaction('queue', 'put', value);
export const removeQueue = key => transaction('queue', 'delete', key);
