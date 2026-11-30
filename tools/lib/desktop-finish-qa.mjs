import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setImmediate as yieldLoop } from 'node:timers/promises';
import { need, sha256File } from './desktop-proof.mjs';
import { audioProof, decodeSampleDeck, isFastStart, rawin, rawSize, readRawFrames, run, scaleDeck, STRICT, strictDecode,
  videoAndPackets } from './desktop-finish-media.mjs';

export const HARD_CUTS = [1440,1652,2507,4221,5618,7015,8305,9541];
const unique = (rows) => [...new Set(rows)].sort((a,b)=>a-b);

export function samplePlan(cut, spec, witnesses) {
  const { first, last, rehearsal } = spec;
  const inSpan = (f) => first <= f && f <= last;
  const cuts = rehearsal ? cut.shots.map((s)=>s.first).filter((f)=>first<f && f<=last) : HARD_CUTS;
  need(cuts.every((f) => {
    const n = cut.shots.findIndex((s) => s.first === f);
    return n > 0 && cut.shots[n].picture !== cut.shots[n-1].picture;
  }), 'Selected hard-cut frame is no longer between different stock pictures.');
  const both = cuts.flatMap((f) => [f-1,f]);
  const captionWitnesses = witnesses.filter((w) => inSpan(w.frame));
  const captionProbes = witnesses.filter((w) => w.phase === 'fade-in' && inSpan(w.frame));
  const places = cut.places.map((p,i)=>Math.floor((p.first+(cut.places[i+1]?.first ?? cut.frameCount)-1)/2)).filter(inSpan);
  const every = Array.from({length:25},(_,i)=>first+Math.floor((i+1)*(last-first)/26));
  const audit = rehearsal ? Array.from({length:last-first+1},(_,i)=>i+first) : unique([...both,...places,...captionWitnesses.map((p)=>p.frame),11744,11860]);
  const six = [0,3,6,9,12,17].map((i)=>captionProbes[i]?.frame).filter(Number.isInteger);
  const review = new Set([...places,...six]);
  for (const at of [...both,...every,first,last,...audit]) {
    if (review.size >= Math.min(24,last-first+1)) break;
    review.add(at);
  }
  if (!rehearsal) need(audit.length>=24 && cuts.length>=8 && review.size===24 && places.length===cut.places.length && six.length===6 &&
    captionProbes.length===18 && captionWitnesses.length===54,
    'Production QA sampling is incomplete.');
  const positions = unique([...audit,...review]);
  const source = unique(positions.flatMap((f)=>[f-1,f,f+1]).filter(inSpan));
  return { positions, source, review:unique(review), cuts, captionProbes, captionWitnesses };
}

export function planes({width:w,height:h}) {
  return [{w,offset:0},{w:w/2,offset:w*h},{w:w/2,offset:w*h*5/4}];
}

export function sameTop(a,b,dims,y) {
  need(a.length===b.length && a.length===rawSize(dims.width,dims.height), 'Unexpected QA raster size.');
  return planes(dims).every((p,i) => {
    const end=p.offset+p.w*(i===0?y:y/2);
    return a.subarray(p.offset,end).equals(b.subarray(p.offset,end));
  });
}

export function regionMetrics(a,b,dims,rawTop,rawBottom,{ssim=true}={}) {
  need(a.length===b.length && a.length===rawSize(dims.width,dims.height), 'QA raster sizes differ.');
  let pixels=0,sse=0,stat=0;
  const c1=(.01*255)**2,c2=(.03*255)**2;
  for (const [plane,{w,offset}] of planes(dims).entries()) {
    const factor=plane===0?1:2, lo=Math.ceil(rawTop/factor), hi=Math.floor(rawBottom/factor);
    need(lo<hi,'Empty QA region.');
    if (!ssim) {
      for (let i=offset+w*lo; i<offset+w*hi; i++) { const d=a[i]-b[i]; sse+=d*d; }
      pixels+=w*(hi-lo); continue;
    }
    for (let yy=lo;yy<hi;yy+=8) for (let xx=0;xx<w;xx+=8) {
      let sx=0,sy=0,sxx=0,syy=0,sxy=0,n=0;
      for (let y=yy;y<Math.min(yy+8,hi);y++) for(let x=xx;x<Math.min(xx+8,w);x++){
        const i=offset+y*w+x, p=a[i], q=b[i];
        sx+=p;sy+=q;sxx+=p*p;syy+=q*q;sxy+=p*q;n++;
      }
      pixels+=n; sse+=sxx+syy-2*sxy;
      const mx=sx/n,my=sy/n,vx=sxx/n-mx*mx,vy=syy/n-my*my,cov=sxy/n-mx*my;
      stat+=n*((2*mx*my+c1)*(2*cov+c2))/((mx*mx+my*my+c1)*(vx+vy+c2));
    }
  }
  return { yuvSamples:pixels, squaredError:sse, psnrDb:sse===0?null:10*Math.log10(255**2*pixels/sse), exact:sse===0,
    ...(ssim?{ssim8x8:stat/pixels}:{}) };
}

