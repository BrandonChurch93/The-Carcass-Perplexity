import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINISH_ROOT, argumentsOf, main, namesFor, publishJournal } from '../tools/desktop-finish.mjs';
import { audioProof, bandGraph, encoderArguments, exactCaptureToolVersions, finishArguments, inspectMediaTools, ptsGrid, rawin, rawSize,
  readRawFrames, recheckMediaTools, run, STRICT, videoAndPackets } from '../tools/lib/desktop-finish-media.mjs';
import { CAPTURE_MANIFEST_SHA256, FINISH_BLOCK_END, FINISH_BLOCK_START, FROZEN_ENGINE, FROZEN_READY_COMMIT, acceptedCaptureGate,
  acceptedOrderGate, assertPinnedCaptureGates, calibratedFloor, captureProof, claimCaptureRead, claimFinish, cueWitnesses,
  exclusiveStage, finishOrderDigest, hashRecord, inputFiles, manifestAt, parseFinishOrderBlock, partsText, publishRecord, splitFile,
  validateFinishPaths, verifyAcceptedGateFiles, verifyInputs } from '../tools/lib/desktop-finish-custody.mjs';
import { claimDesktopFolder } from '../tools/lib/desktop-lock.mjs';
import { compareDecks, exactStripBlend, metricGate, proveEveryFrame, proveExactPackets, proveOutput,
  regionMetrics, sameTop, samplePlan } from '../tools/lib/desktop-finish-qa.mjs';
import { config } from '../tools/lib/paths.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const temps:string[]=[];
function temp(){ const d=fs.mkdtempSync(path.join(os.tmpdir(),'finish test ')); temps.push(d); return d; }
afterEach(()=>{vi.restoreAllMocks();for(const d of temps.splice(0))fs.rmSync(d,{recursive:true,force:true});});
const auditedManifestSha='b50d2516a013aedbc30cfc569e91e435efac21c4debc2febcf94ab976caccc9c';
const sha256=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const orderBlock=(backend='d3d11',gate='a'.repeat(64))=>
  [FINISH_BLOCK_START,`ACCEPTED_CAPTURE_DIR: $W/capture-${backend}`,`ACCEPTED_GATE_REPORT_SHA256: ${gate}`,FINISH_BLOCK_END].join('\n');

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

