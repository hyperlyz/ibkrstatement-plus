import test from "node:test";
import assert from "node:assert/strict";
import {
  aadFor,
  base64ToBytes,
  bytesToBase64,
  createVault,
  decryptBytes,
  decryptText,
  encryptBytes,
  encryptText,
  hmacBase64,
  manifestSignatureText,
  rewrapVaultDek,
  sha256Hex,
  unlockVault,
  verifyHmacBase64
} from "../src/vaultCrypto.js";

const fast = { iterations: 1000 };

test("base64 helpers round-trip binary data", () => {
  const bytes = new Uint8Array(1024);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 256;
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test("vault creation and unlock round-trip", async () => {
  const vault = await createVault("correct horse battery", fast);
  const dek = await unlockVault("correct horse battery", vault.kdf, vault.wrappedDEK);
  assert.ok(dek);
  const box = await encryptText(vault.dek, "secret report", aadFor("report-raw", "r1"));
  assert.equal(await decryptText(dek, box, aadFor("report-raw", "r1")), "secret report");
});

test("wrong passphrase and tampered ciphertext are rejected", async () => {
  const vault = await createVault("correct horse battery", fast);
  assert.equal(await unlockVault("wrong passphrase", vault.kdf, vault.wrappedDEK), null);

  const box = await encryptText(vault.dek, "secret report", aadFor("report-raw", "r1"));
  const tampered = { ...box, ct: bytesToBase64(new Uint8Array([0, 1, 2, 3])) };
  await assert.rejects(() => decryptText(vault.dek, tampered, aadFor("report-raw", "r1")));
});

test("AAD binding prevents ciphertext swapping between records", async () => {
  const vault = await createVault("correct horse battery", fast);
  const box = await encryptBytes(vault.dek, new Uint8Array([1, 2, 3]), aadFor("report-raw", "r1"));
  await assert.rejects(() => decryptBytes(vault.dek, box, aadFor("report-raw", "r2")));
});

test("passphrase change rewraps the same DEK without re-encrypting data", async () => {
  const vault = await createVault("old passphrase", fast);
  const box = await encryptText(vault.dek, "payload", aadFor("report-raw", "r1"));
  const rewrapped = await rewrapVaultDek(vault.dek, "new passphrase", fast);
  assert.equal(await unlockVault("old passphrase", rewrapped.kdf, rewrapped.wrappedDEK), null);
  const restored = await unlockVault("new passphrase", rewrapped.kdf, rewrapped.wrappedDEK);
  assert.ok(restored);
  assert.equal(await decryptText(restored, box, aadFor("report-raw", "r1")), "payload");
});

test("sha256 and HMAC helpers", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const vault = await createVault("correct horse battery", fast);
  const signature = await hmacBase64(vault.dek, "manifest");
  assert.equal(await verifyHmacBase64(vault.dek, "manifest", signature), true);
  assert.equal(await verifyHmacBase64(vault.dek, "tampered", signature), false);
});

test("manifest signature text ignores the hmac field", () => {
  const manifest = {
    format: "ibkr-vault-zip",
    formatVersion: 1,
    createdAt: 1,
    kdf: { name: "PBKDF2-SHA256", iterations: 1, salt: "s" },
    wrappedDEK: { iv: "i", ct: "c" },
    recordCount: 2,
    hmac: "ignored"
  };
  assert.equal(
    manifestSignatureText(manifest),
    '{"format":"ibkr-vault-zip","formatVersion":1,"createdAt":1,"kdf":{"name":"PBKDF2-SHA256","iterations":1,"salt":"s"},"wrappedDEK":{"iv":"i","ct":"c"},"recordCount":2}'
  );
});
