import fs from 'node:fs';
import path from 'node:path';
import { need } from './desktop-proof.mjs';

const MOVIE_SCALE=48000, VIDEO_SCALE=60000, FRAME_DURATION=1000, AUDIO_FRAME=800, PRIMING=1024;
const UNITY=0x10000, VOLUME_ONE=0x0100;
const MATRIX=[UNITY,0,0,0,UNITY,0,0,0,0x40000000];
const MAX_MOOV=32*1024*1024;

function boxHeader(b,at,end,base,check) {
  check(b.length>=8,'truncated box header');
  const kind=b.toString('latin1',4,8), short=b.readUInt32BE(0), extended=short===1;
  check(!extended||b.length>=16,`${kind} truncated extended size`);
  const bytes=extended?Number(b.readBigUInt64BE(8)):short, header=extended?16:8;
  check(Number.isSafeInteger(bytes)&&bytes>=header&&bytes<=end-at,`${kind} invalid box size`);
  return {kind,at,body:at+header,end:at+bytes,base};
}

function boxes(b,at,end,check) {
  const out=[];
  while(at<end) {
    check(out.length<64,'too many sibling presentation boxes');
    const box=boxHeader(b.subarray(at,Math.min(end,at+16)),at,end,b,check);
    out.push(box);
    at=box.end;
  }
  return out;
}

function data(box) { return box.base.subarray(box.body,box.end); }
function children(box,skip,check) {
  check(box.body+skip<=box.end,`${box.kind} truncated contents`);
  return boxes(box.base,box.body+skip,box.end,check);
}
function one(rows,kind,check) {
  const matches=rows.filter(b=>b.kind===kind);
  check(matches.length===1,`expected exactly one ${kind} box`);
  return matches[0];
}
function only(rows,allowed,label,check) {
  check(rows.every(b=>allowed.includes(b.kind)),`${label} has an unexpected box: ${rows.find(b=>!allowed.includes(b.kind))?.kind}`);
}

async function moovBytes(file,check) {
  const fd=await fs.promises.open(file,'r');
  const read=async(at,size)=>{
    const b=Buffer.alloc(size);
    for(let n=0;n<size;) {
      const {bytesRead}=await fd.read(b,n,size-n,at+n);
      check(bytesRead>0,'truncated file');
      n+=bytesRead;
    }
    return b;
  };
  try {
    const {size}=await fd.stat(), top=[];
    let moov;
    for(let at=0;at<size;) {
      check(top.length<16,'too many top-level boxes');
      const b=boxHeader(await read(at,Math.min(16,size-at)),at,size,null,check);
      top.push(b.kind);
      check(['ftyp','moov','free','mdat'].includes(b.kind),`unsupported top-level ${b.kind} box`);
      if(b.kind==='moov') {
        check(!moov&&!top.includes('mdat'),'expected one fast-start moov before mdat');
        check(b.end-b.body<=MAX_MOOV,'moov exceeds the bounded presentation metadata size');
        moov=await read(b.body,b.end-b.body);
      }
      at=b.end;
    }
    check(top[0]==='ftyp'&&top.filter(t=>t==='ftyp').length===1&&moov&&top.filter(t=>t==='mdat').length===1,
      'expected one ftyp, one fast-start moov, and one mdat');
    return moov;
  } finally { await fd.close(); }
}

