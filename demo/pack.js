import { readSkin } from "../src/skin.js";

const mb = 1024 * 1024;
const invalid = () => {
  throw new TypeError(
    "Damaged or unsupported ZIP. Use a regular, unencrypted ZIP of skin JSON files.",
  );
};

async function limited(stream, max) {
  const chunks = [];
  let size = 0;
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new TypeError("ZIP exceeds its size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});

// Read the central directory so ZIPs with trailing data descriptors also work.
// Never extract files to disk or run code from a pack.
export async function readPack(source) {
  if (typeof source === "string") {
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(source)) throw new TypeError("Invalid pack name.");
    const response = await fetch(`./packs/${source}.zip`, {
      mode: "same-origin",
      credentials: "omit",
      redirect: "error",
    });
    if (!response.ok || !response.body)
      throw new Error("Pack unavailable. Choose Import to open a ZIP on this device.");
    source = response.body;
  } else {
    if (source.size > 16 * mb) throw new TypeError("Choose a ZIP up to 16 MB.");
    source = source.stream();
  }
  const bytes = await limited(source, 16 * mb);
  const view = new DataView(bytes.buffer);
  const u16 = (i) => view.getUint16(i, true);
  const u32 = (i) => view.getUint32(i, true);
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length))
    end--;
  if (end < min || u32(end + 4) || u16(end + 8) !== u16(end + 10)) invalid();
  const count = u16(end + 10);
  let pos = u32(end + 16),
    total = 0;
  if (count > 256 || pos + u32(end + 12) !== end) invalid();
  const start = pos;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const skins = new Map();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 8) & 1 || u16(pos + 34)) invalid();
    const method = u16(pos + 10),
      crc = u32(pos + 16),
      size = u32(pos + 20),
      length = u32(pos + 24),
      nameSize = u16(pos + 28),
      local = u32(pos + 42);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameSize));
    pos += 46 + nameSize + u16(pos + 30) + u16(pos + 32);
    if (
      pos > end ||
      local + 30 > start ||
      u32(local) !== 0x04034b50 ||
      u16(local + 8) !== method ||
      u16(local + 6) & 1 ||
      ![0, 8].includes(method)
    )
      invalid();
    const offset = local + 30 + u16(local + 26) + u16(local + 28);
    if (
      offset + size > start ||
      !name ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").includes("..") ||
      name.includes("\0")
    )
      invalid();
    if (name.endsWith("/") || name.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(name))
      continue;
    if (!/\.json$/i.test(name))
      throw new TypeError(
        "Use a ZIP of exported skin JSON files only. Source code and loose images cannot be loaded.",
      );
    total += length;
    if (length > mb || total > 32 * mb || skins.size >= 128)
      throw new TypeError("Use up to 128 skins, 1 MB each and 32 MB total.");
    let data = bytes.subarray(offset, offset + size);
    if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      data = await limited(stream, length);
    }
    let check = 0xffffffff;
    for (const byte of data) check = (check >>> 8) ^ crcTable[(check ^ byte) & 255];
    if (data.length !== length || ~check >>> 0 !== crc) invalid();
    try {
      const skin = readSkin(
        JSON.parse(decoder.decode(data), (key, value) => {
          if (key === "href" && (typeof value !== "string" || !value.startsWith("data:image/")))
            throw new TypeError("Embed images in pack skins.");
          return value;
        }),
      );
      if (skins.has(skin.id)) throw new TypeError("Give each skin a unique id.");
      skins.set(skin.id, skin);
    } catch (error) {
      throw new TypeError(`${name.slice(-80)} — ${error.message}`);
    }
  }
  if (pos !== end || !skins.size) invalid();
  return Array.from(skins.values());
}
