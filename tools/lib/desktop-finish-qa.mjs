import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setImmediate as yieldLoop } from 'node:timers/promises';
import { need, sha256File } from './desktop-proof.mjs';
import { audioProof, decodedVideo, decodeStripPairs, inspectPlaybackPresentation, isFastStart, measureLoudness, probeNumber, rawin, rawSize, readRawFrames, replayArguments, run, scaleDeck,
  scaledReference, seekDecodedFrame, seekIndices, start, STRICT, videoAndPackets, videoPacketLedger, writeFrame } from './desktop-finish-media.mjs';

export const HARD_CUTS = [1440,1652,2507,4221,5618,7015,8305,9541];
// At 54 real strip witnesses on held native f96, the weaker of the two
// sizes was 47.014 dB in-band and 21.329 dB on glyph support. Margins to
// these floors were 11.014 dB and 13.329 dB, not Windows/full-film claims.
export const CAPTION_BAND_FLOOR_DB = 36;
export const CAPTION_SIGNAL_FLOOR_DB = 8;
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
  const audit = rehearsal ? Array.from({length:last-first+1},(_,i)=>i+first) : unique([0,1,2,3,...both,...places,...captionWitnesses.map((p)=>p.frame),11744,11860]);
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

export function temporalCaptionMargin(final, expected, other, dims, y, frame) {
  let energy=0, margin=0;
  for (let i=y*dims.width;i<dims.width*dims.height;i++) {
    const delta=expected[i]-other[i];
    if(delta===0)continue;
    energy+=delta*delta;
    margin+=delta*(2*final[i]-expected[i]-other[i]);
  }
  return {frame,energy,margin:energy===0?null:margin/energy};
}

export function decodedCaption(final, silent, expected, dims, y, temporal=[]) {
  const {width:w,height:h}=dims;
  let energy=0,error=0,lowest=w,highest=-1,top=h,bottom=-1;
  for(let yy=y;yy<h;yy++) for(let xx=0;xx<w;xx++) {
    const at=yy*w+xx, delta=expected[at]-silent[at];
    // Restrict the signal score to actual glyph support. Picture pixels that
    // match by construction must not dilute missing or wrong characters.
    if (Math.abs(delta)<2) continue;
    energy+=delta*delta;
    error+=(final[at]-expected[at])**2;
    if(xx<lowest)lowest=xx;
    if(xx>highest)highest=xx;
    if(yy<top)top=yy;
    if(yy>bottom)bottom=yy;
  }
  if(energy===0)return {energy,signalDb:null,worstSpatial:null,temporal};
  const offsets=[];
  for(let i=1;i<=4;i++)offsets.push([i,0],[-i,0],[0,i],[0,-i]);
  for(let i=1;i<=3;i++)offsets.push([i,i],[i,-i],[-i,i],[-i,-i]);
  let worstSpatial=null;
  for(const [dx,dy] of offsets) {
    let distance=0, margin=0;
    // Translate the caption signal, not the underlying picture. Compare only
    // where the two hypotheses differ, on their union of glyph supports.
    for(let yy=Math.max(y,top-4);yy<=Math.min(h-1,bottom+4);yy++) for(let xx=Math.max(0,lowest-4);xx<=Math.min(w-1,highest+4);xx++) {
      const i=yy*w+xx, sy=yy-dy, sx=xx-dx, j=sy*w+sx;
      const moved=sy>=y&&sy<h&&sx>=0&&sx<w?expected[j]-silent[j]:0;
      const alternate=Math.max(0,Math.min(255,silent[i]+moved));
      const delta=expected[i]-alternate;
      if(delta===0)continue;
      distance+=delta*delta;
      margin+=delta*(2*final[i]-expected[i]-alternate);
    }
    if(distance>0 && (!worstSpatial || margin/distance<worstSpatial.margin)) worstSpatial={dx,dy,margin:margin/distance};
  }
  return {energy,signalError:error,signalDb:error===0?null:10*Math.log10(energy/error),worstSpatial,
    temporal:temporal.map(v=>v.picture?temporalCaptionMargin(final,expected,v.picture,dims,y,v.frame):v)};
}

