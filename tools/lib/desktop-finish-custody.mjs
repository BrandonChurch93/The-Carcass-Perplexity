import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { filesHash, state } from './hash.mjs';
import { chunkArgs, chunkPlan, sameBuild } from './film-core.mjs';
import { INVENTORY, PRODUCTION, REPORT, RUN, assertRecord, need, regularFile, safeDir,
  sha256File, singleLine, validateSpan, verifyChunkRecord } from './desktop-proof.mjs';
import { claimDesktopFolder } from './desktop-finish-lock.mjs';
import { encoderArguments, run } from './desktop-finish-media.mjs';

export const PRIVATE_REPO = 'BrandonChurch93/The-Carcass-Private';
export const INPUT_TAG = 'finish-inputs-1';
export const FINISH_SCHEMA = 'the-carcass/desktop-finish-inputs/v1';
export const FROZEN_ENGINE = '10ef2df13d6e1058';
export const CAPTURE_MANIFEST_SHA256 = '232581864468c59f99d25cc80ed26c78cf6a25d576d83c7f56dc09934e401dc3';
export const RELEASE_LIMIT = 1_900_000_000;
export const PART_LIMIT = 1_800_000_000;
const SHA = /^[\da-f]{64}$/;
const COMMIT = /^[\da-f]{40}$/;
export const digest = (x) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const safeName = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(s) && !/[. ]$/.test(s) &&
  !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
export const uploadName = (s) => s.replace(/ +/g,'-');

export function json(file) {
  regularFile(file);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function createDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  return safeDir(dir);
}

