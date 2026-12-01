import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { need } from './desktop-proof.mjs';

const events=new AsyncLocalStorage(), exec=promisify(execFile);
const JOURNAL='task.jsonl', LOG='finish.log', LIMIT=8*1024*1024;
const orderForm=(value)=>typeof value==='string'&&value.length===40&&/^[a-f0-9]{40}$/.test(value);
const integer=(n)=>Number.isInteger(n)&&n>=0;
const instant=(s)=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const plain=(f)=>{
  const s=fs.lstatSync(f);
  need(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size<=LIMIT,'Unsafe or oversized FINISH task record.');
  return s;
};
const text=(f)=>{plain(f);return fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');};
const plainDir=(d)=>{
  for(let walk=path.resolve(d);;) {
    const s=fs.lstatSync(walk);
    need(s.isDirectory()&&!s.isSymbolicLink(),'Unsafe FINISH task directory or ancestor.');
    const parent=path.dirname(walk);
    if(parent===walk)break;
    walk=parent;
  }
  return fs.realpathSync.native(d);
};
const taskName=(order)=>new RegExp(`^finish-${order.slice(0,12)}-[a-zA-Z0-9]{8}$`);
const now=()=>new Date().toISOString();
const ident=(r)=>r&&integer(r.pid)&&integer(r.parent)&&instant(r.born)&&typeof r.image==='string';
const same=(a,b)=>a?.pid===b?.pid&&a?.parent===b?.parent&&a?.born===b?.born&&a?.image===b?.image;
const absent=(f)=>!fs.lstatSync(f,{throwIfNoEntry:false});
export const workerExitPath=(log)=>log+'.worker-exit';

// The task controller's observation is supplied separately by the operator.
// Neither recovery, this process nor its live Bash parent observes outer exit.
export function requireOuterTaskObservation(log,order,{taskId,code,observedLog,observedOrder}={}) {
  need(typeof taskId==='string'&&taskId.trim()===taskId&&taskId.length>0&&taskId.length<=160&&
    !/[\x00-\x1f\x7f]/.test(taskId)&&code==='0'&&typeof observedLog==='string'&&observedLog.length>0&&
    path.isAbsolute(observedLog)&&path.resolve(observedLog)===path.resolve(log)&&orderForm(order)&&observedOrder===order,
  'FINISH HOLD: separately observed outer background task exit zero and its exact order and numbered log are required.');
  return taskId;
}

export async function windowsProcessSnapshot(signal) {
  need(process.platform==='win32','FINISH process recovery requires native Windows.');
  const ps=path.join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const source=`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$boot = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToUniversalTime().ToString('o')
$rows = @(Get-CimInstance Win32_Process | ForEach-Object {
  [pscustomobject]@{pid=[int]$_.ProcessId; parent=[int]$_.ParentProcessId;
    born=if ($null -ne $_.CreationDate) {$_.CreationDate.ToUniversalTime().ToString('o')} else {$null};
    image=[string]$_.Name; executable=[string]$_.ExecutablePath}
})
[pscustomobject]@{boot=$boot; now=[DateTime]::UtcNow.ToString('o'); rows=$rows} | ConvertTo-Json -Depth 4 -Compress
`;
  const {stdout,stderr}=await exec(ps,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(source,'utf16le').toString('base64')],
    {timeout:20000,maxBuffer:LIMIT,windowsHide:true,signal});
  need(!stderr.trim(),'Windows process inventory returned a warning.');
  const value=JSON.parse(stdout);
  need(instant(value.boot)&&instant(value.now)&&Date.parse(value.boot)<=Date.parse(value.now)&&Array.isArray(value.rows)&&
    value.rows.every(r=>integer(r.pid)&&integer(r.parent)&&typeof r.image==='string')&&
    new Set(value.rows.map(r=>r.pid)).size===value.rows.length,'Windows process inventory is incomplete or ambiguous.');
  return value;
}

function append(file,value,first=false) {
  if(!first)plain(file);
  const fd=fs.openSync(file,first?'ax':'a');
  try {fs.writeFileSync(fd,JSON.stringify({utc:now(),...value})+'\n');fs.fsyncSync(fd);}
  finally {fs.closeSync(fd);}
}

