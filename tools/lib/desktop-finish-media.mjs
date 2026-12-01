import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { videoArgs } from './film-core.mjs';
import { need, sha256File, singleLine, withDeadline } from './desktop-proof.mjs';
import { inspectFinalPresentation, inspectVideoRandomAccess, sampleLayoutDigest } from './desktop-finish-presentation.mjs';
import { taskChild } from './desktop-finish-task.mjs';

export const RATE = 60;
export const VTB = 60000;
export const ATB = 48000;
export const STRICT = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-err_detect', 'explode'];
const EMPTY = () => {};
const MEDIA = new AsyncLocalStorage();
const withoutReports=env=>Object.fromEntries(Object.entries(env).filter(([k])=>k.toUpperCase()!=='FFREPORT'));

export async function inspectMediaTools(pathValue=process.env.PATH??'',signal) {
  need(Number(process.versions.node.split('.')[0])>=22,'FINISH requires Node 22 or newer.');
  const search=pathValue.split(path.delimiter).map(p=>p.replace(/^"(.*)"$/,'$1')).filter(p=>path.isAbsolute(p));
  const programs={};
  for(const name of ['ffmpeg','ffprobe']) {
    const leaf=process.platform==='win32'?`${name}.exe`:name;
    const input=search.map(p=>path.join(p,leaf)).find(p=>{
      try {fs.accessSync(p,fs.constants.X_OK);return fs.statSync(p).isFile();} catch{return false;}
    });
    need(input,`Required ${leaf} was not found on absolute tool PATH entries.`);
    const file=fs.realpathSync.native(input);
    const sha256=await sha256File(file);
    const version=(await run(file,['-version'],{signal,ms:15000,max:1024*1024,env:withoutReports(process.env)}))
      .stdout.toString('utf8').replace(/\r\n/g,'\n');
    const firstLine=version.split('\n')[0];
    need(firstLine.startsWith(`${name} version `) && await sha256File(file)===sha256,`Unexpected or changing ${name} executable.`);
    programs[name]={file,launchDirectory:path.dirname(input),sha256,firstLine,buildSha256:createHash('sha256').update(version).digest('hex')};
  }
  need(programs.ffmpeg.launchDirectory===programs.ffprobe.launchDirectory &&
    programs.ffmpeg.firstLine.split(' ')[2]===programs.ffprobe.firstLine.split(' ')[2],
  'FFmpeg and ffprobe must come from the same directory and version.');
  const file=fs.realpathSync.native(process.execPath);
  return {node:{file,version:process.version,sha256:await sha256File(file)},...programs};
}

export function exactCaptureToolVersions(tools,receipt,report) {
  need(['ffmpeg','ffprobe'].every(n=>tools[n].firstLine===receipt?.[n]&&tools[n].firstLine===report?.[n]),
    'Installed FFmpeg and ffprobe must match the exact first version lines in both accepted capture receipts.');
  return {versionLines:{ffmpeg:receipt.ffmpeg,ffprobe:receipt.ffprobe},captureTimeExecutableBytes:'UNKNOWN',
    reason:'READY records only the first version lines, not the capture-time executable hashes.'};
}

export const withMediaTools=(tools,fn)=>MEDIA.run(tools,fn);

export function mediaEnvironment() {
  const tool=MEDIA.getStore()?.ffmpeg;
  const env=withoutReports(process.env);
  if(!tool)return env;
  const clean=Object.fromEntries(Object.entries(env).filter(([name])=>name.toUpperCase()!=='PATH'));
  return {...clean,PATH:tool.launchDirectory};
}

export async function recheckMediaTools(tools) {
  for(const [name,v] of Object.entries(tools)) {
    need(await sha256File(v.file)===v.sha256,`FINISH ${name} executable changed during the operation.`);
    if(name!=='node') {
      const leaf=process.platform==='win32'?`${name}.exe`:name;
      need(fs.realpathSync.native(path.join(v.launchDirectory,leaf))===v.file,`FINISH ${name} tool path changed during the operation.`);
    }
  }
}

const TREE_CLEANUP_MS=5000;

export class ProcessTreeClosureError extends Error {}

