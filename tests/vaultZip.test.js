import test from "node:test";
import assert from "node:assert/strict";
import { createZip, readZip, readZipText, crc32 } from "../src/vaultZip.js";

const encoder = new TextEncoder();

test("zip round-trip preserves text, binary and unicode filenames", async () => {
  const binary = new Uint8Array(512);
  for (let index = 0; index < binary.length; index += 1) binary[index] = index % 256;
  const zip = await createZip([
    { name: "manifest.json", data: encoder.encode('{"format":"test"}') },
    { name: "reports/报表-1.bin", data: binary },
    { name: "notes.txt", data: encoder.encode("hello world") }
  ]);
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);

  const entries = await readZip(zip);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].name, "manifest.json");
  assert.equal(readZipText(entries[0]), '{"format":"test"}');
  assert.equal(entries[1].name, "reports/报表-1.bin");
  assert.deepEqual(entries[1].data, binary);
  assert.equal(readZipText(entries[2]), "hello world");
});

test("compressible data uses deflate and still round-trips", async () => {
  const payload = encoder.encode("a".repeat(20000));
  const zip = await createZip([{ name: "big.txt", data: payload }]);
  const entries = await readZip(zip);
  assert.equal(entries[0].method, 8);
  assert.deepEqual(entries[0].data, payload);
  assert.ok(zip.length < payload.length);
});

test("incompressible small entries are stored", async () => {
  const payload = new Uint8Array(32).fill(7);
  const zip = await createZip([{ name: "small.bin", data: payload }], { date: new Date(2026, 0, 1) });
  const entries = await readZip(zip);
  assert.equal(entries[0].method, 0);
  assert.deepEqual(entries[0].data, payload);
});

test("crc32 matches known values", () => {
  assert.equal(crc32(encoder.encode("")), 0);
  assert.equal(crc32(encoder.encode("123456789")), 0xcbf43926);
});

test("tampered payload fails checksum verification", async () => {
  const zip = await createZip([{ name: "a.txt", data: encoder.encode("safe payload") }]);
  const nameLength = encoder.encode("a.txt").length;
  const dataStart = 30 + nameLength;
  const tampered = new Uint8Array(zip);
  tampered[dataStart] ^= 0xff;
  await assert.rejects(() => readZip(tampered));
});

test("truncated archives are rejected", async () => {
  const zip = await createZip([{ name: "a.txt", data: encoder.encode("payload") }]);
  await assert.rejects(() => readZip(zip.subarray(0, 20)));
  await assert.rejects(() => readZip(new Uint8Array([1, 2, 3, 4])));
});
