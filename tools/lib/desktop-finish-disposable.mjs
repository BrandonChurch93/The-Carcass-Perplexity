import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { state } from './hash.mjs';
import { need } from './desktop-proof.mjs';
import { audioProof, rawin, rawSize, run, start, STRICT, withMediaTools } from './desktop-finish-media.mjs';
import { assertDirectory, claimCaptureRead, claimFinish, directoryIdentity, exclusiveStage, hashRecord, validRecord, writeNewJson } from './desktop-finish-custody.mjs';
import { inspectNumberedTask, readTaskRecords, recordWorkerExit, requireOuterTaskObservation,
  taskPhase, windowsProcessSnapshot } from './desktop-finish-task.mjs';

const SELF=fileURLToPath(import.meta.url), frames=24;
const LAUNCH=fileURLToPath(new URL('../desktop-finish-launch.sh',import.meta.url));
const master={width:128,height:72}, hd={width:64,height:36}, band={width:128,height:32,y:40};
const names={master:'Disposable master.mp4',hd:'Disposable HD.mp4',report:'disposable-proof.json',
  markdown:'DISPOSABLE-PROOF.md',parts:'DISPOSABLE-PARTS.txt',review:'disposable-review'};
const subdir=(root,leaf)=>{const dir=path.join(root,leaf);const owner=exclusiveStage(dir);return {dir,owner};};
const mark=(file,value)=>fs.writeFileSync(file,value+'\n',{flag:'wx'});
const waitFor=async(f,signal)=>{
  for(let i=0;i<200;i++) {
    signal?.throwIfAborted();
    if(fs.existsSync(f))return;
    await pause(100,undefined,{signal});
  }
  throw new Error('Disposable worker checkpoint timed out.');
};

export async function runDisposableWorker(root,{signal,assertAuthority=async()=>{},tick=()=>{},say=()=>{}}={}) {
  const rootId=directoryIdentity(root), dirs={};
  for(const name of ['capture','inputs','stage','release'])dirs[name]=subdir(root,name);
  const assertRoots=()=>{assertDirectory(root,rootId);for(const d of Object.values(dirs))d.owner.assert();};
  const solid=(w,h,y)=>{const b=Buffer.alloc(rawSize(w,h),128);b.fill(y,0,w*h);return b;};
  const input=Array.from({length:frames},(_,i)=>{
    const b=solid(master.width,master.height,45+5*i);
    for(let y=10;y<36;y++)b.fill(205,y*master.width+22+i,y*master.width+42+i);
    return b;
  });
  const colour=Array.from({length:frames},()=>solid(band.width,band.height,221));
  const alpha=Array.from({length:frames},()=> {
    const b=Buffer.alloc(rawSize(band.width,band.height));
    for(let y=6;y<25;y++)for(let x=14;x<105;x++)if(x%10<4||y===8||y===22)b[y*band.width+x]=255;
    return b;
  });
  const mkvideo=async(file,deck,dims)=>{
    await run('ffmpeg',[...STRICT,'-n',...rawin(dims.width,dims.height),'-map','0:v:0','-an','-threads:v','2',
      '-c:v','libx264','-preset','ultrafast','-qp','0','-pix_fmt','yuv420p','-video_track_timescale','60000',file],
      {input:Buffer.concat(deck),signal,ms:20000});
    return file;
  };
  const files=await Promise.all([input.slice(0,12),input.slice(12)].map((deck,i)=>mkvideo(path.join(dirs.capture.dir,`piece-${i}.mp4`),deck,master)));
  const clip={band,files:{
    colour:await mkvideo(path.join(dirs.inputs.dir,'colour.mp4'),colour,band),
    alpha:await mkvideo(path.join(dirs.inputs.dir,'alpha.mp4'),alpha,band),
    aac:path.join(dirs.inputs.dir,'prepared.m4a'),
  }};
  await run('ffmpeg',[...STRICT,'-n','-f','lavfi','-i','sine=frequency=997:sample_rate=48000,atrim=end_sample=19200',
    '-c:a','aac','-ac','2','-b:a','320k','-movie_timescale','48000','-movflags','+faststart',clip.files.aac],{signal,ms:20000});
  const chunks=await Promise.all(files.map(async(file,i)=>({file:path.basename(file),first:i*12,last:11+i*12,frames:12,...await hashRecord(file)})));
  const inputRecords=await Promise.all(Object.values(clip.files).map(async f=>[f,await hashRecord(f)]));
  const spec={...master,first:0,last:frames-1,framesTotal:frames,rehearsal:true}, positions=[...Array(frames).keys()];
  const capture={dir:dirs.capture.dir,spec,chunks,files,identity:state(),bytes:chunks.reduce((n,r)=>n+r.bytes,0),proofs:{}};
  const {finishOne,assertSourceProofBytes}=await import('../desktop-finish.mjs');
  const assertInputs=async()=>{
    assertRoots();
    await assertSourceProofBytes(capture);
    for(const [f,r] of inputRecords)need(await validRecord(f,r),'Disposable input changed.');
  };
  const releaseCapture=await claimCaptureRead(capture.dir);
  try {
    const unlock=await claimFinish(dirs.stage.dir);
    try {
      await assertAuthority();
      const {report}=await finishOne({opts:{take:1,rehearsal:true},managed:dirs.stage.dir,release:dirs.release.dir,capture,
        clip,key:'disposable only',names,samples:{positions,source:positions,review:[0,12,23],cuts:[],captionWitnesses:[{frame:12}]},
        manifest:{mf:{encoder:'stock'},sha256:'disposable only',absoluteFloor:null},provenance:{disposable:true},signal,say,tick,
        assertRoots,assertAuthority,assertInputs,hd});
      return report;
    } finally {await unlock();}
  } finally {await releaseCapture();}
}

