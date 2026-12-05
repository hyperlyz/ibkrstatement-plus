import { parseIbkrReports } from "./parser.js?v=1.0.0";
import { createZip, readZip, readZipText } from "./vaultZip.js?v=1.0.0";
import {
  aadFor,
  createVault as createCryptoVault,
  decryptJson,
  decryptText,
  encryptJson,
  encryptText,
  hmacBase64,
  manifestSignatureText,
  randomId,
  sha256Hex,
  unlockVault,
  VAULT_CRYPTO,
  verifyHmacBase64
} from "./vaultCrypto.js?v=1.0.0";

export const SCHEMA_VERSION = 1;
export const PARSER_VERSION = "1.0.0";
export const ZIP_FORMAT = "ibkr-vault-zip";
export const ZIP_FORMAT_VERSION = 1;

const MANIFEST_NAME = "manifest.json";
const SETTINGS_NAME = "settings.json";
const REPORT_PREFIX = "reports/";

const DEFAULT_SETTINGS = Object.freeze({ autoSave: true, autoLockMinutes: 4, lastSelection: [] });

function normalizeAutoLockMinutes(value) {
  const minutes = Math.round(Number(value));
  return Number.isFinite(minutes) && minutes >= 1 && minutes <= 120 ? minutes : DEFAULT_SETTINGS.autoLockMinutes;
}

function normalizeSettings(value) {
  return {
    autoSave: value?.autoSave !== false,
    autoLockMinutes: normalizeAutoLockMinutes(value?.autoLockMinutes),
    lastSelection: Array.isArray(value?.lastSelection) ? value.lastSelection.filter((id) => typeof id === "string") : []
  };
}

function maskAccount(account) {
  const text = String(account || "");
  if (!text) return "";
  return text.length <= 4 ? text : `${text.slice(0, 2)}••${text.slice(-3)}`;
}

function reportEntryName(id) {
  return `${REPORT_PREFIX}${id}.json`;
}

