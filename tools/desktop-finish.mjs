#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ROOT, config } from './lib/paths.mjs';
import { atomicJson, need, safeDir, sha256File, singleLine } from './lib/desktop-proof.mjs';
import { audioProof, decodeChunk, finishArguments, run, start, videoAndPackets, writeFrame } from './lib/desktop-finish-media.mjs';
import { captureProof, claimCaptureRead, claimFinish, clipFor, createDir, digest, diskFloor, equal, freeBytes, hashRecord, inputFiles, isWithin,
  json, manifestAt, partsText, publishRecord, safeName, sameIdentityOnDisk, splitFile, uploadPrivate, validRecord, verifyInputs } from './lib/desktop-finish-custody.mjs';
import { orderedRawHash, proveOutput, proveSamples, reviewJpegs, samplePlan } from './lib/desktop-finish-qa.mjs';

export const FINISH_ROOT = 'out/work/desktop/finish';
const FINISH_REPORT = 'the-carcass/desktop-finish-result/v1';
const JOURNAL = 'the-carcass/desktop-finish-journal/v1';

export function argumentsOf(argv) {
  const {values:v}=parseArgs({args:argv,strict:true,allowPositionals:false,options:{capture:{type:'string'},assets:{type:'string'},
    rehearsal:{type:'boolean'},upload:{type:'boolean'},take:{type:'string'},'accept-provisional-gate':{type:'string'}}});
  need(v.capture && v.assets !== '', 'Usage: node tools/desktop-finish.mjs --capture DIR [--assets DIR] [--take 2..9999] [--accept-provisional-gate SHA256] [--rehearsal | --upload]');
  need(v.take===undefined || (/^[1-9]\d{0,3}$/.test(v.take) && Number(v.take)>=2), '--take must be a whole number from 2 through 9999.');
  need(!v.rehearsal || (!v.upload && !v.take), 'Rehearsal cannot be uploaded or numbered as production.');
  need(v['accept-provisional-gate']===undefined||/^[0-9a-f]{64}$/i.test(v['accept-provisional-gate']),
    '--accept-provisional-gate must be an exact 64-character SHA-256.');
  return { capture:path.resolve(v.capture), assets:v.assets?path.resolve(v.assets):null, take:Number(v.take??1),
    rehearsal:v.rehearsal===true, upload:v.upload===true, acceptedGate:v['accept-provisional-gate']?.toLowerCase()??null };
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

function wallClock(epoch) { return new Date(epoch).toLocaleTimeString('en-GB',{hour12:false}); }
function qualityLine(minimum){
  const stat=(r)=>r?`${r.psnrDb.toFixed(3)}dB@f${r.frame}`:'exact';
  return `finish: measured outside-band minimum master=${stat(minimum.master)} hd=${stat(minimum.hd)}`;
}

export async function compose({capture,hd,clip,movies,samples,audit,sources,signal,heartbeat}) {
  const local=samples.positions.map((f)=>f-capture.spec.first);
  const args=finishArguments({cfg:config(),dimensions:capture.spec,hd,band:clip.band,clip:clip.files,movies,samples:local,audit});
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
    ...(report.source.acceptedProvisional?[`STATED: The operator supplied the Builder's approved provisional LOOK gate SHA-256. MEASURED: \`${report.source.acceptedProvisional.gateReportSha256}\` matched every provisional chunk (${report.source.acceptedProvisional.chunks.length}).`]:[]),
    `MEASURED: ${s.preEncodeOutsideBandBitExact} sampled YUV rasters bit-exact before encoding outside the crop and each sampled caption index verified by independent packed blending. The decoded master measured ${summarize(s.rows4k)}; the smaller copy measured ${summarize(s.rowsHd)}. Each distinct captured neighbor must score strictly worse than the indexed frame; only byte-identical captured neighbors are exempt.`,
    report.calibration ? `MEASURED: Gross-fault floor ${s.absoluteFloor.toFixed(3)} dB. Calibration at the real sizes measured ${report.calibration.minimumOutside.master.psnrDb.toFixed(3)} dB on master f${report.calibration.minimumOutside.master.frame} and ${report.calibration.minimumOutside.hd.psnrDb.toFixed(3)} dB on HD f${report.calibration.minimumOutside.hd.frame}.` : 'STATED: The 540p rehearsal has no absolute PSNR gate; it does not calibrate the full-size outputs.',
    report.cloudStrip ? `MEASURED: ${report.cloudStrip.minimumDirectRgbPsnrDb.toFixed(3)} dB minimum across 54 cloud strip witnesses, compared with the unmodified stock renderer. Full numeric tables, SSIM and in-band differences are in ${report.names.report}.` : `MEASURED: This is a short rehearsal, not a 4K stock strip verification. Sample positions, SSIM and in-band differences are in ${report.names.report}.`,
    `MEASURED: Integrated loudness ${report.outputs.master.loudness.lufs ?? 'insufficient span'} LUFS; true peak ${report.outputs.master.loudness.dbtp ?? 'insufficient span'} dBTP. AAC edit list skips ${report.outputs.master.audio.first.side_data_list[0].skip_samples} priming samples.`,
    `MEASURED: ${report.elapsedSeconds.toFixed(2)} s to encode and verify; ${report.disk.startBytes} free bytes at start, ${report.disk.endBytes} free at proof.`,
    '',
    ...['master','hd'].map((k)=>`- ${report.names[k]}: ${report.outputs[k].bytes} bytes; SHA-256 \`${report.outputs[k].sha256}\`; ${report.outputs[k].duration.toFixed(6)} seconds.`),
    '', 'STATED: The disk floor is a conservative guard based on actual capture bytes, not a bitrate target. No cap or fallback quality is used.',
    'UNKNOWN: Player/driver differences not covered by these process checks. See the review JPEGs for visual acceptance.', '',
  ].join('\n');
}

