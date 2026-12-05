const DB_NAME = "ibkr-vault";
const DB_VERSION = 1;
const META_KEY = "config";
const SETTINGS_KEY = "settings";

function requestAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("indexedDbRequestFailed"));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("indexedDbTransactionFailed"));
    transaction.onabort = () => reject(transaction.error || new Error("indexedDbTransactionAborted"));
  });
}

export function createIndexedDbStore(options = {}) {
  const factory = options.indexedDB || globalThis.indexedDB;
  const name = options.name || DB_NAME;
  let databasePromise = null;

  function openDatabase() {
    if (!factory) return Promise.reject(new Error("indexedDbUnavailable"));
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      const request = factory.open(name, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("meta")) {
          database.createObjectStore("meta", { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains("reports")) {
          const reports = database.createObjectStore("reports", { keyPath: "id" });
          reports.createIndex("fingerprint", "fingerprint", { unique: false });
          reports.createIndex("createdAt", "createdAt", { unique: false });
        }
        if (!database.objectStoreNames.contains("settings")) {
          database.createObjectStore("settings", { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("indexedDbOpenFailed"));
    });
    return databasePromise;
  }

  async function withStore(storeName, mode, operation) {
    const database = await openDatabase();
    const transaction = database.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const result = requestAsPromise(operation(store));
    await transactionDone(transaction);
    return result;
  }

  return {
    async open() {
      await openDatabase();
    },
    async getMeta() {
      return withStore("meta", "readonly", (store) => store.get(META_KEY));
    },
    async putMeta(meta) {
      return withStore("meta", "readwrite", (store) => store.put({ ...meta, key: META_KEY }));
    },
    async clearMeta() {
      return withStore("meta", "readwrite", (store) => store.delete(META_KEY));
    },
    async listReports() {
      return withStore("reports", "readonly", (store) => store.getAll());
    },
    async getReport(id) {
      return withStore("reports", "readonly", (store) => store.get(id));
    },
    async hasFingerprint(fingerprint) {
      const records = await withStore("reports", "readonly", (store) => store.getAll());
      return records.some((record) => record.fingerprint === fingerprint);
    },
    async putReport(record) {
      return withStore("reports", "readwrite", (store) => store.put(record));
    },
    async deleteReports(ids) {
      const database = await openDatabase();
      const transaction = database.transaction("reports", "readwrite");
      const store = transaction.objectStore("reports");
      for (const id of ids) store.delete(id);
      await transactionDone(transaction);
    },
    async clearReports() {
      return withStore("reports", "readwrite", (store) => store.clear());
    },
    async getSettings() {
      return withStore("settings", "readonly", (store) => store.get(SETTINGS_KEY));
    },
    async putSettings(settings) {
      return withStore("settings", "readwrite", (store) => store.put({ ...settings, key: SETTINGS_KEY }));
    },
    async clearAll() {
      const database = await openDatabase();
      const transaction = database.transaction(["meta", "reports", "settings"], "readwrite");
      transaction.objectStore("meta").clear();
      transaction.objectStore("reports").clear();
      transaction.objectStore("settings").clear();
      await transactionDone(transaction);
    },
    close() {
      if (!databasePromise) return;
      return databasePromise.then((database) => database.close());
    }
  };
}

function clone(value) {
  if (value === undefined) return undefined;
  return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

export function createMemoryStore(initial = {}) {
  const meta = new Map();
  const reports = new Map();
  const settings = new Map();
  if (initial.meta) meta.set(META_KEY, clone(initial.meta));
  if (initial.settings) settings.set(SETTINGS_KEY, clone(initial.settings));
  for (const record of initial.reports || []) reports.set(record.id, clone(record));

  return {
    async open() {},
    async getMeta() {
      return clone(meta.get(META_KEY));
    },
    async putMeta(value) {
      meta.set(META_KEY, clone({ ...value, key: META_KEY }));
    },
    async clearMeta() {
      meta.delete(META_KEY);
    },
    async listReports() {
      return Array.from(reports.values(), (record) => clone(record));
    },
    async getReport(id) {
      return clone(reports.get(id));
    },
    async hasFingerprint(fingerprint) {
      return Array.from(reports.values()).some((record) => record.fingerprint === fingerprint);
    },
    async putReport(record) {
      reports.set(record.id, clone(record));
    },
    async deleteReports(ids) {
      for (const id of ids) reports.delete(id);
    },
    async clearReports() {
      reports.clear();
    },
    async getSettings() {
      return clone(settings.get(SETTINGS_KEY));
    },
    async putSettings(value) {
      settings.set(SETTINGS_KEY, clone({ ...value, key: SETTINGS_KEY }));
    },
    async clearAll() {
      meta.clear();
      reports.clear();
      settings.clear();
    },
    async close() {}
  };
}
