import fs from 'node:fs';

// Only the nonfragmented, aligned-clock MP4 with a single unit-rate edit per
// track used by the stage-3 rehearsal. Byte ranges are read from an open file;
// media payloads are never loaded by this parser.
export function exactStage3Endpoint(fd, samples, videoScale, videoTicks, videoMediaStart, withAudio) {
  const invalid = 'Invalid exact stage-3 MP4 movie, track or edit endpoint.';
  const need = (ok) => { if (!ok) throw new Error(invalid); };
  {
    const stat = fs.fstatSync(fd);
    need(stat.isFile() && Number.isSafeInteger(stat.size));
    const read = (position, n, end) => {
      need(position <= end - n);
      const buf = Buffer.alloc(n);
      need(fs.readSync(fd, buf, 0, n, position) === n);
      return buf;
    };
    const boxes = (start, end) => {
      const list = [];
      for (let pos = start; pos < end;) {
        const head = read(pos, 8, end);
        const short = head.readUInt32BE();
        const header = short === 1 ? 16 : 8;
        const len = short === 1 ? Number(read(pos + 8, 8, end).readBigUInt64BE()) : short || end - pos;
        need(Number.isSafeInteger(len) && len >= header && len <= end - pos && list.length < 10000);
        list.push({ kind: head.toString('latin1', 4), start: pos + header, end: pos + len });
        pos += len;
      }
      return list;
    };
    const one = (list, kind) => {
      const found = list.filter((b) => b.kind === kind);
      need(found.length === 1);
      return found[0];
    };
    const children = (b) => boxes(b.start, b.end);
    const head = (b) => {
      const v = read(b.start, 1, b.end)[0];
      need(v === 0 || v === 1);
      return { v, data: (n) => read(b.start, n, b.end) };
    };
    const duration = ({ v, data }, offset) => v ?
      data(offset + 8).readBigUInt64BE(offset) : BigInt(data(offset + 4).readUInt32BE(offset));
    const clock = (b) => {
      const h = head(b);
      const offset = h.v ? 20 : 12;
      return [h.data(offset + 4).readUInt32BE(offset), duration(h, offset + 4)];
    };
    const top = boxes(0, stat.size);
    need(!top.some((b) => b.kind === 'moof'));
    const movie = children(one(top, 'moov'));
    need(!movie.some((b) => b.kind === 'mvex'));
    const [movieScale, movieDuration] = clock(one(movie, 'mvhd'));
    need(movieScale === 48000 && movieDuration === BigInt(samples));
    const expected = new Map([['vide', [videoScale, videoTicks, videoMediaStart]]]);
    if (withAudio) expected.set('soun', [48000, samples, 1024]);
    for (const box of movie.filter((b) => b.kind === 'trak')) {
      const track = children(box);
      const tk = head(one(track, 'tkhd'));
      need(duration(tk, tk.v ? 28 : 20) === movieDuration);
      const media = children(one(track, 'mdia'));
      const handler = one(media, 'hdlr');
      const kind = read(handler.start + 8, 4, handler.end).toString('latin1');
      need(expected.has(kind));
      const [nativeScale, ticks, nativeStart] = expected.get(kind);
      expected.delete(kind);
      const [mediaScale, rawDuration] = clock(one(media, 'mdhd'));
      need(mediaScale === nativeScale && BigInt(ticks) * BigInt(movieScale) === movieDuration * BigInt(mediaScale));
      const boxEdit = one(children(one(track, 'edts')), 'elst');
      const { v, data } = head(boxEdit);
      const len = v ? 28 : 20;
      const edit = data(len);
      need(boxEdit.end - boxEdit.start === len && edit.readUInt32BE(4) === 1 &&
        edit.readUInt32BE(v ? 24 : 16) === 0x00010000);
      const editDuration = v ? edit.readBigUInt64BE(8) : BigInt(edit.readUInt32BE(8));
      const editStart = v ? edit.readBigInt64BE(16) : BigInt(edit.readInt32BE(12));
      // mdhd describes the coded timeline, not the actual duration of this edit.
      need(editDuration === movieDuration && editStart === BigInt(nativeStart) && nativeStart >= 0 &&
        (kind === 'soun' ? rawDuration === editStart + BigInt(ticks) : rawDuration >= BigInt(ticks)));
    }
    need(expected.size === 0);
  }
}