function safeRel(file) {
  const tokens=file.split('/');
  return tokens.length<=2 && tokens.every(safeName);
}

async function publishJournal(j, stageRoot, release) {
  need(/^\.partial-t\d+-[a-f0-9-]+$/.test(j.stage) && j.publish.at(-1)?.relative===j.names.report, 'Invalid proved publication journal.');
  const stage=path.join(stageRoot,j.stage);
  for (const row of j.publish) {
    need(safeRel(row.relative) && safeName(row.staged), 'Invalid path in proved publication journal.');
    const out=path.join(release,...row.relative.split('/'));
    if (path.dirname(out)!==release) createDir(path.dirname(out));
    await publishRecord(path.join(stage,row.staged),out,row);
  }
}

async function useExisting(j, journal, stageRoot, release, key, names) {
  need(j.schema===JOURNAL && j.key===key && equal(names,j.names), 'A different film is already proved for this take; choose a new --take.');
  const outputs=['master','hd'].map((k)=>j.publish.find((r)=>r.relative===names[k]));
  need(outputs.every((r)=>r?.bytes>0), 'Local proved journal is incomplete; report and wait.');
  await publishJournal(j,stageRoot,release);
  const report=json(path.join(release,names.report));
  need(report.schema===FINISH_REPORT && report.verdict==='PASS' && report.key===key &&
    ['master','hd'].every((k,i)=>report.outputs[k].sha256===outputs[i].sha256 && report.outputs[k].strictDecode && report.outputs[k].fastStart),
    `Report does not prove both finished files. ${path.basename(journal)} retained for inspection.`);
  return { ...j,report,reused:true };
}

