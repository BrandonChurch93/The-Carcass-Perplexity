#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ROOT, config } from './lib/paths.mjs';
import { need, PRODUCTION, sha256File, singleLine } from './lib/desktop-proof.mjs';
import { audioProof, decodeChunk, finishArguments, inspectMediaTools, recheckMediaTools, run, seekDecodedFrame, seekIndices, start, videoAndPackets,
  videoPacketLedger, withMediaTools,
  writeFrame } from './lib/desktop-finish-media.mjs';
import { assertAcceptedC4Bytes, assertDirectory, assertFixedNtfsVolume, captureProof, checkFilledFinishMessage, checkLocalC4Receipts, checkRawFinishMessage,
  claimCaptureRead, claimFinish, clipFor, createDir, digest, directoryIdentity,
  diskFloor, equal, exclusiveStage, finishOrderDigest, finishToolProvenance, fixedCuredCapturePath, freeBytes, hashRecord, hashUniqueRecord, inputFiles, isCommit, isSha256, json, manifestAt, parseFinishOrderBlock,
  partsText, publishRecord, readAcceptedC4, safeName, sameIdentityOnDisk, splitFile, strictFinishText, validRecord, validateFinishPaths, verifyAcceptedGateFiles, verifyInputs,
  writeNewJson } from './lib/desktop-finish-custody.mjs';
import { orderedRawHash, proveEveryFrame, proveExactPackets, proveOutput, proveSamples, reviewJpegs, samplePlan } from './lib/desktop-finish-qa.mjs';
import { nativeFinishSelfTest, verifyNativeSelfTest } from './lib/desktop-finish-native.mjs';
import { inspectNumberedTask, readTaskRecords, recordWorkerExit, requireOuterTaskObservation, taskPhase, workerExitPath } from './lib/desktop-finish-task.mjs';

export const FINISH_ROOT = 'out/work/desktop/finish';
const FINISH_REPORT = 'the-carcass/desktop-finish-result/v4';
const JOURNAL = 'the-carcass/desktop-finish-journal/v3';
const PRODUCTION_FINISH_SPEC=Object.freeze({...PRODUCTION,rehearsal:false,first:0,last:PRODUCTION.frameCount-1,framesTotal:PRODUCTION.frameCount});

export function argumentsOf(argv) {
  const {values:v}=parseArgs({args:argv,strict:true,allowPositionals:false,options:{capture:{type:'string'},assets:{type:'string'},
    rehearsal:{type:'boolean'},take:{type:'string'},'order-commit':{type:'string'},'accept-provisional-gate':{type:'string'},
    'native-receipt':{type:'string'}}});
  need(v.capture && v.assets !== '', 'Usage: node tools/desktop-finish.mjs --capture DIR (--order-commit SHA | --rehearsal) [--assets DIR] [--take 2..9999] [--accept-provisional-gate SHA256]');
  need(v.take===undefined || (/^[1-9]\d{0,3}$/.test(v.take) && Number(v.take)>=2), '--take must be a whole number from 2 through 9999.');
  need(!v.rehearsal || (!v['order-commit'] && !v.take && !v['native-receipt']), 'Rehearsal cannot carry a FINISH order, native receipt or a production take number.');
  need(v['accept-provisional-gate']===undefined||/^[0-9a-f]{64}$/i.test(v['accept-provisional-gate']),
    '--accept-provisional-gate must be an exact 64-character SHA-256.');
  return { capture:path.resolve(v.capture), captureSpelling:v.capture, assets:v.assets?path.resolve(v.assets):null, take:Number(v.take??1),
    rehearsal:v.rehearsal===true, orderCommit:v['order-commit'], acceptedGate:v['accept-provisional-gate']?.toLowerCase()??null,
    nativeReceipt:v['native-receipt']??null };
}

export function namesFor(take,rehearsal=false) {
  const qualifier = take===1?'':` take ${take}`;
  const fileSuffix = take===1?'':`.take${take}`;
  return {
    master: rehearsal?'The Carcass - Finish Rehearsal - 960x540.mp4':`The Carcass - Final Film${qualifier} 4K 60 fps - 3840x2160.mp4`,
    hd: rehearsal?'The Carcass - Finish Rehearsal Lanczos - 480x270.mp4':`The Carcass - Final Film${qualifier} 60 fps from the 4K picture - 1920x1080.mp4`,
    report:`finish-report${fileSuffix}.json`, markdown:`FINISH-REPORT${fileSuffix}.md`, parts:`PARTS${fileSuffix}.txt`, review:take===1?'review':`review-take${take}`,
  };
}

function outputRoot() {
  let dir=ROOT;
  for (const part of FINISH_ROOT.split('/')) dir=createDir(path.join(dir,part));
  return dir;
}

function wallClock(epoch) { return new Date(epoch).toISOString().replace(/\.\d{3}Z$/,'Z'); }
function qualityLine(minimum){
  const stat=(r)=>r?`${r.psnrDb.toFixed(3)}dB@f${r.frame}`:'exact';
  return `finish: measured outside-band minimum master=${stat(minimum.master)} hd=${stat(minimum.hd)}`;
}

export async function compose({capture,hd,clip,movies,samples,audit,sources,signal,heartbeat,assertPaths=()=>{}}) {
  const local=samples.positions.map((f)=>f-capture.spec.first);
  const args=finishArguments({cfg:config(),dimensions:capture.spec,hd,band:clip.band,clip:clip.files,movies,samples:local,audit});
  assertPaths();
  const p=start('ffmpeg',args,{input:true,signal});
  let updates='', lastProgress=0;
  p.p.stdout.on('data',(b)=>{
    updates+=b.toString();
    const lines=updates.split(/\r?\n/); updates=lines.pop();
    for (const l of lines) if (/^frame=\d+$/.test(l)) lastProgress=Number(l.slice(6));
  });
  const order=orderedRawHash(), wanted=new Set(samples.source);
  let at=capture.spec.first;
  try {
    for (const [i,row] of capture.chunks.entries()) {
      assertPaths();
      sameIdentityOnDisk(capture.identity);
      const file=capture.files[i];
      need(at===row.first && await sha256File(file)===row.sha256, `Capture changed before decoding chunk ${i}.`);
      await videoAndPackets(file,capture.spec,row.frames,signal,{strip:true});
      await decodeChunk(file,capture.spec,row.frames,async (buffer,position)=>{
        need(at===row.first+position, `Gap/overlap at source f${at}.`);
        order.add(at,buffer);
        if (wanted.has(at)) sources.set(at,buffer);
        await writeFrame(p.p,buffer,signal);
        at++; heartbeat(at-capture.spec.first,lastProgress);
      },signal);
      need(at===row.last+1, `Chunk ${i} did not cover its full indexed span.`);
    }
    need(at===capture.spec.last+1 && wanted.size===sources.size, 'Raw capture feed did not cover the exact indexed span.');
    p.p.stdin.end();
    await p.finish('Single-pass dual encode');
    assertPaths();
    return {argv:args,count:at-capture.spec.first,sourceDigest:order.finish()};
  } finally { p.kill(); await p.closed; }
}