async function checkDisposableDelivery(root,signal) {
  const release=directoryIdentity(path.join(root,'release')).path, f=path.join(release,names.report), record=await hashRecord(f);
  const report=JSON.parse(fs.readFileSync(f,'utf8'));
  need(report.verdict==='PASS'&&report.provenance?.disposable===true&&report.frames===frames&&
    JSON.stringify(report.names)===JSON.stringify(names)&&report.coverage?.master?.frames===frames&&report.coverage?.hd?.frames===frames&&
    report.coverage?.exactReplay?.required?.join(',')==='master,hd','Disposable worker did not publish the two proved movies and receipt.');
  const expectedAudio=await audioProof(path.join(root,'inputs','prepared.m4a'),frames,signal);
  const {assertMovieReceipt}=await import('../desktop-finish.mjs');
  for(const [role,dims] of [['master',master],['hd',hd]]) {
    await assertMovieReceipt({file:path.join(release,names[role]),dims,frames,record:report.outputs[role],expectedAudio,
      packetLedger:report.coverage.exactReplay.ledgers[role],randomAccess:report.coverage.randomAccess[role],signal});
  }
  need(await validRecord(f,record),'Disposable report changed during separate acceptance.');
}

// Each observer is a fresh Node process. It receives the exact numbered
// task from an exclusive scratch root, never the film checkout or capture.
async function disposableCli([role,root,order,token,extra,outerCode,outerLog]) {
  need(process.platform==='win32'&&/^finish-native-[a-f0-9-]{12}$/.test(path.basename(path.dirname(root)))&&
    /^lifecycle-[a-f0-9-]{12}$/.test(path.basename(root))&&/^[a-f0-9-]{36}$/.test(token)&&
    fs.readFileSync(path.join(directoryIdentity(root).path,'token'),'utf8')===token+'\n',
  'Disposable native lifecycle requires its exclusive scratch directory and token.');
  const task=`finish-${order.slice(0,12)}-selftest`, dir=path.join(root,'logs',task);
  if(role==='native') {
    await taskPhase({dir,order,role,action:async()=>{}});
  } else if(role==='worker') {
    await taskPhase({dir,order,role,action:async()=>{
      const child=start(process.execPath,['-e','setInterval(()=>{},1000)']);
      child.p.stdout.resume();
      try {
        need(child.p.pid,'Disposable observed child did not start.');
        mark(path.join(root,'live'),String(child.p.pid));
        await waitFor(path.join(root,'continue'));
      } finally {child.kill();await child.closed;}
      await runDisposableWorker(root);
    }});
    console.log('FINISH DISPOSABLE WORKER COMPLETE');
  } else if(role==='exit') {
    await recordWorkerExit(dir,order,Number(extra));
  } else if(role==='recover') {
    const r=await inspectNumberedTask(path.join(root,'logs'),order);
    const pid=Number(fs.readFileSync(path.join(root,'live'),'utf8').trim());
    if(extra==='live')need(r.status==='LIVE'&&r.found.has(pid)&&r.found.get(pid).label==='journal-child'&&r.state.workerExitCode===null,
      'Restarted disposable recovery did not see its actual live worker descendant.');
    else need(r.status==='RECORDED WORKER EXIT ONLY'&&r.state.workerExitCode==='0\n'&&r.state.log===path.join(dir,'finish.log'),
      'Restarted disposable recovery did not find the exact successful worker record.');
    console.log(`FINISH DISPOSABLE RECOVERY ${extra}`);
  } else if(role==='accept') {
    const log=path.join(dir,'finish.log');
    requireOuterTaskObservation(log,order,{taskId:extra,code:outerCode,observedLog:outerLog,observedOrder:order});
    need(readTaskRecords(dir,order).workerExitCode==='0\n'&&fs.readFileSync(log,'utf8').trimEnd().endsWith('FINISH DISPOSABLE WORKER COMPLETE'),
      'Separate disposable acceptance did not find the exact worker verdict and successful exit.');
    await checkDisposableDelivery(root);
    console.log('FINISH DISPOSABLE ACCEPTANCE VERIFIED');
  } else throw new Error('Unrecognized disposable phase.');
}