async function finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,signal,say,heartbeat}) {
  const n=capture.spec.framesTotal, begin=performance.now(), hd=opts.rehearsal?{width:480,height:270}:{width:1920,height:1080};
  const journal=path.join(managed,`proved-t${opts.take}.json`);
  if (fs.existsSync(journal)) return useExisting(json(journal),journal,managed,release,key,names);
  for (const name of Object.values(names)) need(!fs.existsSync(path.join(release,name)),
    `Output ${name} already exists without the matching proof; do not overwrite it. Use another --take.`);
  need(!opts.upload,'--upload requires an existing locally proved finish; run without --upload first.');
  // We are holding the finish lock; only remove this run's own unproved stages.
  const stale=new RegExp(`^\\.partial-t${opts.take}-[a-f0-9-]+$`);
  for (const entry of fs.readdirSync(managed,{withFileTypes:true})) if (entry.isDirectory()&&stale.test(entry.name)) {
    await fs.promises.rm(path.join(managed,entry.name),{recursive:true,force:true,maxRetries:8,retryDelay:150}).catch(e=>{
      if(!['EPERM','EACCES','EBUSY','ENOTEMPTY','ETXTBSY'].includes(e.code))throw e;
      say(`finish: retained locked stale stage ${entry.name}; using a new stage`);
    });
  }
  const required=diskFloor(capture,opts.rehearsal), startBytes=freeBytes(release);
  say(`finish: free=${startBytes} bytes, preflight floor=${required} bytes (capture=${capture.bytes}, no bitrate cap)`);
  need(startBytes>=required,`Insufficient free disk: ${startBytes} bytes available, ${required} required.`);
  const stage=createDir(path.join(managed,`.partial-t${opts.take}-${randomUUID()}`));
  const movies={master:path.join(stage,'master.mp4.partial'),hd:path.join(stage,'hd.mp4.partial')};
  const audit=path.join(stage,'preencode-samples.yuv.partial');
  const dims={width:clip.band.width,height:clip.band.height};
  say('finish: proving strip cadence and prepared AAC packet ledger');
  const [preparedAudio]=await Promise.all([audioProof(clip.files.aac,n,signal),
    ...['alpha','colour'].map((k)=>videoAndPackets(clip.files[k],dims,n,signal,{strip:true}))]);
  const sources=new Map();
  say(`finish: encoding both outputs from one ${capture.spec.width}x${capture.spec.height} composite pass`);
  const feed=await compose({capture,hd,clip,movies,samples,audit,sources,signal,heartbeat});
  say('finish: strict media decode, AAC packet identity, position and caption proofs');
  const [master, smaller]=await Promise.all([
    proveOutput({file:movies.master,dims:capture.spec,total:n,rehearsal:opts.rehearsal,preparedAudio,signal,loudness:true}),
    proveOutput({file:movies.hd,dims:hd,total:n,rehearsal:opts.rehearsal,preparedAudio,signal,loudness:false}),
  ]);
  smaller.loudness={...master.loudness,viaIdenticalPlaybackPcm:true};
  const proof=await proveSamples({movies,dims:capture.spec,hd,clip,samples,sources,auditFile:audit,signal,absoluteFloor:manifest.absoluteFloor});
  if (proof.failures.length) {
    const failure=path.join(managed,`finish-failure-t${opts.take}-${randomUUID()}.json`);
    await atomicJson(failure,{verdict:'FAIL',key,failures:proof.failures,samples:proof.evidence,master,smaller});
    say(qualityLine(proof.evidence.minimumOutside));
    throw new Error(`${proof.failures.length} position/quality check(s) failed: ${proof.failures[0]}; see ${failure}.`);
  }
  sameIdentityOnDisk(capture.identity);
  for (const [f,h] of Object.entries(capture.proofs)) need(await sha256File(path.join(capture.dir,f))===h,`Capture proof changed: ${f}.`);
  for (const [i,c] of capture.chunks.entries()) need(await sha256File(capture.files[i])===c.sha256,`Capture chunk bytes changed: ${c.file}.`);
  await verifyInputs(path.dirname(clip.files.aac),clip);
  const reviews=await reviewJpegs(stage,proof.reviewDeck,samples.review,capture.spec,signal);
  await fs.promises.rm(audit,{force:true});
  const splits=[];
  for (const k of ['master','hd']) {
    const split=await splitFile(movies[k],names[k],stage);
    if (split) splits.push(split);
  }
  if(splits.length) await fs.promises.writeFile(path.join(stage,'parts.txt.partial'),partsText(splits),{flag:'wx'});
  const record=(relative,staged)=>hashRecord(path.join(stage,staged)).then((r)=>({relative,staged,...r}));
  const publish=await Promise.all([
    record(names.master,path.basename(movies.master)),record(names.hd,path.basename(movies.hd)),
    ...reviews.map((r)=>record(`${names.review}/${r.name}`,r.name)),
    ...splits.flatMap((s)=>s.parts.map((r)=>record(r.name,r.name))),
    ...(splits.length?[record(names.parts,'parts.txt.partial')]:[]),
  ]);
  for (const [i,k] of ['master','hd'].entries()) {
    const facts=k==='master'?master:smaller;
    facts.bytes=publish[i].bytes; facts.sha256=publish[i].sha256;
  }
  const report={schema:FINISH_REPORT,verdict:'PASS',key,names,take:opts.take,rehearsal:opts.rehearsal,frames:n,rate:60,
    identity:capture.identity, source:{first:capture.spec.first,last:capture.spec.last,captureKey:capture.captureKey,backend:capture.backend,
      totalChunks:capture.chunks.length,captureBytes:capture.bytes,proofReceipts:capture.proofs,rawIndexedSha256:feed.sourceDigest,
      acceptedProvisional:capture.acceptedProvisional,
      chunks:capture.chunks.map(({index,first,last,sha256,bytes})=>({index,first,last,sha256,bytes}))},
    manifestSha256:manifest.sha256,encoder:manifest.mf.encoder,args:feed.argv,outputs:{master,hd:smaller},cloudStrip: opts.rehearsal?null:{
      reference:manifest.mf.cloudProof.reference,minimumDirectRgbPsnrDb:Math.min(...manifest.mf.cloudProof.rows.map((r)=>r.psnrRgbDirect)),witnessCount:54},
    calibration:opts.rehearsal?null:manifest.mf.calibration,samples:proof.evidence,review:reviews,splits,disk:{startBytes,required,endBytes:freeBytes(release)},elapsedSeconds:(performance.now()-begin)/1000};
  await fs.promises.writeFile(path.join(stage,'report.md.partial'),markdownOf(report),{flag:'wx'});
  await atomicJson(path.join(stage,'report.json.partial'),report);
  publish.push(await record(names.markdown,'report.md.partial'),await record(names.report,'report.json.partial'));
  const j={schema:JOURNAL,key,names,stage:path.basename(stage),publish,splits};
  await atomicJson(journal,j);
  await publishJournal(j,managed,release);
  return {...j,report,reused:false};
}