const muxDims={width:128,height:96,first:0,last:23,framesTotal:24}, muxHd={width:64,height:48};
const muxBand={width:128,height:32,y:64};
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
async function muxFixture(d:string,fault:string) {
  const {width:w,height:h,framesTotal:n}=muxDims;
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
  const clip={band:muxBand,files:{
    colour:await lossless('colour',colours,muxBand),
    alpha:await lossless('alpha',alphas,muxBand),
    aac:await tune('approved audio'),
  }};
  const files=await Promise.all(chunks.map((c,i)=>lossless(`capture ${i}`,source.slice(c.first,c.last+1),muxDims)));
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
  await run('ffmpeg',finishArguments({cfg:config(),dimensions:muxDims,hd:muxHd,band:muxBand,clip:actualFiles,movies,samples:muxSamples.positions,audit}),
    {input:Buffer.concat(actualSource)});
  return {movies,clip,files,chunks,dims:muxDims,hd:muxHd,samples:muxSamples,cfg:config(),stage:d,timing:muxTiming};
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
  it('refuses a substituted READY commit or input digest despite otherwise valid JSON',async()=>{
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
    expect(parseFinishOrderBlock(valid+'\r\n')).toEqual({directory:'capture-d3d11',backend:'d3d11',gateReportSha256:'a'.repeat(64)});
    await expect(main(['--check-order-block',file])).resolves.toMatch(/FINISH ORDER BLOCK: OK/);
    const lines=valid.split('\n');
    for(const bad of [
      valid.replace('$W/capture-d3d11','<ACCEPTED_CAPTURE_DIR>'),
      valid.replace('a'.repeat(64),'A'.repeat(64)),
      valid.replace('capture-d3d11','capture-d3d11-cure-1'),
      valid.replace('capture-d3d11','../capture-d3d11'),
      [...lines.slice(0,3),'ACCEPTED_EXTRA: yes',lines[3]].join('\n'),
      [...lines,'ACCEPTED_EXTRA: yes'].join('\n'),
      [lines[0],lines[2],lines[1],lines[3]].join('\n'),
      [lines[0],lines[2],lines[3]].join('\n'),
      valid+'\nfoo',
      valid+' ',
      valid+'\n  \n',
    ]) expect(()=>parseFinishOrderBlock(bad)).toThrow(/exactly the filled/);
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
    const toolSha=sha256(git('ls-tree','-r','-z','HEAD','--','tools')), pins=`FINISH-MANIFEST-SHA256: ${auditedManifestSha}\nFINISH-TOOLS-SHA256: ${toolSha}`;
    const make=(subject:string, body:string)=>{
      git('commit','--allow-empty','-qm',subject,'-m',body);
      const head=git('rev-parse','HEAD').trim();
      git('update-ref','refs/remotes/origin/main',head);
      return head;
    };
    const good=make('FINISH: synthetic valid order',pins+'\n\n'+orderBlock());
    await expect(finishOrderDigest(d,good)).resolves.toMatchObject({commit:good,sha256:auditedManifestSha,toolsSha256:toolSha});
    make('Status: fixture progress','This is not an order.');
    git('checkout','-q','--detach',good);
    await expect(finishOrderDigest(d,good)).resolves.toMatchObject({commit:good});
    fs.writeFileSync(tool,'modified checkout\n');
    await expect(finishOrderDigest(d,good)).rejects.toThrow(/not clean/);
    git('checkout','--','tools/one.mjs');
    git('checkout','-q','main');
    const dupe=make('FINISH: duplicate manifest pin',pins+'\nFINISH-MANIFEST-SHA256: '+auditedManifestSha+'\n\n'+orderBlock());
    await expect(finishOrderDigest(d,dupe)).rejects.toThrow(/exactly one FINISH-MANIFEST-SHA256/);
    const malformed=make('FINISH: malformed manifest pin',pins.replace(auditedManifestSha,'invalid')+'\n\n'+orderBlock());
    await expect(finishOrderDigest(d,malformed)).rejects.toThrow(/exactly one FINISH-MANIFEST-SHA256/);
    const selfPinned=make('FINISH: alternate manifest pin',pins.replace(auditedManifestSha,'a'.repeat(64))+'\n\n'+orderBlock());
    await expect(finishOrderDigest(d,selfPinned)).rejects.toThrow(/independently audited FINISH manifest SHA-256/);
    fs.writeFileSync(tool,'replacement tool\n');git('add','tools');
    const forged=make('FINISH: foreign tool tree',pins+'\n\n'+orderBlock());
    await expect(finishOrderDigest(d,forged)).rejects.toThrow(/exact independently audited tracked tools/);
    make('HALT: newer named order','Do not run.');
    git('checkout','-q','--detach',good);
    await expect(finishOrderDigest(d,good)).rejects.toThrow(/newest first-parent FINISH order/);
  },15000);
  it('matches ordered completed gate, or the one explicitly accepted provisional gate, to the actual numbered READY bytes',()=>{
    const d=temp(), backend='d3d11', gateFile=(n:number,verdict:string)=>{
      const where=path.join(d,`gate-${backend}-${n}`); fs.mkdirSync(where);
      const bytes=JSON.stringify({schema:'the-carcass/desktop-gate/v1',backend,rehearsal:false,verdict,captureAllowed:true,
        identity:{commit:FROZEN_READY_COMMIT,engine:FROZEN_ENGINE},manifestSha256:CAPTURE_MANIFEST_SHA256});
      fs.writeFileSync(path.join(where,'report.json'),bytes);
      return sha256(bytes);
    };
    const lookup=gateFile(3,'LOOK'), pass=gateFile(4,'PASS');
    const gate={reportSha256:pass,gateVerdict:'PASS'}, receipt={backend,currentGate:gate}, complete={backend,gate};
    const explicit={backend,gateReportSha256:lookup}, good={backend,gateReportSha256:pass};
    const chunks=[{provisional:true,gateReportSha256:lookup}];
    expect(acceptedOrderGate(good,receipt,complete,complete,[])).toBeNull();
    expect(()=>acceptedOrderGate(good,receipt,complete,complete,chunks)).toThrow(/exact gate report SHA-256/);
    expect(acceptedOrderGate(explicit,receipt,complete,complete,chunks)).toBe(lookup);
    expect(verifyAcceptedGateFiles(d,explicit,gate,lookup)).toEqual({[lookup]:'gate-d3d11-3',[pass]:'gate-d3d11-4'});
    fs.appendFileSync(path.join(d,'gate-d3d11-3','report.json'),'\n');
    expect(()=>verifyAcceptedGateFiles(d,explicit,gate,lookup)).toThrow(/preserved numbered READY gate reports/);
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
    expect(()=>exactCaptureToolVersions(tools,old,old)).not.toThrow();
    expect(()=>exactCaptureToolVersions(tools,{...old,ffmpeg:'ffmpeg version replacement'},old)).toThrow(/exact build strings/);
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
  it('pins the initial, current and per-chunk gates to the exact READY commit and full manifest',()=>{
    const lockedCommit=FROZEN_READY_COMMIT, reportSha256='b'.repeat(64), other='c'.repeat(64);
    const pin={lockedCommit,captureManifestSha256:CAPTURE_MANIFEST_SHA256};
    const gate={commit:lockedCommit,manifestSha256:CAPTURE_MANIFEST_SHA256,reportSha256};
    const row={gateCommit:lockedCommit,gateManifestSha256:CAPTURE_MANIFEST_SHA256,gateReportSha256:reportSha256};
    const receipt={initialGate:gate,currentGate:gate};
    expect(()=>assertPinnedCaptureGates({receipt,chunks:[row]},pin)).not.toThrow();
    expect(()=>assertPinnedCaptureGates({receipt,chunks:[row]},null)).toThrow(/frozen READY capture pin/);
    expect(()=>assertPinnedCaptureGates({receipt:{...receipt,initialGate:{...gate,manifestSha256:other}},chunks:[row]},pin)).toThrow(/Initial or current gate/);
    expect(()=>assertPinnedCaptureGates({receipt:{...receipt,currentGate:{...gate,commit:'d'.repeat(40)}},chunks:[row]},pin)).toThrow(/Initial or current gate/);
    expect(()=>assertPinnedCaptureGates({receipt,chunks:[{...row,gateManifestSha256:other}]},pin)).toThrow(/different READY commit or capture manifest/);
    expect(()=>assertPinnedCaptureGates({receipt,chunks:[{...row,gateCommit:'d'.repeat(40)}]},pin)).toThrow(/different READY commit or capture manifest/);
  });
  it('accepts the frozen production manifest and refuses a different full capture manifest or engine',async()=>{
    const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
    const relative='handoff/desktop/finish.json', mf=read(relative), cfg=config(), cut=read('cut/CUTLIST.json');
    expect(mf.identity.engine).toBe(FROZEN_ENGINE);
    await expect(manifestAt(root,cfg,cut,path.join(root,relative),{authorizedSha256:auditedManifestSha})).resolves.toMatchObject({
      absoluteFloor:mf.calibration.floorDb,mf:{captureManifestSha256:CAPTURE_MANIFEST_SHA256},
    });
    const d=temp(), file=path.join(d,'finish.json');
    const check=async (data:object, pattern:RegExp)=>{
      fs.writeFileSync(file,JSON.stringify(data));
      const {sha256}=await hashRecord(file);
      await expect(manifestAt(root,cfg,cut,file,{authorizedSha256:sha256})).rejects.toThrow(pattern);
    };
    await check({...mf,captureManifestSha256:'0'.repeat(64)},/frozen READY capture manifest/);
    await check({...mf,identity:{...mf.identity,engine:'4c711b8d6f06f3f4'}},/picture identity mismatch/);
    await check({...mf,identity:{...mf.identity,units:{...mf.identity.units,ribs:'0'.repeat(16)}}},/picture identity mismatch/);
    await check({...mf,cloudProof:{...mf.cloudProof,engine:'4c711b8d6f06f3f4'}},/cloud strip proof/);
    await check({...mf,calibration:{...mf.calibration,engine:'4c711b8d6f06f3f4'}},/calibration is not bound/);
    await check({...mf,lockedCommit:'a'.repeat(40)},/frozen READY capture manifest/);
    await check({...mf,production:{...mf.production,assets:{...mf.production.assets,aac:{...mf.production.assets.aac,sha256:'b'.repeat(64)}}}},/exact frozen private release records/);
  });
  it('refuses wrong same-length assets and non-COMPLETE capture receipts',async()=>{
    const d=temp();const assets:Record<string,unknown>={};
    for(const key of ['colour','alpha','aac']){
      const name=`test-${key}.mp4`,f=path.join(d,name);fs.writeFileSync(f,'proof');assets[key]={name,...await hashRecord(f)};
    }
    await expect(verifyInputs(d,{assets})).resolves.toMatchObject({aac:path.join(d,'test-aac.mp4')});
    fs.writeFileSync(path.join(d,'test-aac.mp4'),'wrong');
    await expect(verifyInputs(d,{assets})).rejects.toThrow(/SHA-256 mismatch/);
    for(const f of ['capture-run.json','inventory.json','capture-report.json'])fs.writeFileSync(path.join(d,f),'{}');
    await expect(captureProof(d,root,config(),{frameCount:11861},false)).rejects.toThrow(/COMPLETE/);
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
      rehearsal:true,preparedAudio,loudness:false})).rejects.toThrow(/AAC packet payload, order, timeline PCM/);
  },30000);
});