function full(b,label,check,versions=[0],flags=0) {
  check(b.length>=4&&versions.includes(b[0])&&b.readUIntBE(1,3)===flags,`${label} version or flags`);
  return b[0];
}
function number64(b,at,signed,check) {
  const n=Number(signed?b.readBigInt64BE(at):b.readBigUInt64BE(at));
  check(Number.isSafeInteger(n),'64-bit clock value outside exact integer range');
  return n;
}
function matrix(b,at,label,check) {
  check(MATRIX.every((n,i)=>b.readInt32BE(at+i*4)===n),`${label} matrix must be identity with no rotation, translation or flip`);
  return [...MATRIX];
}
function clock(b,label,tail,check) {
  const v=full(b,label,check,[0,1]), at=v===1?20:12, q=v===1?32:20;
  check(b.length===q+tail,`${label} size`);
  return {q,scale:b.readUInt32BE(at),duration:v===1?number64(b,at+4,false,check):b.readUInt32BE(at+4)};
}
function edits(box,duration,mediaStart,label,check) {
  const entries=children(box,0,check);
  only(entries,['elst'],label,check);
  const b=data(one(entries,'elst',check)), v=full(b,`${label} elst`,check,[0,1]);
  check(b.length===(v?28:20)&&b.readUInt32BE(4)===1,`${label} elst must have exactly one continuous edit`);
  const segment=v?number64(b,8,false,check):b.readUInt32BE(8);
  const start=v?number64(b,16,true,check):b.readInt32BE(12);
  const rate=b.readInt32BE(v?24:16);
  check(segment===duration,`${label} elst segment duration must equal the movie duration`);
  check(start===mediaStart,`${label} elst media start would trim or shift playback`);
  check(rate===UNITY,`${label} elst playback rate must be 1.0`);
  return {segmentDuration:segment,mediaStart:start,rate:1};
}
function timeRows(box,label,count,check) {
  const b=data(box);
  full(b,label,check);
  check(b.length>=8&&b.length===8+8*b.readUInt32BE(4)&&b.readUInt32BE(4)<=count,`${label} invalid timing rows`);
  return Array.from({length:b.readUInt32BE(4)},(_,i)=>[b.readUInt32BE(8+i*8),b.readUInt32BE(12+i*8)]);
}
function compositionStart(stbl,count,check) {
  const stts=timeRows(one(stbl,'stts',check),'video stts',count,check);
  check(stts.every(([run,tick])=>run>0&&tick===FRAME_DURATION)&&stts.reduce((n,[run])=>n+run,0)===count,
    'video stts must describe each frame on the exact decode grid');
  const ctts=stbl.filter(b=>b.kind==='ctts');
  check(ctts.length<=1,'video ctts duplicate composition table');
  if(!ctts.length)return {mediaStart:0,headerDuration:count*FRAME_DURATION};
  const pts=[];
  for(const [run,offset] of timeRows(ctts[0],'video ctts',count,check)) {
    check(run>0&&run<=count-pts.length&&offset%FRAME_DURATION===0&&offset<=count*FRAME_DURATION,'video ctts invalid composition offset');
    for(let i=0;i<run;i++)pts.push(pts.length*FRAME_DURATION+offset);
  }
  const mediaStart=pts[0], ordered=[...pts].sort((a,b)=>a-b);
  check(pts.length===count&&[0,1000,2000].includes(mediaStart)&&ordered.every((p,i)=>p===mediaStart+i*FRAME_DURATION),
    'video ctts must describe a complete composition grid with only stock decode-reorder lead');
  // Stock movenc records mdhd.end minus the minimum composition offset
  // observed through decode timestamp zero. This can differ from the
  // actual shown span, which the single exact edit and the grid establish.
  const offsets=pts.slice(0,mediaStart/FRAME_DURATION+1).map((p,i)=>p-i*FRAME_DURATION);
  const headerDuration=mediaStart+count*FRAME_DURATION-Math.min(...offsets);
  return {mediaStart,headerDuration};
}
function audioTiming(stbl,n,check) {
  const count=Math.ceil((n+PRIMING)/1024);
  const stts=timeRows(one(stbl,'stts',check),'audio stts',count,check);
  let packets=0,ticks=0;
  for(const [run,tick] of stts) {
    check(run>0&&run<=count-packets&&tick>0&&tick<=1024&&(tick===1024||run===1&&packets+run===count),
      'audio stts must describe full AAC units and only the final padding trim');
    packets+=run;ticks+=run*tick;
  }
  check(packets===count&&ticks===n+PRIMING,'audio stts length does not match playback plus AAC priming');
}