export async function main(argv,{say=console.log,signal}={}) {
  const started=performance.now();
  let count=0, encoded=0, total=11861;
  const timer=setInterval(()=>{
    const fps=count/Math.max(1,(performance.now()-started)/1000);
    const done=fps>0?wallClock(Date.now()+1000*Math.max(0,total-count)/fps):'pending';
    say(`finish: frame ${count} of ${total}, ${fps.toFixed(2)} fps, done about ${done} (FFmpeg ${encoded}; QA follows)`);
  },25000);
  let unlock,releaseCapture;
  try {
    let opts;
    try { opts=argumentsOf(argv); } catch(e) { throw new Error(`inputs: ${singleLine(e)}`,{cause:e}); }
    await run('git',['-C',ROOT,'check-ignore','-q','--',`${FINISH_ROOT}/release/.finish-fence`],{signal,ms:15000})
      .catch(e=>{throw new Error('inputs: managed finish path is not proven ignored by the checkout; do not alter .gitignore.',{cause:e});});
    const managedRoot=outputRoot(), cfg=config(), cut=json(path.join(ROOT,'cut/CUTLIST.json'));
    const releaseRoot=createDir(path.join(managedRoot,'release'));
    try {
      const actualCapture=fs.realpathSync(safeDir(opts.capture)), actualManaged=fs.realpathSync(managedRoot);
      need(!isWithin(actualCapture,actualManaged) && !isWithin(actualManaged,actualCapture), 'Capture must be separate from the managed finish tree.');
    } catch(e) { throw new Error(`inputs: ${singleLine(e)}`,{cause:e}); }
    let manifest;
    try { manifest=await manifestAt(ROOT,cfg,cut,path.join(ROOT,'handoff/desktop/finish.json'),opts); }
    catch (e) { throw new Error(singleLine(e).startsWith('inputs:')?singleLine(e):`inputs: ${singleLine(e)}`,{cause:e}); }
    say('finish: verifying checkout, COMPLETE receipt, all chunk SHA-256s and decoded counts');
    releaseCapture=await claimCaptureRead(opts.capture).catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    const capture=await captureProof(opts.capture,ROOT,cfg,cut,opts.rehearsal,signal,{acceptedGate:opts.acceptedGate,productionPin:manifest.mf})
      .catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    total=capture.spec.framesTotal;
    const managed=opts.rehearsal?createDir(path.join(managedRoot,`rehearsal-${capture.spec.first}-${capture.spec.last}`)):managedRoot;
    const release=opts.rehearsal?createDir(path.join(managed,'release')):releaseRoot;
    unlock=await claimFinish(managedRoot);
    const clip=clipFor(manifest.mf,capture.spec);
    const assetDir=opts.assets??path.join(managed,'inputs');
    if (!opts.assets&&!fs.existsSync(assetDir)) {
      const reserved=Object.values(clip.assets).reduce((n,a)=>n+a.bytes,0);
      const newTake=!fs.existsSync(path.join(managed,`proved-t${opts.take}.json`))&&!opts.upload;
      need(freeBytes(managed)>=reserved+(newTake?diskFloor(capture,opts.rehearsal):0),
        'inputs: insufficient free disk to stage the pinned download and requested finish.');
    }
    clip.files=await inputFiles(assetDir,managed,clip,signal,{allowDownload:!opts.assets});
    const names=namesFor(opts.take,opts.rehearsal);
    const key=digest({manifest:opts.rehearsal?digest({encoder:manifest.mf.encoder,cueFingerprint:manifest.mf.cueFingerprint,
      assets:clip.assets,band:clip.band}):manifest.sha256,take:opts.take,rehearsal:opts.rehearsal,spec:capture.spec,identity:capture.identity,
      captureKey:capture.captureKey,captureProofReceipts:capture.proofs,backend:capture.backend,
      ...(capture.acceptedProvisional?{acceptedGate:capture.acceptedProvisional.gateReportSha256}:{}),
      chunks:capture.chunks.map(({first,last,bytes,sha256})=>[first,last,bytes,sha256])});
    const samples=samplePlan(cut,capture.spec,manifest.witnesses);
    const done=await finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,signal,say,heartbeat:(x,y)=>{count=x;encoded=y;}});
    if (opts.upload) {
      const splitNames=new Set(done.splits.map((r)=>r.name));
      const want=done.publish.filter((r)=>!r.relative.includes('/')&&!splitNames.has(r.relative)).map((r)=>({name:r.relative,...r}));
      const tag=await uploadPrivate({tag:`final-4k60-${opts.take}`,records:want,release,reportSha:await sha256File(path.join(release,names.report)),signal});
      say(`finish: verified private release ${tag}`);
    }
    say(qualityLine(done.report.samples.minimumOutside));
    const sizeLabels=opts.rehearsal?['master540','scaled270']:['film4k','film1080'];
    return `FINISH: PASS frames=${total} ${sizeLabels[0]}=${done.report.outputs.master.bytes} ${sizeLabels[1]}=${done.report.outputs.hd.bytes}${done.reused?' reused=yes':''}`;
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
  try { console.log(await main(process.argv.slice(2),{signal:controller.signal})); }
  catch(e) { console.log(`FINISH: FAIL ${singleLine(e)}`); process.exitCode=1; }
}
