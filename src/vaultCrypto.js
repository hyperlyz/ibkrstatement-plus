const CRYPTO_FORMAT = "ibkr-vault";
const CRYPTO_VERSION = 1;
export const DEFAULT_ITERATIONS = 600000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const DEK_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const VAULT_CRYPTO = Object.freeze({
  format: CRYPTO_FORMAT,
  version: CRYPTO_VERSION,
  iterations: DEFAULT_ITERATIONS
});

export function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(text) {
  const binary = atob(String(text || ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function utf8Encode(text) {
  return encoder.encode(String(text));
}

export function utf8Decode(bytes) {
  return decoder.decode(bytes);
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function randomId() {
  if (typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  return Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function aadFor(type, id = "") {
  return id ? `${CRYPTO_FORMAT}:v${CRYPTO_VERSION}:${type}:${id}` : `${CRYPTO_FORMAT}:v${CRYPTO_VERSION}:${type}`;
}

async function deriveKek(passphrase, salt, iterations) {
  const material = await globalThis.crypto.subtle.importKey(
    "raw",
    utf8Encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function importDek(rawBytes) {
  return globalThis.crypto.subtle.importKey("raw", rawBytes, "AES-GCM", true, ["encrypt", "decrypt"]);
}

export async function encryptBytes(key, bytes, aad) {
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8Encode(aad), tagLength: 128 },
    key,
    bytes
  );
  return { iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(ciphertext)) };
}

export async function decryptBytes(key, box, aad) {
  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(box.iv), additionalData: utf8Encode(aad), tagLength: 128 },
    key,
    base64ToBytes(box.ct)
  );
  return new Uint8Array(plaintext);
}

export async function encryptText(key, text, aad) {
  return encryptBytes(key, utf8Encode(text), aad);
}

export async function decryptText(key, box, aad) {
  return utf8Decode(await decryptBytes(key, box, aad));
}

export async function encryptJson(key, value, aad) {
  return encryptText(key, JSON.stringify(value), aad);
}

export async function decryptJson(key, box, aad) {
  return JSON.parse(await decryptText(key, box, aad));
}

export async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", utf8Encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hmacBase64(key, text) {
  const raw = await globalThis.crypto.subtle.exportKey("raw", key);
  const hmacKey = await globalThis.crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await globalThis.crypto.subtle.sign("HMAC", hmacKey, utf8Encode(text));
  return bytesToBase64(new Uint8Array(signature));
}

export async function verifyHmacBase64(key, text, expected) {
  if (typeof expected !== "string" || !expected) return false;
  const actual = await hmacBase64(key, text);
  return timingSafeEqual(actual, expected);
}

function timingSafeEqual(left, right) {
  const a = String(left);
  const b = String(right);
  let mismatch = a.length === b.length ? 0 : 1;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index % (a.length || 1)) || 0) ^ (b.charCodeAt(index % (b.length || 1)) || 0);
  }
  return mismatch === 0;
}

export async function createVault(passphrase, options = {}) {
  if (typeof passphrase !== "string" || !passphrase) throw new Error("passphraseRequired");
  const iterations = Number(options.iterations || DEFAULT_ITERATIONS);
  const salt = randomBytes(SALT_BYTES);
  const kek = await deriveKek(passphrase, salt, iterations);
  const dekBytes = randomBytes(DEK_BYTES);
  const wrappedDEK = await encryptBytes(kek, dekBytes, aadFor("dek"));
  const dek = await importDek(dekBytes);
  return {
    kdf: {
      name: "PBKDF2-SHA256",
      iterations,
      salt: bytesToBase64(salt)
    },
    wrappedDEK,
    dek
  };
}

export async function unlockVault(passphrase, kdf, wrappedDEK) {
  if (typeof passphrase !== "string" || !passphrase) return null;
  if (
    !kdf
    || kdf.name !== "PBKDF2-SHA256"
    || !kdf.salt
    || !Number.isFinite(kdf.iterations)
    || kdf.iterations < 1000
    || kdf.iterations > 10000000
  ) return null;
  try {
    const kek = await deriveKek(passphrase, base64ToBytes(kdf.salt), kdf.iterations);
    const dekBytes = await decryptBytes(kek, wrappedDEK, aadFor("dek"));
    return await importDek(dekBytes);
  } catch {
    return null;
  }
}

export async function rewrapVaultDek(dek, passphrase, options = {}) {
  const iterations = Number(options.iterations || DEFAULT_ITERATIONS);
  const salt = randomBytes(SALT_BYTES);
  const kek = await deriveKek(passphrase, salt, iterations);
  const raw = await globalThis.crypto.subtle.exportKey("raw", dek);
  const wrappedDEK = await encryptBytes(kek, new Uint8Array(raw), aadFor("dek"));
  return {
    kdf: { name: "PBKDF2-SHA256", iterations, salt: bytesToBase64(salt) },
    wrappedDEK
  };
}

export function manifestSignatureText(manifest) {
  return JSON.stringify({
    format: manifest.format,
    formatVersion: manifest.formatVersion,
    createdAt: manifest.createdAt,
    kdf: manifest.kdf,
    wrappedDEK: manifest.wrappedDEK,
    recordCount: manifest.recordCount
  });
}
