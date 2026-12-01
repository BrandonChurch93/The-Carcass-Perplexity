import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FINISH_ROOT, argumentsOf, assertMovieReceipt, assertSourceProofBytes, checkLocalAcceptance, finishOne, holdMovieProofBytes, main, namesFor, publishJournal } from '../tools/desktop-finish.mjs';
import { audioProof, avcEssence, bandGraph, decodeAacAccessUnitWindow, decodedVideo, encoderArguments, exactCaptureToolVersions, finishArguments, inspectMediaTools, ptsGrid, rawin, rawSize,
  probe, readRawFrames, recheckMediaTools, run, seekAacPcm, seekDecodedFrame, seekIndices, STRICT, videoAndPackets, videoPacketLedger } from '../tools/lib/desktop-finish-media.mjs';
import { inspectFinalPresentation, inspectVideoRandomAccess } from '../tools/lib/desktop-finish-presentation.mjs';
import { nativeFinishSelfTest, testDisposableGitTransport, testDisposableMedia, testDisposableTransaction, verifyNativeSelfTest } from '../tools/lib/desktop-finish-native.mjs';
import { runDisposableWorker } from '../tools/lib/desktop-finish-disposable.mjs';
import { inspectNumberedTask, readTaskRecords, requireOuterTaskObservation, taskPresence, workerExitPath } from '../tools/lib/desktop-finish-task.mjs';
import { CURED_CAPTURE_DIR, FINISH_BLOCK_END, FINISH_BLOCK_START, acceptedCaptureGate, assertAcceptedC4Bytes,
  acceptedOrderGate, assertPinnedCaptureGates, calibratedFloor, captureProof, claimCaptureRead, claimFinish, cueWitnesses,
  checkLocalC4Receipts, exclusiveStage, finishOrderDigest, fixedCuredCapturePath, hashRecord, inputFiles, manifestAt,
  parseFinishOrderBlock, parseFinishOrderMessage, partsText, publishRecord, readC4Receipts, splitFile,
  validateFinishPaths, verifyAcceptedGateFiles, verifyInputs } from '../tools/lib/desktop-finish-custody.mjs';
import { claimDesktopFolder } from '../tools/lib/desktop-lock.mjs';
import { chunkArgs, chunkPlan } from '../tools/lib/film-core.mjs';
import { compareDecks, exactStripBlend, metricGate, proveEveryFrame, proveExactPackets, proveOutput,
  regionMetrics, sameTop, samplePlan } from '../tools/lib/desktop-finish-qa.mjs';
import { config } from '../tools/lib/paths.mjs';
import { state } from '../tools/lib/hash.mjs';
import * as liveHash from '../tools/lib/hash.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const temps:string[]=[];
function temp(){ const d=fs.mkdtempSync(path.join(os.tmpdir(),'finish test ')); temps.push(d); return d; }
afterEach(()=>{vi.restoreAllMocks();for(const d of temps.splice(0))fs.rmSync(d,{recursive:true,force:true});},30000);
const sha256=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const historicalManifestBytes=fs.readFileSync(path.join(root,'handoff/desktop/finish.json'));
const fixtureManifest=JSON.parse(historicalManifestBytes.toString('utf8'));
const auditedManifestSha=sha256(historicalManifestBytes);
const CURE_COMMIT='f2792c35bbd39629a61384017faefb7343e4184c';
const CURE_CAPTURE_PIN='da63dea1f6689d7ea7d10fc25c0956d5bce63a1672f877b087d07daae1a9a57b';
const CURE_FINISH_PIN='a56a21f3700e1d479447327b46865bffdb7b2a4ffb12994edca6cfb942d8a70d';
const CURE_TOOLS_PIN='8a5a3763a53cd48d534e9316c897e3c68b2db2f68377cab1241aec2f62457657';
const CURE_LOOK_PIN='1c943df6adbdb3deaeb078d2e11dfdc54de732ad98536c16062d5ecef5a53950';
const CURE_IDENTITY={engine:'10ef2df13d6e1058',units:{heart:'45229c736911dcd4',ribs:'a47e1bb458475047',
  breath:'a80db67eb4b1638c',marsh:'21a5beac24efc1b3',spine:'13d6af953b6ec3cb',eye:'74e7c1f585936823',
  reveal:'05069ab891b92f17',film:'a811eb13089eda90'}};
const bindingFor=(lockedCommit:string,finishManifestSha256=auditedManifestSha)=>({
  lockedCommit,captureManifestSha256:fixtureManifest.captureManifestSha256,identity:fixtureManifest.identity,finishManifestSha256,
});
const syntheticBinding=bindingFor('a'.repeat(40));
const orderBlock=(directory=CURED_CAPTURE_DIR,gate='a'.repeat(64))=>
  [FINISH_BLOCK_START,`ACCEPTED_CAPTURE_DIR: $W/${directory}`,`ACCEPTED_GATE_REPORT_SHA256: ${gate}`,FINISH_BLOCK_END].join('\n');
const c4Lines=(commit:string,n=2,pass?:string)=>[`1. Accepted capture. The Builder accepts C4 at ${commit} on`,
  '   local-render-report, in the folder',`   handoff/reports/windows-rtx5080/capture-vulkan-report-${n}`,
  pass?`   and accepts final Vulkan PASS ${pass} for $W/capture-vulkan-2.`:'   and accepts the pinned Vulkan LOOK for $W/capture-vulkan-2.'].join('\n');

// Exact public gate-vulkan-2/report.json from c595b055acd6f251962128bf722c798d6ba84621.
// Brotli/base64 keeps the portable regression offline without adding a sixteenth kit path.
function publicCureLook() { return brotliDecompressSync(Buffer.from(CURE_LOOK_BROTLI,'base64')); }
const CURE_LOOK_BROTLI=`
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
`;

const fixedOrigin='https://github.com/BrandonChurch93/The-Carcass-Perplexity.git';
const gitFixturePaths=['tools','package.json','package-lock.json','config','cut','assets-src/subs'];
function gitFixture(dir:string,...args:string[]) {
  const p=spawnSync('git',['-C',dir,...args],{encoding:'utf8',timeout:15000});
  expect(p.status,p.stderr||p.error?.message).toBe(0);
  return p.stdout;
}
const shellQuote=(s:string)=>"'"+s.replaceAll("'","'\"'\"'")+"'";
const bashPath=()=>{
  if(process.platform!=='win32')return 'bash';
  const p=gitFixture(root,'--exec-path').trim();
  return path.join(path.dirname(path.dirname(path.dirname(p))),'bin','bash.exe');
};
const shellPath=(p:string)=>process.platform==='win32'?p.replaceAll('\\','/'):p;
function orderFixture({directory=CURED_CAPTURE_DIR,interposed=''}={}) {
  const top=temp(), origin=path.join(top,'local origin'), film=path.join(top,'film with space'), work=path.join(top,'work');
  fs.mkdirSync(origin);
  gitFixture(origin,'init','-q','-b','main');
  gitFixture(origin,'config','user.name','Brandon Church');
  gitFixture(origin,'config','user.email','200545962+BrandonChurch93@users.noreply.github.com');
  fs.writeFileSync(path.join(origin,'.gitignore'),'/out/\n/node_modules\n');
  fs.writeFileSync(path.join(origin,'.gitattributes'),'* -text\n');
  for(const name of [...gitFixturePaths,'handoff/desktop/finish.json']) {
    const dst=path.join(origin,name);
    fs.mkdirSync(path.dirname(dst),{recursive:true});
    fs.cpSync(path.join(root,name),dst,{recursive:true});
  }
  gitFixture(origin,'add','.');
  gitFixture(origin,'commit','-qm','READY: synthetic test origin');
  gitFixture(origin,'commit','--allow-empty','-qm','CURE: synthetic test capture');
  const cure=gitFixture(origin,'rev-parse','HEAD').trim();
  if(interposed)gitFixture(origin,'commit','--allow-empty','-qm',interposed);
  const syntheticManifest=JSON.stringify({...fixtureManifest,lockedCommit:cure},null,2)+'\n';
  const mf=sha256(syntheticManifest), binding=bindingFor(cure,mf);
  fs.writeFileSync(path.join(origin,'handoff/desktop/finish.json'),syntheticManifest);
  const custody=path.join(origin,'tools/lib/desktop-finish-custody.mjs');
  const source=fs.readFileSync(custody,'utf8');
  const bound=source.replace(/^const FINISH2_BINDING = Object\.freeze\(\{[^]*?^\}\);/m,
    `const FINISH2_BINDING = Object.freeze(${JSON.stringify(binding,null,2)});`);
  expect(bound).not.toBe(source);
  fs.writeFileSync(custody,bound);
  gitFixture(origin,'add','handoff/desktop/finish.json','tools/lib/desktop-finish-custody.mjs');
  gitFixture(origin,'commit','-qm','Status: synthetic bound checkout');
  const tree=sha256(gitFixture(origin,'ls-tree','-r','-z','HEAD','--',...gitFixturePaths));
  // This fixture rebinds the stock default, so it must satisfy that order's fixed LOOK policy.
  gitFixture(origin,'commit','--allow-empty','-qm','FINISH: disposable first-parent order','-m',
    `${c4Lines(cure)}\n\nFINISH-MANIFEST-SHA256: ${mf}\nFINISH-TOOLS-SHA256: ${tree}\n\n${orderBlock(directory,CURE_LOOK_PIN)}`);
  gitFixture(top,'clone','-q','--no-local',origin,film);
  gitFixture(film,'remote','set-url','origin',fixedOrigin);
  gitFixture(film,'config','--local',`url.${pathToFileURL(origin).href}.insteadOf`,fixedOrigin);
  const sha=gitFixture(film,'rev-parse','HEAD').trim();
  gitFixture(film,'checkout','-q','--detach',sha);
  fs.symlinkSync(path.join(root,'node_modules'),path.join(film,'node_modules'),process.platform==='win32'?'junction':'dir');
  const capture=path.join(work,CURED_CAPTURE_DIR), logs=path.join(work,'logs');
  fs.mkdirSync(capture,{recursive:true});fs.mkdirSync(logs);
  fs.writeFileSync(path.join(capture,'inventory.json'),'Preserve disposable fixed capture receipts.\n');
  fs.writeFileSync(path.join(work,'powershell-way.txt'),'plain\n');
  const note=(subject:string)=>{
    gitFixture(origin,'commit','--allow-empty','-qm',subject);
    return gitFixture(origin,'rev-parse','HEAD').trim();
  };
  const shell=(code:string,env:NodeJS.ProcessEnv=process.env)=>spawnSync(bashPath(),
    ['--noprofile','--norc','-c',code],{cwd:film,env,encoding:'utf8',timeout:120000});
  return {top,origin,film,work,logs,capture,sha,tree,mf,binding,note,shell};
}

function literalPins(source:string,f:ReturnType<typeof orderFixture>) {
  return source.replace(/^MF='[^']+'$/m,`MF='${f.mf}'`).replace(/^TOOLS='[^']+'$/m,`TOOLS='${f.tree}'`);
}

function literalOrder(f:ReturnType<typeof orderFixture>,bind=true) {
  const doc=fs.readFileSync(path.join(root,'handoff/desktop/finish-kit/SECTION-F.md'),'utf8');
  const source=doc.match(/^```bash\n(# FINISH \(background[^]*?)^```$/m)?.[1];
  if(!source)throw new Error('The literal FINISH launch block is absent.');
  const block=source.replace(/^cd \/c\/Users\/.*$/m,`cd ${shellQuote(shellPath(f.film))}`);
  return bind?literalPins(block,f):block;
}

function literalFollowup(f:ReturnType<typeof orderFixture>,mode='accept',outer?:{taskId:string,code:string,observedLog:string,observedOrder:string,log?:string},bind=true) {
  const doc=fs.readFileSync(path.join(root,'handoff/desktop/finish-kit/SECTION-F.md'),'utf8');
  const source=doc.match(/^```bash\n(# FINISH-only recovery[^]*?)^```$/m)?.[1];
  if(!source)throw new Error('The literal FINISH followup block is absent.');
  const log=outer?.log??path.join(f.logs,'example numbered log');
  const located=source.replace(/^cd \/c\/Users\/.*$/m,`cd ${shellQuote(shellPath(f.film))}`)
    .replace(/^ORDER=.*$/m,`ORDER='${f.sha}'`)
    .replace(/^MODE=recover$/m,`MODE=${mode}`).replace(/^LOG=''$/m,`LOG=${shellQuote(shellPath(log))}`);
  const block=bind?literalPins(located,f):located;
  if(!outer)return block;
  return block.replace(/^OUTER_TASK_ID=''$/m,`OUTER_TASK_ID=${shellQuote(outer.taskId)}`)
    .replace(/^OUTER_EXIT=''$/m,`OUTER_EXIT=${shellQuote(outer.code)}`)
    .replace(/^OUTER_LOG=''$/m,`OUTER_LOG=${shellQuote(shellPath(outer.observedLog))}`)
    .replace(/^OUTER_ORDER=''$/m,`OUTER_ORDER=${shellQuote(outer.observedOrder)}`);
}

function literalStandIns(f:ReturnType<typeof orderFixture>) {
  const bin=path.join(f.top,'stub-bin');fs.mkdirSync(bin);
  const sh=(name:string,lines:string[])=>fs.writeFileSync(path.join(bin,name),['#!/bin/bash',...lines,''].join('\n'),{mode:0o755});
  sh('powershell',['printf "%s\\n" "${PROBE_TEXT:-TOOL CLEAR}"','exit "${PROBE_EXIT:-0}"']);
  sh('node',[
    'case "$2" in',
    '  --check-launch-layout) test -d "$3"; printf "%s\\n" "FINISH LAUNCH LAYOUT: TEST DOUBLE"; exit 0 ;;',
    '  --native-selftest)',
    '    test -d "$CARCASS_WORK_WIN/start.lock" || exit 98',
    '    printf "%s\\n" "$$" > "$CARCASS_WORK_WIN/stub-native-child.pid"',
    '    if [ -n "$PROBE_HOLD" ]; then while :; do sleep 0.1; done; fi',
    '    printf "%s\\n" "disposable platform double" > "$3/native-selftest.json"',
    '    exit "${NATIVE_EXIT:-0}" ;;',
    '  --capture)',
    '    test "$8" = "--native-receipt" && test -f "$9" || exit 97',
    '    test -d "$CARCASS_WORK_WIN/start.lock" || exit 98',
    '    printf "%s\\n" "FINISH: test double worker ended"',
    '    exit "${WORKER_EXIT:-0}" ;;',
    '  --record-worker-exit) printf "%s\\n" "$5" > "$3/finish.log.worker-exit"; exit $? ;;',
    '  --check-local-acceptance|--inspect-task) printf "%s\\n" "MUTABLE NODE EXECUTED"; exit 91 ;;',
    'esac',
    `exec ${shellQuote(process.execPath)} "$@"`,
  ]);
  return {...process.env,PATH:bin+path.delimiter+process.env.PATH};
}

function isolatedFinish() {
  const d=temp(), tools=path.join(d,'tools'), ignored=path.join(d,'.gitignore');
  fs.cpSync(path.join(root,'tools'),tools,{recursive:true});
  for(const [dir,leaf] of [['config','showcase.json'],['cut','CUTLIST.json']]) {
    fs.mkdirSync(path.join(d,dir));fs.copyFileSync(path.join(root,dir,leaf),path.join(d,dir,leaf));
  }
  fs.symlinkSync(path.join(root,'node_modules'),path.join(d,'node_modules'),process.platform==='win32'?'junction':'dir');
  fs.writeFileSync(ignored,'/out/\n');
  expect(spawnSync('git',['init','-q',d]).status).toBe(0);
  return {d, cli:path.join(tools,'desktop-finish.mjs')};
}

function directoryLedger(dir:string):string[] {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const f=path.join(dir,e.name);
    if(e.isSymbolicLink())return [`${e.name} -> ${fs.readlinkSync(f)}`];
    if(e.isDirectory())return [`${e.name}/`,...directoryLedger(f).map(p=>`${e.name}/${p}`)];
    return [`${e.name}: ${fs.readFileSync(f).toString('hex')}`];
  }).sort();
}

const muxDims={width:128,height:72,first:0,last:23,framesTotal:24}, muxHd={width:64,height:36};
const muxBand={width:128,height:32,y:40};
const muxSamples={positions:[0,14,23]};
const muxTiming={master:[],hd:[]};
function solidYuv(w:number,h:number,luma:number) {
  const b=Buffer.alloc(rawSize(w,h),128); b.fill(luma,0,w*h); return b;
}
function setGlyph(b:Buffer,frame:number,shift=0,strength=214) {
  for(let y=10;y<18;y++)for(let x=28;x<40;x++){
    const shape=frame%4<2?x===28||y<12||y>15:x>36||y<13||y===17;
    if(shape)b[y*muxBand.width+x+shift]=strength+(frame%3);
  }
}
async function muxFixture(d:string,fault:string,height=muxDims.height) {
  const dims={...muxDims,height},hd={...muxHd,height:height/2},band={...muxBand,y:height-muxBand.height};
  const {width:w,height:h,framesTotal:n}=dims;
  const chunks=[{first:0,last:5,frames:6},{first:6,last:17,frames:12},{first:18,last:23,frames:6}];
  const source=Array.from({length:n},(_,i)=>{
    const b=solidYuv(w,h,47+i*3);
    for(let y=10;y<50;y++)for(let x=23+i;x<44+i;x++)b[y*w+x]=151+(i%3);
    return b;
  });
  const colours=Array.from({length:n},()=>solidYuv(w,muxBand.height,217));
  const alphas=Array.from({length:n},(_,i)=>{
    const b=Buffer.alloc(rawSize(w,muxBand.height));setGlyph(b,i);return b;
  });
  const lossless=async (name:string,frames:Buffer[],size:{width:number;height:number})=>{
    const f=path.join(d,name+'.mp4');
    await run('ffmpeg',[...STRICT,'-n',...rawin(size.width,size.height),'-map','0:v:0','-an','-threads:v','2',
      '-c:v','libx264','-preset','ultrafast','-qp','0','-pix_fmt','yuv420p','-video_track_timescale','60000',f],{input:Buffer.concat(frames)});
    return f;
  };
  const tune=async (name:string,late=false)=>{
    const f=path.join(d,name+'.m4a');
    await run('ffmpeg',[...STRICT,'-n','-f','lavfi','-i','sine=frequency=997:sample_rate=48000',
      '-af',`${late?'adelay=800S:all=1,':''}atrim=end_sample=${n*800}`,'-ac','2','-c:a','aac','-b:a','320k',
      '-movie_timescale','48000','-movflags','+faststart',f]);
    return f;
  };
  const clip={band,files:{
    colour:await lossless('colour',colours,muxBand),
    alpha:await lossless('alpha',alphas,muxBand),
    aac:await tune('approved audio'),
  }};
  const files=await Promise.all(chunks.map((c,i)=>lossless(`capture ${i}`,source.slice(c.first,c.last+1),dims)));
  const movies={master:path.join(d,'finished master.mp4'),hd:path.join(d,'finished HD.mp4')};
  const actualSource=[...source], actualFiles={...clip.files};
  switch(fault) {
  case 'missing caption': {
    const a=[...alphas];a[7]=Buffer.alloc(alphas[7].length);actualFiles.alpha=await lossless('missing alpha',a,muxBand);break;
  }
  case 'three-pixel caption shift': {
    const a=[...alphas];a[7]=Buffer.alloc(alphas[7].length);setGlyph(a[7],7,3);actualFiles.alpha=await lossless('shifted alpha',a,muxBand);break;
  }
  case 'wrong neighboring cue': {
    const a=[...alphas];a[7]=alphas[8];actualFiles.alpha=await lossless('wrong cue alpha',a,muxBand);break;
  }
  case 'one-frame caption fade change': {
    const a=[...alphas];a[7]=Buffer.from(alphas[7]);for(let i=0;i<128*32;i++)if(a[7][i])a[7][i]-=10;
    actualFiles.alpha=await lossless('small timing shift alpha',a,muxBand);break;
  }
  case 'black opening frame': actualSource[3]=solidYuv(w,h,16);break;
  case 'partly drawn chunk endpoint': {
    actualSource[5]=Buffer.from(source[5]);for(let y=12;y<30;y++)actualSource[5].fill(16,y*w+31,y*w+48);break;
  }
  case 'two swapped frames': [actualSource[9],actualSource[10]]=[actualSource[10],actualSource[9]];break;
  case 'duplicated replacement frame': actualSource[18]=actualSource[19];break;
  case 'AAC offset by one frame': actualFiles.aac=await tune('offset audio',true);break;
  }
  const audit=path.join(d,'preencode.yuv');
  await run('ffmpeg',finishArguments({cfg:config(),dimensions:dims,hd,band,clip:actualFiles,movies,samples:muxSamples.positions,audit}),
    {input:Buffer.concat(actualSource)});
  return {movies,clip,files,chunks,dims,hd,samples:muxSamples,cfg:config(),stage:d,timing:muxTiming};
}