export function metricGate(rows,label,floor=null,{separateTemporal=false}={}) {
  const failed=rows.filter((r)=>(floor!==null && !r.outside.exact && r.outside.psnrDb<floor) ||
    r.neighbours.some((n)=>!n.identicalCapture && n.squaredError<=r.outside.squaredError))
    .map((r)=>`${label} f${r.frame}: ${r.outside.psnrDb?.toFixed(3)??'exact'} dB, SSE ${r.outside.squaredError}; neighbour SSE ${r.neighbours.map((n)=>`${n.frame}:${n.squaredError}${n.identicalCapture?' (identical capture)':''}`).join(',')}`);
  for(const r of rows) if(r.decodedCaption) {
    const c=r.decodedCaption, band=r.captionBandAgainstComposited;
    if(c.energy===0 || (!band.exact && band.psnrDb<CAPTION_BAND_FLOOR_DB) ||
      (c.signalDb!==null && c.signalDb<CAPTION_SIGNAL_FLOOR_DB) ||
      !c.worstSpatial || c.worstSpatial.margin<=0 || (!separateTemporal && c.temporal.some(v=>v.energy>0 && v.margin<=0)))
      failed.push(`${label} f${r.frame}: decoded caption does not match the indexed final composite; band ${band.psnrDb?.toFixed(3)??'exact'} dB, glyph signal ${c.signalDb?.toFixed(3)??'exact'} dB, spatial margin ${c.worstSpatial?.margin.toFixed(5)??'none'}, temporal margins ${c.temporal.map(v=>`${v.frame}:${v.margin?.toFixed(5)??'identical luma'}`).join(',')}.`);
  }
  return failed;
}

export async function compareDecks(final, source, compositor, dims, y, sample, edge=y, nativeSource=source, timing=new Map(),
  progress=()=>{}) {
  const compared=[];
  const captionFrames=new Set((sample.captionWitnesses??sample.captionProbes??[]).map(w=>w.frame));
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
    compared.push({frame,outside,captionBandAgainstSilent,captionBandAgainstComposited,neighbours,
      ...(captionFrames.has(frame)?{decodedCaption:decodedCaption(a,b,c,dims,y,timing.get(frame))}:{})});
    progress(compared.length);
  }
  return compared;
}