function markdownOf(report) {
  const summarize=(rows)=>{
    const d=rows.map((r)=>r.outside.psnrDb).filter(Number.isFinite);
    return d.length?`${Math.min(...d).toFixed(3)} dB minimum outside-band PSNR`:'outside-band samples exact';
  };
  const s=report.samples;
  return [
    '# The Carcass: desktop finish proof','',
    `MEASURED: ${report.frames} frames at 60 fps, from native f${report.source.first} to f${report.source.last}. The two H.264 streams decoded strictly; both copied the same verified AAC packet stream.`,
    `MEASURED: Both decoded movies were checked at every index against a separately rebuilt composite, with Y/U/V tile bounds and adjacent-image position checks. Whole-coverage replay took ${report.coverage.elapsedSeconds.toFixed(2)} seconds.`,
    'MEASURED: Both MP4 presentations explicitly declare square pixels, 16:9 display and matching limited BT.709 tags. Each has the identity playback transform, two active default tracks at normal volume, no user metadata or chapters, and only its exact priming or decode-reorder edit.',
    `MEASURED: Both MP4 sync tables match AVC IDRs in decode order and the full independent replay. Pre-input video seeks matched sequential frames at ${report.coverage.randomAccess.master.map(r=>r.seconds+' s').join(', ')}; both AAC roll maps cover the exact access units and bounded one-unit-preroll audio seeks matched linear PCM.`,
    'MEASURED: FINISH hashes the executables it uses, checks those hashes again before promotion, and matches the first FFmpeg and ffprobe version lines in both capture receipts.',
    'UNKNOWN: The bytes of the media executables at capture time. The capture stores only first version lines, not capture-time executable hashes.',
    ...(report.source.acceptedProvisional?[`STATED: The operator supplied the Builder's approved provisional LOOK gate SHA-256. MEASURED: \`${report.source.acceptedProvisional.gateReportSha256}\` matched every provisional chunk (${report.source.acceptedProvisional.chunks.length}).`]:[]),
    `MEASURED: ${s.preEncodeOutsideBandBitExact} sampled YUV rasters bit-exact before encoding outside the crop and each sampled caption index verified by independent packed blending. The decoded master measured ${summarize(s.rows4k)}; the smaller copy measured ${summarize(s.rowsHd)}. Each distinct captured neighbor must score strictly worse than the indexed frame; only byte-identical captured neighbors are exempt.`,
    report.calibration ? `MEASURED: Gross-fault floor ${s.absoluteFloor.toFixed(3)} dB. Calibration at the real sizes measured ${report.calibration.minimumOutside.master.psnrDb.toFixed(3)} dB on master f${report.calibration.minimumOutside.master.frame} and ${report.calibration.minimumOutside.hd.psnrDb.toFixed(3)} dB on HD f${report.calibration.minimumOutside.hd.frame}.` : 'STATED: The 540p rehearsal has no absolute PSNR gate; it does not calibrate the full-size outputs.',
    report.cloudStrip ? `MEASURED: ${report.cloudStrip.minimumDirectRgbPsnrDb.toFixed(3)} dB minimum across 54 cloud strip witnesses, compared with the unmodified stock renderer. Full numeric tables, SSIM and in-band differences are in ${report.names.report}.` : `MEASURED: This is a short rehearsal, not a 4K stock strip verification. Sample positions, SSIM and in-band differences are in ${report.names.report}.`,
    `MEASURED: Integrated loudness ${report.outputs.master.loudness.lufs ?? 'insufficient span'} LUFS; true peak ${report.outputs.master.loudness.dbtp ?? 'insufficient span'} dBTP. AAC edit list skips ${report.outputs.master.audio.first.side_data_list[0].skip_samples} priming samples.`,
    `MEASURED: ${report.elapsedSeconds.toFixed(2)} s to encode and verify; ${report.disk.startBytes} free bytes at start, ${report.disk.endBytes} free at proof.`,
    '',
    ...['master','hd'].map((k)=>`- ${report.names[k]}: ${report.outputs[k].bytes} bytes; SHA-256 \`${report.outputs[k].sha256}\`; ${report.outputs[k].duration.toFixed(6)} seconds.`),
    '', 'STATED: The disk floor is a conservative guard based on actual capture bytes, not a bitrate target. No cap or fallback quality is used.',
    'UNKNOWN: Installed player behavior, driver differences and originally authored sync. Brandon still owns the separate playback review; the JPEGs do not replace it.', '',
  ].join('\n');
}

function safeRel(file) {
  if(typeof file!=='string')return false;
  const tokens=file.split('/');
  return tokens.length<=2 && tokens.every(safeName);
}

export async function publishJournal(j, stageRoot, release, assertRoots=()=>{}, publish=publishRecord,
  beforeReceipt=async()=>{}, verifyInputsAgain=async()=>{}) {
  need(typeof j.stage==='string'&&/^\.partial-t\d+-[a-f0-9-]+$/.test(j.stage)&&Array.isArray(j.publish)&&j.publish.at(-1)?.relative===j.names.report&&
    j.publish.filter(r=>r.relative===j.names.report).length===1&&new Set(j.publish.map(r=>r.relative)).size===j.publish.length,
    'Invalid proved publication journal.');
  const stage=path.join(stageRoot,j.stage);
  const releaseIdentity=directoryIdentity(release), checked=[];
  const assertPaths=()=>{assertRoots();assertDirectory(stage,j.stageIdentity);assertDirectory(release,releaseIdentity);};
  for (const row of j.publish) {
    assertPaths();
    need(safeRel(row.relative)&&safeName(row.staged)&&Number.isSafeInteger(row.bytes)&&row.bytes>=0&&isSha256(row.sha256),
      'Invalid path or file proof in proved publication journal.');
    const out=path.join(release,...row.relative.split('/'));
    if(row.relative===j.names.report) {
      await verifyInputsAgain();
      for(const [prev,r] of checked) {
        assertPaths();
        need(await validRecord(prev,r),`Release bytes changed before the final PASS receipt: ${prev}.`);
      }
      await beforeReceipt();
      assertPaths();
    }
    const parent=path.dirname(out);
    if(parent!==release)createDir(parent);
    const parentIdentity=directoryIdentity(parent);
    await publish(path.join(stage,row.staged),out,row,{assertPaths:()=>{assertPaths();assertDirectory(parent,parentIdentity);}});
    checked.push([out,row]);
  }
}

