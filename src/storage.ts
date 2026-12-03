import { toDocument, type MenuDocument } from './menuDocument';
import type { MenuRecord } from './menus';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('washoku-explorer',1);
    request.onupgradeneeded = () => request.result.createObjectStore('menus',{keyPath:'id'});
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve,reject) => {
      const tx = database.transaction('menus',mode);
      const request = operation(tx.objectStore('menus'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export const saveRecord = (entry: MenuDocument) => transaction('readwrite',store => store.put(entry));
export const removeRecord = (id: string) => transaction('readwrite',store => store.delete(id));
export async function listRecords(): Promise<MenuDocument[]> {
  const rows: (MenuDocument | MenuRecord)[] = await transaction('readonly',store => store.getAll());
  return rows.sort((a,b) => b.time-a.time).map(toDocument);
}