// Git for Windows can have several descendant processes. Attach git.exe at
// creation, not afterwards: the supervisor is the sole owner of an unnamed
// kill-on-close job and its job handle is not inherited by Git. Even an abort
// during CreateProcess cannot leave an unassigned child. On normal exit the
// supervisor waits for zero active processes in that same job.
const WINDOWS_GIT_JOB=String.raw`
$ErrorActionPreference = 'Stop'
$git = (Get-Command -Name git.exe -CommandType Application).Source
Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class FilmGitJob {
  [StructLayout(LayoutKind.Sequential)] struct Limits {
    public long processTime, jobTime;
    public uint flags;
    public UIntPtr minWorkingSet, maxWorkingSet;
    public uint activeLimit;
    public UIntPtr affinity;
    public uint priority, scheduling;
  }
  [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits {
    public Limits basic;
    public ulong readOps, writeOps, otherOps, readBytes, writeBytes, otherBytes;
    public UIntPtr processMemory, jobMemory, peakProcessMemory, peakJobMemory;
  }
  [StructLayout(LayoutKind.Sequential)] struct Accounting {
    public long userTime, kernelTime, periodUserTime, periodKernelTime;
    public uint pageFaults, totalProcesses, activeProcesses, terminatedProcesses;
  }
  [StructLayout(LayoutKind.Sequential)] struct Startup {
    public int size;
    public IntPtr reserved, desktop, title;
    public uint x,y,xSize,ySize,xChars,yChars,fill,flags;
    public ushort show, reservedSize;
    public IntPtr reservedBytes, stdin, stdout, stderr;
  }
  [StructLayout(LayoutKind.Sequential)] struct StartupEx { public Startup start; public IntPtr attributes; }
  [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process,thread; public uint pid,tid; }
  [DllImport("kernel32.dll", EntryPoint="CreateJobObjectW", ExactSpelling=true, SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr security, IntPtr name);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job, int info, ref ExtendedLimits data, int length);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job, int info, out Accounting data, int length, IntPtr actual);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr kind, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
  [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr GetStdHandle(int index);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
  [DllImport("kernel32.dll", EntryPoint="CreateProcessW", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  static extern bool CreateProcess(string file, StringBuilder cmd, IntPtr proc, IntPtr thread, bool inherit, uint flags,
    IntPtr env, IntPtr cwd, ref StartupEx start, out ProcessInfo result);
  [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  static void Check(bool ok) { if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error()); }
  public static int Run(string file, string arguments) {
    IntPtr job=CreateJobObject(IntPtr.Zero,IntPtr.Zero), list=IntPtr.Zero, value=IntPtr.Zero, size=IntPtr.Zero;
    bool initialized=false;
    ProcessInfo p=new ProcessInfo();
    Check(job!=IntPtr.Zero);
    try {
      ExtendedLimits settings=new ExtendedLimits();
      settings.basic.flags=0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
      Check(SetInformationJobObject(job,9,ref settings,Marshal.SizeOf(typeof(ExtendedLimits))));
      InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref size);
      Check(size!=IntPtr.Zero);
      list=Marshal.AllocHGlobal(size);
      Check(InitializeProcThreadAttributeList(list,1,0,ref size));
      initialized=true;
      value=Marshal.AllocHGlobal(IntPtr.Size);
      Marshal.WriteIntPtr(value,job);
      // PROC_THREAD_ATTRIBUTE_JOB_LIST, available on Windows 10 and 11.
      Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x2000D),value,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero));
      StartupEx s=new StartupEx();
      s.start.size=Marshal.SizeOf(typeof(StartupEx));
      s.attributes=list;
      s.start.flags=0x100; // STARTF_USESTDHANDLES
      s.start.stdin=GetStdHandle(-10); s.start.stdout=GetStdHandle(-11); s.start.stderr=GetStdHandle(-12);
      foreach (IntPtr handle in new[]{s.start.stdin,s.start.stdout,s.start.stderr}) Check(SetHandleInformation(handle,1,1));
      Check(CreateProcess(file,new StringBuilder("\""+file+"\" "+arguments),IntPtr.Zero,IntPtr.Zero,true,
        0x08080000,IntPtr.Zero,IntPtr.Zero,ref s,out p)); // CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT
      Check(WaitForSingleObject(p.process,0xffffffff)==0);
      uint code;
      Check(GetExitCodeProcess(p.process,out code));
      Accounting accounting;
      do {
        Check(QueryInformationJobObject(job,1,out accounting,Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero));
        if(accounting.activeProcesses>0)Thread.Sleep(15);
      } while(accounting.activeProcesses>0);
      return unchecked((int)code);
    } finally {
      if(p.thread!=IntPtr.Zero)CloseHandle(p.thread);
      if(p.process!=IntPtr.Zero)CloseHandle(p.process);
      CloseHandle(job);
      if(initialized)DeleteProcThreadAttributeList(list);
      if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list);
      if(value!=IntPtr.Zero)Marshal.FreeHGlobal(value);
    }
  }
}
'@
exit ([FilmGitJob]::Run($git, $env:FINISH_DISPOSABLE_GIT_ARGS))
`;

const windowsGitScript=Buffer.from(WINDOWS_GIT_JOB,'utf16le').toString('base64');
const windowsArg=s=>'"'+s.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')+'"';

function windowsGitJob(program,args,env) {
  need(program==='git','Only the fixed Git child can use the FINISH Windows job.');
  const system=env?.SystemRoot??env?.SYSTEMROOT??process.env.SystemRoot??'C:\\Windows';
  const exe=path.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe');
  need(path.isAbsolute(exe),'The FINISH Windows Git supervisor needs an absolute Windows system directory.');
  return {program:exe,args:['-NoProfile','-NonInteractive','-EncodedCommand',windowsGitScript],
    env:{...env,FINISH_DISPOSABLE_GIT_ARGS:args.map(windowsArg).join(' ')}};
}