async function useExisting(j, journal, stageRoot, release, key, names,assertRoots,assertAuthority,assertInputs,
  {capture,hd,clip,signal}) {
  need(j.schema===JOURNAL && j.key===key && equal(names,j.names), 'A different film or proof provenance is already recorded for this take; preserve it and report.');
  const outputs=['master','hd'].map((k)=>j.publish.find((r)=>r.relative===names[k]));
  need(outputs.every((r)=>Number.isSafeInteger(r?.bytes)&&r.bytes>0&&safeName(r.staged)&&isSha256(r.sha256)),
    'Local proved journal is incomplete; report and wait.');
  const final=path.join(release,names.report), record=j.publish.at(-1);
  need(typeof j.stage==='string'&&/^\.partial-t\d+-[a-f0-9-]+$/.test(j.stage)&&record?.relative===names.report&&safeName(record.staged),
    'Invalid staged proof report.');
  const provisional=path.join(stageRoot,j.stage,record.staged);
  assertRoots();assertDirectory(path.join(stageRoot,j.stage),j.stageIdentity);
  const reportFile=fs.lstatSync(final,{throwIfNoEntry:false})?final:provisional;
  need(await validRecord(reportFile,record),'Staged proof report changed or is absent.');
  const report=JSON.parse(await safeTaskText(reportFile,record));
  need(report.schema===FINISH_REPORT && report.verdict==='PASS' && report.rehearsal===true &&
    report.frames===capture.spec.framesTotal&&report.key===key &&
    report.coverage?.master?.frames===report.frames && report.coverage?.hd?.frames===report.frames &&
    ['master','hd'].every(k=>isSha256(report.coverage?.exactReplay?.ledgers?.[k])) &&
    ['master','hd'].every((k,i)=>isSha256(report.outputs?.[k]?.sha256)&&report.outputs[k].sha256===outputs[i].sha256&&
      report.outputs[k].strictDecode===true&&report.outputs[k].fastStart===true&&
      report.outputs[k].presentation?.video.sampleAspectRatio==='1:1'&&report.outputs[k].presentation?.video.displayAspectRatio==='16:9'&&
      equal(report.outputs[k].presentation,report.coverage.exactReplay.presentation?.[k])),
    `Report does not prove both finished files. ${path.basename(journal)} retained for inspection.`);
  const expectedAudio=await audioProof(clip.files.aac,report.frames,signal);
  for(const [i,k] of ['master','hd'].entries()) {
    const finalMovie=path.join(release,names[k]), staged=path.join(stageRoot,j.stage,outputs[i].staged);
    await assertMovieReceipt({file:fs.lstatSync(finalMovie,{throwIfNoEntry:false})?finalMovie:staged,
      dims:k==='master'?capture.spec:hd,frames:report.frames,record:report.outputs[k],expectedAudio,
      packetLedger:report.coverage.exactReplay.ledgers[k],randomAccess:report.coverage.randomAccess?.[k],signal});
  }
  await publishJournal(j,stageRoot,release,assertRoots,publishRecord,assertAuthority,assertInputs);
  return { ...j,report,reused:true };
}

export async function holdMovieProofBytes(movies,assertPaths=()=>{}) {
  const hashBoth=async()=>{
    assertPaths();
    const records=Object.fromEntries(await Promise.all(Object.entries(movies).map(async([k,file])=>[k,await hashUniqueRecord(file)])));
    assertPaths();
    return records;
  };
  const expected=await hashBoth();
  return {expected,verify:async()=>need(equal(await hashBoth(),expected),'Staged movie bytes changed between initial mux, QA and promotion.')};
}

export async function assertMovieReceipt({file,dims,frames,record,packetLedger,expectedAudio,randomAccess,signal}) {
  need(await validRecord(file,record),`Local delivery bytes or SHA-256 do not match the proof: ${path.basename(file)}.`);
  need(isSha256(packetLedger),`Local delivery AVC ledger must have a plain SHA-256: ${path.basename(file)}.`);
  const {presentation}=await videoAndPackets(file,dims,frames,signal);
  need(equal(presentation,record.presentation),`Local delivery MP4 presentation does not match the proof: ${path.basename(file)}.`);
  need(await videoPacketLedger(file,frames,signal)===packetLedger,`Local delivery AVC ledger does not match the proof: ${path.basename(file)}.`);
  const audio=await audioProof(file,frames,signal,{presentation:presentation.audio});
  need([expectedAudio,record.audio].every(r=>['packetSha256','playbackPcmSha256','decoderConfigSha256'].every(k=>isSha256(r?.[k])))&&
    audio.timelineSamples===frames*800&&audio.packetSha256===expectedAudio.packetSha256&&
    audio.playbackPcmSha256===expectedAudio.playbackPcmSha256&&audio.packetSha256===record.audio?.packetSha256&&
    audio.playbackPcmSha256===record.audio?.playbackPcmSha256&&audio.decoderConfigSha256===expectedAudio.decoderConfigSha256&&
    audio.decoderConfigSha256===record.audio?.decoderConfigSha256&&equal(audio.seekPcm,record.audio?.seekPcm),
  `Local delivery AAC packet or playback PCM proof changed, including decoder config and seek witnesses: ${path.basename(file)}.`);
  need(Array.isArray(randomAccess)&&randomAccess.every(r=>Number.isSafeInteger(r?.index)&&
    typeof r.seconds==='string'&&/^(?:0|[1-9]\d*)\.\d{2}$/.test(r.seconds)&&isSha256(r.sha256))&&
    equal(randomAccess.map(r=>r.index),seekIndices(frames)),
    `Local delivery seek witness set missing or changed: ${path.basename(file)}.`);
  for (const witness of randomAccess)need(equal(await seekDecodedFrame(file,dims,witness.index,signal),witness),
    `Local delivery random-access frame does not match the proof at ${witness.seconds}s: ${path.basename(file)}.`);
  need(await validRecord(file,record),`Local delivery bytes changed during the separate check: ${path.basename(file)}.`);
  return {bytes:record.bytes,sha256:record.sha256,presentation};
}

