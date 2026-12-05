import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/vaultStore.js";
import { createVaultService } from "../src/vault.js";
import { createZip, readZip, readZipText } from "../src/vaultZip.js";
import { completeReport, chineseReport } from "./fixtures.js";
import { january, february } from "./merge-fixtures.js";

const FAST_KDF = 1000;

async function freshVault(passphrase = "correct horse battery") {
  const store = createMemoryStore();
  const vault = createVaultService({ store, kdfIterations: FAST_KDF });
  const status = await vault.init();
  assert.equal(status.hasVault, false);
  await vault.create(passphrase);
  return { store, vault };
}

test("create, lock and unlock a single-profile vault", async () => {
  const { vault } = await freshVault("passphrase one");
  assert.equal(vault.isUnlocked(), true);
  assert.equal(vault.hasVault(), true);

  vault.lock();
  assert.equal(vault.isUnlocked(), false);
  assert.equal(await vault.unlock("wrong passphrase"), false);
  assert.equal(vault.isUnlocked(), false);
  assert.equal(await vault.unlock("passphrase one"), true);
});

test("saving sources deduplicates by fingerprint and exposes encrypted metadata", async () => {
  const { store, vault } = await freshVault();
  const first = await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  assert.equal(first.saved.length, 1);
  assert.equal(first.errors.length, 0);

  const second = await vault.saveSources([{ name: "complete-copy.csv", text: completeReport }]);
  assert.equal(second.saved.length, 0);
  assert.deepEqual(second.skipped.map((item) => item.code), ["duplicate"]);

  const records = await store.listReports();
  assert.equal(records.length, 1);
  assert.doesNotMatch(JSON.stringify(records[0]), /Net Asset Value/);
  assert.equal(records[0].raw.ct.length > 0, true);

  const metadata = await vault.listMetadata();
  assert.equal(metadata.length, 1);
  assert.equal(metadata[0].name, "complete.csv");
  assert.equal(metadata[0].baseCurrency, "USD");
});

test("single-report load uses the parsed snapshot without reparsing", async () => {
  const { vault } = await freshVault();
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const metadata = await vault.listMetadata();
  const loaded = await vault.loadSources([metadata[0].id]);
  assert.equal(loaded.reparsed, false);
  assert.equal(loaded.sources[0].name, "complete.csv");
  assert.equal(loaded.data.nav.total, 2000);
  assert.equal(loaded.data.mergeInfo.statementCount, 1);
});

test("stale snapshots fall back to reparsing the encrypted raw statement", async () => {
  const { store, vault } = await freshVault();
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const [record] = await store.listReports();
  record.parserVersion = "0.0.1";
  await store.putReport(record);

  const loaded = await vault.loadSources([record.id]);
  assert.equal(loaded.reparsed, true);
  assert.equal(loaded.data.nav.total, 2000);
  const refreshed = await store.getReport(record.id);
  assert.equal(refreshed.parserVersion, "2.2.0");
});

test("statements from different accounts can be saved but fail merge validation on load", async () => {
  const { vault } = await freshVault();
  await vault.saveSources([
    { name: "jan.csv", text: january },
    { name: "feb-other.csv", text: february.replace("Account,U123", "Account,U456") }
  ]);
  const ids = (await vault.listMetadata()).map((record) => record.id);
  assert.equal(ids.length, 2);
  await assert.rejects(() => vault.loadSources(ids), /mergeAccountMismatch/);
});

test("corrupt metadata is surfaced instead of crashing the list", async () => {
  const { store, vault } = await freshVault();
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const [record] = await store.listReports();
  record.meta = { ...record.meta, ct: record.meta.ct.slice(0, 8) };
  await store.putReport(record);
  const metadata = await vault.listMetadata();
  assert.equal(metadata[0].corrupt, true);
});

test("deleting selected reports and clearing the vault", async () => {
  const { vault } = await freshVault();
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const [metadata] = await vault.listMetadata();
  await vault.deleteReports([metadata.id]);
  assert.equal((await vault.listMetadata()).length, 0);

  await vault.clearAll();
  assert.equal(vault.hasVault(), false);
  assert.equal(vault.isUnlocked(), false);
});

test("ZIP export restores a vault with the original passphrase", async () => {
  const { vault } = await freshVault("backup passphrase");
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const zip = await vault.exportZip();
  assert.equal(new TextDecoder().decode(zip.subarray(0, 2)), "PK");

  const restoredStore = createMemoryStore();
  const restored = createVaultService({ store: restoredStore, kdfIterations: FAST_KDF });
  await restored.init();
  const result = await restored.importZip(zip, { mode: "replace", passphrase: "backup passphrase" });
  assert.equal(result.imported, 1);
  assert.equal(restored.hasVault(), true);
  assert.equal(restored.isUnlocked(), true);

  const metadata = await restored.listMetadata();
  assert.equal(metadata.length, 1);
  const loaded = await restored.loadSources([metadata[0].id]);
  assert.equal(loaded.data.nav.total, 2000);
});