export function start(program, args, { input = false, signal, stderrText, env, processTree=false } = {}) {
  signal?.throwIfAborted();
  const media=/^ff(?:mpeg|probe)(?:\.exe)?$/i.test(path.basename(program));
  program=MEDIA.getStore()?.[program]?.file??program;
  const windowsTree=processTree&&process.platform==='win32';
  if(windowsTree)({program,args,env}=windowsGitJob(program,args,env??process.env));
  const p = taskChild(program,()=>spawn(program, args, {shell:false,windowsHide:true,detached:processTree&&process.platform!=='win32',
    env:media?withoutReports(env??process.env):env,
    stdio:[input||windowsTree?'pipe':'ignore','pipe','pipe']}));
  let stderr = '', error, stdinError;
  p.once('error', (e) => { error = e; });
  p.stdin?.on('error', (e) => { stdinError = e; });
  if(windowsTree&&!input)p.stdin.end();
  p.stderr.on('data', (b) => {
    stderr = (stderr + b.toString()).slice(-128 * 1024);
    stderrText?.(b.toString());
  });
  let finished=false, stopping, cleanupError;
  const kill = () => {
    if(!processTree){p.stdin?.destroy();p.kill('SIGKILL');return;}
    if(!stopping&&!finished)stopping=(async()=>{
      if(p.pid) {
        if(process.platform==='win32')p.kill('SIGKILL');
        else try {process.kill(-p.pid,'SIGKILL');} catch(error) {if(error.code!=='ESRCH')throw error;}
      }
      await withDeadline('Git process-tree closure',TREE_CLEANUP_MS,()=>closed);
    })().catch(error=>{
      // Forced stream destruction only unblocks our observer. It is not proof
      // of Git closure and the caller must preserve its scratch directory.
      cleanupError=error;p.stdin?.destroy();p.stdout.destroy();p.stderr.destroy();p.unref();
    });
    return stopping;
  };
  const closed = new Promise((resolve) => p.once('close', (code, killed) => {
    finished=true;
    signal?.removeEventListener('abort', kill);
    resolve({ code, killed, error, stdinError, stderr });
  }));
  signal?.addEventListener('abort', kill, { once: true });
  if (signal?.aborted) kill();
  const finish = async (label) => {
    const r = await closed;
    signal?.throwIfAborted();
    need(r.code === 0 && !r.error && !r.stdinError,
      `${label}: ${singleLine(r.error ?? (r.stderr.trim() || r.stdinError?.message || r.killed || `exit ${r.code}`))}`);
    return r;
  };
  const stop=async()=>{
    await kill();
    if(cleanupError)throw new ProcessTreeClosureError(`Git process-tree closure was not proved: ${singleLine(cleanupError)}`,
      {cause:cleanupError});
    await closed;
  };
  return { p, closed, finish, kill, stop };
}

export async function run(program, args, { signal, max = 16 * 1024 * 1024, input, ms = 16 * 60 * 1000, env, processTree=false } = {}) {
  const bounded = AbortSignal.timeout(ms);
  const deadline=signal?AbortSignal.any([signal,bounded]):bounded;
  const s = start(program, args, {signal:deadline,input:input!==undefined,env,processTree});
  let failure;
  try {
    if (input !== undefined) s.p.stdin.end(input);
    let total = 0; const out = [];
    for await (const b of s.p.stdout) { total += b.length; need(total <= max, `Oversized ${program} proof output.`); out.push(b); }
    const result = await s.finish(`${program} ${args[0]}`);
    return { ...result, stdout: Buffer.concat(out, total) };
  } catch(error) {
    failure=deadline.aborted?deadline.reason:error;
    throw failure;
  } finally {
    try {await s.stop();}
    catch(error) {
      if(!failure)throw error;
      throw new ProcessTreeClosureError(`${singleLine(failure)} ${singleLine(error)}`,{cause:failure});
    }
  }
}

export async function probe(file, args, signal) {
  const r = await run('ffprobe', ['-v', 'error', ...args, '-of', 'json', file], { signal });
  need(!r.stderr.trim(), `Decode/probe warning for ${path.basename(file)}: ${singleLine(r.stderr)}`);
  return JSON.parse(r.stdout.toString());
}

// ffprobe emits a mixture of JSON numbers and decimal strings. Never let
// Number() or RegExp.test() coerce arrays, booleans, objects or null.
export const probeNumber=value=>typeof value==='number'?value:
  typeof value==='string'&&/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)?Number(value):NaN;
const probeHash=value=>typeof value==='string'&&value.length===71&&/^SHA256:[0-9a-f]{64}$/.test(value);

