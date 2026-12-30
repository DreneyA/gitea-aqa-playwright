import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, inflateRawSync } from 'node:zlib';
import { zipArchive } from './files.ts';

/** Reads the archive like an unpacker does: from its end, through the directory, to the file. */
function unpack(archive: Buffer): { name: string; content: Buffer } {
  const end = archive.length - 22;
  assert.equal(archive.readUInt32LE(end), 0x06054b50);
  const directory = archive.readUInt32LE(end + 16);
  assert.equal(directory + archive.readUInt32LE(end + 12), end);
  assert.equal(archive.readUInt32LE(directory), 0x02014b50);
  const nameLength = archive.readUInt16LE(directory + 28);
  const name = archive.toString('utf8', directory + 46, directory + 46 + nameLength);
  const file = archive.readUInt32LE(directory + 42);
  assert.equal(archive.readUInt32LE(file), 0x04034b50);
  const data = file + 30 + archive.readUInt16LE(file + 26);
  const content = inflateRawSync(
    archive.subarray(data, data + archive.readUInt32LE(directory + 20)),
  );
  assert.equal(content.length, archive.readUInt32LE(directory + 24));
  assert.equal(crc32(content), archive.readUInt32LE(directory + 16));
  return { name, content };
}

test('zipArchive keeps a hostile name and the content', () => {
  const content = Buffer.from('Text with ünïcode');
  assert.deepEqual(unpack(zipArchive('../../evil.txt', content)), {
    name: '../../evil.txt',
    content,
  });
});

test('zipArchive makes a small archive from a large file', () => {
  const archive = zipArchive('zeros.bin', Buffer.alloc(20 * 1024 * 1024));
  assert.ok(archive.length < 25_000);
  assert.equal(unpack(archive).content.length, 20 * 1024 * 1024);
});