export function metricGate(rows,label,floor=null) {
  return rows.filter((r)=>(floor!==null && !r.outside.exact && r.outside.psnrDb<floor) ||
    r.neighbours.some((n)=>!n.identicalCapture && n.squaredError<=r.outside.squaredError))
    .map((r)=>`${label} f${r.frame}: ${r.outside.psnrDb?.toFixed(3)??'exact'} dB, SSE ${r.outside.squaredError}; neighbour SSE ${r.neighbours.map((n)=>`${n.frame}:${n.squaredError}${n.identicalCapture?' (identical capture)':''}`).join(',')}`);
}

export async function compareDecks(final, source, compositor, dims, y, sample, edge=y, nativeSource=source) {
  const compared=[];
  for(const frame of sample.positions){
    // Yield between raster comparisons so the 25-second progress heartbeat
    // remains live during full-resolution software QA on the workstation.
    await yieldLoop();
    const a=final.get(frame), b=source.get(frame), c=compositor.get(frame);
    need(a&&b&&c,`Missing a sampled frame at f${frame}.`);
    const outside=regionMetrics(a,b,dims,0,edge);
    const captionBandAgainstSilent=regionMetrics(a,b,dims,y,dims.height);
    const captionBandAgainstComposited=regionMetrics(a,c,dims,y,dims.height);
    const neighbours=[frame-1,frame+1].filter((n)=>source.has(n)).map((n)=>{
      const raw=regionMetrics(a,source.get(n),dims,0,edge,{ssim:false});
      const identicalCapture=nativeSource.get(frame).equals(nativeSource.get(n));
      return {frame:n,...raw,identicalCapture,marginSse:raw.squaredError-outside.squaredError,
        marginDb:outside.squaredError>0&&raw.squaredError>0?10*Math.log10(raw.squaredError/outside.squaredError):null};
    });
    compared.push({frame,outside,captionBandAgainstSilent,captionBandAgainstComposited,neighbours});
  }
  return compared;
}

export async function proveOutput({file,dims,total,rehearsal,preparedAudio,signal,loudness}) {
  const m=await videoAndPackets(file,dims,total,signal);
  need(await isFastStart(file), `Missing faststart on ${path.basename(file)}.`);
  const audio=await audioProof(file,total,signal);
  need(audio.packetSha256===preparedAudio.packetSha256 && audio.packets===preparedAudio.packets &&
    audio.playbackPcmSha256===preparedAudio.playbackPcmSha256,
  `AAC packet payload, order, timeline PCM, priming or end changed in ${path.basename(file)}.`);
  const measured=await strictDecode(file,total,signal,{loudness});
  if (measured&&!rehearsal) need(measured.dbtp<=-1.0, `Final mix true peak ${measured.dbtp} exceeds −1.0 dBTP.`);
  need(Math.abs(Number(m.format.duration)-total/60)<.000002 && Math.abs(Number(m.streams[0].duration)-audio.duration)<=1/60,
    `Container duration differs from the locked timeline for ${path.basename(file)}.`);
  return { video:m.streams[0], audio, duration:Number(m.format.duration), fastStart:true, strictDecode:true,
    ...(measured?{loudness:measured}:{}) };
}

export function exactStripBlend(source, rendered, colour, alpha, dims, band) {
  let j=0;
  for (const [i,p] of planes(dims).entries()) {
    const scale=i===0?1:2;
    const begin=p.offset+p.w*band.y/scale, end=begin+p.w*band.height/scale;
    for(let k=begin;k<end;k++,j++){
      const a=alpha[j];
      if(rendered[k]!==Math.floor((source[k]*(255-a)+colour[j]*a+127)/255))return false;
    }
  }
  return j===colour.length && j===alpha.length;
}

export function outsideMinimum(rows){
  return rows.reduce((min,row)=>row.outside.psnrDb!==null&&(!min||row.outside.psnrDb<min.psnrDb)?
    {frame:row.frame,psnrDb:row.outside.psnrDb}:min,null);
}