export const rawSize = (w, h) => w * h * 3 / 2;
export const rawin = (w, h) => ['-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', `${w}x${h}`, '-framerate', String(RATE), '-i', 'pipe:0'];
const rawout = ['-c:v', 'rawvideo', '-threads:v', '1', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'];
export const selectFrames = (indices) => `select=${indices.map((n) => `eq(n\\,${n})`).join('+')}`;

// Fixed-size frame assembler. No concatenation of large streams, no reuse of a
// buffer passed to a consumer, and never count a partial frame as a picture.
export async function* rawFrames(stream, bytes, expected) {
  let n = 0, filled = 0, frame;
  for await (const data of stream) {
    let at = 0;
    while (at < data.length) {
      need(n < expected, `Decode emitted more than ${expected} frames.`);
      frame ??= Buffer.allocUnsafe(bytes);
      const count = Math.min(bytes - filled, data.length - at);
      data.copy(frame, filled, at, at + count);
      filled += count; at += count;
      if (filled === bytes) { n++; yield frame; frame = undefined; filled = 0; }
    }
  }
  need(n === expected && filled === 0, `Truncated raw decode: ${n}/${expected} frames, ${filled} orphan bytes.`);
}

export async function readRawFrames(stream, bytes, expected, handle) {
  let at=0;
  for await (const frame of rawFrames(stream,bytes,expected)) await handle(frame,at++);
  return at;
}

export async function decodeChunk(file, dims, frames, handle, signal) {
  let at=0;
  for await (const frame of decodedVideo(file,dims,frames,signal)) await handle(frame,at++);
}

export async function* decodedVideo(file, dims, frames, signal) {
  const p = start('ffmpeg', [...STRICT, '-threads', '4', '-i', file, '-map', '0:v:0', '-an', ...rawout], { signal });
  try {
    yield* rawFrames(p.p.stdout, rawSize(dims.width,dims.height), frames);
    await p.finish(`Strict decode ${path.basename(file)}`);
  } finally { p.kill(); await p.closed; }
}

export function seekIndices(count) {
  const latest=Math.floor((count-1)/3);
  const later=latest>=7?[0.25,0.55,0.85].map((fraction,i)=>
    Math.min(latest-(2-i),Math.max(5+i,Math.floor(latest*fraction)))):[5,6,7].filter(n=>n<=latest);
  return [0,...(count>12?[12]:[]),...later.map(i=>i*3)];
}

export async function seekDecodedFrame(file,dims,index,signal) {
  // Multiples of 3 frames at 60 fps are exact 50 ms timestamps. A pre-input
  // -ss exercises the MP4 seek table, not a linear decode plus select filter.
  need(Number.isInteger(index)&&index>=0&&index%3===0,'Seek witness must be on the exact 50 ms grid.');
  const seconds=(index/60).toFixed(2), bytes=rawSize(dims.width,dims.height);
  const {stdout}=await run('ffmpeg',[...STRICT,'-threads','4','-ss',seconds,'-i',file,
    '-map','0:v:0','-an','-frames:v','1',...rawout],{signal,max:bytes,ms:120000});
  need(stdout.length===bytes,`Random access seek ${seconds}s returned no complete frame in ${path.basename(file)}.`);
  return {index,seconds,sha256:createHash('sha256').update(stdout).digest('hex')};
}

// One reference frame in flight. Scaling is intra-frame, with one filter and
// one rawvideo encoder thread; no MP4 re-encode or disk-sized raw deck.
export async function scaledReference(dims, hd, frames, signal) {
  const p=start('ffmpeg',[...STRICT,...rawin(dims.width,dims.height),'-map','0:v:0','-filter_threads','1',
    '-vf',`scale=${hd.width}:${hd.height}:flags=lanczos`,...rawout],{input:true,signal});
  const reader=rawFrames(p.p.stdout,rawSize(hd.width,hd.height),frames);
  return {
    async next(frame) {
      const [,r]=await Promise.all([writeFrame(p.p,frame,signal),reader.next()]);
      need(!r.done,'Lanczos stream ended before the indexed frame.');
      return r.value;
    },
    async finish() {
      p.p.stdin.end();
      need((await reader.next()).done,'Lanczos stream emitted an extra frame.');
      await p.finish('Strict indexed Lanczos reference');
    },
    async close() {p.kill();await Promise.allSettled([reader.return(),p.closed]);},
  };
}

export async function decodeSampleDeck(file, dims, indices, signal) {
  const p = start('ffmpeg', [...STRICT, '-threads', '6', '-i', file, '-map', '0:v:0', '-an', '-vf', selectFrames(indices), ...rawout], { signal });
  const frames = new Map();
  try {
    await readRawFrames(p.p.stdout, rawSize(dims.width, dims.height), indices.length, (b, n) => frames.set(indices[n], b));
    await p.finish('Strict sample deck decode');
    return frames;
  } finally { p.kill(); await p.closed; }
}

export async function decodeStripPairs(files,dims,indices,handle,signal) {
  const children=files.map(file=>start('ffmpeg',[...STRICT,'-threads','4','-i',file,'-map','0:v:0','-an',
    '-vf',selectFrames(indices),...rawout],{signal}));
  const readers=children.map(p=>rawFrames(p.p.stdout,rawSize(dims.width,dims.height),indices.length));
  try {
    for (const index of indices) {
      const pair=await Promise.all(readers.map(r=>r.next()));
      need(pair.every(r=>!r.done),'A selected strip frame is missing.');
      await handle(index,pair.map(r=>r.value));
    }
    need((await Promise.all(readers.map(r=>r.next()))).every(r=>r.done),'Unexpected additional strip sample.');
    await Promise.all(children.map(p=>p.finish('Strict indexed strip sample decode')));
  } finally {
    for (const p of children) p.kill();
    await Promise.allSettled([...readers.map(r=>r.return()),...children.map(p=>p.closed)]);
  }
}

export function writeFrame(child, frame, signal, ms = 5 * 60 * 1000) {
  const bounded = AbortSignal.timeout(ms);
  const s = signal ? AbortSignal.any([signal, bounded]) : bounded;
  s.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(s.reason);
    s.addEventListener('abort', abort, { once: true });
    child.stdin.write(frame, (err) => {
      s.removeEventListener('abort', abort);
      if (err) reject(err); else resolve();
    });
  });
}

