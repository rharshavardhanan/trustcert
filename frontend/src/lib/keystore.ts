/**
 * Private keys live in IndexedDB, keyed by institution id.
 *
 * IndexedDB rather than localStorage because it stores `CryptoKey` objects structurally, so the
 * key material never has to be serialised into a JS string that could leak through logs or error
 * reporting. Clearing site data still destroys the key, which is why the portal forces an
 * encrypted backup before allowing the first issue.
 */

import { openDB, type DBSchema, type IDBPDatabase } from "idb";

interface KeyDB extends DBSchema {
  keys: {
    key: string;
    value: { institutionId: string; privateKey: CryptoKey; createdAt: string };
  };
}

const DB_NAME = "trustcert";
const STORE = "keys";

let dbPromise: Promise<IDBPDatabase<KeyDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<KeyDB>(DB_NAME, 1, {
      upgrade(database) {
        database.createObjectStore(STORE, { keyPath: "institutionId" });
      },
    });
  }
  return dbPromise;
}

export async function saveKey(institutionId: string, privateKey: CryptoKey): Promise<void> {
  const database = await db();
  await database.put(STORE, { institutionId, privateKey, createdAt: new Date().toISOString() });
}

export async function loadKey(institutionId: string): Promise<CryptoKey | null> {
  const database = await db();
  const row = await database.get(STORE, institutionId);
  return row?.privateKey ?? null;
}

export async function hasKey(institutionId: string): Promise<boolean> {
  return (await loadKey(institutionId)) !== null;
}

export async function deleteKey(institutionId: string): Promise<void> {
  const database = await db();
  await database.delete(STORE, institutionId);
}

/**
 * IndexedDB is unavailable in Firefox private windows and some embedded webviews. Detecting this
 * up front lets the portal say so plainly instead of failing at the moment the user tries to
 * generate a key.
 */
export async function isAvailable(): Promise<boolean> {
  try {
    await db();
    return true;
  } catch {
    return false;
  }
}
