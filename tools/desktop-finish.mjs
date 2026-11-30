#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ROOT, config } from './lib/paths.mjs';
import { need, sha256File, singleLine } from './lib/desktop-proof.mjs';
import { audioProof, decodeChunk, finishArguments, inspectMediaTools, recheckMediaTools, run, start, videoAndPackets, withMediaTools,
  writeFrame } from './lib/desktop-finish-media.mjs';
import { assertDirectory, assertFixedNtfsVolume, captureProof, claimCaptureRead, claimFinish, clipFor, createDir, digest, directoryIdentity,
  diskFloor, equal, exclusiveStage, finishOrderDigest, finishToolProvenance, freeBytes, hashRecord, inputFiles, json, manifestAt, parseFinishOrderBlock,
  partsText, publishRecord, safeName, sameIdentityOnDisk, splitFile, validRecord, validateFinishPaths, verifyAcceptedGateFiles, verifyInputs,
  writeNewJson } from './lib/desktop-finish-custody.mjs';
import { orderedRawHash, proveEveryFrame, proveExactPackets, proveOutput, proveSamples, reviewJpegs, samplePlan } from './lib/desktop-finish-qa.mjs';

export const FINISH_ROOT = 'out/work/desktop/finish';
const FINISH_REPORT = 'the-carcass/desktop-finish-result/v2';
const JOURNAL = 'the-carcass/desktop-finish-journal/v2';

