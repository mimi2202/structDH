// Detailing jobs (one building each, with its floors), kept in this browser's
// IndexedDB per account: drawings are too large for localStorage, and the
// uploaded file is kept too so its layers can be read again later.
const DB = "sdh_detailing", STORE = "jobs";

const open = () => new Promise((ok, fail) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("user", "user");
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
const run = async (mode, work) => {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req?.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
};

export const listJobs = (user) => run("readonly", (s) => s.index("user").getAll(user)).then((l) => l.sort((a, b) => b.created - a.created));
export const putJob = (job) => run("readwrite", (s) => s.put(job));
export const dropJob = (id) => run("readwrite", (s) => s.delete(id));