const verdictFor=(frames,master,hd)=>`FINISH: PASS frames=${frames} film4k=${master} film1080=${hd}`;
const requireTaskLog=(root,log,order)=>{
  const full=path.resolve(log), logs=directoryIdentity(path.resolve(root,'..','work','logs')).path;
  const run=directoryIdentity(path.dirname(full)).path;
  need(path.dirname(run)===logs&&new RegExp(`^finish-${order.slice(0,12)}-[A-Za-z0-9]{8}$`).test(path.basename(run))&&path.basename(full)==='finish.log',
    'Supply the numbered finish.log from the exact authenticated task.');
  return path.join(run,'finish.log');
};

function requireOpenTask(log) {
  const file=fs.lstatSync(log,{throwIfNoEntry:false});
  need(file?.isFile()&&!file.isSymbolicLink()&&!fs.lstatSync(workerExitPath(log),{throwIfNoEntry:false}),
    'The numbered FINISH log is not an open task.');
  directoryIdentity(path.resolve(path.dirname(log),'..','..','start.lock'));
}

async function safeTaskText(file,expected) {
  const cap=8*1024*1024, r=expected??await hashRecord(file);
  need(r.bytes>0&&r.bytes<=cap,'Task record is missing or unexpectedly large.');
  const b=await fs.promises.readFile(file);
  need(b.length===r.bytes&&createHash('sha256').update(b).digest('hex')===r.sha256,'Task record changed while reading.');
  return b.toString('utf8').replace(/\r\n/g,'\n');
}

export async function checkLocalAcceptance(root,order,log,toolchain,signal,outerObservation) {
  requireOuterTaskObservation(log,order.commit,outerObservation);
  const frames=11861, names=namesFor(1), release=directoryIdentity(path.join(root,FINISH_ROOT,'release')).path;
  need(!fs.lstatSync(path.resolve(root,'..','work','start.lock'),{throwIfNoEntry:false}),
    'Local acceptance requires the PC to be idle with no start lock.');
  const logFile=requireTaskLog(root,log,order.commit), logRecord=await hashRecord(logFile), line=await safeTaskText(logFile,logRecord);
  const journalFile=path.join(path.dirname(logFile),'task.jsonl'), journalRecord=await hashRecord(journalFile);
  const journal=readTaskRecords(path.dirname(logFile),order.commit);
  need(journal.workerExitCode==='0\n'&&journal.final?.code===0&&journal.phases.get('worker')?.end?.code===0,
    'Local acceptance also requires the successful numbered worker journal.');
  const nativeReceipt=await verifyNativeSelfTest(path.join(path.dirname(logFile),'native-selftest.json'),order.commit,toolchain);
  const workerExit=workerExitPath(logFile), workerRecord=await hashRecord(workerExit);
  need(await safeTaskText(workerExit,workerRecord)==='0\n'&&line.split('\n').includes(`finish: authenticated order=${order.commit}`)&&
    line.split('\n').includes(`finish: native self-test sha256=${nativeReceipt}`),
    'Worker exit, native self-test or authenticated order is missing from this numbered FINISH run.');
  const reportFile=path.join(release,names.report), reportRecord=await hashRecord(reportFile);
  const report=JSON.parse(await safeTaskText(reportFile));
  const checker=await finishToolProvenance(root,signal);
  need(report.schema===FINISH_REPORT&&report.verdict==='PASS'&&report.rehearsal===false&&report.take===1&&report.frames===frames&&report.rate===60&&
    equal(report.provenance?.order,order)&&equal(report.provenance?.toolchain,toolchain)&&equal(report.provenance?.tools,checker)&&
    report.provenance?.nativeReceipt===nativeReceipt&&equal(report.names,names)&&report.coverage?.master?.frames===frames&&
    report.coverage?.hd?.frames===frames&&equal(report.coverage?.exactReplay?.required,['master','hd'])&&
    ['master','hd'].every(k=>report.outputs?.[k]?.strictDecode===true&&report.outputs[k].fastStart===true&&
      isSha256(report.coverage.exactReplay.ledgers?.[k])&&equal(report.outputs[k].presentation,report.coverage.exactReplay.presentation?.[k])&&
      Array.isArray(report.coverage.randomAccess?.[k])),
    'Local FINISH report lacks the exact order, span or both coverage and replay proofs.');
  const wanted=verdictFor(frames,report.outputs?.master?.bytes,report.outputs?.hd?.bytes), last=line.trimEnd().split('\n').at(-1);
  need(last===wanted,'This task did not produce the exact fresh verdict and report sizes.');
  const c4=await readAcceptedC4(root,order,signal), saved=report.source?.publicC4;
  assertAcceptedC4Bytes(c4,report.source?.proofReceipts,report.source?.captureKey);
  need(saved&&isCommit(saved.observedTip)&&isCommit(saved.commit)&&isCommit(saved.parent)&&typeof saved.ref==='string'&&
    ['ref','commit','parent'].every(k=>saved[k]===c4.publicC4[k]),
    'Local FINISH report lacks the worker\'s matching public C4 publication attestation.');
  const cut=json(path.join(root,'cut','CUTLIST.json'));
  const manifest=await manifestAt(root,config(),cut,path.join(root,'handoff','desktop','finish.json'),{authorizedSha256:order.sha256});
  const clip=clipFor(manifest.mf,PRODUCTION_FINISH_SPEC);
  const localInputs=await verifyInputs(path.join(root,FINISH_ROOT,'inputs'),clip);
  const expectedAudio=await audioProof(localInputs.aac,frames,signal);
  const result={};
  for(const [k,dims] of [['master',{width:3840,height:2160}],['hd',{width:1920,height:1080}]]) {
    result[k]=await assertMovieReceipt({file:path.join(release,names[k]),dims,frames,record:report.outputs[k],
      packetLedger:report.coverage.exactReplay.ledgers[k],expectedAudio,randomAccess:report.coverage.randomAccess[k],signal});
  }
  await verifyInputs(path.dirname(localInputs.aac),clip);
  await recheckMediaTools(toolchain);
  need(!fs.lstatSync(path.resolve(root,'..','work','start.lock'),{throwIfNoEntry:false})&&
    await validRecord(logFile,logRecord)&&await validRecord(journalFile,journalRecord)&&await validRecord(workerExit,workerRecord)&&
    await verifyNativeSelfTest(path.join(path.dirname(logFile),'native-selftest.json'),order.commit,toolchain)===nativeReceipt,
  'The numbered task evidence or start lock changed during the separate acceptance check.');
  need(equal(checker,await finishToolProvenance(root,signal))&&await validRecord(reportFile,reportRecord),
    'The local report or checker bytes changed during the separate acceptance check.');
  for(const k of ['master','hd'])need(await validRecord(path.join(release,names[k]),result[k]),
    `Local delivery bytes changed before the final S8 look: ${names[k]}.`);
  return result;
}

