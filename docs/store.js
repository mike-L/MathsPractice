// Saves attempts and opened test files in the browser's database on this iPad. Nothing is sent anywhere.
const opened = new Promise((resolve, reject) => {
  const r = indexedDB.open("maths-practice", 3);
  r.onupgradeneeded = () => {
    for (const name of ["results", "tests", "children", "samples"]) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath: "id" });
  };
  r.onsuccess = () => {
    r.result.onversionchange = () => r.result.close(); // lets a newer version of the app open the database
    resolve(r.result);
  };
  r.onerror = () => reject(r.error);
  r.onblocked = () => reject(new Error("close every other Maths Practice tab, then reopen this one"));
});

export async function loadAll(name) {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const r = db.transaction(name).objectStore(name).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function change(name, edit) {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const t = db.transaction(name, "readwrite");
    edit(t.objectStore(name));
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  });
}

/** Saves all the items or, if anything fails, none of them. */
export const save = (name, ...items) => change(name, (s) => items.forEach((i) => s.put(i)));
/** Removes all the ids or, if anything fails, none of them. */
export const remove = (name, ...ids) => change(name, (s) => ids.forEach((id) => s.delete(id)));