function spsVui(nal,check) {
  check(nal.length>=5&&(nal[0]&31)===7,'avcC SPS NAL missing');
  const rbsp=[];
  let zeros=0,index=0;
  for(let i=1;i<nal.length;i++) {
    const b=nal[i];
    if(zeros===2&&b===3) {
      check(i+1<nal.length&&nal[i+1]<=3,'SPS invalid emulation-prevention byte');
      zeros=0;continue;
    }
    rbsp.push(b);zeros=b===0?zeros+1:0;
  }
  const get=(n=1)=>{
    check(index+n<=rbsp.length*8,'truncated SPS VUI');
    let val=0;
    for(let i=0;i<n;i++,index++)val=2*val+((rbsp[index>>3]>>(7-(index&7)))&1);
    return val;
  };
  const ue=()=>{
    let z=0;
    while(!get())check(++z<=31,'invalid SPS Exp-Golomb value');
    return 2**z-1+get(z);
  };
  const se=()=>{const v=ue();return v%2?(v+1)/2:-v/2;};
  const profile=get(8);get(16);ue();
  if([44,83,86,100,110,118,122,128,134,135,138,139,144,244].includes(profile)) {
    const chroma=ue();
    check(chroma<=3,'SPS chroma format');
    if(chroma===3)get();
    ue();ue();get();
    if(get())for(let i=0;i<(chroma===3?12:8);i++)if(get()) {
      let next=8,last=8;
      for(let j=0;j<(i<6?16:64);j++) {
        if(next)next=(last+se()+256)&255;
        if(next)last=next;
      }
    }
  }
  ue();
  const poc=ue();
  check(poc<=2,'SPS picture order count type');
  if(poc===0)ue();
  if(poc===1) {
    get();se();se();
    const cycle=ue();check(cycle<=255,'SPS picture order cycle');
    for(let i=0;i<cycle;i++)se();
  }
  ue();get();ue();ue();
  if(!get())get();
  get();
  if(get())for(let i=0;i<4;i++)ue();
  check(get()===1&&get()===1,'SPS VUI aspect ratio is missing');
  const idc=get(8);
  check(idc===1 || idc===255&&get(16)===1&&get(16)===1,'SPS VUI sample aspect ratio must be 1:1');
  if(get())get();
  check(get()===1,'SPS VUI video signal tags are missing');
  get(3);
  check(get()===0,'SPS VUI range must be limited');
  check(get()===1,'SPS VUI colour description is missing');
  check(get(8)===1&&get(8)===1&&get(8)===1,'SPS VUI primaries, transfer and matrix must be BT.709');
  return {sampleAspectRatio:'1:1',colour:{primaries:1,transfer:1,matrix:1,fullRange:false}};
}
function visualEntry(stbl,dims,check) {
  const entry=data(one(stbl,'stsd',check));
  full(entry,'video stsd',check);
  check(entry.length>=8&&entry.readUInt32BE(4)===1,'video stsd must have one sample description');
  const b=one(boxes(entry,8,entry.length,check),'avc1',check);
  check(b.end===entry.length&&b.at===8,'video has another sample description');
  const v=data(b);
  check(v.length>=78&&v.readUInt16BE(6)===1,'avc1 must use the single self-contained data reference');
  check(v.readUInt16BE(24)===dims.width&&v.readUInt16BE(26)===dims.height,'avc1 dimensions must equal the coded size');
  const kids=children(b,78,check);
  only(kids,['avcC','pasp','colr','btrt'],'avc1 sample description',check);
  const sar=data(one(kids,'pasp',check));
  check(sar.length===8&&sar.readUInt32BE(0)===1&&sar.readUInt32BE(4)===1,'pasp sample aspect ratio must be 1:1');
  const colr=data(one(kids,'colr',check));
  check(colr.length===11&&colr.toString('ascii',0,4)==='nclx'&&
    [4,6,8].every(a=>colr.readUInt16BE(a)===1)&&colr[10]===0,'colr must explicitly declare BT.709 primaries, transfer, matrix and limited range');
  const avc=data(one(kids,'avcC',check));
  check(avc.length>=8&&avc[0]===1&&avc[4]===0xff&&avc[5]===0xe1,'avcC must describe one SPS with 4-byte NAL lengths');
  const spsSize=avc.readUInt16BE(6);
  check(spsSize>0&&8+spsSize<avc.length,'avcC SPS size');
  return {sampleAspectRatio:'1:1',displayAspectRatio:'16:9',colourType:'nclx',
    colour:{primaries:1,transfer:1,matrix:1,fullRange:false},spsVui:spsVui(avc.subarray(8,8+spsSize),check)};
}