export function argumentsOf(argv) {
  const {values:v}=parseArgs({args:argv,strict:true,allowPositionals:false,options:{capture:{type:'string'},assets:{type:'string'},
    rehearsal:{type:'boolean'},take:{type:'string'},'order-commit':{type:'string'},'accept-provisional-gate':{type:'string'}}});
  need(v.capture && v.assets !== '', 'Usage: node tools/desktop-finish.mjs --capture DIR (--order-commit SHA | --rehearsal) [--assets DIR] [--take 2..9999] [--accept-provisional-gate SHA256]');
  need(v.take===undefined || (/^[1-9]\d{0,3}$/.test(v.take) && Number(v.take)>=2), '--take must be a whole number from 2 through 9999.');
  need(!v.rehearsal || (!v['order-commit'] && !v.take), 'Rehearsal cannot carry a FINISH order or a production take number.');
  need(v['accept-provisional-gate']===undefined||/^[0-9a-f]{64}$/i.test(v['accept-provisional-gate']),
    '--accept-provisional-gate must be an exact 64-character SHA-256.');
  return { capture:path.resolve(v.capture), assets:v.assets?path.resolve(v.assets):null, take:Number(v.take??1),
    rehearsal:v.rehearsal===true, orderCommit:v['order-commit'], acceptedGate:v['accept-provisional-gate']?.toLowerCase()??null };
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

export async function publishJournal(j, stageRoot, release, assertRoots=()=>{}, publish=publishRecord) {
  need(/^\.partial-t\d+-[a-f0-9-]+$/.test(j.stage)&&j.publish.at(-1)?.relative===j.names.report&&
    j.publish.filter(r=>r.relative===j.names.report).length===1&&new Set(j.publish.map(r=>r.relative)).size===j.publish.length,
    'Invalid proved publication journal.');
  const stage=path.join(stageRoot,j.stage);
  const releaseIdentity=directoryIdentity(release), checked=[];
  const assertPaths=()=>{assertRoots();assertDirectory(stage,j.stageIdentity);assertDirectory(release,releaseIdentity);};
  for (const row of j.publish) {
    assertPaths();
    need(safeRel(row.relative) && safeName(row.staged), 'Invalid path in proved publication journal.');
    const out=path.join(release,...row.relative.split('/'));
    if(row.relative===j.names.report) for(const [prev,r] of checked) {
      assertPaths();
      need(await validRecord(prev,r),`Release bytes changed before the final PASS receipt: ${prev}.`);
    }
    const parent=path.dirname(out);
    if(parent!==release)createDir(parent);
    const parentIdentity=directoryIdentity(parent);
    await publish(path.join(stage,row.staged),out,row,{assertPaths:()=>{assertPaths();assertDirectory(parent,parentIdentity);}});
    checked.push([out,row]);
  }
}

async function useExisting(j, journal, stageRoot, release, key, names,assertRoots) {
  need(j.schema===JOURNAL && j.key===key && equal(names,j.names), 'A different film or proof provenance is already recorded for this take; preserve it and report.');
  const outputs=['master','hd'].map((k)=>j.publish.find((r)=>r.relative===names[k]));
  need(outputs.every((r)=>r?.bytes>0), 'Local proved journal is incomplete; report and wait.');
  const final=path.join(release,names.report), record=j.publish.at(-1);
  need(/^\.partial-t\d+-[a-f0-9-]+$/.test(j.stage)&&record?.relative===names.report&&safeName(record.staged),'Invalid staged proof report.');
  const provisional=path.join(stageRoot,j.stage,record.staged);
  assertRoots();assertDirectory(path.join(stageRoot,j.stage),j.stageIdentity);
  const reportFile=fs.lstatSync(final,{throwIfNoEntry:false})?final:provisional;
  need(await validRecord(reportFile,record),'Staged proof report changed or is absent.');
  const report=json(reportFile);
  need(report.schema===FINISH_REPORT && report.verdict==='PASS' && report.key===key &&
    report.coverage?.master?.frames===report.frames && report.coverage?.hd?.frames===report.frames &&
    ['master','hd'].every(k=>/^[a-f0-9]{64}$/.test(report.coverage?.exactReplay?.ledgers?.[k])) &&
    ['master','hd'].every((k,i)=>report.outputs[k].sha256===outputs[i].sha256 && report.outputs[k].strictDecode && report.outputs[k].fastStart),
    `Report does not prove both finished files. ${path.basename(journal)} retained for inspection.`);
  await publishJournal(j,stageRoot,release,assertRoots);
  return { ...j,report,reused:true };
}

async function finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,provenance,signal,say,tick,assertRoots}) {
  const n=capture.spec.framesTotal, begin=performance.now(), hd=opts.rehearsal?{width:480,height:270}:{width:1920,height:1080};
  const journal=path.join(managed,`proved-t${opts.take}.json`);
  assertRoots();
  if(fs.lstatSync(journal,{throwIfNoEntry:false}))return useExisting(json(journal),journal,managed,release,key,names,assertRoots);
  for (const name of Object.values(names)) need(!fs.lstatSync(path.join(release,name),{throwIfNoEntry:false}),
    `Output ${name} already exists without the matching proof; do not overwrite it. Use another --take.`);
  const required=diskFloor(capture,opts.rehearsal), startBytes=freeBytes(release);
  say(`finish: free=${startBytes} bytes, preflight floor=${required} bytes (capture=${capture.bytes}, no bitrate cap)`);
  need(startBytes>=required,`Insufficient free disk: ${startBytes} bytes available, ${required} required.`);
  const stage=path.join(managed,`.partial-t${opts.take}-${randomUUID()}`), owner=exclusiveStage(stage);
  const assertPaths=()=>{assertRoots();owner.assert();};
  const movies={master:path.join(stage,'master.mp4.partial'),hd:path.join(stage,'hd.mp4.partial')};
  const audit=path.join(stage,'preencode-samples.yuv.partial');
  const dims={width:clip.band.width,height:clip.band.height};
  say('finish: proving strip cadence and prepared AAC packet ledger');
  const [preparedAudio]=await Promise.all([audioProof(clip.files.aac,n,signal),
    ...['alpha','colour'].map((k)=>videoAndPackets(clip.files[k],dims,n,signal,{strip:true}))]);
  const sources=new Map();
  say(`finish: encoding both outputs from one ${capture.spec.width}x${capture.spec.height} composite pass`);
  tick('encode',0);
  const feed=await compose({capture,hd,clip,movies,samples,audit,sources,signal,heartbeat:(at)=>tick('encode',at),assertPaths});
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
  tick('publication and file hashes',0);
  assertPaths();
  sameIdentityOnDisk(capture.identity);
  for (const [f,h] of Object.entries(capture.proofs)) need(await sha256File(path.join(capture.dir,f))===h,`Capture proof changed: ${f}.`);
  for (const [i,c] of capture.chunks.entries()) need(await sha256File(capture.files[i])===c.sha256,`Capture chunk bytes changed: ${c.file}.`);
  await verifyInputs(path.dirname(clip.files.aac),clip);
  await recheckMediaTools(provenance.toolchain);
  need(equal(provenance.tools,await finishToolProvenance(ROOT,signal)),'FINISH checker bytes changed during proof.');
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
    identity:capture.identity,provenance,source:{first:capture.spec.first,last:capture.spec.last,captureKey:capture.captureKey,backend:capture.backend,
      completedGate:capture.currentGate,gateEvidence:capture.gateEvidence,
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
  await writeNewJson(journal,j,assertPaths);
  if(provenance.order)need(equal(capture.gateEvidence,verifyAcceptedGateFiles(path.dirname(capture.dir),provenance.order,
    capture.currentGate,capture.acceptedProvisional?.gateReportSha256)),'Accepted numbered gate evidence changed before promotion.');
  await publishJournal(j,managed,release,assertRoots);
  return {...j,report,reused:false};
}

export async function main(argv,{say=console.log,signal}={}) {
  if(argv[0]==='--check-order-block') {
    need(argv.length===2,'Supply exactly one file, or - for stdin, to --check-order-block.');
    const checked=parseFinishOrderBlock(fs.readFileSync(argv[1]==='-'?0:argv[1],'utf8'));
    return `FINISH ORDER BLOCK: OK backend=${checked.backend} gate=${checked.gateReportSha256}`;
  }
  if(argv[0]==='--check-launch') {
    need(argv.length===3&&process.platform==='win32','The local FINISH launch check requires Windows, the capture path and the authenticated order SHA.');
    const order=await finishOrderDigest(ROOT,argv[2],signal);
    const work=path.resolve(ROOT,'..','work'),capture=path.resolve(argv[1]);
    need(capture===path.join(work,order.directory),'The local FINISH launch capture is not the fixed ordered directory.');
    for(const dir of [path.join(work,'logs'),path.join(work,'start.lock'),path.join(ROOT,FINISH_ROOT)])validateFinishPaths(capture,dir);
    await assertFixedNtfsVolume(capture,signal);
    const expected=['capture-run.json','inventory.json','capture-report.json'];
    for(const f of expected)await hashRecord(path.join(capture,f));
    return 'FINISH LAUNCH CHECK: OK';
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
    let opts;
    try { opts=argumentsOf(argv); } catch(e) { throw new Error(`inputs: ${singleLine(e)}`,{cause:e}); }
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
        need(!opts.acceptedGate,'Production accepts only the gate digest pinned by the FINISH order.');
        const fixed=path.resolve(ROOT,'..','work',order.directory);
        need(paths.capture===directoryIdentity(fixed).path && path.basename(paths.capture)===order.directory,
          'The capture is not the fixed directory in the FINISH order.');
      }
      manifest=await manifestAt(ROOT,cfg,cut,path.join(ROOT,'handoff/desktop/finish.json'),{...opts,authorizedSha256});
    }
    catch (e) { throw new Error(singleLine(e).startsWith('inputs:')?singleLine(e):`inputs: ${singleLine(e)}`,{cause:e}); }
    say('finish: verifying checkout, COMPLETE receipt, all chunk SHA-256s and decoded counts');
    releaseCapture=await claimCaptureRead(paths.capture).catch(e=>{throw new Error(`inputs: ${singleLine(e)}`,{cause:e});});
    const captureIdentity=directoryIdentity(paths.capture);
    await assertFixedNtfsVolume(paths.managed,signal);
    const toolchain=await inspectMediaTools(undefined,signal);
    const provenance={qa:FINISH_REPORT,order,tools:await finishToolProvenance(ROOT,signal),toolchain};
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
      captureKey:capture.captureKey,captureProofReceipts:capture.proofs,backend:capture.backend,provenance,
      ...(capture.acceptedProvisional?{acceptedGate:capture.acceptedProvisional.gateReportSha256}:{}),
      chunks:capture.chunks.map(({first,last,bytes,sha256})=>[first,last,bytes,sha256])});
    const samples=samplePlan(cut,capture.spec,manifest.witnesses);
    const done=await finishOne({opts,managed,release,capture,clip,key,names,samples,manifest,provenance,signal,say,assertRoots,tick});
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
  try { console.log(await main(process.argv.slice(2),{signal:controller.signal})); }
  catch(e) { console.log(`FINISH: FAIL ${singleLine(e)}`); process.exitCode=1; }
}