export async function assertSourceProofBytes(capture) {
  sameIdentityOnDisk(capture.identity);
  for (const [f,h] of Object.entries(capture.proofs)) need((await hashRecord(path.join(capture.dir,f))).sha256===h,`Capture proof changed: ${f}.`);
  for (const [i,c] of capture.chunks.entries()) need(await validRecord(capture.files[i],c),`Capture chunk bytes changed: ${c.file}.`);
}

export async function finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,provenance,signal,say,tick,assertRoots,
  assertAuthority,assertInputs,hd=opts.rehearsal?{width:480,height:270}:{width:1920,height:1080}}) {
  const n=capture.spec.framesTotal, begin=performance.now();
  const journal=path.join(managed,`proved-t${opts.take}.json`);
  assertRoots();
  if(fs.lstatSync(journal,{throwIfNoEntry:false})) {
    need(opts.rehearsal,'Production FINISH already has a proof journal. Preserve it; use read-only recovery, never a new worker PASS.');
    return useExisting(json(journal),journal,managed,release,key,names,assertRoots,assertAuthority,assertInputs,{capture,hd,clip,signal});
  }
  for (const name of Object.values(names)) need(!fs.lstatSync(path.join(release,name),{throwIfNoEntry:false}),
    `Output ${name} already exists without the matching proof; preserve it and report, do not overwrite or rerun FINISH.`);
  const required=diskFloor(capture,opts.rehearsal), startBytes=freeBytes(release);
  say(`finish: free=${startBytes} bytes, preflight floor=${required} bytes (capture=${capture.bytes}, no bitrate cap)`);
  need(startBytes>=required,`Insufficient free disk: ${startBytes} bytes available, ${required} required.`);
  const stage=path.join(managed,`.partial-t${opts.take}-${randomUUID()}`), owner=exclusiveStage(stage);
  const assertPaths=()=>{assertRoots();owner.assert();};
  const movies={master:path.join(stage,'master.mp4.partial'),hd:path.join(stage,'hd.mp4.partial')};
  const audit=path.join(stage,'preencode-samples.yuv.partial');
  const dims={width:clip.band.width,height:clip.band.height};
  say('finish: proving strip cadence and prepared AAC packet ledger');
  const [preparedAudio]=await Promise.all([audioProof(clip.files.aac,n,signal,{checkSeek:true}),
    ...['alpha','colour'].map((k)=>videoAndPackets(clip.files[k],dims,n,signal,{strip:true}))]);
  const sources=new Map();
  say(`finish: encoding both outputs from one ${capture.spec.width}x${capture.spec.height} composite pass`);
  tick('encode',0);
  const feed=await compose({capture,hd,clip,movies,samples,audit,sources,signal,heartbeat:(at)=>tick('encode',at),assertPaths});
  const verifiedMovies=await holdMovieProofBytes(movies,assertPaths);
  say('finish: strict media decode, AAC packet identity, position and caption proofs');
  tick('media and AAC ledgers',0);
  const [master, smaller]=await Promise.all([
    proveOutput({file:movies.master,dims:capture.spec,total:n,rehearsal:opts.rehearsal,preparedAudio,signal,loudness:true}),
    proveOutput({file:movies.hd,dims:hd,total:n,rehearsal:opts.rehearsal,preparedAudio,signal,loudness:false}),
  ]);
  smaller.loudness={...master.loudness,viaIdenticalPlaybackPcm:true};
  tick('every-index decoded QA',0);
  const decoded=await proveEveryFrame({movies,dims:capture.spec,hd,clip,chunks:capture.chunks,files:capture.files,samples,signal,
    progress:done=>tick('every-index decoded QA',done)});
  need(equal(decoded.presentation.master,master.presentation)&&equal(decoded.presentation.hd,smaller.presentation),
    'MP4 presentation changed between the container proof and per-index QA.');
  master.strictDecode=true;smaller.strictDecode=true;
  tick('caption and cut witnesses',0,samples.positions.length);
  const proof=await proveSamples({decoded,dims:capture.spec,hd,clip,samples,sources,auditFile:audit,signal,absoluteFloor:manifest.absoluteFloor,progress:tick});
  if (proof.failures.length) {
    const failure=path.join(managed,`finish-failure-t${opts.take}-${randomUUID()}.json`);
    await writeNewJson(failure,{verdict:'FAIL',key,failures:proof.failures,samples:proof.evidence,master,smaller},assertPaths);
    say(qualityLine(proof.evidence.minimumOutside));
    throw new Error(`${proof.failures.length} position/quality check(s) failed: ${proof.failures[0]}; see ${failure}.`);
  }
  assertPaths();
  const replaySizes=['master','hd'].reduce((n,k)=>n+fs.lstatSync(movies[k]).size,0);
  need(freeBytes(stage)>=replaySizes+64*1024*1024,'Insufficient space for the exact AVC reference replay.');
  tick('independent exact AVC replay',0);
  const exactReplay=await proveExactPackets({movies,dims:capture.spec,hd,clip,chunks:capture.chunks,files:capture.files,
    timing:proof.timingAmbiguities,cfg:config(),stage,signal,progress:done=>tick('independent exact AVC replay',done),assertStage:assertPaths});
  need(equal(decoded.presentation,exactReplay.presentation),'MP4 presentation changed between per-index QA and exact replay.');
  tick('publication and file hashes',0);
  assertPaths();
  const reviews=await reviewJpegs(stage,proof.reviewDeck,samples.review,capture.spec,signal,assertPaths);
  assertPaths();
  await fs.promises.rm(audit,{force:true});
  const splits=[];
  for (const k of ['master','hd']) {
    assertPaths();
    const split=await splitFile(movies[k],names[k],stage);
    if (split) splits.push(split);
  }
  if(splits.length) await fs.promises.writeFile(path.join(stage,'parts.txt.partial'),partsText(splits),{flag:'wx'});
  const record=(relative,staged)=>hashRecord(path.join(stage,staged)).then((r)=>({relative,staged,...r}));
  const publish=await Promise.all([
    ...['master','hd'].map(k=>({relative:names[k],staged:path.basename(movies[k]),...verifiedMovies.expected[k]})),
    ...reviews.map((r)=>record(`${names.review}/${r.name}`,r.name)),
    ...splits.flatMap((s)=>s.parts.map((r)=>record(r.name,r.name))),
    ...(splits.length?[record(names.parts,'parts.txt.partial')]:[]),
  ]);
  for (const [i,k] of ['master','hd'].entries()) {
    const facts=k==='master'?master:smaller;
    facts.bytes=publish[i].bytes; facts.sha256=publish[i].sha256;
  }
  const report={schema:FINISH_REPORT,verdict:'PASS',key,names,take:opts.take,rehearsal:opts.rehearsal,frames:n,rate:60,
    identity:capture.identity,provenance,source:{first:capture.spec.first,last:capture.spec.last,captureKey:capture.captureKey,backend:capture.backend,
      completedGate:capture.currentGate,gateEvidence:capture.gateEvidence,mediaTools:capture.captureMediaTools,publicC4:capture.publicC4,
      totalChunks:capture.chunks.length,captureBytes:capture.bytes,proofReceipts:capture.proofs,rawIndexedSha256:feed.sourceDigest,
      acceptedProvisional:capture.acceptedProvisional,
      chunks:capture.chunks.map(({index,first,last,sha256,bytes})=>({index,first,last,sha256,bytes}))},
    manifestSha256:manifest.sha256,encoder:manifest.mf.encoder,args:feed.argv,outputs:{master,hd:smaller},cloudStrip: opts.rehearsal?null:{
      reference:manifest.mf.cloudProof.reference,minimumDirectRgbPsnrDb:Math.min(...manifest.mf.cloudProof.rows.map((r)=>r.psnrRgbDirect)),witnessCount:54},
    calibration:opts.rehearsal?null:manifest.mf.calibration,coverage:{...decoded.coverage,exactReplay},samples:proof.evidence,review:reviews,splits,
    disk:{startBytes,required,endBytes:freeBytes(release)},elapsedSeconds:(performance.now()-begin)/1000};
  await fs.promises.writeFile(path.join(stage,'report.md.partial'),markdownOf(report),{flag:'wx'});
  await writeNewJson(path.join(stage,'report.json.partial'),report,assertPaths);
  publish.push(await record(names.markdown,'report.md.partial'),await record(names.report,'report.json.partial'));
  const j={schema:JOURNAL,key,names,stage:path.basename(stage),stageIdentity:owner.identity,publish,splits};
  await verifiedMovies.verify();
  await assertAuthority();
  await writeNewJson(journal,j,assertPaths);
  await publishJournal(j,managed,release,assertRoots,publishRecord,assertAuthority,assertInputs);
  return {...j,report,reused:false};
}