function audioEntry(stbl,check) {
  const entry=data(one(stbl,'stsd',check));
  full(entry,'audio stsd',check);
  check(entry.length>=8&&entry.readUInt32BE(4)===1,'audio stsd must have one sample description');
  const b=one(boxes(entry,8,entry.length,check),'mp4a',check);
  check(b.end===entry.length&&b.at===8,'audio has another sample description');
  const a=data(b);
  check(a.length>=28&&a.readUInt16BE(6)===1,'mp4a must use the single self-contained data reference');
  check(a.readUInt16BE(8)===0&&a.readUInt16BE(16)===2&&a.readUInt32BE(24)===MOVIE_SCALE*UNITY,
    'mp4a must declare one stereo 48 kHz sample description');
  const kids=children(b,28,check);
  only(kids,['esds','btrt'],'mp4a sample description',check);
  one(kids,'esds',check);
}

function selfContained(minf,role,check) {
  const info=children(one(minf,'dinf',check),0,check);
  only(info,['dref'],`${role} dinf`,check);
  const reference=one(info,'dref',check), b=data(reference);
  full(b,`${role} dref`,check);
  check(b.length>=8&&b.readUInt32BE(4)===1,`${role} must have one self-contained data reference`);
  const entries=children(reference,8,check);
  check(entries.length===1&&entries[0].kind==='url ',`${role} data reference must be the self-contained url box`);
  const u=data(entries[0]);
  check(u.length===4,`${role} data must not refer to an external URL`);
  full(u,`${role} self-contained data reference`,check,[0],1);
}