describe('desktop finish custody and Windows paths',()=>{
  it('writes within a path ignored by the actual project checkout',()=>{
    expect(FINISH_ROOT).toBe('out/work/desktop/finish');
    const git=spawnSync('git',['-C',root,'check-ignore','-q','--',`${FINISH_ROOT}/release/${namesFor(1).master}`]);
    expect(git.status).toBe(0);
  });
  it('accepts spaced paths, refuses malformed takes and isolates rehearsal',()=>{
    expect(argumentsOf(['--capture','some path/capture 01','--assets','a path','--take','2']).capture).toContain('capture 01');
    expect(namesFor(1).master).toBe('The Carcass - Final Film 4K 60 fps - 3840x2160.mp4');
    expect(namesFor(2).master).toBe('The Carcass - Final Film take 2 4K 60 fps - 3840x2160.mp4');
    expect(namesFor(2).report).not.toBe(namesFor(1).report);
    expect(()=>argumentsOf(['--capture','c','--take','02'])).toThrow(/take/);
    expect(()=>argumentsOf(['--capture','c','--rehearsal','--upload'])).toThrow(/unknown option/i);
    expect(()=>argumentsOf(['--capture','c','--upload'])).toThrow(/unknown option/i);
    expect(()=>argumentsOf(['--capture','c','--accept-provisional-gate','123'])).toThrow(/exact 64-character/);
    expect(argumentsOf(['--capture','c','--accept-provisional-gate','F'.repeat(64)]).acceptedGate).toBe('f'.repeat(64));
  });
  it('refuses a substituted capture commit or input digest despite otherwise valid JSON',async()=>{
    const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
    const mf=read('handoff/desktop/finish.json'), cfg=config(), cut=read('cut/CUTLIST.json');
    const file=path.join(temp(),'finish.json');
    fs.writeFileSync(file,JSON.stringify({...mf,lockedCommit:'a'.repeat(40)}));
    await expect(manifestAt(root,cfg,cut,file,{authorizedSha256:auditedManifestSha})).rejects.toThrow(/authorized FINISH manifest SHA-256/);
    fs.writeFileSync(file,JSON.stringify({...mf,production:{...mf.production,assets:{...mf.production.assets,
      colour:{...mf.production.assets.colour,sha256:'b'.repeat(64),bytes:mf.production.assets.colour.bytes+1}}}}));
    await expect(manifestAt(root,cfg,cut,file,{authorizedSha256:auditedManifestSha})).rejects.toThrow(/authorized FINISH manifest SHA-256/);
  });
  it('refuses unfilled, malformed, missing, reordered or extra order slots',async()=>{
    const valid=orderBlock(), file=path.join(temp(),'filled block.txt');
    fs.writeFileSync(file,valid+'\n');
    expect(()=>parseFinishOrderBlock(valid+'\r\n')).toThrow(/LF-only/);
    await expect(main(['--check-order-block',file])).resolves.toMatch(/FINISH ORDER BLOCK: OK/);
    const lines=valid.split('\n');
    for(const bad of [
      valid.replace('$W/capture-vulkan-2','<ACCEPTED_CAPTURE_DIR>'),
      valid.replace('a'.repeat(64),'A'.repeat(64)),
      ...['capture-vulkan','capture-d3d11','capture-vulkan-02','capture-vulkan-3','../capture-vulkan-2','x/../capture-vulkan-2',
        'capture-vulkan-2/','CAPTURE-VULKAN-2'].map(dir=>orderBlock(dir)),
      valid.replace('$W/capture-vulkan-2','C:/work/capture-vulkan-2'),
      valid.replace('$W/capture-vulkan-2','"$W/capture-vulkan-2"'),
      [...lines.slice(0,3),'ACCEPTED_EXTRA: yes',lines[3]].join('\n'),
      [...lines,'ACCEPTED_EXTRA: yes'].join('\n'),
      [lines[0],lines[2],lines[1],lines[3]].join('\n'),
      [lines[0],lines[2],lines[3]].join('\n'),
      valid+'\nfoo',
      valid+' ',
      valid+'\n  \n',
    ]) expect(()=>parseFinishOrderBlock(bad)).toThrow(/exactly the filled/);
  });
  it('accepts the exact local CURE path but rejects traversal, aliases and old capture paths',()=>{
    const work=temp(), fixed=path.join(work,'capture-vulkan-2');
    expect(fixedCuredCapturePath(fixed,work)).toBe(fixed);
    for(const bad of [path.join(work,'capture-vulkan'),path.join(work,'capture-d3d11'),
      work+path.sep+'alt'+path.sep+'..'+path.sep+CURED_CAPTURE_DIR, fixed+path.sep, CURED_CAPTURE_DIR])
      expect(()=>fixedCuredCapturePath(bad,work)).toThrow(/fixed ordered capture-vulkan-2/);
  });
  it('authenticates the exact first-parent order and independently pinned tool tree, ignoring status only',async()=>{
    const d=temp(), git=(...args:string[])=>{
      const r=spawnSync('git',['-C',d,...args],{encoding:'utf8'});
      expect(r.status,r.stderr).toBe(0);
      return r.stdout;
    };
    git('init','-q','-b','main');
    git('config','remote.origin.url','https://github.com/BrandonChurch93/The-Carcass-Perplexity.git');
    git('config','user.name','Brandon Church');
    git('config','user.email','200545962+BrandonChurch93@users.noreply.github.com');
    fs.mkdirSync(path.join(d,'tools'));
    const tool=path.join(d,'tools','one.mjs');
    fs.writeFileSync(tool,'trusted\n');git('add','tools');git('commit','-qm','READY: synthetic baseline');
    git('commit','--allow-empty','-qm','CURE: synthetic bound predecessor');
    const binding=bindingFor(git('rev-parse','HEAD').trim());
    const checked=(sha:string)=>finishOrderDigest(d,sha,undefined,undefined,binding);
    const toolSha=sha256(git('ls-tree','-r','-z','HEAD','--','tools')), pins=`FINISH-MANIFEST-SHA256: ${auditedManifestSha}\nFINISH-TOOLS-SHA256: ${toolSha}`;
    const make=(subject:string, body:string)=>{
      git('commit','--allow-empty','-qm',subject,'-m',body);
      const head=git('rev-parse','HEAD').trim();
      git('update-ref','refs/remotes/origin/main',head);
      return head;
    };
    const good=make('FINISH: synthetic valid order',c4Lines(binding.lockedCommit)+'\n\n'+pins+'\n\n'+orderBlock());
    await expect(checked(good)).resolves.toMatchObject({commit:good,sha256:auditedManifestSha,toolsSha256:toolSha});
    await expect(finishOrderDigest(d,good,undefined,undefined,{...binding,identity:null})).rejects.toThrow(/not bound to an audited CURE/);
    await expect(finishOrderDigest(d,good,undefined,undefined,{...binding,lockedCommit:'0'.repeat(40)})).rejects.toThrow(/prior first-parent authority/);
    make('Status: fixture progress','This is not an order.');
    git('checkout','-q','--detach',good);
    await expect(checked(good)).resolves.toMatchObject({commit:good});
    fs.writeFileSync(tool,'modified checkout\n');
    await expect(checked(good)).rejects.toThrow(/not clean/);
    git('checkout','--','tools/one.mjs');
    git('checkout','-q','main');
    const dupe=make('FINISH: duplicate manifest pin',pins+'\nFINISH-MANIFEST-SHA256: '+auditedManifestSha+'\n\n'+orderBlock());
    await expect(checked(dupe)).rejects.toThrow(/exactly one FINISH-MANIFEST-SHA256/);
    const malformed=make('FINISH: malformed manifest pin',pins.replace(auditedManifestSha,'invalid')+'\n\n'+orderBlock());
    await expect(checked(malformed)).rejects.toThrow(/exactly one FINISH-MANIFEST-SHA256/);
    const selfPinned=make('FINISH: alternate manifest pin',pins.replace(auditedManifestSha,'a'.repeat(64))+'\n\n'+orderBlock());
    await expect(checked(selfPinned)).rejects.toThrow(/independently audited FINISH manifest SHA-256/);
    fs.writeFileSync(tool,'replacement tool\n');git('add','tools');
    const forged=make('FINISH: foreign tool tree',pins+'\n\n'+orderBlock());
    await expect(checked(forged)).rejects.toThrow(/exact independently audited tracked tools/);
    make('HALT: newer named order','Do not run.');
    git('checkout','-q','--detach',good);
    await expect(checked(good)).rejects.toThrow(/newest first-parent FINISH order/);
  },15000);
  it('matches the ordered PASS or accepted LOOK to actual numbered CURE bytes and exact unit pins',()=>{
    const d=temp(), backend='vulkan', directory=CURED_CAPTURE_DIR;
    const gateFile=(n:number,verdict:string,identity=syntheticBinding.identity,commit=syntheticBinding.lockedCommit)=>{
      const where=path.join(d,`gate-${backend}-${n}`); fs.mkdirSync(where);
      const bytes=JSON.stringify({schema:'the-carcass/desktop-gate/v1',backend,rehearsal:false,verdict,captureAllowed:true,
        identity:{...identity,commit},manifestSha256:syntheticBinding.captureManifestSha256});
      fs.writeFileSync(path.join(where,'report.json'),bytes);
      return sha256(bytes);
    };
    const lookup=gateFile(3,'LOOK'), pass=gateFile(4,'PASS');
    const gate={reportSha256:pass,gateVerdict:'PASS'}, receipt={backend,currentGate:gate}, complete={backend,gate};
    const explicit={directory,backend,gateReportSha256:lookup}, good={directory,backend,gateReportSha256:pass};
    const chunks=[{provisional:true,gateVerdict:'LOOK',gateReportSha256:lookup}];
    expect(acceptedOrderGate(good,receipt,complete,complete,[])).toBeNull();
    expect(()=>acceptedOrderGate({...good,directory:'capture-vulkan'},receipt,complete,complete,[])).toThrow(/directory and completed capture backend/);
    expect(()=>acceptedOrderGate(good,receipt,complete,complete,chunks)).toThrow(/exact gate report SHA-256/);
    expect(acceptedOrderGate(explicit,receipt,complete,complete,chunks)).toBe(lookup);
    expect(verifyAcceptedGateFiles(d,explicit,gate,lookup,syntheticBinding)).toEqual({[lookup]:'gate-vulkan-3',[pass]:'gate-vulkan-4'});
    expect(()=>verifyAcceptedGateFiles(d,explicit,{...gate,reportSha256:lookup},lookup,syntheticBinding))
      .toThrow(/cannot authorize both the final verdict and a provisional LOOK/);
    expect(verifyAcceptedGateFiles(d,explicit,{reportSha256:lookup,gateVerdict:'LOOK'},lookup,syntheticBinding))
      .toEqual({[lookup]:'gate-vulkan-3'});
    const wrongUnit=gateFile(5,'PASS',{...syntheticBinding.identity,units:{...syntheticBinding.identity.units,breath:'0'.repeat(16)}});
    const wrongCommit=gateFile(6,'PASS',syntheticBinding.identity,'b'.repeat(40));
    for(const reportSha256 of [wrongUnit,wrongCommit])
      expect(()=>verifyAcceptedGateFiles(d,good,{...gate,reportSha256},null,syntheticBinding)).toThrow(/unauthorized numbered gate report/);
    fs.appendFileSync(path.join(d,'gate-vulkan-3','report.json'),'\n');
    expect(()=>verifyAcceptedGateFiles(d,explicit,gate,lookup,syntheticBinding)).toThrow(/preserved numbered CURE gate reports/);
  });
  it('accepts only the bound LOOK with actual CURE report bytes, even if a later distinct PASS has matching bytes',()=>{
    const d=temp(), backend='vulkan', bytes=publicCureLook();
    expect(bytes.length).toBe(123350);
    expect(sha256(bytes)).toBe(CURE_LOOK_PIN);
    expect(JSON.parse(bytes.toString()).verdict).toBe('LOOK');
    const install=(n:number,bytes:Buffer|string)=>{
      fs.mkdirSync(path.join(d,`gate-vulkan-${n}`));
      fs.writeFileSync(path.join(d,`gate-vulkan-${n}`,'report.json'),bytes);
    };
    install(2,bytes);
    const passBytes=JSON.stringify({schema:'the-carcass/desktop-gate/v1',backend,rehearsal:false,
      verdict:'PASS',captureAllowed:true,identity:{...CURE_IDENTITY,commit:CURE_COMMIT},manifestSha256:CURE_CAPTURE_PIN});
    const later=sha256(passBytes);
    expect(later).not.toBe(CURE_LOOK_PIN);
    install(3,passBytes);
    const order={directory:'capture-vulkan-2',backend,gateReportSha256:CURE_LOOK_PIN};
    const pin={lockedCommit:CURE_COMMIT,captureManifestSha256:CURE_CAPTURE_PIN};
    const initialGate={commit:CURE_COMMIT,manifestSha256:CURE_CAPTURE_PIN,provisional:true,gateVerdict:'LOOK',reportSha256:CURE_LOOK_PIN};
    const chunks=[{index:0,provisional:true,gateVerdict:'LOOK',gateReportSha256:CURE_LOOK_PIN,
      gateCommit:CURE_COMMIT,gateManifestSha256:CURE_CAPTURE_PIN}];
    const receipts=(gateVerdict:string,reportSha256=CURE_LOOK_PIN)=>{
      const currentGate={...initialGate,gateVerdict,reportSha256,provisional:gateVerdict==='LOOK'};
      const complete={backend,gate:currentGate,containsProvisionalChunks:true};
      return {receipt:{backend,initialGate,currentGate},inv:complete,report:complete,chunks};
    };
    const pass=receipts('PASS'), look=receipts('LOOK'), mixed=receipts('PASS',later);
    const ordered=({receipt,inv,report,chunks}:ReturnType<typeof receipts>)=>acceptedOrderGate(order,receipt,inv,report,chunks);
    const conflict=/cannot authorize both the final verdict and a provisional LOOK/;
    expect(()=>ordered(pass)).toThrow(conflict);
    expect(()=>acceptedCaptureGate(pass,CURE_LOOK_PIN)).toThrow(conflict);
    expect(()=>assertPinnedCaptureGates(pass,pin)).toThrow(conflict);
    expect(()=>verifyAcceptedGateFiles(d,order,pass.receipt.currentGate,CURE_LOOK_PIN)).toThrow(conflict);
    expect(ordered(look)).toBe(CURE_LOOK_PIN);
    expect(acceptedCaptureGate(look,CURE_LOOK_PIN)).toEqual({v3:true,accepted:{gateReportSha256:CURE_LOOK_PIN,chunks:[0]}});
    expect(()=>assertPinnedCaptureGates(look,pin)).not.toThrow();
    expect(verifyAcceptedGateFiles(d,order,look.receipt.currentGate,CURE_LOOK_PIN)).toEqual({[CURE_LOOK_PIN]:'gate-vulkan-2'});
    expect(ordered(mixed)).toBe(CURE_LOOK_PIN);
    expect(acceptedCaptureGate(mixed,CURE_LOOK_PIN)).toEqual({v3:true,accepted:{gateReportSha256:CURE_LOOK_PIN,chunks:[0]}});
    expect(()=>assertPinnedCaptureGates(mixed,pin)).not.toThrow();
    expect(()=>verifyAcceptedGateFiles(d,order,mixed.receipt.currentGate,CURE_LOOK_PIN)).toThrow(/bound provisional Vulkan LOOK/);
  });
  function c4GateFixture(laterLook=CURE_LOOK_PIN,binding={...syntheticBinding,lockedCommit:CURE_COMMIT}) {
    const repo=temp(), folder='handoff/reports/windows-rtx5080/capture-vulkan-report-2';
    gitFixture(repo,'init','-q','-b','local-render-report');
    gitFixture(repo,'config','user.name','C4 fixture');
    gitFixture(repo,'config','user.email','c4@invalid');
    gitFixture(repo,'config','core.autocrlf','false');
    gitFixture(repo,'config','uploadpack.allowFilter','true');
    gitFixture(repo,'commit','--allow-empty','-qm','fixture pre-publication');
    const baseline=gitFixture(repo,'rev-parse','HEAD').trim();
    const dir=path.join(repo,folder);fs.mkdirSync(dir,{recursive:true});
    const captureKey='9'.repeat(64), pass='7'.repeat(64);
    const spec={rehearsal:false,format:'uhd',tier:'final',width:3840,height:2160,rate:60,first:0,last:11860,framesTotal:11861,filmFrames:11861};
    const cfg=config(), cut=JSON.parse(fs.readFileSync(path.join(root,'cut/CUTLIST.json'),'utf8'));
    const plan=chunkPlan({what:'film',...spec,shots:cut.shots,cfg});
    const shadow={...cfg,formats:{master:{id:spec.format,width:spec.width,height:spec.height}},
      export:{...cfg.export,master:{...cfg.export.master,crf:10}}};
    const encoding=chunkArgs({cfg:shadow,format:spec.format,rate:60,out:'<chunk.mp4>'});
    const shared={spec,captureKey,identity:{...CURE_IDENTITY,commit:binding.lockedCommit},backend:'vulkan',encoding};
    const gate=(verdict:string,sha:string)=>({gateVerdict:verdict,reportSha256:sha,provisional:verdict==='LOOK',
      commit:binding.lockedCommit,manifestSha256:CURE_CAPTURE_PIN});
    const lookGate=gate('LOOK',CURE_LOOK_PIN), passGate=gate('PASS',pass);
    const modes={look:{final:lookGate,looks:112},mixed:{final:passGate,looks:43},pass:{final:passGate,looks:0},
      distinctPass:{final:passGate,looks:112},
      distinctLook:{final:gate('LOOK',laterLook),looks:112},sharedPass:{final:gate('PASS',CURE_LOOK_PIN),looks:112}};
    const files=['capture-run.json','inventory.json','capture-report.json'];
    const write=(mode:keyof typeof modes,{badPiece=false,exit='0\n',fault=''}={})=>{
      gitFixture(repo,'update-ref','HEAD',baseline);
      const {final,looks}=modes[mode], containsProvisionalChunks=looks>0;
      let initialGate=fault==='invalid initial gate'?gate('FAIL',CURE_LOOK_PIN):looks?lookGate:passGate;
      if(fault==='singleton-array initial SHA')initialGate={...gate('PASS',CURE_LOOK_PIN),reportSha256:[CURE_LOOK_PIN]} as unknown as typeof initialGate;
      if(fault==='contradictory initial SHA')initialGate=gate('PASS',CURE_LOOK_PIN);
      if(fault==='unwitnessed initial SHA')initialGate=gate('PASS','0'.repeat(64));
      const approval={gateVerdict:final.gateVerdict,provisional:final.provisional};
      const chunks=plan.map(({index,first,last,frames,name})=>{
        const g=index<looks?lookGate:passGate;
        return {index,first,last,frames,file:`chunks/${name}.mp4`,bytes:123,sha256:'3'.repeat(64),ffprobeFrames:frames,
          seconds:1,sample:`samples/sample-${index}-f${first}.jpg`,frameSha256:Array(frames).fill('4'.repeat(64)),
          provisional:g.provisional,gateVerdict:g.gateVerdict,
          gateReportSha256:badPiece&&index===111?'5'.repeat(64):g.reportSha256,gateCommit:binding.lockedCommit,gateManifestSha256:CURE_CAPTURE_PIN};
      });
      const values=[{schema:'the-carcass/desktop-capture-run/v1',...shared,...approval,initialGate,currentGate:final,
        plan:plan.map(({index,first,last,shot,unit})=>({index,first,last,shot,unit}))},
        {schema:'the-carcass/desktop-inventory/v1',...shared,...approval,gate:final,chunks,containsProvisionalChunks},
        {schema:'the-carcass/desktop-capture/v1',...shared,...approval,gate:final,verdict:'COMPLETE',
          chunksTotal:fault==='incomplete'?111:112,framesTotal:11861,containsProvisionalChunks,bytes:123*chunks.length,chunks}];
      if(fault==='contradictory report verdict') values[2]={...values[2],gateVerdict:'PASS'};
      if(fault==='conflicting report chunk SHA') values[2]={...values[2],chunks:[{...chunks[0],sha256:'6'.repeat(64)},...chunks.slice(1)]};
      if(fault==='absent piece proof') {
        Reflect.deleteProperty(values[0],'plan');
        Reflect.deleteProperty(values[2],'chunks');
        for(const c of chunks) for(const key of ['file','sha256','frameSha256']) Reflect.deleteProperty(c,key);
      }
      if(fault==='wrong plan') values[0].plan![0].shot='wrong-locked-shot';
      if(fault==='singleton-array media SHA') Reflect.set(chunks[0],'sha256',[chunks[0].sha256]);
      if(fault==='singleton-array raw SHA') Reflect.set(chunks[0].frameSha256,'0',[chunks[0].frameSha256[0]]);
      if(fault==='singleton-array piece verdict') Reflect.set(chunks[0],'gateVerdict',['LOOK']);
      if(fault==='singleton-array capture format') Reflect.set(spec,'format',[spec.format]);
      if(fault==='singleton-array piece commit') Reflect.set(chunks[0],'gateCommit',[chunks[0].gateCommit]);
      if(fault==='singleton-array frame count') Reflect.set(chunks[0],'frames',[chunks[0].frames]);
      if(fault==='singleton-array browser SHA') Reflect.set(values[0],'chrome',{
        path:'C:\\fixture\\chrome.exe',sha256:['a'.repeat(64)],version:'147.0.7727.15',source:'pinned',
      });
      if(fault==='singleton-array cut sample SHA') Reflect.set(chunks[0],'cutSamples',[{
        sha256:['8'.repeat(64)],rawSha256:'9'.repeat(64),frame:0,chunk:0,bytes:123,shotId:'ribs-01',file:'sample-f00000.jpg',chunkFile:chunks[0].file,
      }]);
      for (const [i,f] of files.entries())fs.writeFileSync(path.join(dir,f),JSON.stringify(values[i])+'\n');
      if(fault==='missing receipt')fs.rmSync(path.join(dir,files[2]));
      fs.writeFileSync(path.join(dir,'capture.exit.txt'),exit);
      fs.writeFileSync(path.join(dir,'capture-log-tail.txt'),`CAPTURE: COMPLETE chunks=112 frames=11861 gate=${final.gateVerdict}\n`);
      gitFixture(repo,'add','.');gitFixture(repo,'commit','-qm',`fixture ${mode}`);
      const commit=gitFixture(repo,'rev-parse','HEAD').trim();
      return {directory:'capture-vulkan-2',backend:'vulkan',gateReportSha256:looks?CURE_LOOK_PIN:pass,
        c4:{commit,folder,gateClaim:looks?'LOOK':'PASS'}};
    };
    return {repo,folder,dir,files,captureKey,modes,write};
  }
  it('binds C4 by exact Git commit and numbered folder, and rejects other local bytes or piece gates',async()=>{
    const {repo,folder,dir,files,captureKey,modes,write}=c4GateFixture(), cap=temp();
    {
      const order=write('look'), c4=await readC4Receipts(repo,order);
      expect(c4).toMatchObject({captureKey,final:modes.look.final,provisionalLook:CURE_LOOK_PIN});
      for(const f of files)fs.copyFileSync(path.join(dir,f),path.join(cap,f));
      await expect(checkLocalC4Receipts(cap,c4)).resolves.toBeUndefined();
      expect(()=>assertAcceptedC4Bytes(c4,c4.proofs,'8'.repeat(64))).toThrow(/differ from the accepted public C4/);
      for(const f of files) {
        fs.appendFileSync(path.join(cap,f),' ');
        await expect(checkLocalC4Receipts(cap,c4)).rejects.toThrow(/differ from the accepted public C4/);
        fs.copyFileSync(path.join(dir,f),path.join(cap,f));
      }
      await expect(readC4Receipts(repo,{...order,c4:{...order.c4,folder:folder.replace(/-2$/,'-3')}})).rejects.toThrow(/lacks a required/);
    }
    for(const mode of ['mixed','distinctPass','pass'] as const)
      await expect(readC4Receipts(repo,write(mode))).rejects.toThrow(/bound order requires/);
    const wrongGate=write('mixed',{badPiece:true});
    await expect(readC4Receipts(repo,wrongGate)).rejects.toThrow(/not have the final PASS digest/);
    const failed=write('look',{exit:'76\n'});
    await expect(readC4Receipts(repo,failed)).rejects.toThrow(/capture exit 0/);
    await expect(readC4Receipts(repo,write('look',{fault:'missing receipt'}))).rejects.toThrow(/lacks a required/);
    await expect(readC4Receipts(repo,write('look',{fault:'incomplete'}))).rejects.toThrow(/not a complete production capture/);
  },20000);
  it('keeps generic full-receipt mixed and all-PASS positive coverage separate from the bound production policy',async()=>{
    const binding={...syntheticBinding,identity:CURE_IDENTITY,captureManifestSha256:CURE_CAPTURE_PIN};
    const {repo,write,modes,captureKey}=c4GateFixture(CURE_LOOK_PIN,binding);
    for(const mode of ['mixed','distinctPass','pass'] as const)
      await expect(readC4Receipts(repo,write(mode),undefined,binding)).resolves.toMatchObject({
        final:modes[mode].final,captureKey,provisionalLook:mode==='pass'?null:CURE_LOOK_PIN,
      });
  },20000);
  it('refuses a distinct final LOOK even when all 112 pieces and both numbered LOOK reports are otherwise valid',async()=>{
    const work=temp(), look=publicCureLook(), variant=Buffer.concat([look,Buffer.from('\n')]);
    const distinct=sha256(variant);
    expect(sha256(look)).toBe(CURE_LOOK_PIN);
    expect(distinct).not.toBe(CURE_LOOK_PIN);
    for(const [number,bytes] of [[2,look],[3,variant]] as const) {
      const dir=path.join(work,`gate-vulkan-${number}`);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir,'report.json'),bytes);
    }
    const {repo,dir,files,write}=c4GateFixture(distinct);
    const order=write('distinctLook');
    const [receipt,inv,report]=files.map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')));
    const {chunks}=inv;
    expect(chunks).toHaveLength(112);
    expect(chunks.every(c=>c.provisional&&c.gateReportSha256===CURE_LOOK_PIN)).toBe(true);
    expect([receipt.currentGate,inv.gate,report.gate].every(g=>g.gateVerdict==='LOOK'&&g.reportSha256===distinct)).toBe(true);
    const pin={lockedCommit:CURE_COMMIT,captureManifestSha256:CURE_CAPTURE_PIN};
    const conflict=/final LOOK must match the common provisional LOOK/;
    await expect(readC4Receipts(repo,order).then(c4=>verifyAcceptedGateFiles(work,order,c4.final,c4.provisionalLook)))
      .rejects.toThrow(conflict);
    expect(()=>acceptedOrderGate(order,receipt,inv,report,chunks)).toThrow(conflict);
    expect(()=>acceptedCaptureGate({receipt,inv,report,chunks},CURE_LOOK_PIN)).toThrow(conflict);
    expect(()=>assertPinnedCaptureGates({receipt,chunks},pin)).toThrow(conflict);
    expect(()=>verifyAcceptedGateFiles(work,order,receipt.currentGate,CURE_LOOK_PIN)).toThrow(conflict);
    await expect(readC4Receipts(repo,write('sharedPass'))).rejects.toThrow(/cannot authorize both the final verdict and a provisional LOOK/);
  },20000);
  it.each([
    ['invalid initial gate',/initial gate must be a consistent PASS or LOOK/],
    ['singleton-array initial SHA',/initial gate report SHA-256 must be a plain lowercase string/],
    ['contradictory initial SHA',/initial and final gate cannot assign different verdicts/],
    ['unwitnessed initial SHA',/bound order requires all 112 pieces/],
    ['singleton-array media SHA',/media and raw frame SHA-256s must be plain lowercase strings/],
    ['singleton-array raw SHA',/media and raw frame SHA-256s must be plain lowercase strings/],
    ['singleton-array piece verdict',/indexed gate does not contain a plain digest and verdict/],
    ['singleton-array capture format',/not a complete production capture/],
    ['singleton-array piece commit',/authorized under a different CURE commit/],
    ['singleton-array frame count',/wrong frame bounds/],
    ['singleton-array browser SHA',/capture browser digest/],
    ['singleton-array cut sample SHA',/malformed indexed cut sample evidence/],
    ['contradictory report verdict',/top-level gate verdict or provisional flag disagrees/],
    ['conflicting report chunk SHA',/capture report and inventory record different chunk bytes/],
    ['absent piece proof',/missing or invalid proof record/],
    ['wrong plan',/different locked chunk plan/],
  ])('refuses a C4 with %s before the full-message check can return OK',async(fault,error)=>{
    const {repo,write}=c4GateFixture();
    await expect(readC4Receipts(repo,write('look',{fault}))).rejects.toThrow(error);
  },20000);
  it.runIf(process.platform==='linux')('exercises the stock full-message CLI with an isolated fixed-ref test transport',()=>{
    const work=temp(), look=publicCureLook(), variant=Buffer.concat([look,Buffer.from('\n')]);
    const {repo,write}=c4GateFixture(sha256(variant));
    for(const [n,bytes] of [[2,look],[3,variant]] as const) {
      const d=path.join(work,`gate-vulkan-${n}`);fs.mkdirSync(d);fs.writeFileSync(path.join(d,'report.json'),bytes);
    }
    const locator=path.join(work,'test-remote'), shim=path.join(work,'git');
    const git=spawnSync('which',['git'],{encoding:'utf8'}).stdout.trim();
    expect(path.isAbsolute(git)).toBe(true);
    fs.writeFileSync(shim,[
      '#!/bin/bash','args=("$@")',`if [[ " $* " == *' remote.fixed-report.url '* ]]; then`,
      `  [[ "\${args[-1]}" == ${shellQuote(fixedOrigin)} ]] || exit 97`,
      `  args[-1]="$(<${shellQuote(locator)})"`,'fi',`exec ${shellQuote(git)} "\${args[@]}"`, '',
    ].join('\n'),{mode:0o755});
    fs.writeFileSync(locator,pathToFileURL(repo).href);
    const env={...process.env,PATH:`${work}${path.delimiter}${process.env.PATH}`};
    const message=(commit:string)=>`FINISH: disposable stock CLI regression\n\n${c4Lines(commit)}\n\n`+
      `FINISH-MANIFEST-SHA256: ${CURE_FINISH_PIN}\nFINISH-TOOLS-SHA256: ${CURE_TOOLS_PIN}\n\n${orderBlock(CURED_CAPTURE_DIR,CURE_LOOK_PIN)}\n`;
    const file=path.join(work,'full-message.txt');
    const runCase=(body:string,status:number,pattern:RegExp)=>{
      fs.writeFileSync(file,body);
      const p=spawnSync(process.execPath,['tools/desktop-finish.mjs','--check-order-message',file,work],
        {cwd:root,env,encoding:'utf8',timeout:15000});
      expect(p.status,p.stderr||p.error?.message).toBe(status);
      expect(p.stdout+p.stderr).toMatch(pattern);
      if(status)expect(p.stdout).not.toMatch(/FINISH ORDER MESSAGE: OK/);
    };
    const valid=write('look').c4.commit;
    runCase(message(valid),0,/FINISH ORDER MESSAGE: OK final=LOOK/);
    runCase(message(valid).replace('\n\n','\nfolded subject\n\n'),1,/single FINISH subject/);
    runCase(message(valid).replaceAll('\n','\r\n'),1,/LF-only/);
    runCase(message(write('distinctLook').c4.commit),1,/final LOOK must match/);
    for(const mode of ['mixed','distinctPass'] as const)
      runCase(message(write(mode).c4.commit),1,/bound order requires all 112 pieces/);
    const passOrder=write('pass');
    runCase(message(passOrder.c4.commit).replace('   and accepts the pinned Vulkan LOOK for $W/capture-vulkan-2.',
      `   and accepts final Vulkan PASS ${passOrder.gateReportSha256} for $W/capture-vulkan-2.`)
      .replace(CURE_LOOK_PIN,passOrder.gateReportSha256),1,/bound order requires the exact pinned Vulkan LOOK/);
    for(const [fault,pattern] of [
      ['invalid initial gate',/initial gate must be a consistent PASS or LOOK/],
      ['singleton-array initial SHA',/initial gate report SHA-256 must be a plain lowercase string/],
      ['unwitnessed initial SHA',/bound order requires all 112 pieces/],
      ['singleton-array media SHA',/media and raw frame SHA-256s must be plain lowercase strings/],
      ['contradictory report verdict',/top-level gate verdict or provisional flag disagrees/],
      ['conflicting report chunk SHA',/capture report and inventory record different chunk bytes/],
      ['absent piece proof',/missing or invalid proof record/],
      ['wrong plan',/different locked chunk plan/],
    ] as const)runCase(message(write('look',{fault}).c4.commit),1,pattern);
    gitFixture(repo,'update-ref','refs/heads/local-render-report',valid);
    gitFixture(repo,'commit','--allow-empty','-qm','fixture inherited-pack child');
    const child=gitFixture(repo,'rev-parse','HEAD').trim();
    runCase(message(child),1,/did not introduce the named report pack; HOLD/);
    gitFixture(repo,'update-ref','refs/heads/local-render-report',valid);
    runCase(message(child),1,/not on the independently fetched public local-render-report ref; HOLD/);
    fs.writeFileSync(locator,pathToFileURL(path.join(work,'not-a-remote')).href);
    runCase(message(valid),1,/fresh independent public C4 fetch failed; HOLD/);
  },60000);
  it.runIf(process.platform==='linux')('terminates a real Git HTTP helper and closes its silent socket at the deadline',async()=>{
    const sockets=new Set<net.Socket>();
    const server=net.createServer(socket=>{
      sockets.add(socket);socket.on('error',()=>{});socket.on('close',()=>sockets.delete(socket));
      socket.resume();
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const start=performance.now(), {port}=server.address() as net.AddressInfo;
    let ended=false;
    const result=run('git',['-c','credential.helper=','ls-remote',`http://127.0.0.1:${port}/no-response.git`],
      {ms:350,processTree:true,env:{PATH:process.env.PATH,GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:os.devNull}})
      .then(()=>null,e=>e).finally(()=>{ended=true;});
    let sawConnection=false;
    try {
      while(!ended&&performance.now()-start<1500) {
        sawConnection||=sockets.size>0;
        await pause(15);
      }
      expect(sawConnection).toBe(true);
      expect(ended).toBe(true);
      expect(await result).toMatchObject({name:'TimeoutError'});
      for(let i=0;sockets.size&&i<20;i++)await pause(10);
      expect(sockets.size).toBe(0);
    } finally {
      for(const s of sockets)s.destroy();server.close();await result;
    }
  },5000);
  it('checks actual shipped FINISH bytes, production defaults and both unmodified Bash pin pairs',async()=>{
    const manifest=path.join(root,'handoff/desktop/finish.json'), cfg=config();
    const cut=JSON.parse(fs.readFileSync(path.join(root,'cut/CUTLIST.json'),'utf8'));
    expect(sha256(fs.readFileSync(manifest))).toBe(CURE_FINISH_PIN);
    expect(sha256(fs.readFileSync(path.join(root,'handoff/desktop/manifest.json')))).toBe(CURE_CAPTURE_PIN);
    await expect(manifestAt(root,cfg,cut,manifest,{authorizedSha256:CURE_FINISH_PIN})).resolves.toMatchObject({
      absoluteFloor:37.489,sha256:CURE_FINISH_PIN,mf:{lockedCommit:CURE_COMMIT,captureManifestSha256:CURE_CAPTURE_PIN,identity:CURE_IDENTITY},
    });
    const list=gitFixture(root,'ls-tree','-r','-z','HEAD','--',...gitFixturePaths);
    expect(sha256(list)).toBe(CURE_TOOLS_PIN);
    const section=fs.readFileSync(path.join(root,'handoff/desktop/finish-kit/SECTION-F.md'),'utf8');
    const blocks=Array.from(section.matchAll(/^```bash\n([^]*?)^```$/gm),m=>m[1]);
    expect(blocks).toHaveLength(2);
    for(const block of blocks) {
      expect(block.match(/^MF=.*$/gm)).toEqual([`MF='${CURE_FINISH_PIN}'`]);
      expect(block.match(/^TOOLS=.*$/gm)).toEqual([`TOOLS='${CURE_TOOLS_PIN}'`]);
      const syntax=spawnSync(bashPath(),['-n'],{input:block,encoding:'utf8'});
      expect(syntax.status,syntax.stderr).toBe(0);
    }
    expect(section.match(/^FINISH-MANIFEST-SHA256: .*$/gm)).toEqual([`FINISH-MANIFEST-SHA256: ${CURE_FINISH_PIN}`]);
    expect(section.match(/^FINISH-TOOLS-SHA256: .*$/gm)).toEqual([`FINISH-TOOLS-SHA256: ${CURE_TOOLS_PIN}`]);
    const pins=`FINISH-MANIFEST-SHA256: ${CURE_FINISH_PIN}\nFINISH-TOOLS-SHA256: ${CURE_TOOLS_PIN}`;
    const c4='9'.repeat(40), message=(gate:string,pass?:string)=>`FINISH: Test the checked-in defaults\n\n${c4Lines(c4,2,pass)}\n\n${pins}\n\n${orderBlock('capture-vulkan-2',gate)}`;
    expect(parseFinishOrderMessage(message(CURE_LOOK_PIN),list)).toMatchObject({sha256:CURE_FINISH_PIN,toolsSha256:CURE_TOOLS_PIN,
      gateReportSha256:CURE_LOOK_PIN,c4:{commit:c4,folder:'handoff/reports/windows-rtx5080/capture-vulkan-report-2',gateClaim:'LOOK'}});
    const pass='7'.repeat(64);
    expect(()=>parseFinishOrderMessage(message(pass,pass),list)).toThrow(/bound order requires the exact pinned Vulkan LOOK/);
    expect(()=>parseFinishOrderMessage(message(pass,'8'.repeat(64)),list)).toThrow(/must agree with the ordered gate digest/);
    expect(()=>parseFinishOrderMessage(message(CURE_LOOK_PIN).replace(c4,'<C4-SHA>'),list)).toThrow(/exact accepted C4 commit/);
    expect(()=>parseFinishOrderMessage(message(CURE_LOOK_PIN).replace('capture-vulkan-report-2','capture-vulkan-report-02'),list))
      .toThrow(/exact accepted C4 commit/);
  });
  it('refuses an ancestor capture before the first mkdir or write',()=>{
    const {d,cli}=isolatedFinish(), cap=path.join(d,'out','work','desktop');
    fs.mkdirSync(cap,{recursive:true});
    fs.writeFileSync(path.join(cap,'untouched'),'capture ledger');
    const before=directoryLedger(cap);
    const r=spawnSync(process.execPath,[cli,'--rehearsal','--capture',cap],{encoding:'utf8'});
    expect(r.status).toBe(1);
    expect(directoryLedger(cap)).toEqual(before);
    expect(r.stdout,r.stderr).toMatch(/separate from the managed finish tree/);
  });
  it('refuses a supplied capture alias before touching its physical target',()=>{
    const {d,cli}=isolatedFinish(), cap=path.join(d,'out','work','desktop'), alias=path.join(d,'Capture alias');
    fs.mkdirSync(cap,{recursive:true});
    fs.writeFileSync(path.join(cap,'untouched'),'capture ledger');
    fs.symlinkSync(cap,alias,process.platform==='win32'?'junction':'dir');
    const before=directoryLedger(cap);
    const r=spawnSync(process.execPath,[cli,'--rehearsal','--capture',alias],{encoding:'utf8'});
    expect(r.status,r.stderr).toBe(1);
    expect(directoryLedger(cap)).toEqual(before);
    expect(r.stdout,r.stderr).toMatch(/symlink or junction/);
  });
  it('refuses a managed output junction into capture before creating the release or a lock',()=>{
    const {d,cli}=isolatedFinish(), desktop=path.join(d,'out','work','desktop'), cap=path.join(d,'capture');
    fs.mkdirSync(desktop,{recursive:true});
    fs.mkdirSync(cap);
    fs.writeFileSync(path.join(cap,'untouched'),'capture ledger');
    fs.symlinkSync(cap,path.join(desktop,'finish'),process.platform==='win32'?'junction':'dir');
    const before=directoryLedger(desktop), capBefore=directoryLedger(cap);
    const r=spawnSync(process.execPath,[cli,'--rehearsal','--capture',cap],{encoding:'utf8'});
    expect(r.status).toBe(1);
    expect(directoryLedger(desktop)).toEqual(before);
    expect(directoryLedger(cap)).toEqual(capBefore);
    expect(r.stdout,r.stderr).toMatch(/symlink or junction/);
  });
  it('never overwrites another finished film and completes an interrupted checked promotion',async()=>{
    const d=temp(), fs1=path.join(d,'movie.partial'), final=path.join(d,'different movie.mp4');
    fs.writeFileSync(fs1,'verified');fs.writeFileSync(final,'different');
    const record=await hashRecord(fs1);
    await expect(publishRecord(fs1,final,record)).rejects.toThrow(/different bytes/);
    expect(fs.readFileSync(final,'utf8')).toBe('different');
    fs.unlinkSync(final);
    await publishRecord(fs1,final,record);
    expect(fs.existsSync(fs1)).toBe(false);
    await publishRecord(fs1,final,record);
    expect(fs.readFileSync(final,'utf8')).toBe('verified');
  });
  it('refuses a staging inode swap between validated bytes and actual promotion without hiding the swapped entry',async()=>{
    const d=temp(), source=path.join(d,'stage film'), kept=path.join(d,'original stage bytes'), final=path.join(d,'release film');
    fs.writeFileSync(source,'verified');
    const record=await hashRecord(source), real=fs.promises.link.bind(fs.promises);
    vi.spyOn(fs.promises,'link').mockImplementationOnce(async (from,to)=>{
      fs.renameSync(source,kept);fs.writeFileSync(source,'different');
      await real(from,to);
    });
    await expect(publishRecord(source,final,record)).rejects.toThrow(/identity\/byte recheck/);
    expect(fs.readFileSync(source,'utf8')).toBe('different');
    expect(await hashRecord(kept)).toEqual(record);
    expect(fs.readFileSync(final,'utf8')).toBe('different');
  });
  it('will not write PASS after injected ENOSPC, retains stage and resumes only matching bytes',async()=>{
    const d=temp(), cap=path.join(d,'capture'), release=path.join(d,'release'), stage=path.join(d,'.partial-t1-abc-def');
    fs.mkdirSync(cap);fs.mkdirSync(release);
    fs.writeFileSync(path.join(cap,'capture-report.json'),'accepted');
    const original=directoryLedger(cap), owner=exclusiveStage(stage);
    expect(()=>exclusiveStage(stage)).toThrow(/EEXIST/);
    const entries=[['Master.mp4','Master.partial'],['Smaller.mp4','Smaller.partial'],['proof.json','Report.partial']];
    const out=await Promise.all(entries.map(async ([relative,staged])=>{
      const file=path.join(stage,staged);
      fs.writeFileSync(file,relative);
      return {relative,staged,...await hashRecord(file)};
    }));
    const j={stage:path.basename(stage),stageIdentity:owner.identity,names:{report:'proof.json'},publish:out};
    const real=fs.promises.link.bind(fs.promises);
    vi.spyOn(fs.promises,'link').mockImplementation(async (from,to)=>{
      if(String(to).endsWith('Smaller.mp4'))throw Object.assign(new Error('simulated disk is full'),{code:'ENOSPC'});
      return real(from,to);
    });
    await expect(publishJournal(j,d,release)).rejects.toMatchObject({code:'ENOSPC'});
    expect(fs.existsSync(path.join(release,'proof.json'))).toBe(false);
    expect(fs.existsSync(path.join(stage,'Smaller.partial'))).toBe(true);
    expect(directoryLedger(cap)).toEqual(original);
    vi.restoreAllMocks();
    await publishJournal(j,d,release);
    expect(fs.readdirSync(release).sort()).toEqual(['Master.mp4','Smaller.mp4','proof.json'].sort());
    expect(directoryLedger(cap)).toEqual(original);
  });
  it('rehashes all already published artifacts immediately before the final PASS receipt',async()=>{
    const d=temp(), release=path.join(d,'release'), stage=path.join(d,'.partial-t1-abc-def');
    fs.mkdirSync(release);const owner=exclusiveStage(stage);
    const rows=await Promise.all(['One.mp4','Two.mp4','proof.json'].map(async (relative,i)=>{
      const staged=`stage-${i}`, file=path.join(stage,staged);fs.writeFileSync(file,relative);
      return {relative,staged,...await hashRecord(file)};
    }));
    const real=fs.promises.link.bind(fs.promises);
    vi.spyOn(fs.promises,'link').mockImplementation(async (from,to)=>{
      if(String(to).endsWith('Two.mp4'))fs.writeFileSync(path.join(release,'One.mp4'),'replacement');
      return real(from,to);
    });
    await expect(publishJournal({stage:path.basename(stage),stageIdentity:owner.identity,names:{report:'proof.json'},publish:rows},d,release))
      .rejects.toThrow(/Release bytes changed before the final PASS/);
    expect(fs.existsSync(path.join(release,'proof.json'))).toBe(false);
  });
  it('rejects managed descendant overlap, path aliases and replaced private stage identity on a spaced Unicode path',()=>{
    const d=temp(), unicode=path.join(d,'Étude film'), capture=path.join(unicode,'capturé'), managed=path.join(unicode,'finish');
    fs.mkdirSync(capture,{recursive:true});
    expect(validateFinishPaths(capture,managed)).toMatchObject({capture:fs.realpathSync.native(capture)});
    expect(()=>validateFinishPaths(capture,path.join(capture,'pending','finish'))).toThrow(/separate/);
    fs.mkdirSync(managed);
    const child=path.join(managed,'release');fs.mkdirSync(child);
    const alias=path.join(child,'prior');
    fs.symlinkSync(capture,alias,process.platform==='win32'?'junction':'dir');
    expect(()=>validateFinishPaths(capture,managed)).toThrow(/symlink or junction/);
    expect(fs.readlinkSync(alias)).toBeTruthy();
    const ownPath=path.join(managed,'.partial-owned'), owner=exclusiveStage(ownPath);
    fs.renameSync(ownPath,ownPath+'-old');fs.mkdirSync(ownPath);
    expect(owner.assert).toThrow(/changed identity/);
    if(process.platform==='win32') {
      expect(()=>validateFinishPaths('\\\\server\\share\\capture',managed)).toThrow(/same ordinary local drive/);
      expect(()=>validateFinishPaths(capture+'.',managed)).toThrow(/trailing dots/);
      expect(()=>validateFinishPaths(capture+':stream',managed)).toThrow(/alternate streams/);
      expect(()=>validateFinishPaths(path.join(capture,'long-segment'.repeat(25)),managed)).toThrow(/Extended-length/);
    }
  });
  it('preflights absolute Node and matched FFmpeg binaries and refuses changed runtime identity',async()=>{
    await expect(inspectMediaTools('.')).rejects.toThrow(/absolute tool PATH/);
    const tools=await inspectMediaTools();
    expect(path.isAbsolute(tools.ffmpeg.file)).toBe(true);
    expect(path.isAbsolute(tools.ffprobe.file)).toBe(true);
    expect(tools.node.version).toBe(process.version);
    expect(tools.ffmpeg.sha256).toMatch(/^[a-f0-9]{64}$/);
    const old={ffmpeg:tools.ffmpeg.firstLine,ffprobe:tools.ffprobe.firstLine};
    expect(exactCaptureToolVersions(tools,old,old)).toMatchObject({versionLines:old,captureTimeExecutableBytes:'UNKNOWN'});
    expect(()=>exactCaptureToolVersions(tools,{...old,ffmpeg:'ffmpeg version replacement'},old)).toThrow(/exact first version lines/);
    await expect(recheckMediaTools({...tools,ffmpeg:{...tools.ffmpeg,sha256:'f'.repeat(64)}})).rejects.toThrow(/executable changed/);
  },15000);
  it('does not let inherited FFREPORT write an unrelated filesystem receipt',async()=>{
    const dir=temp(), name='not-owned-by-finish.log';
    const original=process.cwd();
    const cap=path.join(dir,name);
    // ffmpeg's env syntax escapes its protocol colon on a Windows path.
    const escaped=cap.replace(/\\/g,'/').replace(/:/g,'\\:');
    await run('ffmpeg',['-hide_banner','-f','lavfi','-i','color=size=16x16','-frames:v','1','-f','null','-'],
      {env:{...process.env,FFREPORT:`file=${escaped}:level=32`}});
    expect(fs.existsSync(cap)).toBe(false);
    expect(process.cwd()).toBe(original);
  },15000);
  it('never replaces another process’s finish lock',async()=>{
    const d=temp(),lock=path.join(d,'finish.lock'),unlock=await claimFinish(d);
    await expect(claimFinish(d)).rejects.toThrow(/Finish folder is already in use/);
    expect(fs.existsSync(lock)).toBe(false);
    await unlock();
    expect(fs.existsSync(lock)).toBe(false);
  });
  for (const kind of ['symlink','hard link'] as const) {
    it(`refuses a stale managed finish.lock ${kind} and preserves the capture report and alias`,async()=>{
      const {d,cli}=isolatedFinish(), managed=path.join(d,'out','work','desktop','finish'), cap=path.join(d,'capture');
      fs.mkdirSync(managed,{recursive:true});
      fs.mkdirSync(cap);
      const report=path.join(cap,'capture-report.json'), lock=path.join(managed,'finish.lock');
      const contents=Buffer.from('untouched capture-report\n');
      fs.writeFileSync(report,contents);
      if(kind==='symlink')fs.symlinkSync(report,lock,'file');
      else fs.linkSync(report,lock);
      let accepted=false;
      try { const release=await claimFinish(managed); accepted=true; await release(); }
      catch(e) { expect(String(e)).toContain(lock); }
      expect(fs.readFileSync(report)).toEqual(contents);
      expect(accepted).toBe(false);
      expect(fs.lstatSync(lock).isSymbolicLink()).toBe(kind==='symlink');
      const before=directoryLedger(managed), result=spawnSync(process.execPath,[cli,'--rehearsal','--capture',cap],{encoding:'utf8'});
      expect(result.status).toBe(1);
      expect(result.stdout,result.stderr).toMatch(/Unsafe finish\.lock/);
      expect(directoryLedger(managed)).toEqual(before);
      expect(fs.readFileSync(report)).toEqual(contents);
    });
  }
  it('recovers the shared finish lock after the writer is killed',async()=>{
    const d=temp(),lock=path.join(d,'finish.lock');
    const helper=new URL('../tools/lib/desktop-lock.mjs',import.meta.url).href;
    const child=spawn(process.execPath,['--input-type=module','-e',
      `import { claimDesktopFolder } from ${JSON.stringify(helper)}; await claimDesktopFolder(process.argv[1], 'finish'); console.log('ready');`,d],
      {shell:false,stdio:['ignore','pipe','pipe']});
    const closed=once(child,'close');
    try {
      const first=await Promise.race([once(child.stdout,'data'),closed.then(()=>{throw Error('Lock writer closed before ready');})]);
      expect(String(first[0])).toContain('ready');
      await expect(claimFinish(d)).rejects.toThrow(/already in use/);
    } finally { child.kill('SIGKILL'); await closed; }
    expect(fs.existsSync(lock)).toBe(true);
    const release=await claimFinish(d);
    await release();
    expect(fs.existsSync(lock)).toBe(true);
  });
  it('holds the actual v3 capture lock without modifying a stale receipt or adding files',async()=>{
    const d=temp(),lock=path.join(d,'capture.lock');
    fs.writeFileSync(lock,'stale informational receipt');
    const release=await claimCaptureRead(d);
    try {
      await expect(claimDesktopFolder(d,'capture')).rejects.toThrow(/Capture folder is already in use/);
      expect(fs.readdirSync(d)).toEqual(['capture.lock']);
      expect(fs.readFileSync(lock,'utf8')).toBe('stale informational receipt');
    } finally { await release(); }
    expect(fs.readdirSync(d)).toEqual(['capture.lock']);
    const writer=await claimDesktopFolder(d,'capture');
    try { await expect(claimCaptureRead(d)).rejects.toThrow(/Capture folder is already in use/); }
    finally { await writer(); }
  });
  it('binds an accepted LOOK to its exact per-chunk digest, even after a later PASS',()=>{
    const accepted='a'.repeat(64), later='b'.repeat(64), another='c'.repeat(64);
    const gate={gateVerdict:'PASS',provisional:false,reportSha256:later};
    const chunk={index:2,gateVerdict:'LOOK',provisional:true,gateReportSha256:accepted};
    const data={receipt:{currentGate:gate},inv:{gate,containsProvisionalChunks:true},report:{gate,containsProvisionalChunks:true},
      chunks:[chunk,{index:3,gateVerdict:'PASS',provisional:false,gateReportSha256:later}]};
    expect(()=>acceptedCaptureGate(data,null)).toThrow(/Builder's exact accepted gate report SHA-256/);
    expect(()=>acceptedCaptureGate(data,later)).toThrow(/Provisional LOOK chunks/);
    expect(acceptedCaptureGate(data,accepted)).toEqual({v3:true,accepted:{gateReportSha256:accepted,chunks:[2]}});
    expect(()=>acceptedCaptureGate({...data,chunks:[...data.chunks,{...chunk,index:4,gateReportSha256:another}]},accepted)).toThrow(/Provisional LOOK chunks/);
    expect(()=>acceptedCaptureGate({...data,inv:{...data.inv,containsProvisionalChunks:false}},accepted)).toThrow(/disagree/);
  });
  it('pins the initial, current and per-chunk gates to the exact CURE commit and full manifest',()=>{
    const {lockedCommit,captureManifestSha256}=syntheticBinding, reportSha256='b'.repeat(64), other='c'.repeat(64);
    const pin={lockedCommit,captureManifestSha256};
    const gate={commit:lockedCommit,manifestSha256:captureManifestSha256,reportSha256};
    const row={gateCommit:lockedCommit,gateManifestSha256:captureManifestSha256,gateReportSha256:reportSha256};
    const receipt={initialGate:gate,currentGate:gate};
    const check=(r:object,c:object[],p:object|null=pin)=>assertPinnedCaptureGates({receipt:r,chunks:c},p,syntheticBinding);
    expect(()=>check(receipt,[row])).not.toThrow();
    expect(()=>check(receipt,[row],null)).toThrow(/frozen CURE capture pin/);
    expect(()=>check({...receipt,initialGate:{...gate,manifestSha256:other}},[row])).toThrow(/Initial or current gate/);
    expect(()=>check({...receipt,currentGate:{...gate,commit:'d'.repeat(40)}},[row])).toThrow(/Initial or current gate/);
    expect(()=>check(receipt,[{...row,gateManifestSha256:other}])).toThrow(/different CURE commit or capture manifest/);
    expect(()=>check(receipt,[{...row,gateCommit:'d'.repeat(40)}])).toThrow(/different CURE commit or capture manifest/);
  });
  it('accepts a bound manifest and refuses stale evidence, a different capture manifest or wrong unit pins',async()=>{
    const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
    const relative='handoff/desktop/finish.json', prior=read(relative), cfg=config(), cut=read('cut/CUTLIST.json');
    const {lockedCommit,captureManifestSha256,identity}=syntheticBinding;
    const cureEvidence={lockedCommit,captureManifestSha256,identity,method:'exact-equivalence',receiptSha256:'c'.repeat(64)};
    const mf={...prior,lockedCommit,cloudProof:{...prior.cloudProof,cureEvidence},calibration:{...prior.calibration,cureEvidence}};
    const d=temp(), file=path.join(d,'finish.json');
    const parsed=async(data:object,binding=syntheticBinding)=>{
      fs.writeFileSync(file,JSON.stringify(data));
      const {sha256}=await hashRecord(file);
      return manifestAt(root,cfg,cut,file,{authorizedSha256:sha256,binding});
    };
    await expect(parsed(mf)).resolves.toMatchObject({absoluteFloor:mf.calibration.floorDb,mf:{captureManifestSha256}});
    await expect(parsed(mf,{...syntheticBinding,identity:{...identity,units:{...identity.units,breath:'0'.repeat(16)}}}))
      .rejects.toThrow(/picture identity mismatch/);
    const check=async (data:object,pattern:RegExp)=>{await expect(parsed(data)).rejects.toThrow(pattern);};
    await check({...mf,captureManifestSha256:'0'.repeat(64)},/frozen capture manifest/);
    await check({...mf,identity:{...mf.identity,engine:'4c711b8d6f06f3f4'}},/picture identity mismatch/);
    await check({...mf,identity:{...mf.identity,units:{...mf.identity.units,ribs:'0'.repeat(16)}}},/picture identity mismatch/);
    await check({...mf,cloudProof:{...mf.cloudProof,engine:'4c711b8d6f06f3f4'}},/cloud strip proof/);
    await check({...mf,calibration:{...mf.calibration,engine:'4c711b8d6f06f3f4'}},/calibration is not bound/);
    await check({...mf,lockedCommit:'0'.repeat(40)},/frozen capture manifest/);
    await check({...mf,cloudProof:{...mf.cloudProof,cureEvidence:null}},/cloud strip proof/);
    await check({...mf,cloudProof:{...mf.cloudProof,cureEvidence:{...cureEvidence,lockedCommit:'0'.repeat(40)}}},/cloud strip proof/);
    await check({...mf,calibration:{...mf.calibration,cureEvidence:{...cureEvidence,method:'relabelled'}}},/calibration is not bound/);
    await check({...mf,production:{...mf.production,assets:{...mf.production.assets,aac:{...mf.production.assets.aac,sha256:'b'.repeat(64)}}}},/exact frozen private release records/);
  });
  it('locks rehearsal to the real CURE engine, commit and capture manifest',async()=>{
    const d=temp(), file=path.join(d,'finish.json'), cfg=config();
    const cut=JSON.parse(fs.readFileSync(path.join(root,'cut/CUTLIST.json'),'utf8'));
    const parse=(data:object|Buffer,checkout=root)=>{
      fs.writeFileSync(file,Buffer.isBuffer(data)?data:JSON.stringify(data));
      return manifestAt(checkout,cfg,cut,file,{rehearsal:true});
    };
    await expect(parse(historicalManifestBytes)).resolves.toMatchObject({absoluteFloor:null,sha256:CURE_FINISH_PIN,
      mf:{lockedCommit:CURE_COMMIT,captureManifestSha256:CURE_CAPTURE_PIN,identity:CURE_IDENTITY}});
    await expect(parse({...fixtureManifest,lockedCommit:'0'.repeat(40)}))
      .rejects.toThrow(/frozen capture manifest/);
    await expect(parse({...fixtureManifest,captureManifestSha256:'232581864468c59f99d25cc80ed26c78cf6a25d576d83c7f56dc09934e401dc3'}))
      .rejects.toThrow(/frozen capture manifest/);
    await expect(parse({...fixtureManifest,identity:{...fixtureManifest.identity,engine:'4c711b8d6f06f3f4'}}))
      .rejects.toThrow(/picture identity mismatch/);
    await expect(parse(Buffer.concat([historicalManifestBytes,Buffer.from('\n')])))
      .rejects.toThrow(/rehearsal FINISH manifest bytes/);
    const changed=path.join(d,'handoff','desktop');fs.mkdirSync(changed,{recursive:true});
    fs.writeFileSync(path.join(changed,'manifest.json'),'changed stock manifest bytes\n');
    await expect(parse(historicalManifestBytes,d)).rejects.toThrow(/frozen capture manifest/);
    vi.spyOn(liveHash,'state').mockReturnValue({...CURE_IDENTITY,units:{...CURE_IDENTITY.units,eye:'29bc6d19859873e9'}});
    await expect(parse(historicalManifestBytes)).rejects.toThrow(/picture identity mismatch/);
  });
  it('refuses an invented lab source, invented gate or altered gate bytes on the stock rehearsal CLI before media access',async()=>{
    const d=temp(), cap=path.join(d,'rehearsal'), assets=path.join(d,'assets');fs.mkdirSync(cap);fs.mkdirSync(assets);
    const cfg=config(), cut=JSON.parse(fs.readFileSync(path.join(root,'cut/CUTLIST.json'),'utf8'));
    const spec={rehearsal:true,format:'preview',tier:'draft',width:960,height:540,rate:60,first:88,last:112,framesTotal:25,filmFrames:11861};
    const plan=chunkPlan({what:'film',...spec,shots:cut.shots,cfg});
    const media=await inspectMediaTools();
    const versions={ffmpeg:media.ffmpeg.firstLine,ffprobe:media.ffprobe.firstLine};
    const write=(commit:string,reportSha256:string)=>{
      const gate={gateVerdict:'PASS',provisional:false,commit,reportSha256,
        manifestSha256:'dfe3d4ba85cc3c79a49463cb0a96e8fa236db94e7500e8680b0bb1aab556a595'};
      const common={spec,backend:'swiftshader',identity:{...CURE_IDENTITY,commit},captureKey:'c'.repeat(64),versions};
      const chunks=plan.map((row)=>({...row,gateVerdict:'PASS',provisional:false,gateCommit:commit,
        gateReportSha256:reportSha256,gateManifestSha256:gate.manifestSha256}));
      const payload={
        'capture-run.json':{...common,schema:'the-carcass/desktop-capture-run/v1',initialGate:gate,currentGate:gate,plan},
        'inventory.json':{...common,schema:'the-carcass/desktop-inventory/v1',gate,chunks,containsProvisionalChunks:false},
        'capture-report.json':{...common,schema:'the-carcass/desktop-capture/v1',gate,chunks,verdict:'COMPLETE',containsProvisionalChunks:false},
      };
      for(const [f,v] of Object.entries(payload))fs.writeFileSync(path.join(cap,f),JSON.stringify(v));
      fs.writeFileSync(path.join(cap,'rehearsal-gate.json'),'altered lab report\n');
    };
    const pin='4bfd9ff9cc20d72dacff94e9f45423bcf301c0a176d502a02bd5e7657a33e6a3';
    for(const [commit,pinned,pattern] of [
      ['0'.repeat(40),pin,/allowlisted CURE lab checkout commit/],
      [CURE_COMMIT,'1'.repeat(64),/allowlisted CURE SwiftShader PASS/],
      [CURE_COMMIT,pin,/exact archived CURE SwiftShader report bytes/],
    ] as const) {
      write(commit,pinned);
      const p=spawnSync(process.execPath,['tools/desktop-finish.mjs','--rehearsal','--capture',cap,'--assets',assets],
        {cwd:root,encoding:'utf8',timeout:20000});
      expect(p.status,p.stderr||p.error?.message).toBe(1);
      expect(p.stdout+p.stderr).toMatch(pattern);
      expect(p.stdout).not.toMatch(/FINISH: PASS/);
      expect(fs.readdirSync(assets)).toEqual([]);
    }
  },70000);
  it('refuses wrong same-length assets and non-COMPLETE capture receipts',async()=>{
    const d=temp();const assets:Record<string,unknown>={};
    for(const key of ['colour','alpha','aac']){
      const name=`test-${key}.mp4`,f=path.join(d,name);fs.writeFileSync(f,'proof');assets[key]={name,...await hashRecord(f)};
    }
    await expect(verifyInputs(d,{assets})).resolves.toMatchObject({aac:path.join(d,'test-aac.mp4')});
    fs.writeFileSync(path.join(d,'test-aac.mp4'),'wrong');
    await expect(verifyInputs(d,{assets})).rejects.toThrow(/SHA-256 mismatch/);
    const cap=path.join(d,CURED_CAPTURE_DIR);fs.mkdirSync(cap);
    for(const f of ['capture-run.json','inventory.json','capture-report.json'])fs.writeFileSync(path.join(cap,f),'{}');
    await expect(captureProof(cap,root,config(),{frameCount:11861},false)).rejects.toThrow(/COMPLETE/);
    await expect(captureProof(path.join(d,'capture-vulkan'),root,config(),{frameCount:11861},false)).rejects.toThrow(/fixed capture-vulkan-2/);
  });
  it('does not quietly replace a missing explicit asset directory with a download',async()=>{
    const d=temp(), input=path.join(d,'inputs');
    await expect(inputFiles(input,d,{},undefined)).rejects.toThrow(/^inputs: explicit asset directory does not exist/);
    expect(fs.existsSync(input)).toBe(false);
  });
  it('adds byte parts only at the threshold and reconstructs exact input bytes',async()=>{
    const d=temp(), name='The Carcass.mp4', orig=path.join(d,name);
    fs.writeFileSync(orig,Buffer.from('abcdefghijklmnopqrstuvwxyz'));
    expect(await splitFile(orig,name,d,{threshold:27,partLimit:10})).toBeNull();
    const s=await splitFile(orig,name,d,{threshold:26,partLimit:10});
    expect(s.parts.map((r:{bytes:number})=>r.bytes)).toEqual([10,10,6]);
    expect(Buffer.concat(s.parts.map((r:{name:string})=>fs.readFileSync(path.join(d,r.name))))).toEqual(fs.readFileSync(orig));
    expect(partsText([s])).toContain('copy /b "The Carcass.mp4.part01"+');
    expect(partsText([s])).toContain('cat -- "The Carcass.mp4.part01"');
  });
});

describe('desktop finish timing and image',()=>{
  it('uses the kit stock AVC options without any bitrate ceiling',()=>{
    const e=encoderArguments(config());
    expect(e.master).toContain('15');expect(e.hd).toContain('16');
    expect(e.master).toEqual(expect.arrayContaining(['libx264','medium','yuv420p','60','+cgop+bitexact','bt709','tv']));
    expect(e.master).not.toContain('-maxrate');expect(e.hd).not.toContain('-b:v');
  });
  it('refuses a single bad timestamp and partial raw frame',async()=>{
    expect(()=>ptsGrid([0,1000,2000],0,1000,3,'good')).not.toThrow();
    expect(()=>ptsGrid([0,1000,1000],0,1000,3,'bad')).toThrow(/dropped/);
    const rows:Buffer[]=[];
    await readRawFrames(Readable.from([Buffer.from([0,1,2]),Buffer.from([3,4,5,6,7])]),4,2,(b:Buffer)=>rows.push(b));
    expect(rows.map((b)=>[...b])).toEqual([[0,1,2,3],[4,5,6,7]]);
    await expect(readRawFrames(Readable.from([Buffer.from([0,1,2])]),4,1,()=>{})).rejects.toThrow(/orphan bytes/);
  });
  it('gates an exact frame index and distinguishes a better neighboring source',()=>{
    const d={width:16,height:16},a=Buffer.alloc(rawSize(16,16),30),b=Buffer.alloc(rawSize(16,16),38);
    const good=regionMetrics(a,a,d,0,8), bad=regionMetrics(a,b,d,0,8);
    expect(good.exact).toBe(true);expect(good.ssim8x8).toBe(1);
    expect(metricGate([{frame:9,outside:good,neighbours:[{frame:10,...bad}]}],'4K')).toEqual([]);
    expect(metricGate([{frame:9,outside:bad,neighbours:[{frame:10,...good}]}],'4K')[0]).toContain('neighbour SSE');
    expect(metricGate([{frame:9,outside:good,neighbours:[{frame:10,...good}]}],'4K')).toHaveLength(1);
    expect(metricGate([{frame:9,outside:good,neighbours:[{frame:10,...good,identicalCapture:true}]}],'4K')).toEqual([]);
  });
  for (const fault of ['missing','spatial shift','neighboring cue','one frame late'] as const) {
    it(`refuses a decoded caption that is ${fault} with exact outside-band picture`,async()=>{
      const d={width:64,height:32}, y=16, base=Buffer.alloc(rawSize(d.width,d.height),42), frame=15;
      const glyph=(x0:number,variant=0,gain=180)=>{
        const out=Buffer.from(base);
        for(let v=19;v<28;v++)for(let u=0;u<19;u++) {
          if(u%5===variant || v===20+variant || v===27)out[v*d.width+x0+u]=42+gain;
        }
        return out;
      };
      const expected=glyph(12), prior=glyph(12,0,165), next=glyph(12,0,195);
      const decoded={missing:base,'spatial shift':glyph(15),'neighboring cue':glyph(12,2),'one frame late':prior}[fault];
      const witnesses=[{cue:'n1-1',frame,phase:'fade-in'}], sample={positions:[frame],captionWitnesses:witnesses};
      const map=(b:Buffer)=>new Map([[frame,b]]);
      const variants=new Map([[frame,[{frame:frame-1,picture:prior},{frame:frame+1,picture:next}]]]);
      const good=await compareDecks(map(expected),map(base),map(expected),d,y,sample,y,map(base),variants);
      const bad=await compareDecks(map(decoded),map(base),map(expected),d,y,sample,y,map(base),variants);
      expect(metricGate(good,'4K')).toEqual([]);
      expect(metricGate(bad,'4K')).toEqual([expect.stringMatching(/decoded caption/i)]);
    });
  }
  it('only sets a calibrated gross-fault floor from real sizes and with a 4 dB margin',()=>{
    const m={master:{width:3840,height:2160,crf:15},hd:{width:1920,height:1080,crf:16},
      minimumOutside:{master:{frame:3,psnrDb:42.1},hd:{frame:5,psnrDb:39.7529}},floorDb:35.752};
    expect(calibratedFloor(m)).toBe(35.752);
    expect(()=>calibratedFloor({...m,minimumOutside:{...m.minimumOutside,hd:{frame:5,psnrDb:37.99}}})).toThrow(/calibration/);
    expect(()=>calibratedFloor({...m,floorDb:37})).toThrow(/inconsistent/);
  });
  it('classifies the actual cut and all 24 review positions',()=>{
    const cut=JSON.parse(fs.readFileSync(path.join(root,'cut/CUTLIST.json'),'utf8'));
    const caption=JSON.parse(fs.readFileSync(path.join(root,'cut/CAPTIONS.json'),'utf8'));
    const rows=cueWitnesses(caption,cut);
    const p=samplePlan(cut,{first:0,last:11860,rehearsal:false},rows);
    expect(p.cuts).toHaveLength(8);expect(p.review).toHaveLength(24);
    expect(p.positions.length).toBeGreaterThanOrEqual(24);
    expect(p.captionWitnesses).toHaveLength(54);
    expect(rows.every((r:{frame:number})=>p.positions.includes(r.frame))).toBe(true);
    expect(p.cuts.every((x:number)=>p.positions.includes(x-1)&&p.positions.includes(x))).toBe(true);
  });
  it('FFmpeg YUV overlay preserves every outside sample and pairs 87 time-varying frames exactly',async()=>{
    const d=temp(),w=32,h=24,y=16,bh=h-y,count=87;
    const files=['source path','colour path','alpha path'].map((n)=>path.join(d,n));
    const full=Array.from({length:count},(_,n)=>Buffer.from(Array.from({length:rawSize(w,h)},(_,a)=>(a*31+n*7)&255)));
    const colour=Array.from({length:count},(_,n)=>Buffer.alloc(rawSize(w,bh),n+70));
    const alpha=Array.from({length:count},(_,n)=>Buffer.alloc(rawSize(w,bh),n%2?255:0));
    [full,colour,alpha].forEach((data,i)=>fs.writeFileSync(files[i],Buffer.concat(data)));
    const inputs=files.flatMap((f,i)=>['-f','rawvideo','-pixel_format','yuv420p','-video_size',`${w}x${i?bh:h}`,'-framerate','60','-i',f]);
    const graph=bandGraph({width:w,y,height:bh,fullHeight:h},null,[]);
    const {stdout}=await run('ffmpeg',[...STRICT,'-noauto_conversion_filters',...inputs,'-filter_complex',graph,'-map','[master]','-c:v','rawvideo','-pix_fmt','yuv420p','-f','rawvideo','pipe:1']);
    expect(stdout.length).toBe(count*rawSize(w,h));
    for(let n=0;n<count;n++){
      const frame=stdout.subarray(n*rawSize(w,h),(n+1)*rawSize(w,h));
      expect(sameTop(frame,full[n],{width:w,height:h},y)).toBe(true);
      expect(exactStripBlend(full[n],frame,colour[n],alpha[n],{width:w,height:h},{y,height:bh})).toBe(true);
      if(n%2)expect(exactStripBlend(full[n],frame,colour[n-1],alpha[n-1],{width:w,height:h},{y,height:bh})).toBe(false);
      if(n%2)expect(frame[w*y]).toBe(n+70);else expect(frame.equals(full[n])).toBe(true);
    }
  },15000);
});

describe('finish QA on real stock-encoded and muxed files with legal PTS',()=>{
  it('covers both output streams, f0 to f3 and every supplied piece endpoint; both AVC ledgers and exact AAC pass',async()=>{
    const p=await muxFixture(temp(),'none');
    const {coverage}=await proveEveryFrame(p);
    expect(coverage.openings).toEqual([0,1,2,3]);
    expect(coverage.chunkEndpoints).toEqual([0,5,6,17,18,23]);
    expect(coverage.master.frames).toBe(24);expect(coverage.hd.frames).toBe(24);
    expect(coverage.master.tiles).toBeGreaterThan(300);
    for (const role of ['master','hd'] as const) {
      expect(coverage.randomAccess[role].map((r:{index:number})=>r.index)).toEqual([0,12,15,18,21]);
      expect(new Set(coverage.randomAccess[role].map((r:{sha256:string})=>r.sha256)).size).toBe(5);
    }
    expect(seekIndices(11861)).toEqual([0,12,2964,6522,10080]);
    await expect(proveExactPackets(p)).resolves.toMatchObject({required:['master','hd'],ledgers:{
      master:expect.stringMatching(/^[a-f0-9]{64}$/),hd:expect.stringMatching(/^[a-f0-9]{64}$/),
    }});
    const preparedAudio=await audioProof(p.clip.files.aac,muxDims.framesTotal);
    await expect(proveOutput({file:p.movies.master,dims:muxDims,total:muxDims.framesTotal,rehearsal:true,preparedAudio,loudness:true}))
      .resolves.toMatchObject({fastStart:true,audio:{timelineSamples:19200,playbackPcmSha256:preparedAudio.playbackPcmSha256}});
  },30000);
  for(const fault of ['missing caption','three-pixel caption shift','wrong neighboring cue','one-frame caption fade change',
    'black opening frame','partly drawn chunk endpoint','two swapped frames','duplicated replacement frame']) {
    it(`refuses an actual final mux with a legal packet grid but ${fault}`,async()=>{
      const p=await muxFixture(temp(),fault);
      await expect(videoAndPackets(p.movies.master,muxDims,muxDims.framesTotal)).resolves.toMatchObject({streams:expect.any(Array)});
      // These errors used to be invisible at uninspected indices. The small
      // fade perturbation can also pass whole-frame and tile PSNR, so the
      // exact AVC packet comparison must independently reject it.
      if(fault==='one-frame caption fade change') {
        await expect(proveEveryFrame(p)).resolves.toBeTruthy();
        await expect(proveExactPackets(p)).rejects.toThrow(/exact AVC packet replay differs/);
      } else {
        await expect((async()=>{await proveEveryFrame(p);await proveExactPackets(p);})())
          .rejects.toThrow(/decoded indexed picture|exact AVC packet replay differs/);
      }
    },30000);
  }
  it('refuses real AAC delayed one frame even though copied AAC retains the legal full sample grid',async()=>{
    const p=await muxFixture(temp(),'AAC offset by one frame');
    const preparedAudio=await audioProof(p.clip.files.aac,muxDims.framesTotal), actual=await audioProof(p.movies.master,muxDims.framesTotal);
    expect(actual.timelineSamples).toBe(preparedAudio.timelineSamples);
    expect(actual.playbackPcmSha256).not.toBe(preparedAudio.playbackPcmSha256);
    await expect(proveOutput({file:p.movies.master,dims:muxDims,total:muxDims.framesTotal,
      rehearsal:true,preparedAudio,loudness:false})).rejects.toThrow(/AAC packet payload, decoder config, order, timeline PCM/);
  },30000);
});

describe('FINISH literal order, local recovery and authenticated S8',()=>{
  const fresh=(f:ReturnType<typeof orderFixture>)=>
    f.shell(`set -e -o pipefail; . tools/desktop-finish-launch.sh; carcass_finish_fresh_order ${f.sha}`);
  const launched=(f:ReturnType<typeof orderFixture>)=>fs.readdirSync(f.logs).map(n=>path.join(f.logs,n,'finish.log')).sort();
  const observed=(f:ReturnType<typeof orderFixture>,log=path.join(f.logs,'example numbered log'),code='0')=>
    ({taskId:'disposable controller id',code,observedLog:log,observedOrder:f.sha,log});
  it.skipIf(process.platform==='win32')('both bootstrap guards stop before Node for unbound or old paths and for superseded CURE authority',()=>{
    const normal=orderFixture(), old=orderFixture({directory:'capture-vulkan'}),
      d3d=orderFixture({directory:'capture-d3d11'}), pathAlias=orderFixture({directory:'alt/../capture-vulkan-2'}),
      wrongCure=orderFixture({interposed:'CURE: unbound newer predecessor'});
    const withoutPins=(script:string)=>script.replace(/^MF='[^']+'$/m,"MF='<BIND_FINISH2_MANIFEST_SHA256>'");
    for(const f of [normal,old,d3d,pathAlias,wrongCure]){
      const env=literalStandIns(f), marker=path.join(env.PATH.split(path.delimiter)[0],'node');
      fs.writeFileSync(marker,'#!/bin/bash\nprintf "MUTABLE NODE EXECUTED\\n"\nexit 91\n',{mode:0o755});
      const blocks=[literalOrder(f),literalFollowup(f,'recover'),literalFollowup(f,'accept',observed(f))];
      for(const block of blocks){
        const got=f.shell(f===normal?withoutPins(block):block,env);
        expect(got.status,got.stderr).toBe(64);
        expect(got.stdout).not.toContain('MUTABLE NODE EXECUTED');
        expect(launched(f)).toEqual([]);
      }
    }
  },120000);
  it('does not open a previous proof journal or grant a reused production worker PASS',async()=>{
    const managed=temp(), release=path.join(managed,'release');fs.mkdirSync(release);
    fs.writeFileSync(path.join(managed,'proved-t1.json'),'intentionally not readable as proof');
    const before=directoryLedger(managed);
    await expect(finishOne({opts:{take:1,rehearsal:false},managed,release,capture:{spec:{framesTotal:11861}},
      assertRoots:()=>{}})).rejects.toThrow(/Production FINISH already has a proof journal/);
    expect(directoryLedger(managed)).toEqual(before);
  });
  it.skipIf(process.platform==='win32')('authenticates every installed pinned blob before either recovery or acceptance executes Node',()=>{
    const f=orderFixture(), env=literalStandIns(f), file='tools/lib/desktop-finish-presentation.mjs';
    for(const mode of ['accept','recover']) {
      const clean=f.shell(literalFollowup(f,mode,observed(f)),env);
      expect(clean.status,clean.stderr).toBe(91);
      expect(clean.stdout).toContain('MUTABLE NODE EXECUTED');
    }
    gitFixture(f.film,'update-index','--assume-unchanged',file);
    fs.appendFileSync(path.join(f.film,file),'\n// Changed behind the status check.\n');
    expect(gitFixture(f.film,'status','--porcelain=v1').trim()).toBe('');
    for(const mode of ['accept','recover']) {
      const changed=f.shell(literalFollowup(f,mode,observed(f)),env);
      expect(changed.status,changed.stderr).toBe(65);
      expect(changed.stdout).not.toContain('MUTABLE NODE EXECUTED');
    }
  },30000);
  it.skipIf(process.platform==='win32')('refuses launch and acceptance when the per-blob Git producer dies after the aggregate hash succeeds',()=>{
    const f=orderFixture(), env=literalStandIns(f), marker=path.join(f.top,'first ls-tree');
    const actual=spawnSync('bash',['-c','command -v git'],{encoding:'utf8'}).stdout.trim();
    const bin=env.PATH!.split(path.delimiter)[0];
    fs.writeFileSync(path.join(bin,'git'),[
      '#!/bin/bash',
      'if [ "$1" = ls-tree ]; then',
      '  if [ -e "$LS_TREE_MARKER" ]; then exit 89; fi',
      '  : >"$LS_TREE_MARKER"',
      'fi',
      `exec ${shellQuote(actual)} "$@"`,'',
    ].join('\n'),{mode:0o755});
    for(const block of [literalOrder(f),literalFollowup(f)]) {
      fs.rmSync(marker,{force:true});
      const failed=f.shell(block,{...env,LS_TREE_MARKER:marker});
      expect(failed.status,failed.stderr).toBe(89);
      expect(failed.stdout).not.toContain('MUTABLE NODE EXECUTED');
      expect(launched(f)).toEqual([]);
    }
  },30000);
  it('recovers the exact numbered journal and process chain without writing, and holds missing, incomplete, duplicate or reused records',async()=>{
    const logs=temp(), order='a'.repeat(40), leaf=`finish-${order.slice(0,12)}-NotNewest`.slice(0,-1), dir=path.join(logs,leaf);
    expect(leaf.endsWith('NotNewes')).toBe(true);
    fs.mkdirSync(dir);
    const log=path.join(dir,'finish.log'), journal=path.join(dir,'task.jsonl'), exit=workerExitPath(log);
    const utc='2026-12-01T01:01:00Z', boot='2026-12-01T00:01:00Z';
    const processRow=(pid:number,parent:number,image:string,born=utc)=>({pid,parent,image,born});
    const launcher=processRow(510,400,'bash.exe'), native=processRow(511,510,'node.exe'),
      worker=processRow(512,510,'node.exe'), child=processRow(513,512,'ffmpeg.exe'), desc=processRow(514,513,'helper.exe');
    const body=[
      {event:'task',order,task:leaf,log:'finish.log',boot,launcher},
      {event:'phase-begin',role:'native',process:native},{event:'phase-end',role:'native',pid:511,code:0},
      {event:'phase-begin',role:'worker',process:worker},{event:'child-intent',role:'worker',parent:512,id:'id',image:'ffmpeg.exe'},
      {event:'child-start',id:'id',pid:513},
    ];
    const write=(rows:object[],tail='')=>fs.writeFileSync(journal,rows.map(r=>JSON.stringify({utc,...r})).join('\n')+'\n'+tail);
    const snapshot=async()=>({boot,now:utc,rows:[launcher,worker,child,desc]});
    fs.writeFileSync(log,'finish: nodePid=512\n');
    const seen:string[]=[];
    await expect(inspectNumberedTask(logs,order,undefined,{say:s=>seen.push(s),snapshot})).rejects.toThrow();
    expect(seen).toContain(`FINISH LOG ${log}`);
    expect(seen).toContain('FINISH OUTER BACKGROUND TASK EXIT UNKNOWN TO THIS RECOVERY');
    write(body,'{"event":');
    const prior=directoryLedger(logs);
    const live=await inspectNumberedTask(logs,order,undefined,{say:s=>seen.push(s),snapshot});
    expect(live.status).toBe('LIVE');
    expect(live.found.get(514)).toMatchObject({label:'descendant',pid:514,parent:513});
    expect(live.state).toMatchObject({workerExitCode:null,incomplete:true});
    expect(directoryLedger(logs)).toEqual(prior);
    expect(taskPresence(live.state,{boot,now:utc,rows:[]}).status).toBe('UNRESOLVED');
    const orphan=taskPresence(live.state,{boot,now:utc,rows:[desc]});
    expect(orphan.status).toBe('UNRESOLVED');
    expect(orphan.undetermined.has(desc.pid)).toBe(true);
    const end=[...body,{event:'child-end',id:'id',pid:513,code:0},{event:'phase-end',role:'worker',pid:512,code:0},
      {event:'worker-status',observedPhase:'worker',pid:510,code:0}];
    write(end);fs.writeFileSync(exit,'0\n');
    const closed=readTaskRecords(dir,order);
    expect(taskPresence(closed,{boot,now:utc,rows:[]}).status).toBe('RECORDED WORKER EXIT ONLY');
    expect(taskPresence(closed,{boot,now:utc,rows:[processRow(512,900,'not-node.exe')]}).status).toBe('UNRESOLVED');
    expect(taskPresence(closed,{boot:'2026-12-01T01:02:00Z',now:'2026-12-01T01:03:00Z',rows:[]}).status).toBe('REBOOTED');
    fs.mkdirSync(path.join(logs,`finish-${order.slice(0,12)}-NewerRun`));
    await expect(inspectNumberedTask(logs,order,undefined,{say:()=>{},snapshot})).rejects.toThrow(/ambiguous/);
    await expect(inspectNumberedTask(logs,order,leaf,{say:()=>{},snapshot:async()=>({boot,now:utc,rows:[]})}))
      .resolves.toMatchObject({status:'RECORDED WORKER EXIT ONLY'});
    fs.writeFileSync(exit,'1\n');
    expect(()=>readTaskRecords(dir,order)).toThrow(/exit file disagrees/);
  });
  it('accepts one successful fresh stock S8 look over status only and refuses an origin failure despite a cached valid order',async()=>{
    const f=orderFixture(), status=f.note('Status: not an order'), original=directoryLedger(f.capture);
    const first=fresh(f);
    expect(first.status,first.stderr).toBe(0);
    expect(first.stdout).toMatch(/WAIT: no new order on main \(looked 1 times/);
    expect(first.stdout.trimEnd().split('\n').at(-1)).toBe(`FINISH CURRENT ORDER: OK ${f.sha}`);
    expect(gitFixture(f.film,'rev-parse','refs/remotes/origin/main').trim()).toBe(status);
    fs.renameSync(f.origin,f.origin+' offline');
    const fault=fresh(f);
    expect(fault.status).toBe(75);
    expect(fault.stdout).toMatch(/last fetch failed/);
    expect(fault.stdout).not.toContain('FINISH CURRENT ORDER: OK');
    await expect(finishOrderDigest(f.film,f.sha,undefined,undefined,f.binding)).resolves.toMatchObject({commit:f.sha});
    expect(gitFixture(f.film,'rev-parse','HEAD').trim()).toBe(f.sha);
    expect(directoryLedger(f.capture)).toEqual(original);
  },30000);
  it.skipIf(process.platform==='win32')('requires the outer exit even after worker zero, a failing tail and a removed start lock',async()=>{
    for(const injected of ['','tail() { return 76; }','rmdir() { return 77; }']) {
      const f=orderFixture(), env=literalStandIns(f), before=directoryLedger(f.capture);
      const code=literalOrder(f).replace(/^carcass_finish_run /m,`${injected}\ncarcass_finish_run `);
      // The spawning controller independently sees the real shell process exit.
      const outer=f.shell(code,env), expected=!injected?0:injected.startsWith('tail')?76:74;
      expect(outer.status,outer.stderr).toBe(expected);
      const [log]=launched(f);
      expect(outer.stdout).toContain(`FINISH LOG ${log}`);
      expect(fs.readFileSync(workerExitPath(log),'utf8')).toBe('0\n');
      expect(fs.existsSync(log+'.exit')).toBe(false);
      expect(fs.existsSync(path.join(f.work,'start.lock'))).toBe(expected===74);
      const saved=directoryLedger(f.work);
      const evidence=observed(f,log,String(outer.status));
      const base=literalFollowup(f,'accept',evidence);
      const withObservation=f.shell(base,env);
      expect(withObservation.status,withObservation.stderr).toBe(expected===0?91:75);
      expect(withObservation.stdout).toContain(expected===0?'MUTABLE NODE EXECUTED':'FINISH HOLD');
      if(expected===0)expect(requireOuterTaskObservation(log,f.sha,evidence)).toBe(evidence.taskId);
      else {
        expect(()=>requireOuterTaskObservation(log,f.sha,evidence)).toThrow(/separately observed outer background task exit zero/);
        await expect(checkLocalAcceptance(f.film,{commit:f.sha},log,undefined,undefined,evidence)).rejects.toThrow(/FINISH HOLD/);
      }
      const lost=f.shell(literalFollowup(f,'accept'),env);
      expect(lost.status,lost.stderr).toBe(75);
      expect(lost.stdout).toContain('FINISH HOLD');
      expect(lost.stdout).not.toContain('MUTABLE NODE EXECUTED');
      for(const absentOrWrong of [undefined,{...evidence,code:'0',observedLog:path.join(f.logs,'different')},
        {...evidence,code:'0',observedOrder:'0'.repeat(40)},{...evidence,code:'0',taskId:'\n'}, {...evidence,code:'00'}])
        await expect(checkLocalAcceptance(f.film,{commit:f.sha},log,undefined,undefined,absentOrWrong)).rejects.toThrow(/FINISH HOLD/);
      expect(directoryLedger(f.work)).toEqual(saved);
      expect(directoryLedger(f.capture)).toEqual(before);
    }
  },90000);
  it.skipIf(process.platform==='win32')('runs the literal bootstrap and refuses TOOL CLEAR when the actual probe exit is nonzero',()=>{
    const f=orderFixture(), original=directoryLedger(f.capture), code=literalOrder(f), base=literalStandIns(f);
    const falseClear=f.shell(code,{...base,PROBE_TEXT:'TOOL CLEAR',PROBE_EXIT:'19'});
    expect(falseClear.status,falseClear.stderr).toBe(76);
    expect(falseClear.stdout).toContain('TOOL CLEAR');
    expect(launched(f)).toEqual([]);
    expect(fs.existsSync(path.join(f.work,'start.lock'))).toBe(false);
    const polluted=f.shell(code,{...base,PROBE_TEXT:'TOOL CLEAR\nUNEXPECTED'});
    expect(polluted.status,polluted.stderr).toBe(76);
    expect(polluted.stdout).toContain('UNEXPECTED');
    expect(launched(f)).toEqual([]);
    expect(directoryLedger(f.capture)).toEqual(original);
  },30000);
  it.skipIf(process.platform==='win32')('runs the literal bootstrap, preserves failed and interrupted tasks, and refuses a rerun even after a proven orphan lock is removed',async()=>{
    const failedFixture=orderFixture(), failedCode=literalOrder(failedFixture), failedBase=literalStandIns(failedFixture);
    const failed=(failure:Record<string,string>)=>failedFixture.shell(failedCode,{...failedBase,...failure});
    const nativeFailed=failed({NATIVE_EXIT:'31'});
    expect(nativeFailed.status,nativeFailed.stderr).toBe(31);
    let logs=launched(failedFixture);
    expect(logs).toHaveLength(1);
    expect(fs.readFileSync(workerExitPath(logs[0]),'utf8')).toBe('31\n');
    expect(fs.readFileSync(logs[0],'utf8')).not.toContain('test double worker ended');
    expect(fs.existsSync(path.join(failedFixture.work,'start.lock'))).toBe(false);
    const repeat=failed({});
    expect(repeat.status,repeat.stderr).toBe(75);
    expect(repeat.stdout).toContain('already has a numbered attempt');
    expect(launched(failedFixture)).toEqual(logs);
    const workerFixture=orderFixture(), worker=workerFixture.shell(literalOrder(workerFixture),{...literalStandIns(workerFixture),WORKER_EXIT:'23'});
    expect(worker.status,worker.stderr).toBe(23);
    expect(launched(workerFixture)).toHaveLength(1);
    expect(fs.readFileSync(workerExitPath(launched(workerFixture)[0]),'utf8')).toBe('23\n');
    const f=orderFixture(), original=directoryLedger(f.capture), code=literalOrder(f), base=literalStandIns(f);
    const marker=path.join(f.work,'stub-native-child.pid');
    const child=spawn(bashPath(),['--noprofile','--norc','-c',code],{cwd:f.film,env:{...base,PROBE_HOLD:'1'},detached:true,
      stdio:['ignore','pipe','pipe']});
    const closed=once(child,'close');let output='';
    for(const s of [child.stdout,child.stderr])s.on('data',b=>{output=(output+b.toString()).slice(-8192);});
    const lock=path.join(f.work,'start.lock');
    try {
      for(let attempts=0;!fs.existsSync(marker)&&child.exitCode===null&&child.signalCode===null&&attempts<600;attempts++)await pause(50);
      expect(fs.existsSync(marker),output).toBe(true);
      expect(fs.existsSync(lock)).toBe(true);
      process.kill(-child.pid!,'SIGKILL');
      expect(await closed).toEqual([null,'SIGKILL']);
      expect(fs.existsSync(lock)).toBe(true);
      logs=launched(f);
      expect(logs).toHaveLength(1);
      expect(logs.filter(l=>!fs.existsSync(workerExitPath(l)))).toHaveLength(1);
      const competing=f.shell(code,base);
      expect(competing.status,competing.stderr).toBe(75);
      expect(launched(f)).toEqual(logs);
      expect(directoryLedger(f.capture)).toEqual(original);
      // The fixture just killed its own entire process group and waited for the
      // shell. Model separately authorized recovery, not an operator auto-retry.
      fs.rmdirSync(lock);
      const refused=f.shell(code,base);
      expect(refused.status,refused.stderr).toBe(75);
      expect(refused.stdout).toContain('already has a numbered attempt');
      expect(launched(f)).toEqual(logs);
      expect(fs.existsSync(workerExitPath(logs[0]))).toBe(false);
      expect(directoryLedger(f.capture)).toEqual(original);
    } finally { if(child.exitCode===null&&child.signalCode===null)process.kill(-child.pid!,'SIGKILL');await closed; }
  },120000);
  it('exercises actual disposable files, a competing writer and interrupted OS lease recovery',async()=>{
    const d=path.join(temp(),'finish-native-0123456789ab');fs.mkdirSync(d);
    const result=await testDisposableTransaction(d);
    expect(result).toMatchObject({rename:true,longPath:true,aliasRefused:true,leaseInterruptedAndResumed:true,injectedEnospc:true,noClobber:true});
    expect(result.freeBytes).toBeGreaterThanOrEqual(16*1024*1024);
    expect(fs.readdirSync(path.join(d,'release')).sort()).toEqual(['first.bin','second.bin']);
    expect(fs.readdirSync(d).some(name=>fs.lstatSync(path.join(d,name)).isSymbolicLink())).toBe(false);
  },20000);
  it('runs the portable side of the native self-test on an actual 12-frame H.264 and 9,600-sample AAC file',async()=>{
    const toolchain=await inspectMediaTools();
    await expect(testDisposableMedia(temp(),toolchain)).resolves.toEqual({checkedFrames:12,checkedSamples:9600});
  },15000);
  it('checks the production Git tree supervisor against a silent real transport before native release',async()=>{
    await expect(testDisposableGitTransport()).resolves.toEqual({budgetMs:8000,helperClosed:true});
  },20000);
  it.runIf(process.platform==='win32')('runs the literal native disposable checks and refuses a real junction before writing beside the capture',async()=>{
    const g=orderFixture(), target=g.capture+', preserved';fs.renameSync(g.capture,target);
    fs.symlinkSync(target,g.capture,'junction');
    const ledger=directoryLedger(target);
    const refused=g.shell(literalOrder(g));
    expect(refused.status,refused.stderr).toBe(1);
    expect(refused.stdout).toMatch(/symlink or junction|alias/);
    expect(launched(g)).toEqual([]);
    expect(directoryLedger(target)).toEqual(ledger);
    const f=orderFixture(), original=directoryLedger(f.capture);
    const result=f.shell(literalOrder(f)), logs=launched(f);
    expect(result.status,result.stderr||result.stdout).toBe(1);
    expect(logs).toHaveLength(1);
    const r=fs.readFileSync(logs[0],'utf8');
    expect(r).toContain('FINISH NATIVE SELF-TEST: OK');
    expect(r).toMatch(/FINISH: FAIL inputs:/);
    expect(fs.readFileSync(workerExitPath(logs[0]),'utf8')).toMatch(/^1\r?\n$/);
    const receipt=path.join(path.dirname(logs[0]),'native-selftest.json');
    await expect(verifyNativeSelfTest(receipt,f.sha,await inspectMediaTools())).resolves.toMatch(/^[a-f0-9]{64}$/);
    expect(directoryLedger(f.capture)).toEqual(original);
  },180000);
  it.skipIf(process.platform==='win32')('refuses to issue a native self-test receipt on Linux',async()=>{
    const d=temp(), order='a'.repeat(40);
    await expect(nativeFinishSelfTest(d,order)).rejects.toThrow(/requires native Windows/);
    expect(fs.readdirSync(d)).toEqual([]);
  });
  for(const name of ['HALT','CURE'])it(`refuses local PASS and acceptance when a newer fetched ${name} arrives during release promotion`,async()=>{
    const f=orderFixture(), capLedger=directoryLedger(f.capture), out=temp(), release=path.join(out,'release');
    const stage=path.join(out,'.partial-t1-a740-ace'), owner=exclusiveStage(stage);fs.mkdirSync(release);
    const p=await muxFixture(stage,'none');
    await proveEveryFrame(p);const replay=await proveExactPackets(p);
    const proof=path.join(stage,'report.partial');
    fs.writeFileSync(proof,JSON.stringify({verdict:'PASS',ledgers:replay.ledgers}));
    const rows=await Promise.all([['Master.mp4',p.movies.master],['Smaller.mp4',p.movies.hd],['proof.json',proof]].map(async([relative,file])=>
      ({relative,staged:path.basename(file),...await hashRecord(file)})));
    await expect(finishOrderDigest(f.film,f.sha,undefined,undefined,f.binding)).resolves.toMatchObject({commit:f.sha});
    let newest='';
    await expect(publishJournal({stage:path.basename(stage),stageIdentity:owner.identity,names:{report:'proof.json'},publish:rows},
      out,release,owner.assert,async(src,dst,row,opts)=>{
        await publishRecord(src,dst,row,opts);
        if(row.relative==='Master.mp4'){
          newest=f.note(`${name}: arrives during the authorized local task`);
          const watch=spawnSync(process.execPath,['tools/desktop-wait.mjs','--minutes','0','--every','60'],{cwd:f.film,encoding:'utf8'});
          expect(watch.status,watch.stderr).toBe(0);
          expect(watch.stdout).toContain(`ORDER: ${newest} ${name}:`);
        }
      },()=>finishOrderDigest(f.film,f.sha,undefined,undefined,f.binding))).rejects.toThrow(/not the authenticated newest first-parent FINISH order/);
    expect(await hashRecord(path.join(release,'Master.mp4'))).toMatchObject({sha256:rows[0].sha256});
    expect(await hashRecord(path.join(release,'Smaller.mp4'))).toMatchObject({sha256:rows[1].sha256});
    expect(await hashRecord(proof)).toMatchObject({sha256:rows[2].sha256});
    expect(fs.readdirSync(release).sort()).toEqual(['Master.mp4','Smaller.mp4']);
    const after=fresh(f);
    expect(after.status).toBe(75);
    expect(after.stdout).toContain(`ORDER: ${newest}`);
    expect(after.stdout).not.toContain('FINISH CURRENT ORDER: OK');
    expect(gitFixture(f.film,'rev-parse','HEAD').trim()).toBe(f.sha);
    expect(directoryLedger(f.capture)).toEqual(capLedger);
  },45000);
  it('runs the actual finish worker on a disposable two-size positive control before separate delivery checking',async()=>{
    const d=temp(), report=await runDisposableWorker(d);
    expect(report).toMatchObject({verdict:'PASS',provenance:{disposable:true},coverage:{master:{frames:24},hd:{frames:24},
      exactReplay:{required:['master','hd']}}});
    const expectedAudio=await audioProof(path.join(d,'inputs','prepared.m4a'),24);
    for(const [role,dims] of [['master',muxDims],['hd',muxHd]] as const) {
      const opts={file:path.join(d,'release',report.names[role]),dims,frames:24,record:report.outputs[role],
        packetLedger:report.coverage.exactReplay.ledgers[role],expectedAudio,randomAccess:report.coverage.randomAccess[role]};
      await expect(assertMovieReceipt(opts)).resolves.toMatchObject({bytes:opts.record.bytes});
      await expect(assertMovieReceipt({...opts,randomAccess:opts.randomAccess.map((r:{sha256:string})=>({...r,sha256:'7'.repeat(64)}))}))
        .rejects.toThrow(/random-access frame does not match/);
    }
  },45000);
  for(const name of ['HALT','CURE'])it(`stops the actual finish worker if stock S8 fetches ${name} while independent replay is running`,async()=>{
    const f=orderFixture(), d=temp(), original=directoryLedger(f.capture);
    let newest='', checked=0;
    await expect(runDisposableWorker(d,{
      tick:(phase:string,index:number)=>{
        if(phase!=='independent exact AVC replay'||index!==5||newest)return;
        newest=f.note(`${name}: fetched while actual disposable worker is producing exact replay`);
        const watch=spawnSync(process.execPath,['tools/desktop-wait.mjs','--minutes','0','--every','60'],{cwd:f.film,encoding:'utf8'});
        expect(watch.status,watch.stderr).toBe(0);
        expect(watch.stdout).toContain(`ORDER: ${newest} ${name}:`);
      },
      assertAuthority:async()=>{checked++;return finishOrderDigest(f.film,f.sha,undefined,undefined,f.binding);},
    })).rejects.toThrow(/not the authenticated newest first-parent FINISH order/);
    expect(newest).toMatch(/^[a-f0-9]{40}$/);expect(checked).toBe(2);
    expect(fs.readdirSync(path.join(d,'release'))).toEqual([]);
    expect(fs.existsSync(path.join(d,'stage','proved-t1.json'))).toBe(false);
    expect(fresh(f).status).toBe(75);
    expect(directoryLedger(f.capture)).toEqual(original);
  },45000);
  it('refuses a staging movie changed after media proof and a capture chunk changed during promotion',async()=>{
    const out=temp(), release=path.join(out,'release'), stage=path.join(out,'.partial-t1-c5-eea5'), cap=path.join(out,'capture');
    const owner=exclusiveStage(stage);fs.mkdirSync(release);fs.mkdirSync(cap);
    const p=await muxFixture(stage,'none'), held=await holdMovieProofBytes(p.movies,owner.assert);
    await proveEveryFrame(p);await proveExactPackets(p);
    const original=fs.readFileSync(p.movies.hd), changed=Buffer.from(original), x=fixtureMp4(changed);
    changed.writeUInt16BE(0,x.audio.tkhd+36);
    fs.writeFileSync(p.movies.hd,changed);
    await expect(held.verify()).rejects.toThrow(/movie bytes changed between initial mux, QA and promotion/);
    fs.writeFileSync(p.movies.hd,original);
    await expect(held.verify()).resolves.toBeUndefined();
    const receipt=path.join(cap,'capture-run.json'), chunk=path.join(cap,'chunk0.mp4');
    fs.writeFileSync(receipt,'read-only receipt');fs.copyFileSync(p.files[0],chunk);
    const source={identity:state(),proofs:{'capture-run.json':sha256('read-only receipt')},dir:cap,files:[chunk],
      chunks:[{file:'chunk0.mp4',...await hashRecord(chunk)}]};
    const proof=path.join(stage,'report.partial');fs.writeFileSync(proof,'{"verdict":"PASS"}');
    const rows=await Promise.all([['Master.mp4',p.movies.master],['Smaller.mp4',p.movies.hd],['proof.json',proof]].map(async([relative,file])=>
      ({relative,staged:path.basename(file),...await hashRecord(file)})));
    await expect(assertSourceProofBytes(source)).resolves.toBeUndefined();
    await expect(publishJournal({stage:path.basename(stage),stageIdentity:owner.identity,names:{report:'proof.json'},publish:rows},
      out,release,owner.assert,async(src,dst,row,opts)=>{
        await publishRecord(src,dst,row,opts);
        if(row.relative==='Master.mp4')fs.copyFileSync(p.files[1],chunk);
      },undefined,()=>assertSourceProofBytes(source))).rejects.toThrow(/Capture chunk bytes changed/);
    expect(fs.existsSync(path.join(release,'proof.json'))).toBe(false);
    expect(fs.readFileSync(receipt,'utf8')).toBe('read-only receipt');
    expect(fs.readFileSync(proof,'utf8')).toBe('{"verdict":"PASS"}');
  },45000);
});

type TestBox={start:number;body:number;end:number};
function fixtureBoxes(b:Buffer,start:number,end:number,kind:string):TestBox[] {
  const found:TestBox[]=[];
  for(let at=start;at<end;) {
    const size=b.readUInt32BE(at);
    if(size<8||at+size>end)throw new Error('Malformed test fixture box');
    if(b.toString('latin1',at+4,at+8)===kind)found.push({start:at,body:at+8,end:at+size});
    at+=size;
  }
  return found;
}
function fixtureChild(b:Buffer,box:TestBox,kind:string,skip=0):TestBox {
  const rows=fixtureBoxes(b,box.body+skip,box.end,kind);
  if(rows.length!==1)throw new Error(`Expected one ${kind} in test fixture`);
  return rows[0];
}
function fixtureMp4(b:Buffer) {
  const moov=fixtureChild(b,{start:0,body:0,end:b.length},'moov');
  const mvhd=fixtureChild(b,moov,'mvhd').body;
  const [v,a]=fixtureBoxes(b,moov.body,moov.end,'trak');
  const track=(tr:TestBox)=>{
    const md=fixtureChild(b,tr,'mdia'), minf=fixtureChild(b,md,'minf'), stbl=fixtureChild(b,minf,'stbl');
    return {tkhd:fixtureChild(b,tr,'tkhd').body,mdhd:fixtureChild(b,md,'mdhd').body,hdlr:fixtureChild(b,md,'hdlr').body,
      elst:fixtureChild(b,fixtureChild(b,tr,'edts'),'elst').body,stbl,stsd:fixtureChild(b,stbl,'stsd'),
      url:fixtureChild(b,fixtureChild(b,fixtureChild(b,minf,'dinf'),'dref'),'url ',8).body};
  };
  const video=track(v),audio=track(a);
  const avc=fixtureChild(b,video.stsd,'avc1',8);
  return {mvhd,video,audio,avc,
    pasp:fixtureChild(b,avc,'pasp',78),colr:fixtureChild(b,avc,'colr',78),avcC:fixtureChild(b,avc,'avcC',78)};
}

describe('FINISH MP4 presentation, independent from exact picture and AAC bytes',()=>{
  let d:string, p:Awaited<ReturnType<typeof muxFixture>>, preparedAudio:Awaited<ReturnType<typeof audioProof>>;
  beforeAll(async()=>{
    d=fs.mkdtempSync(path.join(os.tmpdir(),'finish presentation '));
    p=await muxFixture(d,'none');
    preparedAudio=await audioProof(p.clip.files.aac,muxDims.framesTotal);
  },15000);
  afterAll(()=>{if(d)fs.rmSync(d,{recursive:true,force:true});});
  const proof=(file:string,dims={width:muxDims.width,height:muxDims.height})=>
    proveOutput({file,dims,total:muxDims.framesTotal,rehearsal:true,preparedAudio,loudness:false});
  const rejectAtBothGates=async(file:string,why:RegExp,label:'master'|'hd'='master',base=p)=>{
    const variant={...base,movies:{...base.movies,[label]:file}};
    await expect(proof(file,label==='master'?base.dims:base.hd)).rejects.toThrow(why);
    await expect(proveEveryFrame(variant)).rejects.toThrow(why);
    await expect(proveExactPackets(variant)).rejects.toThrow(why);
  };
  const payloads=async(file:string,original:string,audio=preparedAudio)=>{
    const raster=(f:string)=>run('ffmpeg',[...STRICT,'-i',f,'-map','0:v:0','-an','-c:v','rawvideo','-threads:v','1',
      '-f','hash','-hash','sha256','-']).then(r=>r.stdout.toString('utf8'));
    const essence=(f:string)=>avcEssence(f,muxDims.framesTotal).then(r=>({
      config:r.decoderConfig,packets:r.packets.map(({pts,dts,duration,data_hash})=>({pts,dts,duration,data_hash})),
    }));
    expect(await essence(file)).toEqual(await essence(original));
    expect(await raster(file)).toEqual(await raster(original));
    expect(await audioProof(file,muxDims.framesTotal)).toMatchObject({
      packetSha256:audio.packetSha256,playbackPcmSha256:audio.playbackPcmSha256,
    });
  };
  for(const role of ['master','hd'] as const) {
    it(`refuses all malformed or incomplete AAC roll pairs and adjacent mapping/ASC at all four ${role} gates`,async()=>{
      const original=p.movies[role], dims=role==='master'?muxDims:muxHd, frames=muxDims.framesTotal;
      const real=await proof(original,dims), ledger=await videoPacketLedger(original,frames);
      expect(real.presentation.audio.roll).toEqual({distance:-1,accessUnits:20});
      expect(real.audio.seekPcm.length).toBeGreaterThanOrEqual(4);
      const variants=[
        ['distance 0','sgpd',16,2,0,/sgpd must contain exactly stock roll distance -1/],
        ['distance -32768','sgpd',16,2,0x8000,/sgpd must contain exactly stock roll distance -1/],
        ['group index zero','sbgp',16,4,0,/sbgp roll must map every AAC access unit/],
        ['group description 2','sbgp',16,4,2,/sbgp roll must map every AAC access unit/],
        ['group description max','sbgp',16,4,0xffffffff,/sbgp roll must map every AAC access unit/],
        ['description type renamed','sgpd',4,4,'rap ',/sgpd must contain exactly stock roll distance -1/],
        ['mapping type renamed','sbgp',4,4,'rap ',/sbgp roll must map every AAC access unit/],
        ['description version 255','sgpd',0,1,255,/audio sgpd roll version or flags/],
        ['mapping version 1','sbgp',0,1,1,/audio sbgp roll version or flags/],
        ['mapping flag 1','sbgp',3,1,1,/audio sbgp roll version or flags/],
        ['missing description','sgpd',-4,4,'free',/unexpected box: free/],
        ['missing map','sbgp',-4,4,'free',/unexpected box: free/],
        ['duplicate description','sbgp',-4,4,'sgpd',/duplicate sample tables/],
        ['one unit uncovered','sbgp',12,4,19,/sbgp roll must map every AAC access unit/],
        ['one excess unit','sbgp',12,4,21,/sbgp roll must map every AAC access unit/],
        ['two declared mapping rows','sbgp',8,4,2,/sbgp roll must map every AAC access unit/],
        ['description entry width','sgpd',8,4,4,/sgpd must contain exactly stock roll distance -1/],
        ['different description count','sgpd',12,4,2,/sgpd must contain exactly stock roll distance -1/],
        ['AAC size table count','stsz',8,4,19,/audio stsz count differs/],
        ['AAC sample entry index','stsc',16,4,2,/audio stsc invalid/],
        ['AAC inter-track byte overlap','stco',8,4,'video-first-offset',/video and AAC access unit byte ranges overlap|audio sample chunks overlap/],
        ['AAC alternative AudioSpecificConfig','esds',-1,2,0x1188,/audio decoder config must be AAC-LC stereo 48 kHz/],
      ] as const;
      for(const [name,box,offset,width,value,why] of variants) {
        const b=fs.readFileSync(original), x=fixtureMp4(b);
        const loc=box==='esds'?fixtureChild(b,fixtureChild(b,x.audio.stsd,'mp4a',8),'esds',28):fixtureChild(b,x.audio.stbl,box);
        let at=loc.body+offset;
        if(box==='esds') {
          at=b.indexOf(Buffer.from([0x11,0x90]),loc.body);
          expect(at).toBeLessThan(loc.end);
          expect(at).toBeGreaterThanOrEqual(loc.body);
        }
        if(value==='video-first-offset') b.writeUInt32BE(b.readUInt32BE(fixtureChild(b,x.video.stbl,'stco').body+8),at);
        else if(typeof value==='string') b.write(value,at,width,'ascii');
        else b.writeUIntBE(value,at,width);
        const file=path.join(temp(),`${role} AAC ${name}.mp4`);
        fs.writeFileSync(file,b);
        if(name==='distance 0')await payloads(file,original);
        await rejectAtBothGates(file,why,role);
        await expect(assertMovieReceipt({file,dims,frames,record:{...await hashRecord(file),presentation:real.presentation,audio:real.audio},
          packetLedger:ledger,expectedAudio:preparedAudio,randomAccess:[]})).rejects.toThrow(why);
      }
    },60000);
  }
  it('proves actual audio-only seeks against linear PCM with one preceding access unit, not direct entry',async()=>{
    for(const [role,dims] of [['master',muxDims],['hd',muxHd]] as const) {
      const file=p.movies[role], result=await proof(file,dims);
      const {stdout:linear}=await run('ffmpeg',[...STRICT,'-vn','-i',file,'-map','0:a:0','-c:a','pcm_s16le','-f','s16le','pipe:1']);
      expect(result.audio.seekPcm.map(({unit})=>unit)).toEqual([1,4,9,14]);
      for(const row of result.audio.seekPcm) {
        expect(row.isolatedPair).toBe(true);
        expect(row.sha256).toBe(sha256(linear.subarray(row.sample*4,(row.sample+1024)*4)));
      }
      const {packets}=await probe(file,['-select_streams','a:0','-show_packets','-show_data_hash','sha256','-show_entries','packet=pos,size,data_hash']);
      const unit=9, expected=linear.subarray(unit*4096,(unit+1)*4096);
      const noPreroll=await decodeAacAccessUnitWindow(file,unit,packets,undefined,0);
      const withPreroll=await decodeAacAccessUnitWindow(file,unit,packets);
      const differences=Array.from({length:2048},(_,i)=>Math.abs(noPreroll.readInt16LE(i*2)-expected.readInt16LE(i*2)));
      expect(withPreroll.equals(expected)).toBe(true);
      expect((await seekAacPcm(file,unit)).equals(expected)).toBe(true);
      expect(differences.filter(n=>n>0).length).toBeGreaterThan(1000);
      expect(Math.max(...differences)).toBeGreaterThan(100);
    }
  },15000);
  for(const role of ['master','hd'] as const) {
    it(`rejects forged, malformed and implicit MP4 sync samples in ${role}, including unchanged sequential decode and broken ordinary seek`,async()=>{
      const original=p.movies[role], dims=role==='master'?muxDims:muxHd, frames=muxDims.framesTotal;
      const real=await proof(original,dims), ledger=await videoPacketLedger(original,frames);
      expect(real.presentation.video.syncSamples).toEqual([1]);
      for(const [kind,value,why] of [
        ['shift',6,/stss sync rows do not match the true AVC IDR/],
        ['zero',0,/stss sync rows are not unique/],
        ['past-end',frames+1,/stss sync rows are not unique/],
        ['hidden table',0,/unexpected box: free/],
        ['table-size',2,/stss invalid sync row count or size/],
      ] as const) {
        const b=fs.readFileSync(original), stss=fixtureChild(b,fixtureMp4(b).video.stbl,'stss');
        expect(b.readUInt32BE(stss.body+4)).toBe(1);
        expect(b.readUInt32BE(stss.body+8)).toBe(1);
        if(kind==='hidden table')b.write('free',stss.start+4,4,'ascii');
        else b.writeUInt32BE(value,stss.body+(kind==='table-size'?4:8));
        const file=path.join(temp(),`${role} ${kind}.mp4`);fs.writeFileSync(file,b);
        if(kind==='shift') {
          await payloads(file,original);
          for(const index of [0,12]) {
            await expect(seekDecodedFrame(original,dims,index)).resolves.toMatchObject({index,sha256:expect.stringMatching(/^[0-9a-f]{64}$/)});
            await expect(seekDecodedFrame(file,dims,index)).rejects.toThrow(/Random access seek|ffmpeg/);
          }
        }
        await rejectAtBothGates(file,why,role);
        await expect(assertMovieReceipt({file,dims,frames,record:{...await hashRecord(file),presentation:real.presentation,audio:real.audio},
          packetLedger:ledger,expectedAudio:preparedAudio,randomAccess:[]})).rejects.toThrow(why);
      }
    },30000);
  }
  it('proves implicit all-sync for one true IDR and rejects a changed later IDR row in a multi-GOP file',async()=>{
    const make=async(n:number)=>{
      const f=path.join(temp(),'multiple IDR.mp4');
      await run('ffmpeg',[...STRICT,'-n','-f','lavfi','-i','testsrc2=s=128x72:r=60','-frames:v',String(n),
        '-c:v','libx264','-g','60','-flags:v','+cgop+bitexact','-fflags','+bitexact','-movflags','+faststart',
        '-video_track_timescale','60000',f]);
      return f;
    };
    const one=await make(1);
    expect(fs.readFileSync(one).includes(Buffer.from('stss'))).toBe(false);
    await expect(inspectVideoRandomAccess(one,1)).resolves.toMatchObject({sync:[1]});
    const f=await make(126), b=fs.readFileSync(f), at=b.indexOf('stss');
    await expect(inspectVideoRandomAccess(f,126)).resolves.toMatchObject({sync:[1,61,121]});
    expect(b.readUInt32BE(at+16)).toBe(61);
    for(const n of [1,62,121]) {
      const bad=path.join(temp(),'later sync mutation.mp4');
      b.writeUInt32BE(n,at+16);fs.writeFileSync(bad,b);
      await expect(videoPacketLedger(bad,126)).rejects.toThrow(/stss sync rows/);
    }
  },15000);
  it('uses ordinary pre-input seeks across multiple GOPs and matches the actual sequential frame at both sizes',async()=>{
    const n=188, selected=seekIndices(n);
    expect(selected).toEqual([0,12,45,102,156]);
    for(const [role,dims] of [['master',muxDims],['hd',muxHd]] as const) {
      const file=path.join(temp(),`longer ${role}.mp4`);
      await run('ffmpeg',[...STRICT,'-n','-f','lavfi','-i',`testsrc2=s=${dims.width}x${dims.height}:r=60`,
        '-frames:v',String(n),...encoderArguments(config())[role],'-fflags','+bitexact','-movflags','+faststart',
        '-video_track_timescale','60000',file]);
      const {sync}=await inspectVideoRandomAccess(file,n);
      expect(sync.length).toBeGreaterThanOrEqual(4);
      const want=new Map<number,string>();let index=0;
      for await(const frame of decodedVideo(file,dims,n)) {
        if(selected.includes(index))want.set(index,sha256(frame));
        index++;
      }
      for(const i of selected)await expect(seekDecodedFrame(file,dims,i)).resolves.toMatchObject({index:i,sha256:want.get(i)});
      const bytes=fs.readFileSync(file), stss=bytes.indexOf('stss');
      expect(bytes.readUInt32BE(stss+16)).toBe(sync[1]);
      bytes.writeUInt32BE(sync[1]+1,stss+16);
      const mutated=path.join(temp(),`later forged key ${role}.mp4`);fs.writeFileSync(mutated,bytes);
      await expect(videoPacketLedger(mutated,n)).rejects.toThrow(/stss sync rows do not match the true AVC IDR/);
    }
  },15000);
  it.skipIf(process.platform==='win32')('accepts a sparse extended mdat with co64, then refuses changed sync and an oversized moov before loading it',async()=>{
    const original=p.movies.master, b=fs.readFileSync(original), top={start:0,body:0,end:b.length};
    const ftyp=fixtureChild(b,top,'ftyp'), moov=fixtureChild(b,top,'moov'), mdat=fixtureChild(b,top,'mdat');
    const recurse=(start:number,end:number,delta:number):Buffer=>{
      const out:Buffer[]=[];
      for(let i=start;i<end;) {
        const size=b.readUInt32BE(i), type=b.toString('ascii',i+4,i+8), next=i+size;
        if(['moov','trak','mdia','minf','stbl'].includes(type)) {
          const inner=recurse(i+8,next,delta), head=Buffer.from(b.subarray(i,i+8));
          head.writeUInt32BE(8+inner.length,0);out.push(head,inner);
        } else if(type==='stco') {
          const n=b.readUInt32BE(i+12), wide=Buffer.alloc(16+n*8);
          wide.writeUInt32BE(wide.length);wide.write('co64',4);wide.writeUInt32BE(n,12);
          for(let j=0;j<n;j++)wide.writeBigUInt64BE(BigInt(b.readUInt32BE(i+16+4*j)+delta),16+8*j);
          out.push(wide);
        } else out.push(b.subarray(i,next));
        i=next;
      }
      return Buffer.concat(out);
    };
    const payloadAt=2**32+65536;
    const prefix=Buffer.concat([b.subarray(ftyp.start,ftyp.end),recurse(moov.start,moov.end,payloadAt-mdat.body)]);
    const extended=Buffer.alloc(16), payload=b.subarray(mdat.body,mdat.end);
    extended.writeUInt32BE(1);extended.write('mdat',4);
    extended.writeBigUInt64BE(BigInt(payloadAt+payload.length-prefix.length),8);
    const sparse=path.join(temp(),'sparse co64.mp4');
    const fd=fs.openSync(sparse,'wx');
    try {
      fs.writeSync(fd,prefix,0,prefix.length,0);
      fs.writeSync(fd,extended,0,extended.length,prefix.length);
      fs.writeSync(fd,payload,0,payload.length,payloadAt);
    } finally {fs.closeSync(fd);}
    expect(fs.statSync(sparse).size).toBeGreaterThan(2**32);
    expect(fs.statSync(sparse).blocks*512).toBeLessThan(1024*1024);
    const stock=await proof(original), big=await proof(sparse);
    expect(big.presentation.video).toEqual(stock.presentation.video);
    expect(big.presentation.audio.roll).toEqual(stock.presentation.audio.roll);
    expect(big.presentation.audio.sampleMapSha256).not.toEqual(stock.presentation.audio.sampleMapSha256);
    expect(big.audio).toEqual(stock.audio);
    expect(await videoPacketLedger(sparse,muxDims.framesTotal)).toBe(await videoPacketLedger(original,muxDims.framesTotal));
    await expect(seekDecodedFrame(sparse,muxDims,12)).resolves.toEqual(await seekDecodedFrame(original,muxDims,12));
    const rw=fs.openSync(sparse,'r+');
    try {
      const bad=Buffer.alloc(4);bad.writeUInt32BE(6);
      fs.writeSync(rw,bad,0,4,prefix.indexOf('stss')+12);
    } finally {fs.closeSync(rw);}
    await expect(proof(sparse)).rejects.toThrow(/stss sync rows do not match the true AVC IDR/);
    await expect(seekDecodedFrame(sparse,muxDims,0)).rejects.toThrow(/Random access seek|ffmpeg/);
    const huge=path.join(temp(),'oversized moov.mp4'), filler=fs.openSync(huge,'wx'), n=32*1024*1024+1+8;
    try {
      const head=Buffer.alloc(8);head.writeUInt32BE(n);head.write('moov',4);
      fs.writeSync(filler,b.subarray(ftyp.start,ftyp.end));
      fs.writeSync(filler,head);
      fs.ftruncateSync(filler,ftyp.end+n);
    } finally {fs.closeSync(filler);}
    await expect(inspectFinalPresentation(huge,muxDims,muxDims.framesTotal)).rejects.toThrow(/moov exceeds the bounded/);
  },15000);
  it('rejects a stream-copy wrong title without essence changes and an unexpected chapter on either output',async()=>{
    const d=temp(), chapters=path.join(d,'metadata.txt');
    fs.writeFileSync(chapters,';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=200\ntitle=Unapproved chapter\n');
    for(const role of ['master','hd'] as const)for(const kind of ['title','chapter'] as const) {
      const original=p.movies[role], file=path.join(d,`${role} ${kind}.mp4`);
      await run('ffmpeg',[...STRICT,'-n','-i',original,...(kind==='chapter'?['-f','ffmetadata','-i',chapters]:[]),
        '-map','0','-c','copy','-map_metadata','-1','-map_chapters',kind==='chapter'?'1':'-1',
        ...(kind==='title'?['-metadata','title=Another film']:[]),'-fflags','+bitexact',
        '-movflags','+faststart','-movie_timescale','48000','-video_track_timescale','60000',file]);
      const observed=JSON.parse((await run('ffprobe',['-v','error','-show_format','-show_chapters','-of','json',file])).stdout.toString());
      if(kind==='title') {
        expect(observed.format.tags.title).toBe('Another film');
        await payloads(file,original);
      } else expect(observed.chapters).toHaveLength(1);
      await rejectAtBothGates(file,kind==='title'?/user metadata must be empty/:
        /chapters|unexpected box: tref|expected exactly one video track and one audio track/,role);
    }
  },30000);
  it('proves explicit square-pixel 16:9 in both outputs, exact clocks and continuous normal playback',async()=>{
    const [main,hd]=await Promise.all([proof(p.movies.master,muxDims),proof(p.movies.hd,muxHd)]);
    for(const result of [main,hd])expect(result.presentation).toMatchObject({
      format:'mp4',timescale:48000,duration:19200,rate:1,volume:1,streamDispositions:{video:'default',audio:'default'},
      streamDisplayMatrix:false,video:{enabled:true,inMovie:true,mediaTimescale:60000,sampleAspectRatio:'1:1',displayAspectRatio:'16:9',
        colour:{primaries:1,transfer:1,matrix:1,fullRange:false},spsVui:{sampleAspectRatio:'1:1'},edit:{rate:1,segmentDuration:19200}},
      audio:{enabled:true,inMovie:true,mediaTimescale:48000,mediaDuration:20224,volume:1,edit:{rate:1,segmentDuration:19200,mediaStart:1024}},
    });
  });
  it('rejects the exact stream-copy 16:9 to 4:3 presentation mutation on both outputs, without altering payloads',async()=>{
    for(const [label,dims] of [['master',muxDims],['hd',muxHd]] as const) {
      const file=path.join(temp(),`4x3 ${label}.mp4`), original=p.movies[label];
      await run('ffmpeg',[...STRICT,'-n','-i',original,'-map','0','-c','copy','-aspect','4:3',
        '-movflags','+faststart','-movie_timescale','48000','-video_track_timescale','60000',file]);
      const meta=await probe(file,['-show_streams']);
      expect(meta.streams[0]).toMatchObject({width:dims.width,height:dims.height,sample_aspect_ratio:'3:4',display_aspect_ratio:'4:3'});
      await payloads(file,original);
      await rejectAtBothGates(file,/pasp sample aspect ratio must be 1:1/,label);
    }
  },15000);
  it('rejects the natural 4:3 fixture relabeled to 16:9 at both sizes without changing AVC, raw or AAC',async()=>{
    const base=await muxFixture(temp(),'none',96), audio=await audioProof(base.clip.files.aac,muxDims.framesTotal);
    for(const [label,dims] of [['master',base.dims],['hd',base.hd]] as const) {
      const file=path.join(temp(),`relabelled 16x9 ${label}.mp4`), original=base.movies[label];
      expect((await probe(original,['-show_streams'])).streams[0]).toMatchObject({sample_aspect_ratio:'1:1',display_aspect_ratio:'4:3'});
      await run('ffmpeg',[...STRICT,'-n','-i',original,'-map','0','-c','copy','-aspect','16:9',
        '-movflags','+faststart','-movie_timescale','48000','-video_track_timescale','60000',file]);
      expect((await probe(file,['-show_streams'])).streams[0]).toMatchObject({width:dims.width,height:dims.height,
        sample_aspect_ratio:'4:3',display_aspect_ratio:'16:9'});
      await payloads(file,original,audio);
      // A stretched display ratio alone cannot fix the wrong coded geometry.
      await rejectAtBothGates(file,/expected 16:9 coded geometry/,label,base);
    }
  },15000);
  for(const size of ['master','hd'] as const)for(const kind of ['disabled video track','zero audio track volume'] as const) {
    it(`rejects ${kind} in the ${size} mux even though AVC, rasters and AAC match`,async()=>{
      const original=p.movies[size], b=fs.readFileSync(original), file=path.join(temp(),`${size} ${kind}.mp4`);
      const x=fixtureMp4(b);
      let why;
      if(kind==='disabled video track'){
        expect(b.readUIntBE(x.video.tkhd+1,3)).toBe(3);
        b.writeUIntBE(0,x.video.tkhd+1,3);
        why=/video tkhd enabled\/in-movie/;
      }else{
        expect(b.readUInt16BE(x.audio.tkhd+36)).toBe(256);
        b.writeUInt16BE(0,x.audio.tkhd+36);
        why=/audio tkhd volume must be 1.0/;
      }
      fs.writeFileSync(file,b);
      await payloads(file,original);
      await rejectAtBothGates(file,why,size);
    },15000);
  }
  it('separately verifies both local delivery sizes, hashes, presentation, seeks, AVC and ready AAC without trusting the report',async()=>{
    const {coverage}=await proveEveryFrame(p);
    for(const [role,dims] of [['master',muxDims],['hd',muxHd]] as const) {
      const file=p.movies[role], frames=muxDims.framesTotal, state=await proof(file,dims);
      const record={...await hashRecord(file),presentation:state.presentation,audio:state.audio};
      const opts={file,dims,frames,record,packetLedger:await videoPacketLedger(file,frames),expectedAudio:preparedAudio,
        randomAccess:coverage.randomAccess[role]};
      await expect(assertMovieReceipt(opts)).resolves.toMatchObject({bytes:record.bytes,sha256:record.sha256,presentation:record.presentation});
      await expect(assertMovieReceipt({...opts,record:{...record,bytes:record.bytes+1}})).rejects.toThrow(/delivery bytes or SHA-256/);
      await expect(assertMovieReceipt({...opts,record:{...record,sha256:'f'.repeat(64)}})).rejects.toThrow(/delivery bytes or SHA-256/);
      await expect(assertMovieReceipt({...opts,record:{...record,presentation:{}}})).rejects.toThrow(/presentation does not match/);
      await expect(assertMovieReceipt({...opts,packetLedger:'e'.repeat(64)})).rejects.toThrow(/AVC ledger does not match/);
      await expect(assertMovieReceipt({...opts,randomAccess:undefined})).rejects.toThrow(/seek witness set missing or changed/);
      await expect(assertMovieReceipt({...opts,expectedAudio:{...preparedAudio,playbackPcmSha256:'d'.repeat(64)}}))
        .rejects.toThrow(/AAC packet or playback PCM proof changed/);
      await expect(assertMovieReceipt({...opts,record:{...record,audio:{...record.audio,seekPcm:[]}}}))
        .rejects.toThrow(/AAC packet or playback PCM proof changed/);
    }
  },15000);
  type Mutate=(b:Buffer,x:ReturnType<typeof fixtureMp4>)=>void;
  const variants:[string,RegExp,Mutate][]=[
    ['pasp missing',/expected exactly one pasp/, (b,x)=>{b.write('btrt',x.pasp.start+4);}],
    ['tkhd presentation width',/video tkhd width and height/, (b,x)=>{b.writeUInt32BE(96*65536,x.video.tkhd+76);}],
    ['tkhd presentation height',/video tkhd width and height/, (b,x)=>{b.writeUInt32BE(96*65536,x.video.tkhd+80);}],
    ['video tkhd flags 3 to 0 and default disposition 1 to 0',/video tkhd enabled\/in-movie/,
      (b,x)=>{expect(b.readUIntBE(x.video.tkhd+1,3)).toBe(3);b.writeUIntBE(0,x.video.tkhd+1,3);}],
    ['audio tkhd in-movie flag',/audio tkhd enabled\/in-movie/, (b,x)=>{b.writeUIntBE(1,x.audio.tkhd+1,3);}],
    ['audio tkhd alternate group',/audio tkhd layer or alternate group/, (b,x)=>{b.writeUInt16BE(0,x.audio.tkhd+34);}],
    ['video external data reference',/video self-contained data reference/, (b,x)=>{b.writeUInt32BE(0,x.video.url);}],
    ['audio external data reference',/audio self-contained data reference/, (b,x)=>{b.writeUInt32BE(0,x.audio.url);}],
    ['audio tkhd volume 1.0 to 0.0',/audio tkhd volume must be 1.0/,
      (b,x)=>{expect(b.readUInt16BE(x.audio.tkhd+36)).toBe(256);b.writeUInt16BE(0,x.audio.tkhd+36);}],
    ['video tkhd rotation and display matrix side data',/video tkhd matrix/,
      (b,x)=>{b.writeInt32BE(0,x.video.tkhd+40);b.writeInt32BE(65536,x.video.tkhd+44);
        b.writeInt32BE(-65536,x.video.tkhd+52);b.writeInt32BE(0,x.video.tkhd+56);}],
    ['video tkhd horizontal flip',/video tkhd matrix/, (b,x)=>{b.writeInt32BE(-65536,x.video.tkhd+40);}],
    ['audio tkhd matrix',/audio tkhd matrix/, (b,x)=>{b.writeInt32BE(1,x.audio.tkhd+40);}],
    ['mvhd matrix',/mvhd matrix/, (b,x)=>{b.writeInt32BE(1,x.mvhd+36);}],
    ['mvhd rate',/mvhd playback rate must be 1.0/, (b,x)=>{b.writeUInt32BE(32768,x.mvhd+20);}],
    ['mvhd volume',/mvhd volume must be 1.0/, (b,x)=>{b.writeUInt16BE(0,x.mvhd+24);}],
    ['mvhd timescale',/mvhd timescale or duration/, (b,x)=>{b.writeUInt32BE(24000,x.mvhd+12);}],
    ['mvhd duration',/mvhd timescale or duration/, (b,x)=>{b.writeUInt32BE(19201,x.mvhd+16);}],
    ['video tkhd duration',/video tkhd ID or duration/, (b,x)=>{b.writeUInt32BE(19201,x.video.tkhd+20);}],
    ['audio tkhd duration',/audio tkhd ID or duration/, (b,x)=>{b.writeUInt32BE(19201,x.audio.tkhd+20);}],
    ['video mdhd timescale',/video mdhd timescale or duration/, (b,x)=>{b.writeUInt32BE(30000,x.video.mdhd+12);}],
    ['video mdhd duration',/video mdhd timescale or duration/, (b,x)=>{b.writeUInt32BE(24001,x.video.mdhd+16);}],
    ['audio mdhd timescale',/audio mdhd timescale or duration/, (b,x)=>{b.writeUInt32BE(24000,x.audio.mdhd+12);}],
    ['audio mdhd duration',/audio mdhd timescale or duration/, (b,x)=>{b.writeUInt32BE(20225,x.audio.mdhd+16);}],
    ['video elst shifts the selected span',/video elst media start would trim or shift/, (b,x)=>{b.writeInt32BE(-1,x.video.elst+12);}],
    ['video elst trims the movie',/video elst segment duration/, (b,x)=>{b.writeUInt32BE(18400,x.video.elst+8);}],
    ['video elst repeats or inserts an empty edit',/video elst must have exactly one continuous edit/, (b,x)=>{b.writeUInt32BE(2,x.video.elst+4);}],
    ['audio elst media rate',/audio elst playback rate/, (b,x)=>{b.writeInt32BE(0,x.audio.elst+16);}],
    ['audio elst changes priming',/audio elst media start would trim or shift/, (b,x)=>{b.writeInt32BE(1000,x.audio.elst+12);}],
    ['audio elst playable duration',/audio elst segment duration/, (b,x)=>{b.writeUInt32BE(19201,x.audio.elst+8);}],
    ['colr primaries',/colr must explicitly declare BT.709/, (b,x)=>{b.writeUInt16BE(6,x.colr.body+4);}],
    ['colr transfer',/colr must explicitly declare BT.709/, (b,x)=>{b.writeUInt16BE(6,x.colr.body+6);}],
    ['colr matrix',/colr must explicitly declare BT.709/, (b,x)=>{b.writeUInt16BE(6,x.colr.body+8);}],
    ['colr full range',/colr must explicitly declare BT.709/, (b,x)=>{b.writeUInt8(0x80,x.colr.body+10);}],
    ['stray text handler',/no stray tracks/, (b,x)=>{b.write('text',x.audio.hdlr+8);}],
  ];
  for(const [label,why,edit] of variants)it(`rejects only changed ${label}`,async()=>{
    const b=fs.readFileSync(p.movies.master), file=path.join(temp(),'mutated header.mp4');
    edit(b,fixtureMp4(b));fs.writeFileSync(file,b);
    if(label.includes('default disposition')) {
      const {streams}=await probe(file,['-show_streams']);
      expect(streams[0].disposition.default).toBe(0);
    }
    if(label.includes('rotation')) {
      const {streams}=await probe(file,['-show_streams']);
      expect(streams[0].side_data_list).toEqual(expect.arrayContaining([expect.objectContaining({side_data_type:'Display Matrix'})]));
    }
    if(label.includes('volume 1.0 to 0.0')) {
      expect(await videoPacketLedger(file,muxDims.framesTotal)).toBe(await videoPacketLedger(p.movies.master,muxDims.framesTotal));
      expect(await audioProof(file,muxDims.framesTotal)).toMatchObject({
        packetSha256:preparedAudio.packetSha256,playbackPcmSha256:preparedAudio.playbackPcmSha256,
      });
    }
    await rejectAtBothGates(file,why);
  });
  for(const role of ['video','audio'])it(`rejects a remux with a second ${role} track`,async()=>{
    const file=path.join(temp(),'extra track.mp4');
    await run('ffmpeg',[...STRICT,'-n','-i',p.movies.master,'-map','0','-map',role==='video'?'0:v:0':'0:a:0',
      '-c','copy','-movflags','+faststart','-movie_timescale','48000','-video_track_timescale','60000',file]);
    await rejectAtBothGates(file,/exactly one video track and one audio track/);
  });
  for(const [key,val,why] of [
    ['sample_aspect_ratio','4/3',/SPS VUI sample aspect ratio must be 1:1/],
    ['colour_primaries','6',/SPS VUI primaries, transfer and matrix must be BT.709/],
    ['transfer_characteristics','6',/SPS VUI primaries, transfer and matrix must be BT.709/],
    ['matrix_coefficients','6',/SPS VUI primaries, transfer and matrix must be BT.709/],
    ['video_full_range_flag','1',/SPS VUI range must be limited/],
  ] as const)it(`rejects changed SPS-only VUI field ${key}`,async()=>{
    const file=path.join(temp(),'mutated SPS.mp4'), donor=path.join(temp(),'SPS donor.mp4');
    await run('ffmpeg',[...STRICT,'-n','-i',p.movies.master,'-map','0','-c','copy',
      '-bsf:v',`h264_metadata=${key}=${val}`,'-movflags','+faststart','-movie_timescale','48000','-video_track_timescale','60000',donor]);
    const current=fs.readFileSync(p.movies.master), changed=fs.readFileSync(donor);
    const a=fixtureMp4(current).avcC, b=fixtureMp4(changed).avcC;
    expect(changed.readUInt16BE(b.body+6)).toBe(current.readUInt16BE(a.body+6));
    changed.copy(current,a.body+8,b.body+8,b.body+8+changed.readUInt16BE(b.body+6));
    fs.writeFileSync(file,current);
    await rejectAtBothGates(file,why);
  });
});