export async function scaleDeck(deck, dims, hd, signal) {
  const indices = [...deck.keys()];
  const p = start('ffmpeg', [...STRICT, ...rawin(dims.width, dims.height), '-map', '0:v:0',
    '-vf', `scale=${hd.width}:${hd.height}:flags=lanczos`, ...rawout], { input: true, signal });
  const scaled = new Map();
  const writing = (async () => {
    for (const at of indices) await writeFrame(p.p, deck.get(at), signal);
    p.p.stdin.end();
  })();
  const reading = readRawFrames(p.p.stdout, rawSize(hd.width, hd.height), indices.length, (b, n) => scaled.set(indices[n], b));
  try { await Promise.all([writing, reading]); await p.finish('Lanczos reference scaling'); return scaled; }
  finally { p.kill(); await p.closed; await Promise.allSettled([writing, reading]); }
}

export function bandGraph({ y, height, fullHeight, width }, hd, auditIndices) {
  need(y > 0 && y % 2 === 0 && width % 2 === 0 && height > 0 && height % 2 === 0 && y + height === fullHeight,
    'The band must be chroma-aligned and end at the bottom row.');
  // Integer frame ticks on every input. Doing N/(60*TB) in floating point
  // makes a few values one tick short, unsafe for maskedmerge frame sync.
  // Label existing samples, never convert matrices. Without equal metadata,
  // FFmpeg can insert a scaler and silently change colour or opacity codes.
  const colourTag='setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
  const stamp = `settb=expr=1/60000,setpts=N*1000,${colourTag}`;
  const before = `[0:v]${stamp},split=2[topInput][bandInput]`;
  const split = ['[topInput]crop=iw:' + y + ':0:0:exact=1[untouched]',
    `[bandInput]crop=iw:${height}:0:${y}:exact=1[bottom]`];
  return [before, ...split,
    `[1:v]${stamp}[colour];[2:v]${stamp}[opacity]`,
    '[bottom][colour][opacity]maskedmerge[covered]',
    `[untouched][covered]vstack=shortest=1,${colourTag},setsar=1[composited]`,
    ...(hd ? ['[composited]split=3[master][smaller][qa]', `[smaller]scale=${hd.width}:${hd.height}:flags=lanczos,${colourTag},setsar=1[hd]`,
      `[qa]${selectFrames(auditIndices)}[audit]`] : ['[composited]null[master]'])].join(';');
}

export function encoderArguments(cfg) {
  return {
    master: videoArgs(cfg, ['-crf', String(cfg.export.master.crf)], RATE),
    hd: videoArgs(cfg, ['-crf', String(cfg.export.hd.crf)], RATE),
  };
}

export function finishArguments({ cfg, dimensions, hd, band, clip, movies, samples, audit }) {
  const enc = encoderArguments(cfg);
  const graph = bandGraph({ ...band, fullHeight: dimensions.height }, hd, samples);
  const mux = (name, where, video) => ['-map', `[${name}]`, '-map', '3:a:0', ...video, '-fps_mode', 'passthrough', '-c:a', 'copy',
    '-disposition:v', 'default', '-disposition:a', 'default',
    '-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-movflags', '+faststart+write_colr', '-use_editlist', '1', '-movie_timescale', String(ATB),
    '-video_track_timescale', String(VTB), '-f', 'mp4', where];
  return [...STRICT, '-n', '-noauto_conversion_filters', '-filter_complex_threads', '4', '-progress', 'pipe:1', ...rawin(dimensions.width, dimensions.height),
    '-threads', '2', '-i', clip.colour, '-threads', '2', '-i', clip.alpha, '-i', clip.aac, '-filter_complex', graph,
    ...mux('master', movies.master, enc.master), ...mux('hd', movies.hd, enc.hd), '-map', '[audit]', '-an',
    '-c:v', 'rawvideo', '-threads:v', '1', '-pix_fmt', 'yuv420p', '-fps_mode', 'passthrough', '-f', 'rawvideo', audit];
}

export function ptsGrid(pts, first, step, count, label) {
  need(pts.length === count && pts.every((p, i) => p === first + step * i),
    `${label} has a dropped/duplicated frame, nonzero start or wrong timestamp grid.`);
}

export async function inspectPlaybackPresentation(file,dims,count,signal) {
  const presentation=await inspectFinalPresentation(file,dims,count,signal);
  const metadata=await probe(file,['-show_streams','-show_format','-show_chapters'],signal);
  const [v,a]=metadata.streams??[];
  need(metadata.streams?.length===2&&v?.codec_type==='video'&&a?.codec_type==='audio'&&a.codec_name==='aac',
    `Expected exactly one video and one AAC stream with no stray stream: ${path.basename(file)}.`);
  need(v.sample_aspect_ratio==='1:1'&&v.display_aspect_ratio==='16:9',`Wrong explicit stream sample or display aspect ratio: ${path.basename(file)}.`);
  need([v,a].every(s=>s.disposition?.default===1),`Both audio and video must have default stream disposition: ${path.basename(file)}.`);
  need([v,a].every(s=>!s.side_data_list?.some(d=>/display matrix/i.test(d.side_data_type??'')||Object.hasOwn(d,'displaymatrix')||Object.hasOwn(d,'rotation'))),
    `Unexpected stream display-matrix side data: ${path.basename(file)}.`);
  need(v.color_space==='bt709'&&v.color_range==='tv'&&v.color_primaries==='bt709'&&v.color_transfer==='bt709',
    `Wrong BT.709 TV-range tags: ${path.basename(file)}.`);
  const allowed=(tags,stock)=>Object.entries(tags??{}).every(([k,value])=>Object.hasOwn(stock,k)&&stock[k]===value);
  const streamTags={language:'und',vendor_id:'[0][0][0][0]'};
  need(metadata.chapters?.length===0&&allowed(metadata.format.tags,{major_brand:'isom',minor_version:'512',compatible_brands:'isomiso2avc1mp41'})&&
    allowed(v.tags,{...streamTags,handler_name:'VideoHandler',encoder:'Lavc libx264'})&&allowed(a.tags,{...streamTags,handler_name:'SoundHandler'}),
  `Unexpected non-stock MP4 title, metadata or chapters: ${path.basename(file)}.`);
  return {metadata,presentation:{...presentation,streamDispositions:{video:'default',audio:'default'},streamDisplayMatrix:false}};
}

