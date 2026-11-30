import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { FINISH_ROOT, argumentsOf, namesFor } from '../tools/desktop-finish.mjs';
import { bandGraph, encoderArguments, ptsGrid, rawSize, readRawFrames, run, STRICT } from '../tools/lib/desktop-finish-media.mjs';
import { CAPTURE_MANIFEST_SHA256, FROZEN_ENGINE, acceptedCaptureGate, assertPinnedCaptureGates, calibratedFloor, captureProof, claimCaptureRead, claimFinish, cueWitnesses, hashRecord, inputFiles, manifestAt, partsText, publishRecord, splitFile, verifyInputs } from '../tools/lib/desktop-finish-custody.mjs';
import { claimDesktopFolder } from '../tools/lib/desktop-lock.mjs';
import { exactStripBlend, metricGate, regionMetrics, sameTop, samplePlan } from '../tools/lib/desktop-finish-qa.mjs';
import { config } from '../tools/lib/paths.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const temps:string[]=[];
function temp(){ const d=fs.mkdtempSync(path.join(os.tmpdir(),'finish test ')); temps.push(d); return d; }
afterEach(()=>{for(const d of temps.splice(0))fs.rmSync(d,{recursive:true,force:true});});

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
    expect(()=>argumentsOf(['--capture','c','--rehearsal','--upload'])).toThrow(/rehearsal/i);
    expect(()=>argumentsOf(['--capture','c','--accept-provisional-gate','123'])).toThrow(/exact 64-character/);
    expect(argumentsOf(['--capture','c','--accept-provisional-gate','F'.repeat(64)]).acceptedGate).toBe('f'.repeat(64));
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
  it('never replaces another process’s finish lock',async()=>{
    const d=temp(),lock=path.join(d,'finish.lock'),unlock=await claimFinish(d);
    const before=fs.readFileSync(lock,'utf8');
    await expect(claimFinish(d)).rejects.toThrow(/Finish folder is already in use/);
    expect(fs.readFileSync(lock,'utf8')).toBe(before);
    await unlock();
    expect(fs.existsSync(lock)).toBe(false);
  });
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
    expect(fs.existsSync(lock)).toBe(false);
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
    const lockedCommit='a'.repeat(40), reportSha256='b'.repeat(64), other='c'.repeat(64);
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
    await expect(manifestAt(root,cfg,cut,path.join(root,relative))).resolves.toMatchObject({
      absoluteFloor:mf.calibration.floorDb,mf:{captureManifestSha256:CAPTURE_MANIFEST_SHA256},
    });
    const d=temp(), file=path.join(d,'finish.json');
    fs.writeFileSync(file,JSON.stringify({...mf,captureManifestSha256:'0'.repeat(64)}));
    await expect(manifestAt(root,cfg,cut,file)).rejects.toThrow(/frozen READY capture manifest/);
    fs.writeFileSync(file,JSON.stringify({...mf,identity:{...mf.identity,engine:'4c711b8d6f06f3f4'}}));
    await expect(manifestAt(root,cfg,cut,file)).rejects.toThrow(/picture identity mismatch/);
    fs.writeFileSync(file,JSON.stringify({...mf,identity:{...mf.identity,units:{...mf.identity.units,ribs:'0'.repeat(16)}}}));
    await expect(manifestAt(root,cfg,cut,file)).rejects.toThrow(/picture identity mismatch/);
    fs.writeFileSync(file,JSON.stringify({...mf,cloudProof:{...mf.cloudProof,engine:'4c711b8d6f06f3f4'}}));
    await expect(manifestAt(root,cfg,cut,file)).rejects.toThrow(/cloud strip proof/);
    fs.writeFileSync(file,JSON.stringify({...mf,calibration:{...mf.calibration,engine:'4c711b8d6f06f3f4'}}));
    await expect(manifestAt(root,cfg,cut,file)).rejects.toThrow(/calibration is not bound/);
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