function newExit(file,status) {
  const fd=fs.openSync(file,'wx');
  try {fs.writeFileSync(fd,status+'\n');fs.fsyncSync(fd);}
  finally {fs.closeSync(fd);}
}

export function readTaskRecords(dir,order,{allowIncomplete=false}={}) {
  need(orderForm(order)&&taskName(order).test(path.basename(dir)),'Not a numbered FINISH directory for the authenticated order.');
  const journal=path.join(dir,JOURNAL), log=path.join(dir,LOG), workerExit=workerExitPath(log);
  const raw=text(journal), incomplete=!raw.endsWith('\n');
  need(!incomplete||allowIncomplete,'FINISH journal has an incomplete record.');
  const complete=incomplete?raw.slice(0,raw.lastIndexOf('\n')+1):raw;
  const rows=complete.trimEnd().split('\n').map(l=>JSON.parse(l));
  const [head]=rows;
  need(head?.event==='task'&&head.order===order&&head.task===path.basename(dir)&&head.log===LOG&&
    instant(head.utc)&&instant(head.boot)&&Date.parse(head.boot)<=Date.parse(head.utc)&&ident(head.launcher)&&
    Date.parse(head.launcher.born)>=Date.parse(head.boot)&&Date.parse(head.launcher.born)<=Date.parse(head.utc)&&/^bash\.exe$/i.test(head.launcher.image),
  'FINISH journal does not prove a numbered native launcher for this order.');
  const phases=new Map(), children=new Map();
  let final=null;
  for(const [i,row] of rows.entries()) {
    need(instant(row.utc)&&Date.parse(row.utc)>=Date.parse(head.utc),'FINISH journal UTC is invalid.');
    if(i===0)continue;
    need(!final,'FINISH journal has a record after its end.');
    if(row.event==='phase-begin') {
      need(['native','worker'].includes(row.role)&&!phases.has(row.role)&&ident(row.process)&&
        row.process.parent===head.launcher.pid&&/^node\.exe$/i.test(row.process.image)&&
        (row.role!=='worker'||phases.get('native')?.end?.code===0),'FINISH phase order or native process identity is invalid.');
      phases.set(row.role,{begin:row});
    } else if(row.event==='phase-end') {
      const state=phases.get(row.role);
      need(state&&!state.end&&row.pid===state.begin.process.pid&&integer(row.code)&&row.code<=255&&
        [...children.values()].every(c=>c.intent.role!==row.role||c.end),'FINISH phase end is inconsistent or child exit is unaccounted for.');
      state.end=row;
    } else if(row.event==='child-intent') {
      const state=phases.get(row.role);
      need(state&&!state.end&&row.parent===state.begin.process.pid&&typeof row.id==='string'&&!children.has(row.id)&&
        typeof row.image==='string','Invalid FINISH child spawn intent.');
      children.set(row.id,{intent:row});
    } else if(row.event==='child-start') {
      const child=children.get(row.id);
      need(child&&!child.start&&!child.end&&integer(row.pid)&&row.pid>0,'Invalid FINISH child PID record.');
      child.start=row;
    } else if(row.event==='child-end') {
      const child=children.get(row.id);
      need(child&&!child.end&&row.pid===(child.start?.pid??null)&&(row.code===null||integer(row.code)),
        'Invalid FINISH child exit record.');
      child.end=row;
    } else if(row.event==='worker-status') {
      const observedPhase=phases.has('worker')?'worker':'native', last=phases.get(observedPhase);
      need(row.observedPhase===observedPhase&&last?.end?.code===row.code&&row.pid===head.launcher.pid&&
        (row.code!==0||observedPhase==='worker'),
        'Worker status disagrees with its recording Bash process or phase records.');
      final=row;
    } else throw new Error('Unrecognized FINISH task journal record.');
  }
  const workerExitCode=absent(workerExit)?null:text(workerExit);
  need(workerExitCode===null||final&&workerExitCode===final.code+'\n','FINISH worker exit file disagrees with its own journal.');
  return {head,phases,children,final,workerExitCode,log,journal,workerExit,incomplete};
}

