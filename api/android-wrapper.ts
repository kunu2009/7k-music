import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFilesRecursive(baseDir: string, currentDir: string, prefix: string): Array<{ zipPath: string; fullPath: string }> {
  if (!fs.existsSync(currentDir)) return [];
  const results: Array<{ zipPath: string; fullPath: string }> = [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.gradle' || entry.name === 'build' || entry.name === '.idea') {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
    const zipPath = prefix ? `${prefix}/${rel}` : rel;
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(baseDir, fullPath, prefix));
    } else if (entry.isFile()) {
      results.push({ zipPath, fullPath });
    }
  }
  return results;
}

function buildZipArchive(files: Array<{ zipPath: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.zipPath, 'utf8');
    const crc = crc32(file.data);
    const compressed = zlib.deflateRawSync(file.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Deflate compression
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export default function handler(_req: Request, res: Response) {
  try {
    const rootDir = process.cwd();
    const androidDir = path.join(rootDir, 'android');
    if (!fs.existsSync(androidDir)) {
      return res.status(404).json({ error: 'Android wrapper source folder not found.' });
    }

    const collected = collectFilesRecursive(androidDir, androidDir, 'android');
    const workflowPath = path.join(rootDir, '.github', 'workflows', 'build-android-apk.yml');
    if (fs.existsSync(workflowPath)) {
      collected.push({
        zipPath: '.github/workflows/build-android-apk.yml',
        fullPath: workflowPath,
      });
    }
    const pushScriptPath = path.join(rootDir, 'scripts', 'push-and-build-apk.sh');
    if (fs.existsSync(pushScriptPath)) {
      collected.push({
        zipPath: 'scripts/push-and-build-apk.sh',
        fullPath: pushScriptPath,
      });
    }

    const zipEntries = collected.map((entry) => ({
      zipPath: entry.zipPath,
      data: fs.readFileSync(entry.fullPath),
    }));

    const archive = buildZipArchive(zipEntries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="7k-music-android-wrapper.zip"');
    res.setHeader('Content-Length', archive.length.toString());
    return res.status(200).send(archive);
  } catch (error) {
    console.error('Android wrapper zip error:', error);
    return res.status(500).json({ error: 'Failed to bundle Android wrapper project.' });
  }
}