export async function inspectFinalPresentation(file,dims,count) {
  const check=(ok,why)=>need(ok,`MP4 presentation ${path.basename(file)}: ${why}.`);
  check(Number.isInteger(count)&&count>0&&count<=11861&&Number.isInteger(dims.width)&&Number.isInteger(dims.height)&&
    dims.width>0&&dims.height>0&&dims.width*9===dims.height*16,'expected 16:9 coded geometry and locked frame count');
  const movieDuration=count*AUDIO_FRAME;
  const b=await moovBytes(file,check), root=boxes(b,0,b.length,check);
  only(root,['mvhd','trak','udta'],'moov',check);
  const mv=data(one(root,'mvhd',check)), mc=clock(mv,'mvhd',80,check);
  check(mc.scale===MOVIE_SCALE&&mc.duration===movieDuration,'mvhd timescale or duration');
  check(mv.readUInt32BE(mc.q)===UNITY,'mvhd playback rate must be 1.0');
  check(mv.readUInt16BE(mc.q+4)===VOLUME_ONE,'mvhd volume must be 1.0');
  const transform=matrix(mv,mc.q+16,'mvhd',check);
  const tracks=root.filter(x=>x.kind==='trak');
  check(tracks.length===2,'expected exactly one video track and one audio track, with no stray tracks');
  const readTrack=(track,role)=>{
    const tr=children(track,0,check), tk=data(one(tr,'tkhd',check));
    only(tr,['tkhd','edts','mdia'],`${role} trak`,check);
    const tv=full(tk,`${role} tkhd enabled/in-movie`,check,[0,1],3), q=tv?36:24;
    check(tk.length===q+60,`${role} tkhd size`);
    const id=tk.readUInt32BE(tv?20:12), duration=tv?number64(tk,28,false,check):tk.readUInt32BE(20);
    check(id>0&&duration===movieDuration,`${role} tkhd ID or duration`);
    const tMatrix=matrix(tk,q+16,`${role} tkhd`,check);
    const video=role==='video', volume=tk.readUInt16BE(q+12);
    check(tk.readInt16BE(q+8)===0&&tk.readInt16BE(q+10)===(video?0:1),`${role} tkhd layer or alternate group differs from the stock mux`);
    check(volume===(video?0:VOLUME_ONE),`${role} tkhd volume must be ${video?'0.0':'1.0'}`);
    const md=children(one(tr,'mdia',check),0,check);
    only(md,['mdhd','hdlr','minf'],`${role} mdia`,check);
    const handler=data(one(md,'hdlr',check));
    full(handler,`${role} hdlr`,check);
    check(handler.length>=24&&handler.toString('ascii',8,12)===(video?'vide':'soun'),
      'expected one video followed by one audio track and no stray tracks');
    const m=clock(data(one(md,'mdhd',check)),`${role} mdhd`,4,check);
    const mi=children(one(md,'minf',check),0,check);
    only(mi,[video?'vmhd':'smhd','dinf','stbl'],`${role} minf`,check);
    selfContained(mi,role,check);
    const mediaHeader=data(one(mi,video?'vmhd':'smhd',check));
    if(video) {
      full(mediaHeader,'vmhd',check,[0],1);
      check(mediaHeader.length===12&&mediaHeader.readBigUInt64BE(4)===0n,'vmhd must use normal presentation');
    } else {
      full(mediaHeader,'smhd',check);
      check(mediaHeader.length===8&&mediaHeader.readUInt32BE(4)===0,'smhd balance must be centred');
    }
    const st=children(one(mi,'stbl',check),0,check);
    const table=['stsd','stts','stsc','stsz','stco','co64',...(video?['stss','ctts']:['sgpd','sbgp'])];
    only(st,table,`${role} stbl`,check);
    check(new Set(st.map(b=>b.kind)).size===st.length&&st.filter(b=>b.kind==='stco'||b.kind==='co64').length===1,
      `${role} stbl has duplicate sample tables or an ambiguous chunk offset`);
    const visual=video?visualEntry(st,dims,check):null;
    check(tk.readUInt32BE(q+52)===(video?dims.width*UNITY:0)&&tk.readUInt32BE(q+56)===(video?dims.height*UNITY:0),
      `${role} tkhd width and height must equal ${video?'the coded video size':'zero'}`);
    if(!video){audioEntry(st,check);audioTiming(st,movieDuration,check);}
    const composition=video?compositionStart(st,count,check):null;
    const edit=edits(one(tr,'edts',check),movieDuration,composition?.mediaStart??PRIMING,role,check);
    const ticks=composition?.headerDuration??(movieDuration+PRIMING), scale=video?VIDEO_SCALE:MOVIE_SCALE;
    check(m.scale===scale&&m.duration===ticks,
      `${role} mdhd timescale or duration (got ${m.duration}/${m.scale}, expected ${ticks}/${scale}, edit start ${edit.mediaStart})`);
    return {id,enabled:true,inMovie:true,matrix:tMatrix,volume:video?0:1,layer:0,alternateGroup:video?0:1,selfContained:true,trackDuration:duration,
      mediaTimescale:m.scale,mediaDuration:m.duration,edit,...(video?{...visual,width:dims.width,height:dims.height}:{})};
  };
  const [video,audio]=tracks.map((t,i)=>readTrack(t,i===0?'video':'audio'));
  check(video.id!==audio.id,'track IDs must be distinct');
  return {format:'mp4',timescale:mc.scale,duration:mc.duration,rate:1,volume:1,matrix:transform,video,audio};
}