export async function taskPhase({dir,order,role,action,signal,snapshot=windowsProcessSnapshot}) {
  need(orderForm(order)&&taskName(order).test(path.basename(dir))&&['native','worker'].includes(role),
    'Invalid numbered FINISH task phase.');
  const root=plainDir(dir), file=path.join(root,JOURNAL);
  plain(path.join(root,LOG));
  const state=await snapshot(signal);
  const readIdentity=(pid)=>{
    const r=state.rows.find(item=>item.pid===pid);
    return r&&{pid:r.pid,parent:r.parent,born:r.born,image:r.image};
  };
  const self=readIdentity(process.pid), launcher=readIdentity(process.ppid);
  need(ident(self)&&ident(launcher)&&self.parent===launcher.pid&&/^bash\.exe$/i.test(launcher.image)&&/^node\.exe$/i.test(self.image),
    'Cannot prove the native Bash launcher and Node phase identities.');
  if(role==='native')append(file,{event:'task',order,task:path.basename(root),log:LOG,boot:state.boot,launcher},true);
  else {
    const previous=readTaskRecords(root,order);
    need(previous.head.boot===state.boot&&same(previous.head.launcher,launcher)&&previous.phases.get('native')?.end?.code===0&&
      !previous.phases.has('worker')&&!previous.final,'FINISH worker does not belong to the same live launcher and successful native phase.');
  }
  append(file,{event:'phase-begin',role,process:self});
  const context={file,role,pending:new Set(),fault:null};
  let value, fault;
  try {value=await events.run(context,action);} catch(e){fault=e;}
  need(!context.pending.size&&!context.fault,'FINISH child process journal is incomplete, hold this task.');
  append(file,{event:'phase-end',role,pid:self.pid,code:fault?1:0});
  if(fault)throw fault;
  return value;
}

// Journal before calling spawn, and after the OS supplies its PID. An intent
// without an end is deliberately unresolved after interruption.
export function taskChild(program,spawn) {
  const ctx=events.getStore();
  if(!ctx)return spawn();
  const id=randomUUID(), image=path.basename(program);
  append(ctx.file,{event:'child-intent',role:ctx.role,parent:process.pid,id,image});
  ctx.pending.add(id);
  const child=spawn();
  child.once('close',(code,signal)=>{
    try {append(ctx.file,{event:'child-end',id,pid:child.pid??null,code,signal});ctx.pending.delete(id);}
    catch(e){ctx.fault=e;}
  });
  if(child.pid) {
    try {append(ctx.file,{event:'child-start',id,pid:child.pid});}
    catch(e){ctx.fault=e;child.kill();throw e;}
  }
  return child;
}

export async function recordWorkerExit(dir,order,code,signal,snapshot=windowsProcessSnapshot) {
  need(integer(code)&&code<=255,'Invalid FINISH shell exit.');
  const state=readTaskRecords(plainDir(dir),order), os=await snapshot(signal);
  need(!state.final&&state.workerExitCode===null&&os.boot===state.head.boot&&
    same(state.head.launcher,os.rows.find(r=>r.pid===process.ppid)),'Cannot authenticate the FINISH worker status recorder parent.');
  const observedPhase=state.phases.has('worker')?'worker':'native', phase=state.phases.get(observedPhase);
  need(phase?.end?.code===code&&(code!==0||state.phases.has('worker')),'FINISH observed worker status and phase exits disagree.');
  append(state.journal,{event:'worker-status',observedPhase,pid:process.ppid,code});
  newExit(state.workerExit,code);
}

