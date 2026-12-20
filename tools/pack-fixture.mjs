import { crc32, deflateRawSync } from "node:zlib";

// Small ZIP fixture for the browser and parser tests. No private artwork needed.
export function zipFiles(entries, method = 8) {
  const files = [],
    directory = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const path = Buffer.from(name),
      raw = Buffer.from(JSON.stringify(value));
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(path.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    local.copy(header, 6, 4, 30);
    header.writeUInt32LE(offset, 42);
    files.push(local, path, data);
    directory.push(header, path);
    offset += local.length + path.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}