export async function main(argv,{say=console.log,signal}={}) {
  if(argv[0]==='--check-order-block') {
    need(argv.length===2,'Supply exactly one file, or - for stdin, to --check-order-block.');
    const checked=parseFinishOrderBlock(strictFinishText(fs.readFileSync(argv[1]==='-'?0:argv[1])));
    return `FINISH ORDER BLOCK: OK backend=${checked.backend} gate=${checked.gateReportSha256}`;
  }
  if(argv[0]==='--check-order-message') {
    need(argv.length===3,'Supply the filled FINISH message and a directory containing preserved numbered gate reports.');
    const order=await checkFilledFinishMessage(ROOT,strictFinishText(fs.readFileSync(argv[1]==='-'?0:argv[1])),signal);
    await manifestAt(ROOT,config(),json(path.join(ROOT,'cut/CUTLIST.json')),path.join(ROOT,'handoff/desktop/finish.json'),
      {authorizedSha256:order.sha256});
    const c4=await readAcceptedC4(ROOT,order,signal);
    verifyAcceptedGateFiles(argv[2],order,c4.final,c4.provisionalLook);
    say(`FINISH ACCEPTED C4 commit=${order.c4.commit} folder=${order.c4.folder} captureKey=${c4.captureKey}`);
    say(`FINISH C4 PUBLIC REF: ${c4.publicC4.ref} tip=${c4.publicC4.observedTip} introducing-parent=${c4.publicC4.parent}`);
    for(const [file,h] of Object.entries(c4.proofs))say(`FINISH C4 RECEIPT ${file} sha256=${h}`);
    say('FINISH C4 PIECE LEDGER: OK pieces=112 frames=11861; receipt metadata only. Local media bytes and visual review are separate.');
    return `FINISH ORDER MESSAGE: OK final=${c4.final.gateVerdict}:${c4.final.reportSha256} provisional=${c4.provisionalLook??'none'}`;
  }
  if(argv[0]==='--check-order-body') {
    need(argv.length===3,'Supply the exact FINISH commit SHA and the previously checked LF message file.');
    await checkRawFinishMessage(ROOT,argv[1],fs.readFileSync(argv[2]),signal);
    return `FINISH ORDER BODY: OK ${argv[1]}`;
  }
  if(argv[0]==='--check-current-order') {
    need(argv.length===2,'Supply the exact authenticated FINISH order SHA.');
    const order=await finishOrderDigest(ROOT,argv[1],signal);
    return `FINISH CURRENT ORDER: OK ${order.commit}`;
  }
  if(argv[0]==='--native-selftest') {
    need(argv.length===3&&process.platform==='win32','The local FINISH self-test requires Windows, the numbered task directory and authenticated order SHA.');
    const order=await finishOrderDigest(ROOT,argv[2],signal);
    const log=requireTaskLog(ROOT,path.join(argv[1],'finish.log'),order.commit);
    requireOpenTask(log);
    await taskPhase({dir:path.dirname(log),order:order.commit,role:'native',signal,
      action:()=>nativeFinishSelfTest(path.dirname(log),order.commit,signal)});
    return 'FINISH NATIVE SELF-TEST: OK';
  }
  if(argv[0]==='--record-worker-exit') {
    need(argv.length===4&&process.platform==='win32'&&/^(0|[1-9][0-9]{0,2})$/.test(argv[3]),'Invalid native FINISH worker exit recorder call.');
    const log=requireTaskLog(ROOT,path.join(argv[1],'finish.log'),argv[2]);
    requireOpenTask(log);
    await recordWorkerExit(path.dirname(log),argv[2],Number(argv[3]),signal);
    return 'FINISH WORKER EXIT RECORDED, NOT THE OUTER BACKGROUND TASK EXIT';
  }
  if(argv[0]==='--inspect-task') {
    need((argv.length===2||argv.length===3)&&process.platform==='win32','Supply the authenticated FINISH SHA and optional exact numbered task name on Windows.');
    const result=await inspectNumberedTask(path.resolve(ROOT,'..','work','logs'),argv[1],argv[2],{say,signal});
    return `FINISH RECOVERY: ${result.status}, read only, no retry`;
  }
  if(argv[0]==='--check-local-acceptance') {
    need(argv.length===7&&process.platform==='win32','The local FINISH acceptance check requires Windows, the authenticated order SHA, exact log and a separate outer task observation.');
    const outerObservation={taskId:argv[3],code:argv[4],observedLog:argv[5],observedOrder:argv[6]};
    requireOuterTaskObservation(argv[2],argv[1],outerObservation);
    const order=await finishOrderDigest(ROOT,argv[1],signal);
    const toolchain=await inspectMediaTools(undefined,signal);
    const results=await withMediaTools(toolchain,()=>checkLocalAcceptance(ROOT,order,argv[2],toolchain,signal,outerObservation));
    for(const [role,r] of Object.entries(results))say(`FINISH FILE ${role} bytes=${r.bytes} sha256=${r.sha256} SAR=1:1 DAR=16:9`);
    return 'FINISH LOCAL CHECK: OK, pending the separate fresh authenticated S8 round and player review';
  }
  if(argv[0]==='--check-launch-layout') {
    need(argv.length===3&&process.platform==='win32','The local FINISH launch check requires Windows, the capture path and the authenticated order SHA.');
    const order=await finishOrderDigest(ROOT,argv[2],signal);
    const work=path.resolve(ROOT,'..','work'),capture=fixedCuredCapturePath(argv[1],work);
    need(path.basename(capture)===order.directory,'The local FINISH launch capture is not the fixed ordered directory.');
    for(const dir of [path.join(work,'logs'),path.join(work,'start.lock'),path.join(ROOT,FINISH_ROOT)])validateFinishPaths(capture,dir);
    await assertFixedNtfsVolume(capture,signal);
    const manifest=await manifestAt(ROOT,config(),json(path.join(ROOT,'cut/CUTLIST.json')),path.join(ROOT,'handoff/desktop/finish.json'),
      {authorizedSha256:order.sha256});
    await verifyInputs(path.join(ROOT,FINISH_ROOT,'inputs'),clipFor(manifest.mf,PRODUCTION_FINISH_SPEC));
    const c4=await readAcceptedC4(ROOT,order,signal);
    await checkLocalC4Receipts(capture,c4);
    verifyAcceptedGateFiles(work,order,c4.final,c4.provisionalLook);
    say(`FINISH C4 PUBLIC REF: ${c4.publicC4.ref} tip=${c4.publicC4.observedTip} introducing-parent=${c4.publicC4.parent}`);
    return 'FINISH LAUNCH LAYOUT: OK, fixed inputs and accepted C4 receipts match';
  }
  const started=performance.now();
  let count=0,total=11861,phase='read-only preflight',phaseStarted=started,phaseTotal=total;
  const tick=(name,index,n=total)=>{
    if(name!==phase){phase=name;phaseStarted=performance.now();phaseTotal=n;say(`finish: phase ${phase}`);}
    count=index;
  };
  const timer=setInterval(()=>{
    const now=performance.now(), elapsed=(now-started)/1000, rate=count/Math.max(1,(now-phaseStarted)/1000);
    const done=rate>0&&count<phaseTotal?wallClock(Date.now()+1000*(phaseTotal-count)/rate):count===phaseTotal?'flushing/checking':'pending';
    say(`finish: ${phase}, index ${count} of ${phaseTotal}, elapsed ${elapsed.toFixed(0)}s, estimated phase end ${done}`);
  },25000);
  let unlock,releaseCapture;
  try {
    say(`finish: nodePid=${process.pid}`);
    let opts;
    try { opts=argumentsOf(argv); } catch(e) { throw new Error(`inputs: ${singleLine(e)}`,{cause:e}); }
    if(opts.orderCommit)fixedCuredCapturePath(opts.captureSpelling,path.resolve(ROOT,'..','work'));
    const planned=path.resolve(ROOT,FINISH_ROOT);
    const checkPaths=()=>{
      try { return validateFinishPaths(opts.capture,planned); }
      catch(e) { throw new Error(`inputs: ${singleLine(e)}`,{cause:e}); }
    };
    const paths=checkPaths();
    await run('git',['-C',ROOT,'check-ignore','-q','--',`${FINISH_ROOT}/release/.finish-fence`],{signal,ms:15000})
      .catch(e=>{throw new Error('inputs: managed finish path is not proven ignored by the checkout; do not alter .gitignore.',{cause:e});});
    const cfg=config(), cut=json(path.join(ROOT,'cut/CUTLIST.json'));
    let manifest,order;
    try {
      order=opts.rehearsal?null:await finishOrderDigest(ROOT,opts.orderCommit,signal);
      const authorizedSha256=order?.sha256;
      if(order) {
        need(process.platform==='win32','Production FINISH requires the fixed native Windows PC.');
        need(opts.take===1,'The authenticated FINISH order authorizes only the fixed first take.');
        need(!opts.acceptedGate,'Production accepts only the gate digest pinned by the FINISH order.');
        need(opts.assets===path.join(ROOT,FINISH_ROOT,'inputs'),'Production FINISH requires the explicit fixed local inputs folder and never retrieves media.');
        const fixed=path.resolve(ROOT,'..','work',order.directory);
        need(paths.capture===directoryIdentity(fixed).path && path.basename(paths.capture)===order.directory,
          'The capture is not the fixed directory in the FINISH order.');
        say(`finish: authenticated order=${order.commit}`);
      }
      manifest=await manifestAt(ROOT,cfg,cut,path.join(ROOT,'handoff/desktop/finish.json'),{...opts,authorizedSha256});
    }
    catch (e) { throw new Error(singleLine(e).startsWith('inputs:')?singleLine(e):`inputs: ${singleLine(e)}`,{cause:e}); }
    await assertFixedNtfsVolume(paths.managed,signal);
    const toolchain=await inspectMediaTools(undefined,signal);
    let nativeReceipt=null,nativeFile=null;
    if(order) {
      need(opts.nativeReceipt&&path.basename(opts.nativeReceipt)==='native-selftest.json','The native self-test receipt is required before reading capture receipts.');
      const log=requireTaskLog(ROOT,path.join(path.dirname(opts.nativeReceipt),'finish.log'),order.commit);
      requireOpenTask(log);
      nativeFile=path.join(path.dirname(log),'native-selftest.json');
      nativeReceipt=await verifyNativeSelfTest(nativeFile,order.commit,toolchain);
      say(`finish: native self-test sha256=${nativeReceipt}`);
      // Check the three fixed inputs before opening any capture receipt or chunk. The held inputs
      // are still rechecked later, before encoding and again before publication.
      say('finish: checking fixed local inputs before capture reads');
      await verifyInputs(opts.assets,clipFor(manifest.mf,PRODUCTION_FINISH_SPEC))
        .catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    }
    say('finish: verifying checkout, COMPLETE receipt, all chunk SHA-256s and decoded counts');
    releaseCapture=await claimCaptureRead(paths.capture).catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    const captureIdentity=directoryIdentity(paths.capture);
    const keyProvenance={qa:FINISH_REPORT,order,tools:await finishToolProvenance(ROOT,signal),toolchain};
    const provenance={...keyProvenance,nativeReceipt};
    say(`finish: preflight media builds ${toolchain.ffmpeg.firstLine}; ${toolchain.ffprobe.firstLine}; Node ${toolchain.node.version}`);
    return await withMediaTools(toolchain,async()=>{
    const capture=await captureProof(paths.capture,ROOT,cfg,cut,opts.rehearsal,signal,
      {acceptedGate:opts.acceptedGate,productionPin:manifest.mf,order,toolchain})
      .catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    total=capture.spec.framesTotal;
    const again=checkPaths();
    need(again.capture===paths.capture && again.managed===paths.managed, 'inputs: capture or FINISH path changed during read-only preflight.');
    assertDirectory(paths.capture,captureIdentity);
    const managedRoot=outputRoot();
    const created=checkPaths();
    need(created.capture===paths.capture&&created.managed===paths.managed,'inputs: capture or FINISH path changed during root creation.');
    const rootIdentity=directoryIdentity(managedRoot);
    unlock=await claimFinish(managedRoot);
    assertDirectory(managedRoot,rootIdentity);
    const managed=opts.rehearsal?createDir(path.join(managedRoot,`rehearsal-${capture.spec.first}-${capture.spec.last}`)):managedRoot;
    const release=createDir(path.join(managed,'release'));
    const managedIdentity=directoryIdentity(managed),releaseIdentity=directoryIdentity(release);
    const assertRoots=()=>{
      assertDirectory(paths.capture,captureIdentity);assertDirectory(managedRoot,rootIdentity);
      assertDirectory(managed,managedIdentity);assertDirectory(release,releaseIdentity);
    };
    assertRoots();
    const clip=clipFor(manifest.mf,capture.spec);
    const assetDir=opts.assets??path.join(managed,'inputs');
    if (!opts.assets&&!fs.existsSync(assetDir)) {
      const reserved=Object.values(clip.assets).reduce((n,a)=>n+a.bytes,0);
      const newTake=!fs.existsSync(path.join(managed,`proved-t${opts.take}.json`));
      need(freeBytes(managed)>=reserved+(newTake?diskFloor(capture,opts.rehearsal):0),
        'inputs: insufficient free disk to stage the pinned download and requested finish.');
    }
    clip.files=await inputFiles(assetDir,managed,clip,signal,{allowDownload:!opts.assets});
    assertRoots();
    const names=namesFor(opts.take,opts.rehearsal);
    const key=digest({manifest:opts.rehearsal?digest({encoder:manifest.mf.encoder,cueFingerprint:manifest.mf.cueFingerprint,
      assets:clip.assets,band:clip.band}):manifest.sha256,take:opts.take,rehearsal:opts.rehearsal,spec:capture.spec,identity:capture.identity,
      captureKey:capture.captureKey,captureProofReceipts:capture.proofs,captureMediaTools:capture.captureMediaTools,backend:capture.backend,provenance:keyProvenance,
      ...(capture.acceptedProvisional?{acceptedGate:capture.acceptedProvisional.gateReportSha256}:{}),
      chunks:capture.chunks.map(({first,last,bytes,sha256})=>[first,last,bytes,sha256])});
    const samples=samplePlan(cut,capture.spec,manifest.witnesses);
    const assertAuthority=async()=>{
      if(order)need(equal(await finishOrderDigest(ROOT,order.commit,signal),order),'Authenticated FINISH order changed during local proof.');
    };
    const assertInputs=async()=>{
      assertRoots();
      await assertSourceProofBytes(capture);
      await verifyInputs(path.dirname(clip.files.aac),clip);
      if(order){
        need(equal(capture.gateEvidence,verifyAcceptedGateFiles(path.dirname(capture.dir),order,capture.currentGate,
          capture.acceptedProvisional?.gateReportSha256)),'Accepted numbered gate evidence changed before promotion.');
        need(await verifyNativeSelfTest(nativeFile,order.commit,toolchain)===nativeReceipt,'Native self-test receipt changed before promotion.');
      }
      await recheckMediaTools(toolchain);
      need(equal(provenance.tools,await finishToolProvenance(ROOT,signal)),'FINISH checker bytes changed during proof.');
      assertRoots();
    };
    const done=await finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,provenance,signal,say,assertRoots,tick,assertAuthority,assertInputs});
    await assertAuthority();
    say(qualityLine(done.report.samples.minimumOutside));
    const sizeLabels=opts.rehearsal?['master540','scaled270']:['film4k','film1080'];
    return `FINISH: PASS frames=${total} ${sizeLabels[0]}=${done.report.outputs.master.bytes} ${sizeLabels[1]}=${done.report.outputs.hd.bytes}${done.reused?' reused=yes':''}`;
    });
  } finally { clearInterval(timer); try { if(unlock) await unlock(); } finally { if(releaseCapture) await releaseCapture(); } }
}