export async function proveOutput({file,dims,total,rehearsal,preparedAudio,signal,loudness}) {
  const m=await videoAndPackets(file,dims,total,signal);
  need(await isFastStart(file), `Missing faststart on ${path.basename(file)}.`);
  const audio=await audioProof(file,total,signal,{presentation:m.presentation.audio});
  need(audio.packetSha256===preparedAudio.packetSha256 && audio.packets===preparedAudio.packets &&
    audio.playbackPcmSha256===preparedAudio.playbackPcmSha256&&audio.decoderConfigSha256===preparedAudio.decoderConfigSha256&&
    (!preparedAudio.seekPcm||JSON.stringify(audio.seekPcm)===JSON.stringify(preparedAudio.seekPcm)),
  `AAC packet payload, decoder config, order, timeline PCM, priming or end changed in ${path.basename(file)}.`);
  const measured=loudness?await measureLoudness(file,total,signal):null;
  if (measured&&!rehearsal) need(measured.dbtp<=-1.0, `Final mix true peak ${measured.dbtp} exceeds −1.0 dBTP.`);
  need(Math.abs(probeNumber(m.format.duration)-total/60)<.000002&&Math.abs(probeNumber(m.streams[0].duration)-audio.duration)<=1/60,
    `Container duration differs from the locked timeline for ${path.basename(file)}.`);
  return {video:m.streams[0],audio,presentation:m.presentation,duration:probeNumber(m.format.duration),fastStart:true,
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

function blendStrip(source,colour,alpha,dims,band,{copy=true}={}) {
  const out=copy?Buffer.from(source):source;
  let j=0;
  for(const [i,p] of planes(dims).entries()) {
    const scale=i===0?1:2;
    for(let k=p.offset+p.w*band.y/scale,end=k+p.w*band.height/scale;k<end;k++,j++) {
      const a=alpha[j];
      if(a) {
        const x=source[k]*(255-a)+colour[j]*a+128;
        out[k]=(x+(x>>8))>>8;
      }
    }
  }
  need(j===colour.length && j===alpha.length,'Wrong temporal strip raster.');
  return out;
}

export function outsideMinimum(rows){
  return rows.reduce((min,row)=>row.outside.psnrDb!==null&&(!min||row.outside.psnrDb<min.psnrDb)?
    {frame:row.frame,psnrDb:row.outside.psnrDb}:min,null);
}

export async function proveSamples({decoded,dims,hd,clip,samples,sources,auditFile,signal,absoluteFloor=null,progress=()=>{}}) {
  const y=clip.band.y, local=samples.positions.map((n)=>n-dims.first), precomp=new Map();
  const {master,smaller}=decoded;
  await readRawFrames(fs.createReadStream(auditFile),rawSize(dims.width,dims.height),samples.positions.length,(b,n)=>precomp.set(samples.positions[n],b));
  const stripIndexProof=[], timingMaster=new Map(), timingHd=new Map(), needsTiming=new Map();
  const witnesses=samples.captionWitnesses??samples.captionProbes;
  for(const {frame} of witnesses) for(const neighbour of [frame-1,frame+1].filter(n=>dims.first<=n&&n<=dims.last))
    needsTiming.set(neighbour,[...(needsTiming.get(neighbour)??[]),frame]);
  const hdY=Math.floor(y*hd.height/dims.height), hdOutside=hdY-4;
  await decodeStripPairs([clip.files.colour,clip.files.alpha],clip.band,unique([...local,...[...needsTiming.keys()].map(n=>n-dims.first)]),
    async (index,[colour,alpha])=>{
    await yieldLoop();
    const at=index+dims.first, data=precomp.get(at);
    if(data) {
      need(sameTop(data,sources.get(at),dims,y), `Pre-encode YUV changed outside caption band at f${at}.`);
      need(exactStripBlend(sources.get(at),data,colour,alpha,dims,clip.band), `Pre-encode caption index or colour differs at f${at}.`);
      stripIndexProof.push({sourceFrame:at,colourIndex:index,opacityIndex:index,packedBlendExact:true});
      progress('packed blend witnesses',stripIndexProof.length,samples.positions.length);
    }
    for(const frame of needsTiming.get(at)??[]) {
      const expected=precomp.get(frame), other=blendStrip(sources.get(frame),colour,alpha,dims,clip.band);
      const nativeMargin=temporalCaptionMargin(master.get(frame),expected,other,dims,y,at);
      let hdMargin;
      if(nativeMargin.energy===0) hdMargin={frame:at,energy:0,margin:null};
      else {
        const scaled=await scaleDeck(new Map([[0,expected],[1,other]]),dims,hd,signal);
        hdMargin=temporalCaptionMargin(smaller.get(frame),scaled.get(0),scaled.get(1),hd,hdY,at);
      }
      timingMaster.set(frame,[...(timingMaster.get(frame)??[]),nativeMargin]);
      timingHd.set(frame,[...(timingHd.get(frame)??[]),hdMargin]);
    }
  },signal);
  need(stripIndexProof.length===samples.positions.length,'Unverified pre-encode strip index.');
  const captions=witnesses.map((c)=>{
    const metric=regionMetrics(precomp.get(c.frame),sources.get(c.frame),dims,y,dims.height,{ssim:false});
    need(!metric.exact, `Caption does not alter the compositor band at f${c.frame}.`);
    return {...c,compositedBandSSE:metric.squaredError,outsideBitExact:true};
  });
  const sourceHd=await scaleDeck(sources,dims,hd,signal), compHd=await scaleDeck(precomp,dims,hd,signal);
  const rows4k=await compareDecks(master,sources,precomp,dims,y,samples,y,sources,timingMaster,n=>progress('master witnesses',n,samples.positions.length));
  const rowsHd=await compareDecks(smaller,sourceHd,compHd,hd,hdY,samples,hdOutside,sources,timingHd,n=>progress('HD witnesses',n,samples.positions.length));
  const failures=[...metricGate(rows4k,'Master',absoluteFloor,{separateTemporal:true}),
    ...metricGate(rowsHd,'HD',absoluteFloor,{separateTemporal:true})];
  const ambiguous=(rows)=>rows.flatMap(r=>(r.decodedCaption?.temporal??[]).filter(v=>v.energy>0&&v.margin<=0)
    .map(v=>({frame:r.frame,other:v.frame,margin:v.margin,energy:v.energy})));
  const explicitCuts=samples.cuts.map((f)=>{
    const rows=rows4k.filter((r)=>r.frame===f-1||r.frame===f);
    const separates=rows.length===2 && rows.every((r)=>r.neighbours.some((n)=>n.frame===(r.frame===f?f-1:f) && n.squaredError>r.outside.squaredError));
    if (!dims.rehearsal&&!separates) failures.push(`Hard cut f${f} is not distinguished in both directions.`);
    return {firstOfNewShot:f,oppositeNeighbourStrictlyWorse:separates};
  });
  return { evidence:{rows4k,rowsHd,captions,explicitCuts,stripIndexProof,absoluteFloor,
      decodedCaptionFloors:{bandDb:CAPTION_BAND_FLOOR_DB,glyphSignalDb:CAPTION_SIGNAL_FLOOR_DB,exclusiveSpatialAndTemporalMargin:0},
      minimumOutside:{master:outsideMinimum(rows4k),hd:outsideMinimum(rowsHd)},hdLanczosGuardRows:4,preEncodeOutsideBandBitExact:samples.positions.length},
    reviewDeck:master,failures,timingAmbiguities:{master:ambiguous(rows4k),hd:ambiguous(rowsHd)} };
}

// Bound every encoded Y/U/V sample, not just witnesses and not just the
// visible text. 32x32 native (16x16 chroma) blocks cover both edges and
// every row, including the HD Lanczos transition. Keep native YUV codes.
export const LOCALS={tile:32,frameDb:37,planeTileDb:27};
export function rasterBounds(actual,expected,{width,height}) {
  need(actual.length===expected.length && actual.length===rawSize(width,height),'Wrong full-coverage raster dimensions.');
  let total=0,local=null, tiles=0;
  for(const [plane,{w,offset}] of planes({width,height}).entries()) {
    const tile=plane?LOCALS.tile/2:LOCALS.tile,h=plane?height/2:height;
    for(let y=0;y<h;y+=tile) for(let x=0;x<w;x+=tile) {
      const dx=Math.min(tile,w-x),dy=Math.min(tile,h-y);
      let sse=0;
      for(let r=offset+y*w+x,end=r+dy*w;r<end;r+=w)
        for(let i=r,stop=r+dx;i<stop;i++){const d=actual[i]-expected[i];sse+=d*d;}
      const mse=sse/(dx*dy);
      if(mse>(local?.mse??0))local={plane,x,y,mse,psnrDb:10*Math.log10(65025/mse)};
      total+=sse; tiles++;
    }
  }
  return {sse:total,frameDb:total?10*Math.log10(65025*actual.length/total):null,local,tiles};
}

function framePosition(actual,expected,other) {
  // Two squared-error terms cancel per pixel. Run natively fast buffer
  // equality first so encoded black holds don't accrue artificial failures.
  if(expected.equals(other))return null;
  let difference=0,energy=0;
  for(let i=0;i<actual.length;i++){
    const delta=expected[i]-other[i];
    if(delta){difference+=delta*(2*actual[i]-expected[i]-other[i]);energy+=delta*delta;}
  }
  return {margin:difference,energy};
}

function checkDecodedPair(label,at,actual,expected,neighbors,dims,summary) {
  const bounds=rasterBounds(actual,expected,dims);
  const keep=(witness,best)=>witness!==null&&(best===null||witness<best.psnrDb);
  if(keep(bounds.frameDb,summary.frameMinimum))summary.frameMinimum={frame:at,psnrDb:bounds.frameDb};
  if(bounds.local&&keep(bounds.local.psnrDb,summary.tileMinimum))summary.tileMinimum={frame:at,...bounds.local};
  summary.frames++;summary.tiles+=bounds.tiles;
  need((bounds.frameDb===null||bounds.frameDb>=LOCALS.frameDb)&&(!bounds.local||bounds.local.psnrDb>=LOCALS.planeTileDb),
    `${label} f${at}: decoded indexed picture/composite fails whole-frame or tile floor (frame ${bounds.frameDb?.toFixed(3)??'exact'} dB; worst tile ${JSON.stringify(bounds.local)}).`);
  for(const [otherIndex,other] of neighbors) {
    const result=framePosition(actual,expected,other);
    if(result===null){summary.identicalNeighbours++;continue;}
    summary.distinctNeighbours++;
    if(result.margin<=0) {
      summary.ambiguities++;
      if(summary.firstAmbiguities.length<32)summary.firstAmbiguities.push({frame:at,other:otherIndex,...result});
    }
  }
}

async function* independentReferences({dims,hd,clip,chunks,files,signal}) {
  const n=dims.framesTotal, readers=[
    decodedVideo(clip.files.colour,clip.band,n,signal),decodedVideo(clip.files.alpha,clip.band,n,signal),
  ];
  const independentlyScaled=hd?await scaledReference(dims,hd,n,signal):null;
  let at=dims.first;
  try {
    for (const [i,row] of chunks.entries()) {
      need(at===row.first,`Independent replay has a gap before chunk ${i}.`);
      for await (const source of decodedVideo(files[i],dims,row.frames,signal)) {
        const set=await Promise.all(readers.map(r=>r.next()));
        need(set.every(r=>!r.done),`Strict strip decode is short at f${at}.`);
        const [colour,alpha]=set.map(r=>r.value);
        const expected=blendStrip(source,colour,alpha,dims,clip.band,{copy:false});
        yield {index:at++,expected,expectedHd:independentlyScaled?await independentlyScaled.next(expected):null};
      }
      need(at===row.last+1,`Independent replay ended inside chunk ${i}.`);
    }
    need(at===dims.last+1,'Independent replay missed the full capture span.');
    need((await Promise.all(readers.map(r=>r.next()))).every(r=>r.done),'Decoded strips have extra raw frames.');
    await independentlyScaled?.finish();
  } finally {await Promise.allSettled([...readers.map(r=>r.return()),independentlyScaled?.close()]);}
}

export async function proveEveryFrame({movies,dims,hd,clip,chunks,files,samples,signal,progress=()=>{}}) {
  const n=dims.framesTotal;
  const [presentMaster,presentHd]=await Promise.all([
    inspectPlaybackPresentation(movies.master,dims,n,signal),inspectPlaybackPresentation(movies.hd,hd,n,signal),
  ]);
  const presentation={master:presentMaster.presentation,hd:presentHd.presentation};
  const seekAt=new Set(seekIndices(n)), seekExpected=new Map();
  const cover={floors:LOCALS,frames:n,chunkEndpoints:unique(chunks.flatMap(c=>[c.first,c.last])),
    openings:[0,1,2,3].filter(x=>dims.first<=x&&x<=dims.last),elapsedSeconds:null};
  const makeSummary=()=>({frames:0,tiles:0,distinctNeighbours:0,identicalNeighbours:0,ambiguities:0,firstAmbiguities:[],frameMinimum:null,tileMinimum:null});
  cover.master=makeSummary(); cover.hd=makeSummary();
  const started=performance.now(), wanted=new Set(samples.positions), master=new Map(), smaller=new Map();
  const readers=[decodedVideo(movies.master,dims,n,signal),decodedVideo(movies.hd,hd,n,signal)];
  let previous=null, current=null;
  const check=(next)=>{
    const {index,actual,actualHd,expected,expectedHd}=current, adjacent=[previous,next].filter(Boolean);
    checkDecodedPair('Master',index,actual,expected,adjacent.map(r=>[r.index,r.expected]),dims,cover.master);
    checkDecodedPair('HD',index,actualHd,expectedHd,adjacent.map(r=>[r.index,r.expectedHd]),hd,cover.hd);
    if(wanted.has(index)){master.set(index,actual);smaller.set(index,actualHd);}
    if(seekAt.has(index-dims.first))seekExpected.set(index-dims.first,[actual,actualHd].map(b=>createHash('sha256').update(b).digest('hex')));
    progress(index-dims.first+1,n);
  };
  try {
    for await(const reference of independentReferences({dims,hd,clip,chunks,files,signal})) {
      await yieldLoop();
      const set=await Promise.all(readers.map(r=>r.next()));
      need(set.every(r=>!r.done),`Strict coverage decode is short at f${reference.index}.`);
      const [actual,actualHd]=set.map(r=>r.value), next={...reference,actual,actualHd};
      if(current)check(next);
      previous=current;current=next;
    }
    need(current,'Independent replay has no frames.');
    check(null);
    need((await Promise.all(readers.map(r=>r.next()))).every(r=>r.done),'Decoded media has extra raw frames.');
    cover.randomAccess={master:[],hd:[]};
    for(const index of seekAt) {
      const evidence=await Promise.all([seekDecodedFrame(movies.master,dims,index,signal),seekDecodedFrame(movies.hd,hd,index,signal)]);
      for(const [role,i] of [['master',0],['hd',1]]) {
        need(evidence[i].sha256===seekExpected.get(index)?.[i],`Random access seek ${evidence[i].seconds}s returned the wrong indexed ${role} frame.`);
        cover.randomAccess[role].push(evidence[i]);
      }
    }
    cover.elapsedSeconds=(performance.now()-started)/1000;
    return {coverage:cover,master,smaller,presentation};
  } finally {await Promise.allSettled(readers.map(r=>r.return()));}
}

// Always use the independent second stock encode for both outputs. A
// decoded comparison cannot on its own resolve every one-frame alternative
// after quantization. Starting at f0 retains x264 lookahead, rate control,
// references and threaded GOP state for an exact packet-by-packet oracle.
export async function proveExactPackets({movies,dims,hd,clip,chunks,files,timing,cfg,stage,signal,
  progress=()=>{},assertStage=()=>{}}) {
  assertStage();
  const presentation=Object.fromEntries(await Promise.all(['master','hd'].map(async k=>{
    const r=await inspectPlaybackPresentation(movies[k],k==='master'?dims:hd,dims.framesTotal,signal);
    return [k,r.presentation];
  })));
  const jobs=['master','hd'].map(k=>{
    const file=path.join(stage,`exact-reference-${k}.mp4.partial`);
    const p=start('ffmpeg',replayArguments(cfg,k==='master'?dims:hd,hd,file,k),{input:true,signal});
    p.p.stdout.resume();
    return {k,file,p};
  });
  const started=performance.now(), required=jobs.map(({k})=>k), ledgers={};
  try {
    for await(const r of independentReferences({dims,hd:required.includes('hd')?hd:null,clip,chunks,files,signal})) {
      await Promise.all(jobs.map(({k,p})=>writeFrame(p.p,k==='master'?r.expected:r.expectedHd,signal)));
      progress(r.index-dims.first+1,dims.framesTotal);
    }
    for(const {p} of jobs)p.p.stdin.end();
    await Promise.all(jobs.map(({k,p})=>p.finish(`Exact AVC reference ${k}`)));
    assertStage();
    for(const {k,file} of jobs) {
      const [observed,expected]=await Promise.all([videoPacketLedger(movies[k],dims.framesTotal,signal),videoPacketLedger(file,dims.framesTotal,signal)]);
      need(observed===expected,`${k}: exact AVC packet replay differs from the intended indexed timeline (observed ${observed}, expected ${expected}).`);
      ledgers[k]=expected;
      assertStage();
      await fs.promises.unlink(file);
    }
    return {required,ledgers,presentation,timing,elapsedSeconds:(performance.now()-started)/1000};
  } finally {for(const {p} of jobs)p.kill();await Promise.allSettled(jobs.map(({p})=>p.closed));}
}

export async function reviewJpegs(dir, deck, deckFrames, dims, signal, assertStage=()=>{}) {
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
    const jpg=await sharp(rgb,{raw:{width:dims.width,height:dims.height,channels:3}}).jpeg({quality:92,chromaSubsampling:'4:4:4'}).toBuffer();
    assertStage();
    await fs.promises.writeFile(file,jpg,{flag:'wx',mode:0o600});
    rows.push({frame,name,quality:92,width:dims.width,height:dims.height,sha256:await sha256File(file)});
  }
  return rows;
}

export const orderedRawHash = () => {
  const hash=createHash('sha256');
  return {add(at,bytes){hash.update(`${at}:`);hash.update(bytes);},finish(){return hash.digest('hex');}};
};