export async function proveSamples({movies,dims,hd,clip,samples,sources,auditFile,signal,absoluteFloor=null}) {
  const y=clip.band.y, local=samples.positions.map((n)=>n-dims.first), precomp=new Map();
  const [master,smaller,colour,alpha]=await Promise.all([
    decodeSampleDeck(movies.master,dims,local,signal),decodeSampleDeck(movies.hd,hd,local,signal),
    decodeSampleDeck(clip.files.colour,clip.band,local,signal),decodeSampleDeck(clip.files.alpha,clip.band,local,signal),
    readRawFrames(fs.createReadStream(auditFile),rawSize(dims.width,dims.height),samples.positions.length,(b,n)=>precomp.set(samples.positions[n],b)),
  ]);
  const native=(deck)=>new Map([...deck].map(([n,b])=>[n+dims.first,b]));
  const stripIndexProof=[];
  for (const [at,data] of precomp) {
    await yieldLoop();
    const index=at-dims.first;
    need(sameTop(data,sources.get(at),dims,y), `Pre-encode YUV changed outside caption band at f${at}.`);
    need(exactStripBlend(sources.get(at),data,colour.get(index),alpha.get(index),dims,clip.band), `Pre-encode caption index or colour differs at f${at}.`);
    stripIndexProof.push({sourceFrame:at,colourIndex:index,opacityIndex:index,packedBlendExact:true});
  }
  const captions=(samples.captionWitnesses??samples.captionProbes).map((c)=>{
    const metric=regionMetrics(precomp.get(c.frame),sources.get(c.frame),dims,y,dims.height,{ssim:false});
    need(!metric.exact, `Caption does not alter the compositor band at f${c.frame}.`);
    return {...c,compositedBandSSE:metric.squaredError,outsideBitExact:true};
  });
  const sourceHd=await scaleDeck(sources,dims,hd,signal), compHd=await scaleDeck(precomp,dims,hd,signal);
  const hdY=Math.floor(y*hd.height/dims.height), hdOutside=hdY-4;
  const rows4k=await compareDecks(native(master),sources,precomp,dims,y,samples);
  const rowsHd=await compareDecks(native(smaller),sourceHd,compHd,hd,hdY,samples,hdOutside,sources);
  const failures=[...metricGate(rows4k,'Master',absoluteFloor),...metricGate(rowsHd,'HD',absoluteFloor)];
  const explicitCuts=samples.cuts.map((f)=>{
    const rows=rows4k.filter((r)=>r.frame===f-1||r.frame===f);
    const separates=rows.length===2 && rows.every((r)=>r.neighbours.some((n)=>n.frame===(r.frame===f?f-1:f) && n.squaredError>r.outside.squaredError));
    if (!dims.rehearsal&&!separates) failures.push(`Hard cut f${f} is not distinguished in both directions.`);
    return {firstOfNewShot:f,oppositeNeighbourStrictlyWorse:separates};
  });
  return { evidence:{rows4k,rowsHd,captions,explicitCuts,stripIndexProof,absoluteFloor,
      minimumOutside:{master:outsideMinimum(rows4k),hd:outsideMinimum(rowsHd)},hdLanczosGuardRows:4,preEncodeOutsideBandBitExact:samples.positions.length},
    reviewDeck:native(master),failures };
}

export async function reviewJpegs(dir, deck, deckFrames, dims, signal) {
  // The repo already installs Sharp, which accepts literal quality=92. FFmpeg
  // native MJPEG instead uses a qscale. No new package is installed.
  const {default:sharp}=await import('sharp');
  const rows=[];
  for (const frame of deckFrames) {
    const raw=deck.get(frame);
    need(raw, `Missing review frame ${frame}.`);
    const {stdout:rgb}=await run('ffmpeg',[...STRICT,...rawin(dims.width,dims.height),'-vf',
      'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=bicubic+accurate_rnd+full_chroma_int,format=rgb24',
      '-frames:v','1','-threads:v','1','-f','rawvideo','pipe:1'],{input:raw,signal,max:dims.width*dims.height*3});
    need(rgb.length===dims.width*dims.height*3, `Wrong JPEG source dimensions for f${frame}.`);
    const name=`Review f${String(frame).padStart(5,'0')}.jpg`, file=path.join(dir,name);
    await sharp(rgb,{raw:{width:dims.width,height:dims.height,channels:3}}).jpeg({quality:92,chromaSubsampling:'4:4:4'}).toFile(file);
    rows.push({frame,name,quality:92,width:dims.width,height:dims.height,sha256:await sha256File(file)});
  }
  return rows;
}

export const orderedRawHash = () => {
  const hash=createHash('sha256');
  return {add(at,bytes){hash.update(`${at}:`);hash.update(bytes);},finish(){return hash.digest('hex');}};
};