export async function testDisposableLifecycle(scratch,order,toolchain,signal) {
  need(process.platform==='win32','The restarted disposable lifecycle requires native Windows.');
  const observed=await windowsProcessSnapshot(signal);
  const bash=observed.rows.find(r=>r.pid===process.ppid&&/^bash\.exe$/i.test(r.image))?.executable;
  need(bash&&path.isAbsolute(bash)&&path.basename(bash).toLowerCase()==='bash.exe','Cannot locate the exact native Git Bash launcher for the disposable lifecycle.');
  const {dir:root}=subdir(scratch,`lifecycle-${randomUUID().slice(0,12)}`);
  const token=randomUUID(), task=`finish-${order.slice(0,12)}-selftest`, log=path.join(root,'logs',task,'finish.log');
  fs.mkdirSync(path.dirname(log),{recursive:true});
  mark(path.join(root,'token'),token);
  const q=(s)=>"'"+s.replaceAll('\\','/').replaceAll("'","'\"'\"'")+"'";
  const cli=(role)=>[q(process.execPath),q(SELF),q(role),q(root),q(order),q(token)].join(' ');
  const setup=[`. ${q(LAUNCH)}`,`W=${q(root)}`,'mkdir -- "$W/start.lock"'];
  const shell=[
    'set -e -o pipefail -C',
    ...setup,
    `: > ${q(log)}`,
    `${cli('native')} >> ${q(log)} 2>&1`,
    'rc=0',
    `${cli('worker')} >> ${q(log)} 2>&1 || rc=$?`,
    `${cli('exit')} "$rc"`,
    `carcass_finish_complete ${q(log)} "$rc"`,
  ].join('\n');
  return withMediaTools(toolchain,async()=>{
    const env={...process.env,PATH:toolchain.ffmpeg.launchDirectory+path.delimiter+process.env.PATH};
    const child=start(bash,['--noprofile','--norc','-c',shell],{signal,env});
    child.p.stdout.resume();
    const observer=(...args)=>run(process.execPath,[SELF,...args.slice(0,1),root,order,token,...args.slice(1)],{signal,env,ms:45000});
    const rejectObservation=async(...evidence)=>{
      try {await observer('accept',...evidence);}
      catch(e) {if(e.message.includes('separately observed outer background task exit zero'))return;throw e;}
      throw new Error('Disposable accepted a missing or nonzero outer task observation.');
    };
    try {
      await Promise.race([waitFor(path.join(root,'live'),signal),child.closed.then(()=>{throw new Error('Disposable launcher stopped before its live checkpoint.');})]);
      need((await observer('recover','live')).stdout.toString().includes('FINISH DISPOSABLE RECOVERY live'),'Disposable live recovery failed.');
      await rejectObservation();
      mark(path.join(root,'continue'),'resume scratch worker');
      const {code}=await child.finish('Disposable native numbered task');
      need((await observer('recover','ended')).stdout.toString().includes('FINISH DISPOSABLE RECOVERY ended'),'Disposable ended recovery failed.');
      const failed=start(bash,['--noprofile','--norc','-c',[
        'set -e -o pipefail',...setup,'tail() { return 76; }',`carcass_finish_complete ${q(log)} 0`,
      ].join('\n')],{signal,env});
      failed.p.stdout.resume();
      const result=await failed.closed;
      need(result.code===76&&!result.error&&readTaskRecords(path.dirname(log),order).workerExitCode==='0\n'&&
        !fs.existsSync(path.join(root,'start.lock')),'Injected tail failure was not distinct from the observed worker success.');
      await rejectObservation('disposable-tail-failure-'+failed.p.pid,String(result.code),log);
      await rejectObservation();
      need((await observer('accept','disposable-task-'+child.p.pid,String(code),log)).stdout.toString()
        .includes('FINISH DISPOSABLE ACCEPTANCE VERIFIED'),'Disposable separate acceptance failed.');
      return {nativeNumberedTask:true,restartedLiveRecovery:true,restartedEndedRecovery:true,separateAcceptance:true,
        unendedTaskRefused:true,nonzeroOuterRefused:true,lostOuterRefused:true};
    } finally {child.kill();await child.closed;}
  });
}

if(process.argv[1]&&path.resolve(process.argv[1]).toLowerCase()===path.resolve(SELF).toLowerCase()) {
  try {await disposableCli(process.argv.slice(2));}
  catch(e) {console.error(e.message);process.exitCode=1;}
}