function isEntryPoint() {
  if(!process.argv[1])return false;
  const normalize=(p)=>process.platform==='win32'?p.toLowerCase():p;
  try{return normalize(fs.realpathSync(process.argv[1]))===normalize(fs.realpathSync(fileURLToPath(import.meta.url)));}
  catch{return false;}
}
if (isEntryPoint()) {
  const controller=new AbortController();
  for (const sig of ['SIGINT','SIGTERM']) process.once(sig,()=>controller.abort(new Error(`Received ${sig}.`)));
  const argv=process.argv.slice(2), signal=controller.signal;
  try {
    const action=()=>main(argv,{signal});
    if(argv[0]==='--capture'&&argv.includes('--order-commit')) {
      const opts=argumentsOf(argv);
      fixedCuredCapturePath(opts.captureSpelling,path.resolve(ROOT,'..','work'));
      need(opts.nativeReceipt&&/^[a-f0-9]{40}$/.test(opts.orderCommit),'Exact numbered task receipt and order are required.');
      const log=requireTaskLog(ROOT,path.join(path.dirname(opts.nativeReceipt),'finish.log'),opts.orderCommit);
      requireOpenTask(log);
      console.log(await taskPhase({dir:path.dirname(log),order:opts.orderCommit,role:'worker',signal,action}));
    } else console.log(await action());
  }
  catch(e) { console.log(`FINISH: FAIL ${singleLine(e)}`); process.exitCode=1; }
}
