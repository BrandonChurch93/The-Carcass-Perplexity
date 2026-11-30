// @ts-nocheck
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { config, rel, readJson } from '../tools/lib/paths.mjs';
import {
  DRAFT_SCHEMA,
  SHEET_SCHEMA,
  REVEAL_CLIP,
  layout,
  disagreements,
  bannedIn,
  sentences,
  texts,
  clipHtml,
  unnamedHtml,
  rulesHtml,
  markdown
} from '../tools/lib/script-sheet-core.mjs';

// The draft as Brandon wrote it in his review notes of 2026-11-25 (note 7 in kit/PROGRESS.md), word for word.
const NOTE = [
  ['n1', ['Past the last calm water, there is a shore.', 'Nothing on it has a name.', 'Nothing on it should be alive.', 'All of it is.']],
  [
    'n2',
    [
      'The strait.',
      'Blades of stone, taller than the storms that break on them.',
      'At low tide the winged ones come down to feed. They do not have long.',
      'High in the weed hangs one that stayed. Then the sea returns. All at once.'
    ]
  ],
  ['n3', ['The fire.', 'A lake of it, under a black skin.', 'The tall ones walk the skin, and drink from the cracks.', 'Sometimes the skin gives way. The fire beneath has never cooled.']],
  ['n4', ['The pits.', 'The ground breathes here. Slow. From far below.', 'Red growth crowds the rim, feeding on the breath.', 'The pale herds graze the channel, and never the rim. One did.']],
  ['n5', ['The red flats.', 'The ground still bleeds here. No rain made this.', 'The heavy ones wallow in it, and grow fat.', 'The salt keeps whatever it catches. Forever.']],
  ['n6', ['The ridge.', 'Above the cloud. Above the storm.', 'Every night the lightning walks it. Spire to spire.', 'The herds shelter in the hollow beneath, and wait for morning.']],
  ['n7', ['The lake.', 'Still. Gold at the edge. Black at the center.', 'The herds drink at the shallows. None of them looks down.', 'The center has no floor. Something there looks back.']],
  ['n8', ['From high enough, the land has a shape.', 'None of it was ever land.', 'It was a titan.', 'Everything here feeds on it. And it is not finished.']]
] as const;

const cfg = config();
const cut = readJson(rel('cut', 'CUTLIST.json'));
const map = readJson(rel('cut', 'MAP.json'));
const draft = readJson(rel('cut', 'SCRIPT-DRAFT.json'));
const sheet = layout(draft, cut, map, cfg);
const saved = readJson(rel('cut', 'SCRIPT-SHEET.json'));
const row = (id: string) => sheet.rows.find((r: any) => r.id === id);

describe('the draft of the script', () => {
  it('holds Brandon\'s words unchanged: eight clips of four lines', () => {
    expect(draft.schema).toBe(DRAFT_SCHEMA);
    expect(draft.clips.map((c: any) => c.id)).toEqual(NOTE.map(([id]) => id));
    for (const [id, lines] of NOTE) {
      const clip = draft.clips.find((c: any) => c.id === id);
      expect(clip.lines.map((l: any) => l.text)).toEqual([...lines]);
    }
  });

  it('gives two replacement lines for every line it marks, and none that repeats the line', () => {
    for (const c of draft.clips)
      for (const l of c.lines) {
        if (!l.mark) continue;
        expect(l.mark.why.length).toBeGreaterThan(20);
        expect(l.mark.replace).toHaveLength(2);
        const said = l.mark.replace.map((x: any) => x.text);
        expect(new Set([l.text, ...said]).size).toBe(3);
      }
  });

  it('is in the config since the script is final (note 17): each line as drafted, and each marked line as the replacement that stands', () => {
    expect(cfg.narration.clips).toHaveLength(8);
    let marked = 0;
    for (const c of draft.clips) {
      const stands = c.lines.map((l: any) => {
        if (!l.mark) return l.text;
        marked += 1;
        expect(['A', 'B'], `${c.id}: ${l.text}`).toContain(l.mark.stands);
        return l.mark.replace['AB'.indexOf(l.mark.stands)].text;
      });
      expect(cfg.narration.clips.find((x: any) => x.id === c.id).lines).toEqual(stands);
    }
    expect(marked).toBe(11);
    expect(cfg.narration.clips[0].lines[0]).toBe('Past the last calm water, there is a shore.');
    expect(cfg.narration.clips[7].lines).toEqual(['The land has a shape.', 'None of it was ever land.', 'It was a titan.', 'Everything here feeds on it. And it is not finished.']);
  });
});