export function isWithin(dir, candidate) {
  const relative = path.relative(dir, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

export function sameIdentityOnDisk(expected) {
  need(sameBuild(state(), expected), 'Checkout picture identity changed during finish.');
}

export const cueInputFiles = ['assets-src/subs/subs.py', 'assets-src/subs/Lato-Medium.ttf', 'cut/CAPTIONS.json', 'cut/CUTLIST.json'];

export function cueWitnesses(data, cut) {
  const firsts = cut.lines.map((line) => line.first);
  need(cut.fps === 60 && cut.frameCount === PRODUCTION.frameCount && data.fps === 60 && data.frameCount === cut.frameCount &&
    data.lines.length === 18 && firsts.length === 18, 'Not the locked 18-cue cut.');
  return data.lines.flatMap((line, i) => {
    const source = cut.lines[i], id = `${line.clip}-${line.line}`;
    need(id === `${source.clip}-${source.line}` && source.text === line.text && source.unit === line.unit && line.rows.join(' ') === line.text,
      `Caption/CUTLIST mismatch for ${id}.`);
    const fadeIn = source.first + 12, hold = Math.floor(line.out * 60) - 1, fadeOut = Math.round((line.out + (line.gone - line.out) / 2) * 60);
    need(fadeIn < hold && hold < fadeOut && fadeOut < PRODUCTION.frameCount, `Invalid timing for ${id}.`);
    return [{ cue:id, phase:'fade-in', frame:fadeIn }, { cue:id, phase:'hold', frame:hold }, { cue:id, phase:'fade-out', frame:fadeOut }];
  });
}

export function calibratedFloor(m) {
  const master=m?.minimumOutside?.master, hd=m?.minimumOutside?.hd;
  need([master,hd].every((r)=>Number.isInteger(r?.frame)&&Number.isFinite(r.psnrDb)&&r.psnrDb>=38) &&
    m?.master?.width===3840 && m.master.height===2160 && m.master.crf===15 &&
    m?.hd?.width===1920 && m.hd.height===1080 && m.hd.crf===16, 'inputs: missing passing calibration at both real output sizes.');
  const computed=Math.min(38,Math.floor((Math.min(master.psnrDb,hd.psnrDb)-4)*1000)/1000);
  need(m.floorDb===computed && computed>0, 'inputs: calibrated gross-fault floor is inconsistent.');
  return computed;
}

export async function manifestAt(root, cfg, cut, manifestFile, { rehearsal = false } = {}) {
  const mf = json(manifestFile);
  need(mf.schema === FINISH_SCHEMA && mf.frameCount === PRODUCTION.frameCount && mf.fps === 60 &&
    mf.release?.repo === PRIVATE_REPO && mf.release?.tag === INPUT_TAG, 'inputs: invalid pinned finish manifest.');
  need(sameBuild(mf.identity, state()) && mf.identity.engine === FROZEN_ENGINE, 'inputs: manifest/checkout picture identity mismatch.');
  const captureManifest = path.join(root, 'handoff/desktop/manifest.json');
  need(typeof mf.lockedCommit === 'string' && COMMIT.test(mf.lockedCommit) &&
    mf.captureManifestSha256 === CAPTURE_MANIFEST_SHA256 &&
    await sha256File(captureManifest) === mf.captureManifestSha256 &&
    sameBuild(json(captureManifest).identity, mf.identity), 'inputs: frozen READY capture manifest/identity mismatch.');
  need(equal(mf.encoder, encoderArguments(cfg)) && cfg.export.master.audioKbps === 320 &&
    cfg.export.master.crf === 15 && cfg.export.hd.crf === 16, 'inputs: stock encoder settings differ from the finish manifest.');
  need(mf.cueFingerprint === filesHash(cueInputFiles), 'inputs: caption render inputs no longer match the finish manifest.');
  for (const [name, expected] of Object.entries(mf.sourceSha256 ?? {})) {
    need(cueInputFiles.includes(name) && SHA.test(expected) && await sha256File(path.join(root, name)) === expected,
      `inputs: source checksum mismatch for ${name}.`);
  }
  need(Object.keys(mf.sourceSha256 ?? {}).length === cueInputFiles.length, 'inputs: source checksum list is incomplete.');
  const caption = json(path.join(root, 'cut/CAPTIONS.json'));
  need(equal(mf.cueFirstFrames, cut.lines.map((c) => c.first)), 'inputs: printed cue first frames differ from the cut.');
  const witnesses = cueWitnesses(caption, cut);
  if (!rehearsal) need(mf.cloudProof?.engine === FROZEN_ENGINE && SHA.test(mf.cloudProof.nativeReferenceDecodedYuvSha256) &&
    mf.cloudProof?.rows?.length === witnesses.length && witnesses.every((w, i) => {
    const actual = mf.cloudProof.rows[i];
    return actual.cue === w.cue && actual.phase === w.phase && actual.frame === w.frame &&
      Number.isFinite(actual.psnrRgbDirect) && actual.psnrRgbDirect >= 50 && actual.outsideYuvExact === true;
  }), 'inputs: cloud strip proof missing, out of order, or below 50 dB.');
  const all = [...(mf.production ? [mf.production] : []), ...(mf.rehearsals ?? [])];
  need(rehearsal ? Array.isArray(mf.rehearsals) && mf.rehearsals.length > 0 : mf.production,
    'inputs: pinned media records for the selected mode are missing.');
  const names = all.flatMap((r) => ['colour', 'alpha', 'aac'].map((key) => r?.assets?.[key]?.name));
  need(new Set(names).size === names.length && names.every(safeName), 'inputs: invalid or duplicate manifest asset names.');
  const total = all.flatMap((r) => Object.values(r.assets)).reduce((s,f) => s + Number(f.bytes), 0);
  need(Number.isSafeInteger(total) && total > 0 && total <= 400_000_000, 'inputs: private asset budget exceeded.');
  if (!rehearsal) need(mf.calibration?.engine === FROZEN_ENGINE && mf.calibration?.captureManifestSha256 === CAPTURE_MANIFEST_SHA256,
    'inputs: real-size calibration is not bound to the frozen picture.');
  return { mf, witnesses, sha256: await sha256File(manifestFile), absoluteFloor:rehearsal?null:calibratedFloor(mf.calibration) };
}

export function clipFor(mf, spec) {
  const r = spec.rehearsal ? mf.rehearsals?.find((e) => e.first === spec.first && e.last === spec.last) : mf.production;
  need(r, `inputs: no pinned rehearsal media for f${spec.first}–${spec.last}.`);
  const b = r.band;
  need(r.first === spec.first && r.last === spec.last && r.frames === spec.framesTotal &&
    b?.x === 0 && b.width === spec.width && b.y + b.height === spec.height && b.y % 2 === 0 && b.height % 2 === 0 &&
    b.y > 0 && b.height > 0 && b.pixelFormat === 'yuv420p' && b.composite === 'maskedmerge' && b.opacity === 'full-range-per-plane',
    'inputs: mismatched pinned strip geometry or frame span.');
  return r;
}

async function gh(args, signal, { ms = 2 * 60 * 60 * 1000 } = {}) {
  const env = { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  return (await run('gh', args, { signal, ms, env })).stdout.toString();
}

export async function privateRepo(signal) {
  const d = JSON.parse(await gh(['repo', 'view', PRIVATE_REPO, '--json', 'visibility,nameWithOwner'], signal, {ms:45000}));
  need(d.visibility === 'PRIVATE' && d.nameWithOwner?.toLowerCase() === PRIVATE_REPO.toLowerCase(), 'Private repository identity/visibility check failed.');
}

export async function inputFiles(input, managed, clip, signal, { allowDownload = false } = {}) {
  try {
    if (!fs.existsSync(input)) {
      need(allowDownload, `explicit asset directory does not exist: ${input}`);
      need(input === path.join(managed, 'inputs') && isWithin(managed, input),
        'optional downloads require the managed inputs folder.');
      await privateRepo(signal);
      const temp = createDir(path.join(managed, `download.partial-${randomUUID()}`));
      try {
        const expected=Object.values(clip.assets).map((a)=>a.name);
        need(expected.length===3 && expected.every(safeName),'invalid pinned download patterns.');
        await gh(['release','download',INPUT_TAG,'--repo',PRIVATE_REPO,'--dir',temp,...expected.flatMap((name)=>['--pattern',name])], signal);
        await verifyInputs(temp, clip);
        need(!fs.existsSync(input), 'Input destination appeared while downloading.');
        await fs.promises.rename(temp, input);
      } finally { await fs.promises.rm(temp, { recursive:true,force:true,maxRetries:5 }); }
    }
    return await verifyInputs(input, clip);
  } catch (e) { throw new Error(`inputs: ${singleLine(e)}`, { cause:e }); }
}

export async function verifyInputs(input, clip) {
  safeDir(input);
  const files = {};
  for (const key of ['colour','alpha','aac']) {
    const a = clip.assets[key];
    need(safeName(a?.name) && Number.isSafeInteger(a.bytes) && 0 < a.bytes && a.bytes < RELEASE_LIMIT && SHA.test(a.sha256),
      `invalid pinned ${key} record.`);
    const f = path.join(input, a.name);
    need(regularFile(f).size === a.bytes, `${a.name}: byte count mismatch.`);
    need(await sha256File(f) === a.sha256, `${a.name}: SHA-256 mismatch.`);
    files[key] = f;
  }
  return files;
}

export const claimCaptureRead = (dir) => claimDesktopFolder(dir, 'capture', { readOnly:true });

// The old capture kit wrote its real lock as a PID/token link. Only consult it
// for v2 records; r2/v3 informational receipts must never block a read.
function checkLegacyWriter(dir) {
  const file=path.join(dir,'capture.lock');
  if (!fs.existsSync(file)) return;
  let owner;
  try { owner=json(file); } catch { return; }
  if (owner.openedAt || !Number.isSafeInteger(owner.pid) || owner.pid<=0 || typeof owner.token!=='string') return;
  try { process.kill(owner.pid,0); } catch(e) { if(e.code==='ESRCH')return; }
  throw new Error(`Legacy capture folder is already in use by PID ${owner.pid}: ${dir}`);
}

export function acceptedCaptureGate({receipt,inv,report,chunks},requested) {
  const v3=[receipt.currentGate,inv.gate,report.gate].some((g)=>g!==undefined) ||
    chunks.some((c)=>c.frameSha256!==undefined || c.gateReportSha256!==undefined || c.provisional!==undefined || c.gateVerdict!==undefined) ||
    inv.containsProvisionalChunks!==undefined || report.containsProvisionalChunks!==undefined;
  if (!v3) {
    need(!requested,'The legacy capture has no provisional gate report to accept.');
    return {v3,accepted:null};
  }
  const gates=[receipt.currentGate,inv.gate,report.gate];
  const provisional=(r)=>r.gateVerdict==='LOOK'&&r.provisional===true;
  const clean=(r)=>r.gateVerdict==='PASS'&&r.provisional===false;
  need(gates.every((g)=>g&&SHA.test(g.reportSha256)&& (provisional(g)||clean(g))) &&
    gates.every((g)=>equal(g,gates[0])), 'Capture gate provenance differs across completed v3 receipts.');
  need(chunks.every((c)=>SHA.test(c.gateReportSha256) && (provisional(c)||clean(c))),
    'At least one completed v3 chunk lacks unambiguous gate provenance.');
  const look=chunks.filter(provisional);
  need(inv.containsProvisionalChunks===Boolean(look.length) && report.containsProvisionalChunks===Boolean(look.length),
    'Completed receipts disagree with the indexed provisional chunks.');
  if (!look.length) {
    need(!requested,'This capture has no provisional LOOK chunks to accept.');
    return {v3,accepted:null};
  }
  const hashes=[...new Set(look.map((c)=>c.gateReportSha256))];
  need(requested && hashes.length===1 && requested===hashes[0],
    `Provisional LOOK chunks require the Builder's exact accepted gate report SHA-256 via --accept-provisional-gate SHA256; capture records ${hashes.join(', ')}.`);
  return {v3,accepted:{gateReportSha256:requested,chunks:look.map((c)=>c.index)}};
}

export function assertPinnedCaptureGates({ receipt, chunks }, pin) {
  need(typeof pin?.lockedCommit === 'string' && COMMIT.test(pin.lockedCommit) &&
    pin.captureManifestSha256 === CAPTURE_MANIFEST_SHA256, 'No frozen READY capture pin was supplied.');
  const samePin = (manifestSha, commit) => manifestSha === pin.captureManifestSha256 && commit === pin.lockedCommit;
  need([receipt.initialGate, receipt.currentGate].every((g) => g && SHA.test(g.reportSha256) &&
    samePin(g.manifestSha256, g.commit)), 'Initial or current gate did not run under the pinned READY commit and full capture manifest.');
  need(chunks.every((c) => samePin(c.gateManifestSha256, c.gateCommit)),
    'A completed chunk was authorized under a different READY commit or capture manifest.');
}

export async function captureProof(dir, root, cfg, cut, rehearsal, signal, { nativeCalibration=false, acceptedGate=null, productionPin=null } = {}) {
  safeDir(dir);
  const receiptFiles = ['capture-run.json', 'inventory.json', 'capture-report.json'];
  const [receipt, inv, report] = receiptFiles.map((f) => json(path.join(dir,f)));
  need(receipt.schema === RUN && inv.schema === INVENTORY && report.schema === REPORT && report.verdict === 'COMPLETE', 'No COMPLETE capture proof.');
  const { spec, chunks } = inv;
  const {v3,accepted}=acceptedCaptureGate({receipt,inv,report,chunks},acceptedGate);
  if (!rehearsal) {
    need(v3, 'Production FINISH requires the frozen READY v3 receipt and chunk provenance.');
    assertPinnedCaptureGates({ receipt, chunks }, productionPin);
  }
  if (!v3) checkLegacyWriter(dir);
  const { first, last, framesTotal } = spec;
  need(spec.rehearsal === rehearsal && spec.rate === 60 && spec.filmFrames === cut.frameCount && cut.frameCount === PRODUCTION.frameCount &&
    (rehearsal ? spec.width === (nativeCalibration?3840:960) && spec.height === (nativeCalibration?2160:540) && spec.framesTotal <= 120 :
      ['format','tier','width','height'].every((k) => spec[k] === PRODUCTION[k]) && first === 0 && last === 11860 && framesTotal === 11861),
    'Capture dimensions, mode or timeline do not match finish.');
  need(equal(receipt.spec, spec) && equal(report.spec, spec), 'Capture spec differs across receipts.');
  need(SHA.test(inv.captureKey) && inv.captureKey === receipt.captureKey && inv.captureKey === report.captureKey, 'Capture provenance key disagrees.');
  const identity = state();
  need(identity.engine === FROZEN_ENGINE && [receipt, inv, report].every((r) => sameBuild(r.identity, identity)),
    'Capture does not come from the locked checkout and unit hashes.');
  need(receipt.backend === report.backend && (rehearsal ? receipt.backend === 'swiftshader' : ['d3d11','vulkan'].includes(receipt.backend)), 'Capture backend does not match the completed run.');
  const plan = chunkPlan({ what:'film', first,last,shots:cut.shots,cfg,format:spec.format,tier:spec.tier,rate:60 });
  need(chunks.length === plan.length && (rehearsal || plan.length === 112) && report.chunksTotal === plan.length && report.framesTotal === framesTotal,
    'Wrong number of proof chunks or total frames.');
  validateSpan(chunks, spec, {complete:true});
  if (v3) for (let i=0;i<chunks.length;i++) {
    const c=chunks[i]; assertRecord(c,plan[i],spec);
    need(Array.isArray(c.frameSha256)&&c.frameSha256.length===c.frames&&c.frameSha256.every((h)=>typeof h==='string'&&SHA.test(h)),
      `Chunk ${i} lacks exact v3 raw-frame hash coverage.`);
  }
  else for (let i=0;i<chunks.length;i++) {
    // The v3 helper's assertRecord also requires the new raw hash array. Do not
    // synthesize those hashes for genuinely older receipts; validate their v2
    // shape, hashed bytes, and full decoded count independently instead.
    const c=chunks[i], p=plan[i];
    need(['index','first','last','frames'].every((k)=>c[k]===p[k]) && c.file &&
      Number.isSafeInteger(c.bytes)&&c.bytes>0&&SHA.test(c.sha256)&&c.ffprobeFrames===c.frames&&
      Number.isFinite(c.seconds)&&c.seconds>=0&&c.sample===`samples/sample-${c.index}-f${c.first}.jpg`,
      `Legacy chunk ${i} has a missing or invalid proof record.`);
  }
  need(equal(report.chunks, chunks), 'Completed capture report and inventory record different chunk bytes.');
  const keyPlan = plan.map(({ index,first,last,shot,unit }) => ({index,first,last,shot,unit}));
  need(equal(receipt.plan,keyPlan), 'Completed run uses a different locked chunk plan.');
  const shadow = { ...cfg, formats:{master:{id:spec.format,width:spec.width,height:spec.height}},
    export:{...cfg.export,master:{...cfg.export.master,crf:10}} };
  const encoding = chunkArgs({cfg:shadow,format:spec.format,rate:60,out:'<chunk.mp4>'});
  need(equal(receipt.encoding,encoding) && equal(report.encoding,encoding) && equal(inv.encoding,encoding), 'Capture is not stock CRF 10.');
  let files=[];
  if (v3) {
    const checker=path.join(root,'tools/desktop-join-check.mjs');
    const rc=await run(process.execPath,[checker,dir,...(rehearsal?['--rehearsal']:[]),...(accepted?['--accept-provisional']:[])],
      {signal, ms:2*60*60*1000});
    files=rc.stdout.toString().trimEnd().split(/\r?\n/);
  } else {
    safeDir(path.join(dir,'chunks'));
    for(const row of chunks) files.push(await verifyChunkRecord(dir,row,spec,{count:true,signal}));
    checkLegacyWriter(dir);
  }
  need(files.length === chunks.length && files.every((f,i) => f === path.join(dir, ...chunks[i].file.split('/'))),
    'Join check did not print exactly the inventory paths in frame order.');
  const proofs = Object.fromEntries(await Promise.all(receiptFiles.map(async f => [f,await sha256File(path.join(dir,f))])));
  sameIdentityOnDisk(identity);
  const bytes = chunks.reduce((sum,c) => sum+c.bytes,0);
  need(bytes === report.bytes, 'Capture byte total differs from the completed report.');
  return { dir,identity,backend:receipt.backend,spec,chunks,files,captureKey:inv.captureKey,bytes,proofs,acceptedProvisional:accepted };
}

export function diskFloor(capture, rehearsal) {
  return rehearsal ? Math.max(350_000_000, 5 * capture.bytes) : Math.max(20_000_000_000, 4 * capture.bytes + 4_000_000_000);
}

export function freeBytes(dir) {
  const s = fs.statfsSync(dir, { bigint:true });
  return Number(s.bavail * s.bsize);
}

export async function retryIo(fn) {
  for (let j = 0;; j++) {
    try { return await fn(); }
    catch (e) { if (j === 39 || !['EPERM','EACCES','EBUSY','ETXTBSY'].includes(e.code)) throw e; await pause(Math.min(1000,(j+1)*50)); }
  }
}

export async function hashRecord(file) {
  return { bytes:regularFile(file).size, sha256:await sha256File(file) };
}

export async function validRecord(file, record) {
  if (!fs.existsSync(file)) return false;
  return regularFile(file).size === record.bytes && await sha256File(file) === record.sha256;
}

// Both staging and public-facing names are on one NTFS volume. Create-only
// hard-link is the atomic no-clobber equivalent of a rename on Windows;
// ordinary POSIX rename may silently replace a different existing film.
export async function publishRecord(staged, final, record) {
  if (fs.existsSync(final)) {
    need(await validRecord(final,record), `${final} exists with different bytes; choose another --take.`);
  } else {
    need(await validRecord(staged,record), `Proven staging bytes missing or altered: ${staged}.`);
    await retryIo(() => fs.promises.link(staged, final));
  }
  if (fs.existsSync(staged)) await retryIo(() => fs.promises.rm(staged,{force:true}));
}

export const claimFinish = (dir) => claimDesktopFolder(dir,'finish');

export async function splitFile(file, stem, stage, { threshold = RELEASE_LIMIT, partLimit = PART_LIMIT } = {}) {
  const size = regularFile(file).size;
  if (size < threshold) return null;
  need(safeName(stem) && partLimit > 0 && size / partLimit < 100, 'Too many release parts or invalid output name.');
  const records = [];
  const all = createHash('sha256');
  for (let offset=0, i=1; offset<size; offset+=partLimit, i++) {
    const bytes = Math.min(partLimit,size-offset);
    const name = `${stem}.part${String(i).padStart(2,'0')}`;
    const where = path.join(stage,name);
    const w = await fs.promises.open(where,'wx');
    try {
      for await (const b of fs.createReadStream(file,{start:offset,end:offset+bytes-1,highWaterMark:1024*1024})) {
        all.update(b);
        let at = 0;
        while (at < b.length) {
          const r = await w.write(b,at,b.length-at,null);
          need(r.bytesWritten > 0,`Could not write ${name}.`); at += r.bytesWritten;
        }
      }
      await w.sync();
    } finally { await w.close(); }
    const actual = await hashRecord(where);
    need(actual.bytes === bytes, `Truncated split part ${name}.`);
    records.push({name,...actual});
  }
  const sha256 = await sha256File(file);
  const rebuilt = createHash('sha256');
  for (const p of records) for await (const b of fs.createReadStream(path.join(stage,p.name))) rebuilt.update(b);
  need(all.digest('hex') === sha256 && rebuilt.digest('hex') === sha256, 'Byte parts do not reassemble to the proven film.');
  return { name:stem, bytes:size, sha256, parts:records };
}

export function partsText(splits) {
  return splits.map(({name,bytes,sha256,parts}) => [
    `${name} | ${bytes} bytes | SHA-256 ${sha256}`,
    ...parts.map((p) => `${p.name} | ${p.bytes} bytes | SHA-256 ${p.sha256} | private asset ${uploadName(p.name)}`),
    `Git Bash or Linux: cat -- ${parts.map((p)=>`"${p.name}"`).join(' ')} > "${name}"`,
    `Windows cmd.exe: copy /b ${parts.map((p)=>`"${p.name}"`).join('+')} "${name}"`,
    `For downloaded private assets, Git Bash or Linux: cat -- ${parts.map((p)=>`"${uploadName(p.name)}"`).join(' ')} > "${name}"`,
    `For downloaded private assets, Windows cmd.exe: copy /b ${parts.map((p)=>`"${uploadName(p.name)}"`).join('+')} "${name}"`,
  ].join('\n')).join('\n\n') + '\n';
}

async function getRelease(tag, signal) {
  try {
    return JSON.parse(await gh(['api', `repos/${PRIVATE_REPO}/releases/tags/${tag}`], signal, { ms:45000 }));
  } catch (e) {
    if (/HTTP 404/i.test(e.message)) {
      const pages=JSON.parse(await gh(['api',`repos/${PRIVATE_REPO}/releases?per_page=100`,'--paginate','--slurp'],signal,{ms:45000}));
      const matches=pages.flat().filter((r)=>r.tag_name===tag);
      need(matches.length<=1,'More than one private release draft has this tag; choose another take.');
      return matches[0]??null;
    }
    throw e;
  }
}

export async function uploadPrivate({tag,records,release,reportSha,signal}) {
  need(/^final-4k60-\d{1,4}$/.test(tag), 'Invalid private finish tag.');
  await privateRepo(signal);
  for (const row of records) need(safeName(row.name) && row.bytes < RELEASE_LIMIT && await validRecord(path.join(release,row.name),row),
    `Refusing upload of unproved, changed or oversized artifact: ${row.name}.`);
  const receipt=`Desktop finish report SHA-256: ${reportSha}`;
  let remote=await getRelease(tag,signal);
  if (!remote) {
    await gh(['release','create',tag,'--repo',PRIVATE_REPO,'--draft','--title',`The Carcass private final ${tag}`,'--notes',receipt],signal);
    remote=await getRelease(tag,signal);
  }
  need(remote && remote.tag_name===tag && remote.body?.trim()===receipt, 'Private release already exists with a different receipt. Choose another take.');
  // GitHub can rewrite spaces in release asset filenames. Portable, explicit
  // aliases preserve deterministic SHA checks and reassembly instructions.
  const desired=new Map(records.map((r)=>[uploadName(r.name),r]));
  need(desired.size===records.length && new Set([...desired.keys()].map((s)=>s.toLowerCase())).size===desired.size,
    'Portable private release asset names collide.');
  const verify = (asset) => {
    const expect=desired.get(asset.name);
    return expect && asset.size===expect.bytes && asset.digest===`sha256:${expect.sha256}`;
  };
  need(remote.assets.every(verify), 'Private release contains unverified or unexpected bytes; do not clobber.');
  const uploaded=new Set(remote.assets.map((a)=>a.name));
  const stage=createDir(path.join(release,`.upload.partial-${randomUUID()}`));
  try {
    for (const [name,row] of desired) if (!uploaded.has(name)) {
      need(remote.draft, 'Existing published private release is incomplete; do not modify it.');
      const local=path.join(stage,name);
      await retryIo(()=>fs.promises.link(path.join(release,row.name),local));
      await gh(['release','upload',tag,local,'--repo',PRIVATE_REPO],signal);
    }
  } finally { await fs.promises.rm(stage,{force:true,recursive:true,maxRetries:8,retryDelay:150}); }
  remote=await getRelease(tag,signal);
  need(remote?.assets?.length===records.length && remote.assets.every(verify), 'GitHub did not confirm all expected uploaded digests. Draft retained.');
  if (remote.draft) {
    await privateRepo(signal);
    await gh(['release','edit',tag,'--repo',PRIVATE_REPO,'--draft=false'],signal);
  }
  remote=await getRelease(tag,signal);
  need(remote?.draft===false && remote.body?.trim()===receipt && remote.assets?.length===records.length && remote.assets.every(verify),
    'Private release does not prove a published, complete set of the expected bytes.');
  return tag;
}