export async function videoAndPackets(file, dims, count, signal, { strip = false } = {}) {
  const inspected=strip?null:await inspectPlaybackPresentation(file,dims,count,signal);
  const m=inspected?.metadata??await probe(file,['-show_streams','-show_format'],signal);
  const v = m.streams[0];
  const tb=strip?(typeof v?.time_base==='string'?probeNumber(v.time_base.split('/')[1]):NaN):VTB;
  const step = tb / RATE;
  need(Number.isInteger(step) && step > 0 && v?.time_base === `1/${tb}` && m.streams.length === (strip ? 1 : 2) && v.codec_type === 'video' && v.codec_name === 'h264' &&
    v.width === dims.width && v.height === dims.height && v.pix_fmt === 'yuv420p' && v.avg_frame_rate === '60/1' && v.r_frame_rate === '60/1' &&
    v.start_pts===0&&probeNumber(v.duration_ts)===count*step&&probeNumber(v.nb_frames)===count,`Unexpected video facts: ${path.basename(file)}.`);
  if(inspected)m.presentation=inspected.presentation;
  const { packets } = await probe(file, ['-select_streams', 'v:0', '-show_packets', '-show_entries', 'packet=pts,duration'], signal);
  need(Array.isArray(packets)&&packets.every(p=>probeNumber(p.duration)===step),`Unexpected video packet durations: ${path.basename(file)}.`);
  ptsGrid(packets.map(({pts})=>probeNumber(pts)).sort((a,b)=>a-b),0,step,count,path.basename(file));
  return m;
}

export async function avcEssence(file,count,signal) {
  const {packets,streams}=await probe(file,['-select_streams','v:0','-show_packets','-show_streams','-show_data_hash','sha256',
    '-show_entries','packet=pts,dts,duration,pos,size,data_hash:stream=extradata_hash'],signal);
  need(Array.isArray(packets)&&packets.length===count&&packets.every(p=>Number.isSafeInteger(p.pts)&&Number.isSafeInteger(p.dts)&&
    probeNumber(p.duration)===VTB/RATE&&probeHash(p.data_hash)),`Invalid AVC packet ledger: ${path.basename(file)}.`);
  const decoderConfig=streams?.[0]?.extradata_hash;
  need(Array.isArray(streams)&&streams.length===1&&probeHash(decoderConfig),`Missing exact AVC decoder configuration: ${path.basename(file)}.`);
  return {packets,decoderConfig};
}

export async function videoPacketLedger(file, count, signal) {
  const [{packets,decoderConfig},{samples,sync}]=await Promise.all([
    avcEssence(file,count,signal),inspectVideoRandomAccess(file,count,signal),
  ]);
  need(packets.every((p,i)=>probeNumber(p.pos)===samples[i].pos&&probeNumber(p.size)===samples[i].size&&
    p.dts===packets[0].dts+i*(VTB/RATE)),`AVC packets do not match the MP4 sample mapping in decode order: ${path.basename(file)}.`);
  const hash=createHash('sha256');
  hash.update(`decoder:${decoderConfig}\n`);
  hash.update(`decode-order-idr:${sync.join(',')}\n`);
  for(const p of packets)hash.update(`${p.pts}:${p.dts}:${p.duration}:${p.data_hash}\n`);
  return hash.digest('hex');
}

export function replayArguments(cfg, dims, hd, output, label) {
  need(label==='master'||label==='hd','Invalid exact replay stream selection.');
  // Both production branches receive BT.709 limited samples from vstack;
  // here the independent compositor and scaler already produced those bytes.
  return [...STRICT,'-n',...rawin(dims.width,dims.height),'-map','0:v:0','-an',
    '-vf','settb=expr=1/60000,setpts=N*1000,setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709,setsar=1',
    ...encoderArguments(cfg)[label],'-fps_mode','passthrough','-map_metadata','-1','-map_chapters','-1',
    '-fflags','+bitexact','-movflags','+faststart','-video_track_timescale',String(VTB),'-f','mp4',output];
}

const AAC_UNIT=1024, PCM_PAIR_BYTES=4;
export function audioSeekUnits(samples) {
  const last=Math.floor((samples-AAC_UNIT)/AAC_UNIT);
  return [...new Set([1,9,...[.25,.55,.85].map(x=>Math.floor(last*x))])]
    .filter(unit=>unit>=1&&unit<=last).sort((a,b)=>a-b);
}