export function taskPresence(state,os) {
  const [found,undetermined]=[new Map(),new Set()];
  if(state.head.boot!==os.boot) {
    need(Date.parse(os.boot)>Date.parse(state.head.utc),'Boot evidence predates this FINISH journal.');
    return {status:'REBOOTED',found,undetermined};
  }
  const rows=new Map(os.rows.map(r=>[r.pid,r]));
  const roots=new Map();
  const bind=(expected,label)=>{
    roots.set(expected.pid,expected);
    const got=rows.get(expected.pid);
    if(got) {
      if(same(got,expected))found.set(got.pid,{...got,label});
      else undetermined.add(got.pid);
    }
  };
  bind(state.head.launcher,'launcher');
  for(const [role,p] of state.phases)bind(p.begin.process,role);
  for(const c of state.children.values()) {
    if(c.start) {
      const got=rows.get(c.start.pid), t=Date.parse(c.intent.utc);
      if(got) {
        if(ident(got)&&got.parent===c.intent.parent&&Date.parse(got.born)>=t-2000&&
          path.parse(got.image).name.toLowerCase()===path.parse(c.intent.image).name.toLowerCase())
          found.set(got.pid,{...got,label:'journal-child'});
        else undetermined.add(got.pid);
      }
      if(!got&&!c.end) {
        roots.set(c.start.pid,{born:new Date(t-2000).toISOString()});
        undetermined.add(c.start.pid);
      }
    } else if(!c.end)undetermined.add(c.intent.parent);
  }
  for(let changed=true;changed;) {
    changed=false;
    for(const row of os.rows) {
      const parent=found.get(row.parent)??roots.get(row.parent);
      if(found.has(row.pid)||!parent||row.pid===row.parent)continue;
      if(undetermined.has(row.parent)||!ident(row)||Date.parse(row.born)<Date.parse(parent.born)){undetermined.add(row.pid);continue;}
      found.set(row.pid,{...row,label:'descendant'});changed=true;
    }
  }
  // An incomplete tree is never proof an orphan or a reused PID is gone.
  return {status:found.size?'LIVE':undetermined.size||state.incomplete||!state.final||state.workerExitCode===null?'UNRESOLVED':'RECORDED WORKER EXIT ONLY',found,undetermined};
}

export async function inspectNumberedTask(logs,order,selection,{say=console.log,signal,snapshot=windowsProcessSnapshot}={}) {
  need(orderForm(order),'Supply the separately authenticated exact FINISH SHA.');
  const base=plainDir(logs);
  const candidates=fs.readdirSync(base).filter(n=>taskName(order).test(n)).sort();
  for(const n of candidates)say(`FINISH NUMBERED TASK ${n}`);
  need(selection?candidates.includes(selection):candidates.length===1,'Missing or ambiguous numbered FINISH task, hold. Never select by age.');
  const dir=plainDir(path.join(base,selection??candidates[0]));
  need(path.dirname(dir)===base,'FINISH task directory alias.');
  const log=path.join(dir,LOG), journal=path.join(dir,JOURNAL), workerExit=workerExitPath(log);
  say(`FINISH LOG ${log}`);
  say(`FINISH JOURNAL ${journal}`);
  say(`FINISH WORKER EXIT PATH ${workerExit}`);
  say('FINISH OUTER BACKGROUND TASK EXIT UNKNOWN TO THIS RECOVERY');
  if(!absent(log))say(`FINISH LOG TAIL\n${text(log).trimEnd().split('\n').slice(-8).join('\n')}`);
  if(!absent(workerExit)) {
    const raw=text(workerExit);
    if(/^(0|[1-9][0-9]{0,2})\n$/.test(raw))say(`FINISH WORKER EXIT FILE VALUE ${raw.trim()}, unverified until matched to journal`);
  }
  const state=readTaskRecords(dir,order,{allowIncomplete:true}), os=await snapshot(signal);
  const current=taskPresence(state,os);
  say(`FINISH WORKER EXIT ${state.workerExitCode===null?'MISSING':state.workerExitCode.trim()} phase=${state.final?.observedPhase??'UNKNOWN'} (${state.workerExit})`);
  say(`FINISH LAUNCHER pid=${state.head.launcher.pid} created=${state.head.launcher.born} boot=${state.head.boot}`);
  for(const [role,p] of state.phases)say(`FINISH PHASE ${role} pid=${p.begin.process.pid} created=${p.begin.process.born} exit=${p.end?.code??'UNKNOWN'}`);
  for(const c of state.children.values())if(!c.end)say(`FINISH OPEN CHILD pid=${c.start?.pid??'UNKNOWN'} parent=${c.intent.parent} image=${c.intent.image}`);
  for(const p of current.found.values())say(`FINISH LIVE ${p.label} pid=${p.pid} parent=${p.parent} created=${p.born} image=${p.image}`);
  for(const pid of current.undetermined)say(`FINISH PROCESS UNKNOWN pid=${pid}`);
  say(`FINISH BOOT NOW ${os.boot}`);
  return {...current,state};
}