describe('the script sheet', () => {
  it('lays all 32 lines against the cut list, each on shots of its own place', () => {
    expect(sheet.schema).toBe(SHEET_SCHEMA);
    expect(sheet.rows).toHaveLength(32);
    for (const r of sheet.rows) {
      expect(r.shots.length).toBeGreaterThan(0);
      const place = cut.places.find((p: any) => p.unit === r.unit);
      expect(r.first).toBeGreaterThanOrEqual(place.first);
      expect(r.first).toBeLessThanOrEqual(place.last);
      expect(r.start).toBeCloseTo(r.first / cut.fps, 1);
      for (const id of r.on) expect(cut.shots.some((s: any) => s.id === id)).toBe(true);
    }
  });

  it('keeps the lines of a clip in order, a pause apart', () => {
    for (const c of sheet.clips) {
      const rows = sheet.rows.filter((r: any) => r.clip === c.id);
      expect(rows.map((r: any) => r.line)).toEqual([1, 2, 3, 4]);
      for (let i = 1; i < rows.length; i++) expect(rows[i].start).toBeGreaterThanOrEqual(rows[i - 1].start);
    }
  });

  it('agrees with the Builder\'s marks: what the estimate finds too long or tight is marked, and every replacement fits', () => {
    expect(disagreements(sheet)).toEqual([]);
    for (const r of sheet.rows) for (const x of r.mark?.replace ?? []) expect(x.verdict).not.toBe('too long');
  });

  it('marks 11 lines: 5 too long, 2 tight and 4 for the picture', () => {
    expect(sheet.totals.marked).toBe(11);
    expect(sheet.totals.byKind).toEqual({ length: 5, tight: 2, picture: 4 });
    expect(sheet.rows.filter((r: any) => r.mark).map((r: any) => r.id)).toEqual(['n2.2', 'n2.3', 'n3.4', 'n4.3', 'n4.4', 'n5.2', 'n6.2', 'n6.4', 'n7.3', 'n7.4', 'n8.1']);
  });

  it('has none of the words the note rules out, in the draft or in a replacement', () => {
    expect(bannedIn(sheet.rows)).toEqual([]);
    const all = texts(sheet.rows).map((t: any) => t.text).join(' ');
    expect(all).not.toMatch(/\b(I|you|your|men|man|people|map|maps|god|gods)\b/i);
  });

  it('names no body before the Reveal', () => {
    const before = texts(sheet.rows.filter((r: any) => r.clip !== REVEAL_CLIP)).map((t: any) => t.text).join(' ');
    expect(before).not.toMatch(/\b(body|bodies|corpse|carcass|rib|ribs|heart|spine|eye|blood|flesh|bone|bones|skull|titan|giant)\b/i);
    expect(row(`${REVEAL_CLIP}.3`).text).toBe('It was a titan.');
  });

  it('reports the old draft placement at the reveal strike but does not speak that line', () => {
    const third = row('n8.3');
    expect(third.first).toBe(10027);
    expect(third.onStrike).toBe(true);
    expect(third.spoken).toBeNull();
    const strike = sheet.strikes.find((s: any) => s.name === 'revealHit');
    expect(Math.round(strike.film * cut.fps)).toBe(third.first);
    expect(row('n8.2').end).toBeLessThan(strike.from);
  });

  it('times each sentence of a line, and the sentences add up to the line', () => {
    for (const r of sheet.rows) {
      expect(r.sentences.map((s: any) => s.text).join(' ')).toBe(r.text);
      expect(r.sentences[0].from).toBeCloseTo(r.start, 2);
      expect(r.sentences[r.sentences.length - 1].to).toBeCloseTo(r.end, 1);
      for (let i = 1; i < r.sentences.length; i++) expect(r.sentences[i].from).toBeGreaterThanOrEqual(r.sentences[i - 1].to - 0.001);
    }
    expect(sentences('The center has no floor. Something there looks back.', 0)).toHaveLength(2);
  });

  it('says how long the draft is against the approved script', () => {
    expect(sheet.totals.seconds).toBeCloseTo(sheet.rows.reduce((a: number, r: any) => a + r.seconds, 0), 1);
    // The approved script is the spoken one, 18 of the 32 lines: 61.74 s by the estimate of the sheet.
    expect(sheet.totals.approvedLines).toBe(18);
    expect(sheet.totals.approvedSeconds).toBe(61.74);
    expect(sheet.totals.approvedCharacters).toBe(545);
    expect(sheet.totals.seconds).toBeGreaterThan(sheet.totals.approvedSeconds);
    expect(sheet.rules.some((r: string) => r.startsWith('About the same length as now'))).toBe(true);
  });

  it('answers each of the note\'s rules in one line', () => {
    const starts = ['No "I", no "you"', 'Nothing says outright', 'Eight clips, four lines each: met.', 'About the same length', 'Every line falls on the picture', 'The third line of the Reveal lands', 'Short, blunt lines'];
    for (const s of starts) expect(sheet.rules.filter((r: string) => r.startsWith(s))).toHaveLength(1);
    expect(sheet.rules.find((r: string) => r.startsWith('Every line falls'))).toContain('21 of the 32 do as written. The other 11 are marked: 5 too long for their shots, 2 with too little to spare and 4 that do not match what the shot shows.');
  });

  it('lists what a shot shows and no line names', () => {
    expect(sheet.unnamed.map((u: any) => u.shot)).toEqual(['heart-05', 'marsh-02', 'spine-02', 'spine-03', 'eye-03']);
    for (const u of sheet.unnamed) {
      expect(cut.shots.some((s: any) => s.id === u.shot)).toBe(true);
      expect(u.what.length).toBeGreaterThan(20);
    }
  });
});

