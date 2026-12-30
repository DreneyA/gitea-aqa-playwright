import { crc32, deflateRawSync } from 'node:zlib';

/** A valid ZIP archive with one file. The name is written as is, also if it leaves the archive. */
export function zipArchive(name: string, content: Buffer): Buffer<ArrayBuffer> {
  const nameBytes = Buffer.from(name);
  const compressed = deflateRawSync(content);

  // The same fields are in the header of the file and in the central directory.
  const DEFLATE = 8;
  const VERSION = 20;
  const common = Buffer.alloc(26);
  common.writeUInt16LE(VERSION, 0);
  common.writeUInt16LE(DEFLATE, 4);
  common.writeUInt32LE(crc32(content), 10);
  common.writeUInt32LE(compressed.length, 14);
  common.writeUInt32LE(content.length, 18);
  common.writeUInt16LE(nameBytes.length, 22);

  const file = Buffer.concat([Buffer.from('PK\x03\x04'), common, nameBytes, compressed]);
  const directory = Buffer.concat([
    Buffer.from('PK\x01\x02'),
    Buffer.from([VERSION, 0]),
    common,
    Buffer.alloc(14),
    nameBytes,
  ]);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(1, 4);
  end.writeUInt16LE(1, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(file.length, 12);
  return Buffer.concat([file, directory, Buffer.from('PK\x05\x06'), end]);
}
