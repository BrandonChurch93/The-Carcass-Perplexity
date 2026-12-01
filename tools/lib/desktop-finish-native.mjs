import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { need, withDeadline } from './desktop-proof.mjs';
import { assertDirectory, assertFixedNtfsVolume, claimFinish, directoryIdentity, exclusiveStage, freeBytes,
  hashRecord, publishRecord, validRecord, writeNewJson } from './desktop-finish-custody.mjs';
import { audioProof, inspectMediaTools, recheckMediaTools, run, STRICT, videoAndPackets, withMediaTools } from './desktop-finish-media.mjs';
import { taskChild } from './desktop-finish-task.mjs';

const SELF=fileURLToPath(import.meta.url);
const RECEIPT='the-carcass/native-finish-selftest/v2';
const CHILD_FILE='transaction-proof.txt';
const FIRST='first.bin', SECOND='second.bin';
const CONTENT=['FINISH disposable native first\n','FINISH disposable native second\n'];
const noWrite=async(fn,code)=>{
  try { await fn(); }
  catch(e) { need(e.code===code,`Native disposable test expected ${code}, got ${e.code??e.message}.`);return; }
  throw new Error(`Native disposable test did not refuse ${code}.`);
};

function scratchLayout(scratch) {
  const stage=path.join(scratch,'stage'), release=path.join(scratch,'release');
  return {stage,release,staged:[path.join(stage,FIRST),path.join(stage,SECOND)],finished:[path.join(release,FIRST),path.join(release,SECOND)]};
}

async function childTransaction(scratch,token) {
  need(process.send&&path.basename(scratch).startsWith('finish-native-')&&/^[a-f0-9-]{36}$/.test(token)&&
    fs.readFileSync(path.join(scratch,CHILD_FILE),'utf8')===token,'The disposable child requires an exclusive test directory and parent IPC.');
  process.once('disconnect',()=>process.exit(76));
  const parent=directoryIdentity(scratch);
  const {stage,release,staged,finished}=scratchLayout(scratch);
  const held=await claimFinish(scratch);
  const {assert:assertStage}=exclusiveStage(stage), {assert:assertRelease}=exclusiveStage(release);
  const paths=()=>{assertDirectory(scratch,parent);assertStage();assertRelease();};
  for(const [i,f] of staged.entries())await fs.promises.writeFile(f,CONTENT[i],{flag:'wx'});
  await publishRecord(staged[0],finished[0],await hashRecord(staged[0]),{assertPaths:paths});
  process.send({phase:'holding',pid:process.pid});
  await new Promise(resolve=>process.once('message',resolve));
  await held();
}