export function createVaultService(options = {}) {
  const store = options.store;
  if (!store) throw new Error("vaultStoreRequired");
  const parserVersion = options.parserVersion || PARSER_VERSION;
  const schemaVersion = Number(options.schemaVersion || SCHEMA_VERSION);
  const kdfIterations = options.kdfIterations;
  const clock = options.now || (() => Date.now());

  let meta = null;
  let dek = null;
  let settings = normalizeSettings(DEFAULT_SETTINGS);
  let initialized = false;

  async function init() {
    await store.open();
    meta = (await store.getMeta()) || null;
    settings = normalizeSettings((await store.getSettings()) || DEFAULT_SETTINGS);
    initialized = true;
    return { enabled: true, hasVault: Boolean(meta), unlocked: false };
  }

  function requireInitialized() {
    if (!initialized) throw new Error("vaultNotInitialized");
  }

  function requireDek() {
    requireInitialized();
    if (!dek) throw new Error("vaultLocked");
    return dek;
  }

  async function create(passphrase) {
    requireInitialized();
    if (meta) throw new Error("vaultAlreadyExists");
    const created = await createCryptoVault(passphrase, kdfIterations ? { iterations: kdfIterations } : {});
    meta = {
      format: VAULT_CRYPTO.format,
      version: VAULT_CRYPTO.version,
      schemaVersion,
      createdAt: clock(),
      kdf: created.kdf,
      wrappedDEK: created.wrappedDEK
    };
    await store.putMeta(meta);
    settings = normalizeSettings(DEFAULT_SETTINGS);
    await store.putSettings(settings);
    dek = created.dek;
    return meta;
  }

  async function unlock(passphrase) {
    requireInitialized();
    if (!meta) return false;
    const unlocked = await unlockVault(passphrase, meta.kdf, meta.wrappedDEK);
    if (!unlocked) return false;
    dek = unlocked;
    settings = normalizeSettings((await store.getSettings()) || DEFAULT_SETTINGS);
    return true;
  }

  function lock() {
    dek = null;
  }

  function isUnlocked() {
    return Boolean(dek);
  }

  function hasVault() {
    return Boolean(meta);
  }

  async function getSettings() {
    return { ...settings, lastSelection: [...settings.lastSelection] };
  }

  async function updateSettings(patch = {}) {
    settings = normalizeSettings({ ...settings, ...patch });
    await store.putSettings(settings);
    return getSettings();
  }

  async function listMetadata() {
    requireDek();
    const records = await store.listReports();
    const items = [];
    for (const record of records) {
      try {
        const metadata = await decryptJson(dek, record.meta, aadFor("report-meta", record.id));
        items.push({
          id: record.id,
          fingerprint: record.fingerprint,
          createdAt: record.createdAt,
          name: metadata.name || "report.csv",
          account: metadata.account || "",
          accountMasked: metadata.accountMasked || maskAccount(metadata.account),
          period: metadata.period || "",
          baseCurrency: metadata.baseCurrency || ""
        });
      } catch {
        items.push({
          id: record.id,
          fingerprint: record.fingerprint,
          createdAt: record.createdAt,
          name: "",
          accountMasked: "",
          period: "",
          baseCurrency: "",
          corrupt: true
        });
      }
    }
    return items.sort((left, right) => (right.createdAt || 0) - (left.createdAt || 0));
  }

  async function saveSources(sources) {
    const key = requireDek();
    const result = { saved: [], skipped: [], errors: [] };
    for (const source of sources || []) {
      const name = String(source?.name || "report.csv");
      const text = String(source?.text || "");
      if (!text.trim()) {
        result.errors.push({ name, code: "emptyStatement" });
        continue;
      }
      const fingerprint = await sha256Hex(text);
      if (await store.hasFingerprint(fingerprint)) {
        result.skipped.push({ name, code: "duplicate" });
        continue;
      }
      try {
        const parsed = parseIbkrReports([{ name, text }]);
        const id = randomId();
        const createdAt = clock();
        const metadata = {
          name,
          account: parsed.accountInfo?.account || "",
          accountMasked: maskAccount(parsed.accountInfo?.account),
          period: parsed.accountInfo?.period || "",
          baseCurrency: parsed.baseCurrency || ""
        };
        const record = {
          id,
          fingerprint,
          createdAt,
          schemaVersion,
          parserVersion,
          raw: await encryptText(key, text, aadFor("report-raw", id)),
          meta: await encryptJson(key, metadata, aadFor("report-meta", id)),
          parsed: await encryptJson(key, parsed, aadFor("report-parsed", id))
        };
        await store.putReport(record);
        result.saved.push({ id, name, createdAt });
      } catch (error) {
        result.errors.push({ name, code: error.code || "parseFailed" });
      }
    }
    return result;
  }

  async function readRecord(record) {
    const key = requireDek();
    const raw = await decryptText(key, record.raw, aadFor("report-raw", record.id));
    const metadata = await decryptJson(key, record.meta, aadFor("report-meta", record.id));
    let parsed = null;
    try {
      parsed = await decryptJson(key, record.parsed, aadFor("report-parsed", record.id));
    } catch {
      parsed = null;
    }
    return { record, raw, metadata, parsed };
  }

  async function loadSources(ids) {
    requireDek();
    const records = [];
    for (const id of ids || []) {
      const record = await store.getReport(id);
      if (record) records.push(record);
    }
    if (!records.length) throw new Error("vaultNoReportsSelected");

    const loaded = [];
    for (const record of records) {
      loaded.push(await readRecord(record));
    }
    const sources = loaded.map((item) => ({
      name: item.metadata.name || "report.csv",
      text: item.raw
    }));

    if (loaded.length === 1) {
      const item = loaded[0];
      const snapshotFresh = item.parsed
        && item.record.parserVersion === parserVersion
        && item.record.schemaVersion === schemaVersion;
      if (snapshotFresh) {
        return { sources, data: item.parsed, reparsed: false };
      }
    }

    const data = parseIbkrReports(sources);
    if (loaded.length === 1) {
      const item = loaded[0];
      try {
        item.record.parsed = await encryptJson(requireDek(), data, aadFor("report-parsed", item.record.id));
        item.record.parserVersion = parserVersion;
        item.record.schemaVersion = schemaVersion;
        await store.putReport(item.record);
      } catch {
        // A cache refresh failure must not block loading the report.
      }
    }
    return { sources, data, reparsed: true };
  }

  async function deleteReports(ids) {
    requireInitialized();
    await store.deleteReports(ids || []);
  }

  async function clearAll() {
    requireInitialized();
    await store.clearAll();
    meta = null;
    dek = null;
    settings = normalizeSettings(DEFAULT_SETTINGS);
  }

  async function exportZip() {
    const key = requireDek();
    const records = await store.listReports();
    const manifestBase = {
      format: ZIP_FORMAT,
      formatVersion: ZIP_FORMAT_VERSION,
      createdAt: clock(),
      kdf: meta.kdf,
      wrappedDEK: meta.wrappedDEK,
      recordCount: records.length
    };
    const hmac = await hmacBase64(key, manifestSignatureText(manifestBase));
    const manifest = { ...manifestBase, hmac };
    const entries = [
      { name: MANIFEST_NAME, data: JSON.stringify(manifest) },
      { name: SETTINGS_NAME, data: JSON.stringify({ autoSave: settings.autoSave, autoLockMinutes: settings.autoLockMinutes, lastSelection: settings.lastSelection }) }
    ];
    for (const record of records) {
      entries.push({ name: reportEntryName(record.id), data: JSON.stringify(record) });
    }
    return createZip(entries);
  }

  async function inspectZip(bytes) {
    const entries = await readZip(bytes);
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    const manifestEntry = byName.get(MANIFEST_NAME);
    if (!manifestEntry) throw new Error("vaultBackupManifestMissing");
    let manifest;
    try {
      manifest = JSON.parse(readZipText(manifestEntry));
    } catch {
      throw new Error("vaultBackupManifestInvalid");
    }
    if (manifest.format !== ZIP_FORMAT || manifest.formatVersion !== ZIP_FORMAT_VERSION) {
      throw new Error("vaultBackupFormatUnsupported");
    }
    if (!manifest.kdf || !manifest.wrappedDEK) throw new Error("vaultBackupManifestInvalid");

    const records = [];
    const recordIds = new Set();
    for (const entry of entries) {
      if (!entry.name.startsWith(REPORT_PREFIX) || !entry.name.endsWith(".json")) continue;
      let record;
      try {
        record = JSON.parse(readZipText(entry));
      } catch {
        throw new Error("vaultBackupRecordInvalid");
      }
      if (
        !record
        || typeof record.id !== "string"
        || typeof record.fingerprint !== "string"
        || !record.fingerprint
        || !record.raw?.ct
        || !record.meta?.ct
        || recordIds.has(record.id)
      ) {
        throw new Error("vaultBackupRecordInvalid");
      }
      recordIds.add(record.id);
      records.push(record);
    }
    if (Number(manifest.recordCount) !== records.length) {
      throw new Error("vaultBackupIntegrityFailed");
    }

    let importedSettings = {};
    const settingsEntry = byName.get(SETTINGS_NAME);
    if (settingsEntry) {
      try {
        importedSettings = JSON.parse(readZipText(settingsEntry));
      } catch {
        importedSettings = {};
      }
    }

    return { manifest, records, settings: normalizeSettings(importedSettings) };
  }

  async function importZip(bytes, importOptions = {}) {
    const mode = importOptions.mode === "merge" ? "merge" : "replace";
    const inspected = await inspectZip(bytes);
    const { manifest, records, settings: importedSettings } = inspected;
    const backupDek = await unlockVault(importOptions.passphrase, manifest.kdf, manifest.wrappedDEK);
    if (!backupDek) throw new Error("vaultPassphraseIncorrect");
    if (manifest.hmac) {
      const valid = await verifyHmacBase64(backupDek, manifestSignatureText(manifest), manifest.hmac);
      if (!valid) throw new Error("vaultBackupIntegrityFailed");
    }

    if (mode === "replace") {
      for (const record of records) {
        try {
          await decryptText(backupDek, record.raw, aadFor("report-raw", record.id));
          await decryptJson(backupDek, record.meta, aadFor("report-meta", record.id));
        } catch {
          throw new Error("vaultBackupIntegrityFailed");
        }
      }
      await store.clearAll();
      meta = {
        format: VAULT_CRYPTO.format,
        version: VAULT_CRYPTO.version,
        schemaVersion,
        createdAt: clock(),
        kdf: manifest.kdf,
        wrappedDEK: manifest.wrappedDEK
      };
      await store.putMeta(meta);
      for (const record of records) {
        await store.putReport(record);
      }
      settings = normalizeSettings(importedSettings);
      await store.putSettings(settings);
      dek = backupDek;
      return { mode, imported: records.length, skipped: 0, errors: [] };
    }

    const key = requireDek();
    let imported = 0;
    let skipped = 0;
    const errors = [];
    for (const record of records) {
      if (await store.hasFingerprint(record.fingerprint)) {
        skipped += 1;
        continue;
      }
      try {
        const raw = await decryptText(backupDek, record.raw, aadFor("report-raw", record.id));
        const metadata = await decryptJson(backupDek, record.meta, aadFor("report-meta", record.id));
        let parsed = null;
        try {
          parsed = await decryptJson(backupDek, record.parsed, aadFor("report-parsed", record.id));
        } catch {
          parsed = null;
        }
        if (!parsed) parsed = parseIbkrReports([{ name: metadata.name, text: raw }]);
        const id = randomId();
        await store.putReport({
          id,
          fingerprint: record.fingerprint,
          createdAt: record.createdAt || clock(),
          schemaVersion,
          parserVersion,
          raw: await encryptText(key, raw, aadFor("report-raw", id)),
          meta: await encryptJson(key, metadata, aadFor("report-meta", id)),
          parsed: await encryptJson(key, parsed, aadFor("report-parsed", id))
        });
        imported += 1;
      } catch (error) {
        errors.push({ id: record.id, code: error.code || error.message || "importFailed" });
      }
    }
    return { mode, imported, skipped, errors };
  }

  return {
    init,
    create,
    unlock,
    lock,
    isUnlocked,
    hasVault,
    getSettings,
    updateSettings,
    listMetadata,
    saveSources,
    loadSources,
    deleteReports,
    clearAll,
    exportZip,
    inspectZip,
    importZip,
    getMeta: () => meta,
    getRecordCount: async () => (await store.listReports()).length
  };
}
