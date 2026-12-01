import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createHash } from 'node:crypto';

const listen = (address) => new Promise((resolve, reject) => {
  const server = net.createServer((socket) => socket.destroy());
  server.once('error', reject);
  server.listen(address, () => { server.off('error', reject); resolve(server); });
});
const close = (server) => new Promise((resolve) => server ? server.close(() => resolve()) : resolve());
const probe = (address) => new Promise((resolve) => {
  const client = net.createConnection(address);
  const finish = (status) => { client.destroy(); resolve(status); };
  client.once('connect', () => finish('live'));
  client.once('error', (e) => finish(e.code));
  client.setTimeout(3000, () => finish('timeout'));
});

export function finishLockReceiptSafe(dir) {
  const file=path.join(dir,'finish.lock');
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (stat && (stat.isSymbolicLink() || !stat.isFile() || stat.nlink!==1))
    throw new Error(`Unsafe finish.lock directory entry (symlink, junction or hard link), left untouched: ${file}`);
}

// Use the READY writer's exact OS lock namespace. Neither this capture reader
// nor the finish writer creates, truncates or removes an informational receipt.
export async function claimDesktopFolder(dir, kind, { readOnly = false } = {}) {
  const folder = fs.realpathSync(path.resolve(dir));
  const windows = process.platform === 'win32';
  const token = createHash('sha256').update(windows ? folder.toLowerCase() : folder).digest('hex').slice(0, 16);
  const name = `carcass-${kind}-${token}`;
  const socketName = `.${kind}.sock`;
  const socketFile = path.join(folder, socketName);
  let server, guard, fd;
  const clean = async () => {
    try { await close(server); }
    finally {
      if (fd !== undefined) fs.closeSync(fd);
      await close(guard);
    }
  };
  try {
    if (!readOnly) finishLockReceiptSafe(folder);
    if (windows) {
      server = await listen(`\\\\.\\pipe\\${name}`);
    } else {
      // An abstract socket is released by Linux on exit, even after SIGKILL.
      // It serializes stale-file recovery so two contenders cannot unlink
      // each other's newly bound filesystem socket between probe and unlink.
      guard = await listen(`\0${name}`);
      let address = socketFile;
      if (Buffer.byteLength(address) >= 100) {
        fd = fs.openSync(folder, 'r');
        address = `/proc/self/fd/${fd}/${socketName}`;
      }
      const before = fs.lstatSync(socketFile, { throwIfNoEntry: false });
      if (before) {
        if (!before.isSocket()) throw new Error(`${socketFile} is not a Unix socket; it was not removed.`);
        const status = await probe(address);
        if (status !== 'ECONNREFUSED') throw Object.assign(new Error(`Socket probe returned ${status}.`), { code: 'EADDRINUSE' });
        const after = fs.lstatSync(socketFile, { throwIfNoEntry: false });
        if (after && (!after.isSocket() || before.dev !== after.dev || before.ino !== after.ino)) {
          throw Object.assign(new Error('Socket owner changed while probing.'), { code: 'EADDRINUSE' });
        }
      }
      // The abstract guard is sufficient and does not change directory entries.
      // The stock writer must claim this same guard before touching its socket.
    }
    if (!readOnly) finishLockReceiptSafe(folder);
  } catch (e) {
    await clean();
    if (e.code === 'EADDRINUSE') throw new Error(`${kind[0].toUpperCase()}${kind.slice(1)} folder is already in use: ${dir}`, { cause: e });
    throw e;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await clean();
  };
}