export async function testDisposableTransaction(scratch,{signal}={}) {
  signal?.throwIfAborted();
  need(/^finish-native-[a-f0-9-]{12}$/.test(path.basename(scratch)),'Use a numbered disposable FINISH native folder.');
  const token=randomUUID(), identity=directoryIdentity(scratch);
  const assertRoot=()=>assertDirectory(scratch,identity);
  need(fs.readdirSync(scratch).length===0,'Disposable self-test directory is not empty.');
  const free=freeBytes(scratch);
  need(Number.isSafeInteger(free)&&free>=16*1024*1024,'The disposable self-test volume has no usable free-space allowance.');
  const nested=path.join(scratch,`native space Ω ${'x'.repeat(Math.max(8,230-scratch.length-16))}`);
  const {assert:assertLong}=exclusiveStage(nested);
  need(nested.length>=222&&nested.length<=248,'Cannot exercise an ordinary long Windows path in the disposable folder.');
  const leaf=path.join(nested,'name Ω.dat'), renamed=path.join(nested,'move Ω.dat');
  const marker=await fs.promises.open(leaf,'wx');
  try { await marker.writeFile('NTFS file flush and rename readback check\n');await marker.sync(); } finally { await marker.close(); }
  const old=await hashRecord(leaf);
  await fs.promises.rename(leaf,renamed);
  assertLong();
  need(!fs.lstatSync(leaf,{throwIfNoEntry:false})&&await validRecord(renamed,old),'Disposable long path did not rename exact bytes.');
  await noWrite(()=>fs.promises.open(renamed,'wx'),'EEXIST');
  const collision=path.join(nested,'occupied Ω.dat');
  await fs.promises.writeFile(collision,'A different existing occupant\n',{flag:'wx'});
  await noWrite(()=>fs.promises.link(renamed,collision),'EEXIST');
  need(await fs.promises.readFile(collision,'utf8')==='A different existing occupant\n','Failed link modified an existing path.');
  const alias=path.join(scratch,'disposable-directory-alias');
  fs.symlinkSync(nested,alias,process.platform==='win32'?'junction':'dir');
  let blocked=false;
  try { directoryIdentity(alias); }
  catch {blocked=true;}
  finally {
    assertRoot();
    need(fs.lstatSync(alias).isSymbolicLink(),'The disposable alias was replaced. Leave it untouched.');
    fs.unlinkSync(alias);
  }
  need(blocked,'A disposable junction or symlink was unexpectedly accepted.');
  need(!fs.lstatSync(alias,{throwIfNoEntry:false})&&await validRecord(renamed,old),'Disposable alias check changed the rename bytes.');
  await fs.promises.writeFile(path.join(scratch,CHILD_FILE),token,{flag:'wx'});
  signal?.throwIfAborted();
  const p=taskChild(process.execPath,()=>fork(SELF,['--disposable-child',scratch,token],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,execArgv:[]}));
  let stderr='', spawnFault;
  p.stderr.on('data',d=>{stderr=(stderr+d.toString()).slice(-4000);});
  p.once('error',error=>{spawnFault=error;});
  const closed=new Promise(resolve=>{
    p.once('close',(code,why)=>resolve({code,why,error:spawnFault}));
  });
  const announcing=new Promise(resolve=>p.once('message',resolve));
  const abort=()=>p.kill('SIGKILL');
  signal?.addEventListener('abort',abort,{once:true});
  let unlock;
  try {
    const first=await Promise.race([announcing,closed,pause(15000,{}, {ref:false})]);
    need(first.phase==='holding'&&first.pid===p.pid,`Disposable writer did not reach its held checkpoint: ${stderr}`);
    let active=false, competing;
    try { competing=await claimFinish(scratch); } catch(e) {active=/already in use/.test(e.message);}
    await competing?.();
    need(active,'A second disposable writer acquired the live lock.');
    need(p.kill('SIGKILL'),'The disposable writer could not be interrupted.');
    const stopped=await closed;
    need(stopped.why==='SIGKILL'||Number.isInteger(stopped.code)&&stopped.code!==0,'The interrupted disposable writer did not exit nonzero.');
    signal?.throwIfAborted();
    unlock=await claimFinish(scratch);
    const {staged,finished}=scratchLayout(scratch);
    const record=await hashRecord(staged[1]), settled=await hashRecord(finished[0]);
    const match=(f,i)=>fs.promises.readFile(f,'utf8').then(s=>s===CONTENT[i]);
    need(await match(finished[0],0)&&await match(staged[1],1)&&!fs.existsSync(finished[1]),'Interrupted disposable bytes are not in the expected custody state.');
    const injected=async()=>{throw Object.assign(new Error('Disposable injected disk exhaustion'),{code:'ENOSPC'});};
    await noWrite(()=>publishRecord(staged[1],finished[1],record,{assertPaths:assertRoot,link:injected}),'ENOSPC');
    need(await validRecord(staged[1],record)&&!fs.existsSync(finished[1]),'A failed disposable promotion created a final or changed its stage.');
    await publishRecord(staged[0],finished[0],settled,{assertPaths:assertRoot});
    await publishRecord(staged[1],finished[1],record,{assertPaths:assertRoot});
    need(await match(finished[0],0)&&await match(finished[1],1),'Disposable recovery did not preserve the exact pair.');
    const foreign=path.join(scratch,'different.bin');
    await fs.promises.writeFile(foreign,CONTENT[1],{flag:'wx'});
    let refused=false;
    try { await publishRecord(foreign,finished[0],await hashRecord(foreign),{assertPaths:assertRoot}); }
    catch(e){refused=/exists with different bytes/.test(e.message);}
    need(refused&&await match(foreign,1)&&await match(finished[0],0),'Disposable no-clobber did not preserve both files.');
    return {rename:true,longPath:true,aliasRefused:true,leaseInterruptedAndResumed:true,injectedEnospc:true,noClobber:true,freeBytes:free};
  } finally {
    signal?.removeEventListener('abort',abort);
    if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL');
    await closed;
    await unlock?.();
  }
}

export async function testDisposableMedia(scratch,toolchain,signal) {
  const file=path.join(scratch,'native ffi test.mp4'), count=12, dims={width:64,height:36};
  return withMediaTools(toolchain,async()=>{
    await run('ffmpeg',[...STRICT,'-n','-f','lavfi','-i','color=black:s=64x36:r=60,trim=end_frame=12',
      '-f','lavfi','-i','sine=frequency=997:sample_rate=48000,atrim=end_sample=9600',
      '-map','0:v:0','-map','1:a:0','-c:v','libx264','-vf',
      'setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709,setsar=1','-pix_fmt','yuv420p',
      '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-g','60','-flags:v','+cgop+bitexact','-c:a','aac','-ac','2','-b:a','320k',
      '-disposition:v','default','-disposition:a','default','-fflags','+bitexact','-fps_mode','passthrough',
      '-movflags','+faststart+write_colr','-use_editlist','1','-movie_timescale','48000','-video_track_timescale','60000',file],
      {signal,ms:20000});
    const {presentation}=await videoAndPackets(file,dims,count,signal);
    const audio=await audioProof(file,count,signal);
    need(presentation.video.displayAspectRatio==='16:9'&&audio.timelineSamples===count*800,
      'Disposable native media preflight did not prove the stock MP4 presentation, frame cadence or AAC timeline.');
    return {checkedFrames:count,checkedSamples:audio.timelineSamples};
  });
}