test("ZIP restore rejects a wrong passphrase and detects tampering", async () => {
  const { vault } = await freshVault("backup passphrase");
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const zip = await vault.exportZip();

  const restored = createVaultService({ store: createMemoryStore(), kdfIterations: FAST_KDF });
  await restored.init();
  await assert.rejects(
    () => restored.importZip(zip, { mode: "replace", passphrase: "wrong" }),
    /vaultPassphraseIncorrect/
  );

  const tampered = new Uint8Array(zip);
  tampered[30 + new TextEncoder().encode("manifest.json").length] ^= 0xff;
  await assert.rejects(() => restored.inspectZip(tampered));
});

test("ZIP inspection rejects a backup missing declared reports", async () => {
  const { vault } = await freshVault("backup passphrase");
  await vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const zip = await vault.exportZip();
  const entries = await readZip(zip);
  const withoutReports = entries.filter((entry) => !entry.name.startsWith("reports/"));
  const stripped = await createZip(withoutReports);
  const restored = createVaultService({ store: createMemoryStore(), kdfIterations: FAST_KDF });
  await restored.init();
  await assert.rejects(() => restored.inspectZip(stripped), /vaultBackupIntegrityFailed/);
});

test("ZIP replace validates every record before discarding the current vault", async () => {
  const source = await freshVault("backup passphrase");
  await source.vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const zip = await source.vault.exportZip();
  const entries = await readZip(zip);
  const reportEntry = entries.find((entry) => entry.name.startsWith("reports/"));
  const record = JSON.parse(readZipText(reportEntry));
  record.raw.ct = `${record.raw.ct[0] === "A" ? "B" : "A"}${record.raw.ct.slice(1)}`;
  reportEntry.data = new TextEncoder().encode(JSON.stringify(record));
  const damaged = await createZip(entries);

  const target = await freshVault("current passphrase");
  await target.vault.saveSources([{ name: "chinese.csv", text: chineseReport }]);
  await assert.rejects(
    () => target.vault.importZip(damaged, { mode: "replace", passphrase: "backup passphrase" }),
    /vaultBackupIntegrityFailed/
  );
  const metadata = await target.vault.listMetadata();
  assert.equal(metadata.length, 1);
  assert.equal(metadata[0].name, "chinese.csv");
});

test("ZIP merge skips duplicates and adds new reports under the current key", async () => {
  const source = await freshVault("backup passphrase");
  await source.vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const zip = await source.vault.exportZip();

  const target = await freshVault("current passphrase");
  await target.vault.saveSources([{ name: "complete.csv", text: completeReport }]);
  const before = await target.vault.listMetadata();
  assert.equal(before.length, 1);

  const skipped = await target.vault.importZip(zip, { mode: "merge", passphrase: "backup passphrase" });
  assert.equal(skipped.imported, 0);
  assert.equal(skipped.skipped, 1);

  const sourceOther = await freshVault("backup passphrase two");
  await sourceOther.vault.saveSources([{ name: "chinese.csv", text: chineseReport }]);
  const otherZip = await sourceOther.vault.exportZip();
  const merged = await target.vault.importZip(otherZip, { mode: "merge", passphrase: "backup passphrase two" });
  assert.equal(merged.imported, 1);
  assert.equal((await target.vault.listMetadata()).length, 2);
});

test("settings persist auto-save and last selection", async () => {
  const { vault } = await freshVault();
  assert.equal((await vault.getSettings()).autoSave, true);
  await vault.updateSettings({ autoSave: false, lastSelection: ["a", "b"] });
  assert.deepEqual(await vault.getSettings(), { autoSave: false, autoLockMinutes: 4, lastSelection: ["a", "b"] });
});

test("uninitialized and locked services reject protected operations", async () => {
  const store = createMemoryStore({ meta: { kdf: {}, wrappedDEK: {} } });
  const vault = createVaultService({ store, kdfIterations: FAST_KDF });
  await assert.rejects(() => vault.listMetadata(), /vaultNotInitialized/);
  await vault.init();
  await assert.rejects(() => vault.listMetadata(), /vaultLocked/);
  await assert.rejects(() => vault.saveSources([{ name: "x", text: "y" }]), /vaultLocked/);
});