describe('the sheet that is committed', () => {
  // The committed sheet is the draft of 2026-11-25 laid out again since the narration was cut (2026-11-26). Its
  // "approved" lengths are those of the approved script, the 18 lines the film speaks, so nothing but the pictures is
  // left out of the comparison with what the tool makes today. One rule line quotes that length.
  const quotesApproved = (line: string) => /approved script is [\d.]+ s/.test(line);
  const bare = (s: any) => ({
    ...s,
    sheets: undefined,
    rows: s.rows.map((r: any) => ({ ...r, pictures: undefined })),
    unnamed: s.unnamed.map((u: any) => ({ ...u, thumb: undefined }))
  });

  it('is what the tool makes from the draft, the cut list and the cut of the narration today', () => {
    expect(JSON.parse(JSON.stringify(bare(saved)))).toEqual(JSON.parse(JSON.stringify(bare(sheet))));
    expect(saved.rules.filter((x: any) => quotesApproved(typeof x === 'string' ? x : JSON.stringify(x)))).toHaveLength(1);
    expect(saved.totals.approvedSeconds).toBe(61.74);
    expect(saved.totals).toMatchObject({ lines: 32, approvedLines: 18, cutLines: 14, shortenedLines: 1 });
  });

  it('says of every line what the cut of the narration does to it', () => {
    const gone = saved.rows.filter((r: any) => r.spoken === null).map((r: any) => r.id);
    expect(gone).toEqual(['n1.2', 'n1.3', 'n1.4', 'n2.3', 'n2.4', 'n3.4', 'n4.3', 'n4.4', 'n5.4', 'n6.4', 'n7.3', 'n7.4', 'n8.2', 'n8.3']);
    expect(saved.rows.filter((r: any) => r.shortened).map((r: any) => [r.id, r.spoken])).toEqual([['n8.4', 'Everything here feeds on it.']]);
    // A line the film speaks is spoken in the words the config holds for it.
    const recorded = cfg.narration.clips.flatMap((c: any) => c.lines.map((text: string, i: number) => [`${c.id}.${i + 1}`, text]));
    for (const [id, text] of recorded) {
      const r = saved.rows.find((x: any) => x.id === id);
      if (r.spoken !== null && !r.shortened) expect(r.spoken, id).toBe(text);
    }
    expect(saved.clips.map((c: any) => c.approvedLines)).toEqual([1, 2, 3, 2, 3, 3, 2, 2]);
    const md = markdown(saved);
    expect(md).toContain('The film speaks 18 of these 32 lines, with 14 lines cut from the film whole and 1 line cut to its first words.');
    expect(md.match(/^Cut from the film\. /gm)).toHaveLength(14);
    expect(md).toContain('Cut to its first words in the film, which speaks: "Everything here feeds on it." The whole line is recorded and kept.');
    const n8 = clipHtml(saved, 'n8', { src: (p: any) => p.file });
    expect(n8.match(/<article class="row[^"]* cut">/g)).toHaveLength(2);
    expect(n8.match(/<p class="film">/g)).toHaveLength(3);
    expect(n8).toContain('which speaks 2 of these 4 lines');
    expect(clipHtml(saved, 'n1', { src: (p: any) => p.file }).match(/<p class="film">/g)).toHaveLength(3);
  });

  it('lays the same draft with nothing cut when the cut is empty', () => {
    const whole = layout(draft, cut, map, { ...cfg, narration: { ...cfg.narration, cut: { dropped: [], shortened: [] } } });
    expect(whole.totals).toMatchObject({ lines: 32, approvedLines: 32, cutLines: 0, shortenedLines: 0 });
    expect(whole.rows.every((r: any) => typeof r.spoken === 'string' && r.shortened === false)).toBe(true);
    expect(whole.rules.find((r: string) => r.startsWith('About the same length as now'))).toMatch(/where the approved script is [\d.]+ s, by the same estimate/);
    expect(markdown(whole)).not.toContain('The film speaks');
    // The rows are judged as they were: the cut changes what the film speaks, not where a line of the draft lies.
    const strip = (r: any) => ({ ...r, spoken: undefined, shortened: undefined });
    expect(whole.rows.map(strip)).toEqual(sheet.rows.map(strip));
  });

  it('carries a picture for every line and every unnamed thing, and the files are there', () => {
    for (const r of saved.rows) {
      expect(r.pictures.length).toBeGreaterThan(0);
      for (const p of r.pictures) expect(fs.existsSync(rel(p.file))).toBe(true);
    }
    for (const u of saved.unnamed) expect(fs.existsSync(rel(u.thumb.file))).toBe(true);
    expect(saved.sheets).toHaveLength(8);
    for (const s of saved.sheets) expect(fs.existsSync(rel(s.file))).toBe(true);
  });

  it('reads the same in the markdown copy', () => {
    const md = fs.readFileSync(rel('cut', 'SCRIPT-SHEET.md'), 'utf8');
    expect(md).toBe(markdown(saved));
    for (const [, lines] of NOTE) for (const l of lines) expect(md).toContain(l);
    expect(md.replace(/!\[/g, '[')).not.toMatch(/[\u2014!]/);
  });

  it('draws as a page part with no em dash, no exclamation point and nothing from outside', () => {
    const html = [...saved.clips.map((c: any) => clipHtml(saved, c.id, { src: (p: any) => `script/${p.file.split('/').pop()}` })), unnamedHtml(saved, { src: (p: any) => `script/${p.file.split('/').pop()}` }), rulesHtml(saved)].join('\n');
    expect(html).not.toMatch(/https?:|<script|<link/i);
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/[\u2014!]/);
    expect(html.match(/<img /g)!.length).toBeGreaterThanOrEqual(32);
    expect(html).toContain('It was a titan.');
  });
});