export async function testDisposableGitTransport(signal) {
  const sockets=new Set();
  let connected=0, request=false;
  const server=net.createServer(s=>{
    connected++;sockets.add(s);
    s.on('close',()=>sockets.delete(s));s.on('error',()=>{});
    s.on('data',()=>{request=true;}); // intentionally never send a reply
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const budgetMs=8000, {port}=server.address();
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(?:PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR)$/i.test(k)));
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:os.devNull,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'});
  let result;
  try {
    const version=await run('git',['--version'],{env,signal,ms:budgetMs,processTree:true});
    need(/^git version [^\r\n]+\r?\n$/.test(version.stdout.toString('utf8')),'The native Git job did not preserve Git stdout. HOLD.');
    const started=performance.now();
    result=run('git',['-c','credential.helper=','-c','http.followRedirects=false',
      '-c','http.lowSpeedLimit=1','-c','http.lowSpeedTime=45','ls-remote',`http://127.0.0.1:${port}/no-response.git`],
      {env,signal,ms:budgetMs,processTree:true}).then(()=>null,e=>e);
    const fault=await withDeadline('Disposable native Git transport closure',budgetMs+5200,()=>result,{signal});
    for(let i=0;sockets.size&&i<20;i++)await pause(20,undefined,{signal});
    need(fault?.name==='TimeoutError'&&performance.now()-started>=budgetMs-100&&connected===1&&request&&sockets.size===0,
      'The native Git nonresponse test did not prove deadline and helper socket closure. HOLD.');
    return {budgetMs,helperClosed:true};
  } finally {
    for(const s of sockets)s.destroy();server.close();
    if(result)await withDeadline('Disposable Git observer cleanup',5500,()=>result);
  }
}

export async function nativeFinishSelfTest(runDir,order,signal) {
  need(process.platform==='win32','The local FINISH self-test requires native Windows.');
  need(/^[a-f0-9]{40}$/.test(order)&&new RegExp(`^finish-${order.slice(0,12)}-[A-Za-z0-9]{8}$`).test(path.basename(runDir)),
    'Use the exact numbered native FINISH task folder.');
  await assertFixedNtfsVolume(runDir,signal);
  const folder=directoryIdentity(runDir), assertRun=()=>assertDirectory(runDir,folder);
  const toolchain=await inspectMediaTools(undefined,signal);
  const scratch=path.join(runDir,`finish-native-${randomUUID().slice(0,12)}`);
  const {assert:assertScratch}=exclusiveStage(scratch);
  const checks=await testDisposableTransaction(scratch,{signal});
  const gitTransport=await testDisposableGitTransport(signal);
  const media=await testDisposableMedia(scratch,toolchain,signal);
  const {testDisposableLifecycle}=await import('./desktop-finish-disposable.mjs');
  const lifecycle=await testDisposableLifecycle(scratch,order,toolchain,signal);
  await recheckMediaTools(toolchain);
  await writeNewJson(path.join(runDir,'native-selftest.json'),{schema:RECEIPT,order,task:path.basename(runDir),platform:process.platform,
    checks:{...checks,gitTransport,media,lifecycle},toolchain},()=>{assertRun();assertScratch();});
}

export async function verifyNativeSelfTest(file,order,toolchain) {
  need(process.platform==='win32','A native FINISH self-test receipt is only valid on Windows.');
  const before=await hashRecord(file), receipt=JSON.parse(await fs.promises.readFile(file,'utf8'));
  need(await validRecord(file,before)&&receipt.schema===RECEIPT&&receipt.order===order&&receipt.platform==='win32'&&
    receipt.task===path.basename(path.dirname(file))&&
    ['rename','longPath','aliasRefused','leaseInterruptedAndResumed','injectedEnospc','noClobber'].every(k=>receipt.checks?.[k]===true)&&
    receipt.checks?.gitTransport?.budgetMs===8000&&receipt.checks.gitTransport.helperClosed===true&&
    receipt.checks?.media?.checkedFrames===12&&receipt.checks?.media?.checkedSamples===9600&&
    ['nativeNumberedTask','restartedLiveRecovery','restartedEndedRecovery','separateAcceptance','unendedTaskRefused',
      'nonzeroOuterRefused','lostOuterRefused'].every(k=>receipt.checks?.lifecycle?.[k]===true)&&
    Number.isSafeInteger(receipt.checks.freeBytes)&&receipt.checks.freeBytes>=16*1024*1024&&
    JSON.stringify(receipt.toolchain)===JSON.stringify(toolchain),'Native disposable self-test receipt or current toolchain is not the one verified by this task.');
  return before.sha256;
}

if(process.argv[2]==='--disposable-child'&&process.argv[1]&&path.resolve(process.argv[1])===path.resolve(SELF)) {
  try { await childTransaction(path.resolve(process.argv[3]),process.argv[4]); }
  catch(e) { console.error(e.message);process.exit(1); }
}