export async function seekAacPcm(file,unit,signal) {
  need(Number.isInteger(unit)&&unit>=1,'Invalid AAC seek witness.');
  // Seek one AAC access unit before the target, not to the target itself.
  // Discard the first decoded unit and compare the following target unit.
  const samples=(unit-1)*AAC_UNIT, time=(samples/48000).toFixed(6);
  // Disable video at input and map only AAC. The linear PCM comparison, not
  // the demuxer's seek request, proves the observed target unit.
  const {stdout}=await run('ffmpeg',[...STRICT,'-ss',time,'-vn','-i',file,'-map','0:a:0',
    '-af',`atrim=start_sample=${AAC_UNIT}:end_sample=${2*AAC_UNIT}`,'-c:a','pcm_s16le','-f','s16le','pipe:1'],
  {signal,max:AAC_UNIT*PCM_PAIR_BYTES,ms:120000});
  need(stdout.length===AAC_UNIT*PCM_PAIR_BYTES,`AAC seek returned no complete access unit ${unit}: ${path.basename(file)}.`);
  return stdout;
}

// Decode only the exact packet pair (or the direct-entry negative control).
// A demuxer can silently seek earlier. With these verified AAC-LC bytes the
// fresh decoder has no earlier packet and cannot conceal missing roll state.
export async function decodeAacAccessUnitWindow(file,unit,packets,signal,preroll=1) {
  need(Number.isInteger(unit)&&unit>=1&&unit+1<packets.length&&[0,1].includes(preroll),'Invalid isolated AAC seek witness.');
  const fd=await fs.promises.open(file,'r'), rows=[];
  try {
    // The priming packet occupies ledger row zero; playback unit 0 is row 1.
    for(let i=unit+1-preroll;i<=unit+1;i++) {
      signal?.throwIfAborted();
      const {pos,size,data_hash}=packets[i], at=probeNumber(pos), bytes=probeNumber(size), n=bytes+7;
      need(Number.isSafeInteger(at)&&at>=0&&Number.isInteger(bytes)&&bytes>0&&n<=0x1fff,'AAC access unit cannot be independently framed.');
      const payload=Buffer.alloc(bytes);
      for(let read=0;read<bytes;) {
        const {bytesRead}=await fd.read(payload,read,bytes-read,at+read);
        need(bytesRead>0,'Truncated AAC access unit in seek witness.');
        read+=bytesRead;
      }
      need(createHash('sha256').update(payload).digest('hex')===data_hash?.slice(7).toLowerCase(),
        'AAC access unit changed before seek witness.');
      const adts=Buffer.from([0xff,0xf1,0x4c,0x80|(n>>11),(n>>3)&0xff,((n&7)<<5)|0x1f,0xfc]);
      rows.push(adts,payload);
    }
  } finally {await fd.close();}
  const skip=preroll*AAC_UNIT;
  const {stdout}=await run('ffmpeg',[...STRICT,'-f','aac','-i','pipe:0','-map','0:a:0',
    '-af',`atrim=start_sample=${skip}:end_sample=${skip+AAC_UNIT}`,'-c:a','pcm_s16le','-f','s16le','pipe:1'],
  {input:Buffer.concat(rows),signal,max:AAC_UNIT*PCM_PAIR_BYTES,ms:120000});
  need(stdout.length===AAC_UNIT*PCM_PAIR_BYTES,'Isolated AAC seek did not decode exactly one full target access unit.');
  return stdout;
}

export async function audioProof(file,count,signal,{presentation,checkSeek=false}={}) {
  const a = (await probe(file, ['-select_streams', 'a:0', '-show_streams','-show_data_hash','sha256'], signal)).streams[0];
  need(a?.codec_name === 'aac' && a.profile === 'LC' && a.sample_rate === '48000' && a.channels === 2 && a.channel_layout === 'stereo' &&
    a.time_base==='1/48000'&&a.start_pts===0&&probeNumber(a.duration_ts)===count*800,`Unexpected AAC timeline/format: ${path.basename(file)}.`);
  const { packets } = await probe(file, ['-select_streams', 'a:0', '-show_packets', '-show_data_hash', 'sha256', '-show_entries',
    'packet=pts,dts,duration,pos,size,data_hash:packet_side_data=side_data_type,skip_samples,discard_padding'], signal);
  const at=count*800, units=Math.ceil((at+AAC_UNIT)/AAC_UNIT);
  need(probeHash(a.extradata_hash)&&Array.isArray(packets)&&packets.length===units,
    `Wrong AAC access unit count or decoder config: ${path.basename(file)}.`);
  const decoderConfigSha256=a.extradata_hash.slice(7);
  for (const [i,p] of packets.entries()) {
    const pts=(i-1)*AAC_UNIT, side=p.side_data_list??[], len=probeNumber(p.size), pos=probeNumber(p.pos);
    need(p.pts===pts&&p.dts===pts&&probeNumber(p.duration)===Math.min(AAC_UNIT,at-pts)&&Array.isArray(side)&&
      Number.isSafeInteger(len)&&len>0&&Number.isSafeInteger(pos)&&pos>=0&&probeHash(p.data_hash)&&
      (i===0?side.length===1&&side[0].side_data_type==='Skip Samples'&&side[0].skip_samples===AAC_UNIT&&side[0].discard_padding===0:side.length===0),
    `AAC access unit cadence, priming, end or hash is invalid: ${path.basename(file)}.`);
  }
  if(presentation)need(presentation.roll?.distance===-1&&presentation.roll?.accessUnits===units&&
    presentation.decoderConfigSha256===decoderConfigSha256&&
    presentation.sampleMapSha256===sampleLayoutDigest(packets.map(p=>({pos:probeNumber(p.pos),size:probeNumber(p.size)}))),
  `AAC demux does not match the proved access unit map, roll or decoder config: ${path.basename(file)}.`);
  const ledger=packets.map(({pos,...p})=>p), first=ledger[0], last=ledger.at(-1);
  const packetSha256 = createHash('sha256').update(JSON.stringify(ledger)).digest('hex');
  const seekRequired=Boolean(presentation)||checkSeek;
  const windows=(seekRequired?audioSeekUnits(at):[]).map(unit=>
    ({unit,start:unit*AAC_UNIT*PCM_PAIR_BYTES,pcm:Buffer.alloc(AAC_UNIT*PCM_PAIR_BYTES)}));
  // The last coded AAC block may decode with normal zero-padding beyond the
  // track edit. Compare decoded samples only within the proven playback span.
  const pcm=start('ffmpeg',[...STRICT,'-i',file,'-map','0:a:0','-vn','-af',`atrim=end_sample=${at}`,
    '-c:a','pcm_s16le','-f','s16le','pipe:1'],{signal});
  const decoded=createHash('sha256'); let bytes=0;
  try {
    for await(const data of pcm.p.stdout){
      for(const row of windows) {
        const start=Math.max(bytes,row.start), end=Math.min(bytes+data.length,row.start+row.pcm.length);
        if(start<end)data.copy(row.pcm,start-row.start,start-bytes,end-bytes);
      }
      bytes+=data.length;need(bytes<=at*PCM_PAIR_BYTES,'AAC decoder exceeded the verified playback span.');decoded.update(data);
    }
    await pcm.finish(`Strict AAC decode ${path.basename(file)}`);
    need(bytes===at*PCM_PAIR_BYTES,`AAC decoded span is shorter than the timeline: ${path.basename(file)}.`);
  } finally { pcm.kill();await pcm.closed; }
  const seekPcm=[];
  for(const row of windows) {
    const [sought,isolated]=await Promise.all([
      seekAacPcm(file,row.unit,signal),decodeAacAccessUnitWindow(file,row.unit,packets,signal),
    ]);
    need(sought.equals(row.pcm)&&isolated.equals(row.pcm),
      `AAC seek with the stock preroll differs from linear PCM at sample ${row.unit*AAC_UNIT}: ${path.basename(file)}.`);
    seekPcm.push({unit:row.unit,sample:row.unit*AAC_UNIT,sha256:createHash('sha256').update(sought).digest('hex'),isolatedPair:true});
  }
  return {codec:a.codec_name,profile:a.profile,sampleRate:probeNumber(a.sample_rate),channels:a.channels,duration:probeNumber(a.duration),
    timelineSamples:at,playbackPcmSha256:decoded.digest('hex'),bitrate:probeNumber(a.bit_rate),packets:packets.length,packetSha256,
    decoderConfigSha256,first,last,...(seekRequired?{seekPcm}:{}) };
}

export async function measureLoudness(file, count, signal) {
  const args = STRICT.map(a=>a==='error'?'info':a);
  const r = await run('ffmpeg',[...args,'-i',file,'-map','0:a:0','-vn',
    '-af',`atrim=end_sample=${count*800},ebur128=peak=true`,'-f','null','-'],{signal,ms:2*60*60*1000});
  const result = r.stderr.match(/Summary:[\s\S]*?\bI:\s+(-?\d+(?:\.\d+)?) LUFS[\s\S]*?True peak:\s*Peak:\s+(-?\d+(?:\.\d+)?) dBFS/);
  // Tiny rehearsals may have no 400 ms integration window or zero peak.
  need(result || count < 24, 'EBU R128 summary is missing.');
  return result ? { lufs: Number(result[1]), dbtp: Number(result[2]) } : { lufs: null, dbtp: null, note: 'Span too short for EBU R128 integration.' };
}

export async function isFastStart(file) {
  const fd = await fs.promises.open(file, 'r');
  try {
    const { size } = await fd.stat();
    const head = Buffer.alloc(16);
    let at = 0, sawMoov = false;
    while (at + 8 <= size) {
      const { bytesRead } = await fd.read(head, 0, Math.min(16, size - at), at);
      const kind = head.toString('ascii', 4, 8);
      let next = head.readUInt32BE(0);
      if (next === 1) { if (bytesRead < 16) return false; next = Number(head.readBigUInt64BE(8)); if (next < 16) return false; }
      else if (next === 0) next = size - at;
      if (!Number.isSafeInteger(next) || next < 8 || at + next > size) return false;
      if (kind === 'moov') sawMoov = true;
      if (kind === 'mdat') return sawMoov;
      at += next;
    }
    return false;
  } finally { await fd.close(); }
}
