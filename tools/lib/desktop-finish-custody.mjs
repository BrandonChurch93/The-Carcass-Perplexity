import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { filesHash, state } from './hash.mjs';
import { chunkArgs, chunkPlan, sameBuild } from './film-core.mjs';
import { config, rel } from './paths.mjs';
import { INVENTORY, PRODUCTION, REPORT, RUN, assertRecord, need, regularFile, safeDir,
  sha256File, singleLine, validateSpan } from './desktop-proof.mjs';
import { claimDesktopFolder, finishLockReceiptSafe } from './desktop-finish-lock.mjs';
import { encoderArguments, exactCaptureToolVersions, mediaEnvironment, ProcessTreeClosureError, run } from './desktop-finish-media.mjs';

export const PRIVATE_REPO = 'BrandonChurch93/The-Carcass-Private';
export const INPUT_TAG = 'finish-inputs-1';
export const FINISH_SCHEMA = 'the-carcass/desktop-finish-inputs/v1';
// Binding for the elected CURE and the exact FINISH-2 manifest submitted for independent audit.
const FINISH2_BINDING = Object.freeze({
  lockedCommit: 'f2792c35bbd39629a61384017faefb7343e4184c', // BIND_CURE_SHA
  captureManifestSha256: 'da63dea1f6689d7ea7d10fc25c0956d5bce63a1672f877b087d07daae1a9a57b', // BIND_CURE_MANIFEST_SHA256
  identity: { // BIND_CURE_ENGINE_AND_UNIT_PINS
    engine: '10ef2df13d6e1058',
    units: {
      heart: '45229c736911dcd4', ribs: 'a47e1bb458475047', breath: 'a80db67eb4b1638c', marsh: '21a5beac24efc1b3',
      spine: '13d6af953b6ec3cb', eye: '74e7c1f585936823', reveal: '05069ab891b92f17', film: 'a811eb13089eda90',
    },
  },
  finishManifestSha256: 'a56a21f3700e1d479447327b46865bffdb7b2a4ffb12994edca6cfb942d8a70d', // BIND_FINISH2_MANIFEST_SHA256
});
export const CURED_CAPTURE_DIR = 'capture-vulkan-2';
const CURE_VULKAN_LOOK='1c943df6adbdb3deaeb078d2e11dfdc54de732ad98536c16062d5ecef5a53950';
const CURE_LAB_GATE={reportSha256:'4bfd9ff9cc20d72dacff94e9f45423bcf301c0a176d502a02bd5e7657a33e6a3',
  manifestSha256:'dfe3d4ba85cc3c79a49463cb0a96e8fa236db94e7500e8680b0bb1aab556a595'};
const FROZEN_INPUTS = {
  colour: {name:'Carcass-Final-Caption-Strip-Colour.mp4',bytes:79719653,sha256:'9d85e2ba6d7dfd95e00a3fe088633e3ca93b2257460275c9ccc059342f8989ed'},
  alpha: {name:'Carcass-Final-Caption-Strip-Alpha.mp4',bytes:178939511,sha256:'572ab6e3bc34f852011ec6a63ad1231c5fc2f03a7a4b851966a52e284587b297'},
  aac: {name:'Carcass-Final-R2-AAC-320.m4a',bytes:7698146,sha256:'407db22639b838df8b2ce704ad8e8a2b347fc245498ac1a8df2092300ac404ee'},
};
const BUILDER = 'Brandon Church <200545962+BrandonChurch93@users.noreply.github.com>';
const FILM_ORIGIN = 'https://github.com/BrandonChurch93/The-Carcass-Perplexity.git';
const REPORT_REF='refs/heads/local-render-report';
const FETCHED_REPORT_REF='refs/c4/independently-fetched-tip';
const PUBLIC_C4_SECONDS=120;
const PRIVATE_HOST='github.com';
const PRIVATE_QUALIFIED_REPO=`${PRIVATE_HOST}/${PRIVATE_REPO}`;
export const RELEASE_LIMIT = 1_900_000_000;
export const PART_LIMIT = 1_800_000_000;
export const isSha256 = (value) => typeof value==='string'&&value.length===64&&/^[0-9a-f]{64}$/.test(value);
export const isCommit = (value) => typeof value==='string'&&value.length===40&&/^[0-9a-f]{40}$/.test(value);
const isBuildHash = (value) => typeof value==='string'&&value.length===16&&/^[0-9a-f]{16}$/.test(value);
const plainRecord = (value) => value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const enumString = (value,allowed) => typeof value==='string'&&allowed.includes(value);
const optional = (value,check) => value===undefined||check(value);
const listOf = (value,check) => Array.isArray(value)&&value.every(check);
const UNIT_NAMES = ['breath','eye','film','heart','marsh','reveal','ribs','spine'];
const WINDOWS_DEVICE=/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/i;
const TOOL_PATHS=['tools','package.json','package-lock.json','config','cut','assets-src/subs'];
const C4_FILES=['capture-run.json','inventory.json','capture-report.json'];
const gitReadEnv=()=>({...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'});
export const digest = (x) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const safeName = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(s) && !/[. ]$/.test(s) &&
  !WINDOWS_DEVICE.test(s);

function requireCureBinding(binding) {
  const {lockedCommit,captureManifestSha256,identity,finishManifestSha256}=binding;
  need(isCommit(lockedCommit)&&isSha256(captureManifestSha256)&&isSha256(finishManifestSha256)&&
    validBuildIdentity(identity), 'inputs: FINISH-2 is not bound to an audited CURE and FINISH manifest.');
  return binding;
}

function validBuildIdentity(identity) {
  return plainRecord(identity)&&isBuildHash(identity.engine)&&plainRecord(identity.units)&&
    equal(Object.keys(identity.units).sort(),UNIT_NAMES)&&Object.values(identity.units).every(isBuildHash);
}

function exactCaptureIdentity(identity,binding) {
  return validBuildIdentity(identity)&&isCommit(identity.commit)&&identity.commit===binding.lockedCommit&&sameBuild(identity,binding.identity);
}

function hasCureProofBinding(proof, binding) {
  const row=proof?.cureEvidence;
  return plainRecord(row)&&row.lockedCommit===binding.lockedCommit&&row.captureManifestSha256===binding.captureManifestSha256&&
    validBuildIdentity(row.identity)&&sameBuild(row.identity,binding.identity)&&
    enumString(row.method,['fresh-cure-proof','exact-equivalence'])&&isSha256(row.receiptSha256);
}

export function fixedCuredCapturePath(spelling, work) {
  // Reject traversal and aliases even when path.resolve would normalize them to the intended path.
  const ordinary=process.platform==='win32'?spelling.replaceAll('/','\\'):spelling;
  const expected=path.join(work,CURED_CAPTURE_DIR);
  need(ordinary===expected, 'The local FINISH capture is not the fixed ordered capture-vulkan-2 directory.');
  return expected;
}

export function json(file) {
  regularFile(file);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function createDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  return safeDir(dir);
}

export function directoryIdentity(dir) {
  const found=finishPathChain(path.resolve(dir),false);
  return {path:found.actual,id:found.targetId};
}

export function assertDirectory(dir, expected) {
  const a=directoryIdentity(dir);
  need(a.path===expected.path&&a.id===expected.id,`FINISH directory changed identity: ${dir}`);
}

export function exclusiveStage(dir) {
  fs.mkdirSync(dir,{mode:0o700});
  const identity=directoryIdentity(dir);
  return {identity,assert:()=>assertDirectory(dir,identity)};
}

export async function assertFixedNtfsVolume(managed, signal) {
  if(process.platform!=='win32')return;
  const {root}=path.parse(managed);
  need(/^[A-Z]:\\$/i.test(root),'FINISH needs a local fixed NTFS drive.');
  const ps=path.join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const command=Buffer.from(`$d=[System.IO.DriveInfo]::new('${root}'); "$($d.DriveType):$($d.DriveFormat)"`,'utf16le').toString('base64');
  const raw=(await run(ps,['-NoProfile','-NonInteractive','-EncodedCommand',command],{signal,ms:15000})).stdout.toString().trim();
  need(raw==='Fixed:NTFS','FINISH needs a local fixed NTFS drive.');
}

export function isWithin(dir, candidate) {
  const relative = path.relative(dir, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

const directoryId = (s) => `${s.dev}:${s.ino}`;

function finishPathChain(candidate, missingOk) {
  const parsed=path.parse(candidate), pieces=candidate.slice(parsed.root.length).split(path.sep).filter(Boolean);
  if (process.platform==='win32') {
    need(/^[a-z]:\\$/i.test(parsed.root),'Only ordinary local drive paths may be used for FINISH.');
    need(candidate.length<=248,'Extended-length FINISH directories are not supported by the fixed Windows order.');
    need(pieces.every(s=>!/[<>:"|?*\u0000-\u001f]|[. ]$/.test(s) && !WINDOWS_DEVICE.test(s)),
      'Windows alternate streams, trailing dots/spaces and device paths are not valid FINISH paths.');
  }
  const seen=new Set();
  let actual, targetId=null, current=parsed.root;
  for (let i=0;i<=pieces.length;i++) {
    const stat=fs.lstatSync(current,{throwIfNoEntry:false,bigint:true});
    if (!stat) {
      need(missingOk && actual,'Missing capture directory or managed root ancestor.');
      return {actual:path.join(actual,...pieces.slice(i-1)),targetId,ancestors:seen,exists:false};
    }
    need(stat.isDirectory() && !stat.isSymbolicLink(),`Not a regular directory, or a symlink or junction: ${current}`);
    actual=fs.realpathSync.native(current);
    const id=directoryId(stat);
    seen.add(id);
    if (i===pieces.length) targetId=id;
    else current=path.join(current,pieces[i]);
  }
  return {actual,targetId,ancestors:seen,exists:true};
}

// Perform a read-only fence before the first managed directory or lock.
// Compare canonical names and actual directory identities, not user spellings.
export function validateFinishPaths(capturePath, managedPath) {
  if (process.platform==='win32') need(path.parse(capturePath).root.toLowerCase()===path.parse(managedPath).root.toLowerCase(),
    'Capture and FINISH must use the same ordinary local drive letter, with no mapped or substituted drive.');
  const capture=finishPathChain(capturePath,false), managed=finishPathChain(managedPath,true);
  const separated=!isWithin(capture.actual,managed.actual) && !isWithin(managed.actual,capture.actual) &&
    !managed.ancestors.has(capture.targetId) && !(managed.targetId && capture.ancestors.has(managed.targetId));
  need(separated,'Capture must be separate from the managed finish tree.');
  if (managed.exists) {
    finishLockReceiptSafe(managed.actual);
    const visited=new Set([managed.targetId]);
    const walk=(dir)=>{
      for (const entry of fs.readdirSync(dir)) {
        const f=path.join(dir,entry), stat=fs.lstatSync(f,{bigint:true});
        need(!stat.isSymbolicLink(),`Managed FINISH symlink or junction left untouched: ${f}`);
        if (stat.isDirectory()) {
          const id=directoryId(stat), actual=fs.realpathSync.native(f);
          need(!visited.has(id) && !capture.ancestors.has(id) &&
            !isWithin(capture.actual,actual) && !isWithin(actual,capture.actual),
          `Managed FINISH directory aliases the capture or another managed directory: ${f}`);
          visited.add(id);
          walk(f);
        }
      }
    };
    walk(managed.actual);
  }
  return {capture:capture.actual,managed:managed.actual};
}

export function sameIdentityOnDisk(expected) {
  need(sameBuild(state(), expected), 'Checkout picture identity changed during finish.');
}

export const cueInputFiles = ['assets-src/subs/subs.py', 'assets-src/subs/Lato-Medium.ttf', 'cut/CAPTIONS.json', 'cut/CUTLIST.json'];

export function cueWitnesses(data, cut) {
  const firsts = cut.lines.map((line) => line.first);
  need(cut.fps === 60 && cut.frameCount === PRODUCTION.frameCount && data.fps === 60 && data.frameCount === cut.frameCount &&
    data.lines.length === 18 && firsts.length === 18, 'Not the locked 18-cue cut.');
  return data.lines.flatMap((line, i) => {
    const source = cut.lines[i], id = `${line.clip}-${line.line}`;
    need(id === `${source.clip}-${source.line}` && source.text === line.text && source.unit === line.unit && line.rows.join(' ') === line.text,
      `Caption/CUTLIST mismatch for ${id}.`);
    const fadeIn = source.first + 12, hold = Math.floor(line.out * 60) - 1, fadeOut = Math.round((line.out + (line.gone - line.out) / 2) * 60);
    need(fadeIn < hold && hold < fadeOut && fadeOut < PRODUCTION.frameCount, `Invalid timing for ${id}.`);
    return [{ cue:id, phase:'fade-in', frame:fadeIn }, { cue:id, phase:'hold', frame:hold }, { cue:id, phase:'fade-out', frame:fadeOut }];
  });
}

export function calibratedFloor(m) {
  const master=m?.minimumOutside?.master, hd=m?.minimumOutside?.hd;
  need([master,hd].every((r)=>Number.isInteger(r?.frame)&&Number.isFinite(r.psnrDb)&&r.psnrDb>=38) &&
    m?.master?.width===3840 && m.master.height===2160 && m.master.crf===15 &&
    m?.hd?.width===1920 && m.hd.height===1080 && m.hd.crf===16, 'inputs: missing passing calibration at both real output sizes.');
  const computed=Math.min(38,Math.floor((Math.min(master.psnrDb,hd.psnrDb)-4)*1000)/1000);
  need(m.floorDb===computed && computed>0, 'inputs: calibrated gross-fault floor is inconsistent.');
  return computed;
}

export function strictFinishText(bytes) {
  let text;
  try { text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes); }
  catch { throw new Error('inputs: FINISH order bytes must be valid UTF-8.'); }
  need(!/[\r\0]/.test(text),'inputs: FINISH order requires LF-only text with no CR or NUL bytes.');
  return text;
}

function rawFinishCommit(obj) {
  const separator=obj.indexOf('\n\n');
  need(separator>0,'inputs: invalid FINISH commit object.');
  const headers=strictFinishText(obj.subarray(0,separator)).split('\n');
  const bytes=obj.subarray(separator+2), text=strictFinishText(bytes);
  return {headers,bytes,text};
}

function finishSubject(text) {
  need(typeof text==='string','inputs: FINISH order message must be text.');
  const [subject,separator]=text.split('\n',2), title=subject.slice('FINISH: '.length);
  need(subject.startsWith('FINISH: ')&&title.length>0&&title===title.trim()&&separator===''&&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(subject),
    'inputs: supply a single FINISH subject line followed by a blank line.');
  return subject;
}

export async function checkRawFinishMessage(root,commit,expected,signal) {
  need(isCommit(commit),'inputs: supply the exact FINISH commit SHA.');
  strictFinishText(expected);
  const {stdout}=await run('git',['--no-replace-objects','-C',root,'cat-file','commit',commit],
    {env:gitReadEnv(),signal,ms:45000});
  const {bytes,text}=rawFinishCommit(stdout);
  need(bytes.equals(expected),'inputs: the raw FINISH commit body is not byte-for-byte equal to the checked message.');
  finishSubject(text);
}

export async function finishOrderDigest(root, expectedOrder, signal, git = run, binding = FINISH2_BINDING) {
  binding=requireCureBinding(binding);
  need(isCommit(expectedOrder), 'inputs: supply the exact SHA from the independently authenticated first-parent FINISH order.');
  const env = gitReadEnv();
  const raw = async (...argv) => (await git('git',['--no-replace-objects','-C',root,...argv],{env,signal,ms:45000})).stdout;
  const read = async (...argv) => (await raw(...argv)).toString();
  need((await read('config','--local','--get-all','remote.origin.url')).trim()===FILM_ORIGIN,
    'inputs: the checkout origin is not the fixed film repository.');
  const named = async (tip='refs/remotes/origin/main') => (await read('log','--first-parent','--format=%H%x09%s',tip)).split(/\r?\n/)
    .map(line=>line.split('\t',2)).find(([,subject])=>/^(READY|CURE|HALT|FINISH)(?:[ :]|$)/.test(subject??''));
  const newest = await named();
  need(newest?.[0]===expectedOrder && newest[1].startsWith('FINISH: ') && (await read('rev-parse','HEAD')).trim()===expectedOrder,
    'inputs: HEAD is not the authenticated newest first-parent FINISH order. Hold and watch S8 without rerunning FINISH.');
  const {headers,text}=rawFinishCommit(await raw('cat-file','commit',expectedOrder));
  need(headers.filter(s=>s.startsWith('parent ')).length===1 &&
    headers.some(s=>s.startsWith(`author ${BUILDER} `)) && finishSubject(text)===newest[1],
    'inputs: FINISH must be the Builder\'s own one-parent order.');
  const listing=await read('ls-tree','-r','-z',expectedOrder,'--',...TOOL_PATHS);
  const order=parseFinishOrderMessage(text,listing,binding);
  const cure=await named(`${expectedOrder}^`);
  need(cure?.[0]===binding.lockedCommit&&cure[1].startsWith('CURE: '),
    'inputs: the prior first-parent authority is not the exact bound CURE.');
  need((await read('status','--porcelain=v1','--untracked-files=all')).trim()==='','inputs: the authorized FINISH checkout is not clean.');
  need((await read('rev-parse','HEAD')).trim()===expectedOrder&&(await named())?.[0]===expectedOrder,
    'inputs: the newest authenticated first-parent order changed during the local check.');
  return {commit:expectedOrder,...order};
}

export async function finishToolProvenance(root, signal) {
  const files=[
    'tools/desktop-finish.mjs','tools/lib/desktop-finish-custody.mjs','tools/lib/desktop-finish-lock.mjs',
    'tools/lib/desktop-finish-media.mjs','tools/lib/desktop-finish-qa.mjs','tools/lib/desktop-finish-presentation.mjs',
    'tools/lib/desktop-finish-native.mjs','tools/lib/desktop-finish-task.mjs','tools/lib/desktop-finish-disposable.mjs',
    'tools/desktop-finish-launch.sh','tools/desktop-finish-player.ps1',
    'tools/desktop-join-check.mjs','package-lock.json',
  ];
  signal?.throwIfAborted();
  return Object.fromEntries(await Promise.all(files.map(async f=>[f,await sha256File(path.join(root,f))])));
}

export const FINISH_BLOCK_START='BEGIN CARCASS FINISH CAPTURE V1';
export const FINISH_BLOCK_END='END CARCASS FINISH CAPTURE V1';
export function parseFinishOrderBlock(text,{embedded=false}={}) {
  need(typeof text==='string'&&!/[\r\0]/.test(text),'inputs: FINISH capture block requires LF-only text.');
  const lines=text.replace(/\n$/,'').split('\n');
  const match=lines.flatMap((s,i)=>/CARCASS FINISH CAPTURE|ACCEPTED_[A-Z0-9_]+/.test(s)?[i]:[]);
  const start=match[0], location=lines[start+1], gate=lines[start+2];
  const dir=location===`ACCEPTED_CAPTURE_DIR: $W/${CURED_CAPTURE_DIR}`;
  const hash=/^ACCEPTED_GATE_REPORT_SHA256: ([a-f0-9]{64})$/.exec(gate??'');
  need(match.length===4&&match.every((idx,i)=>idx===start+i)&&lines[start]===FINISH_BLOCK_START&&
    lines[start+3]===FINISH_BLOCK_END&&dir&&hash&&(embedded||(start===0&&lines.length===4)),
  'inputs: FINISH capture block must contain exactly the filled ACCEPTED_CAPTURE_DIR and ACCEPTED_GATE_REPORT_SHA256 slots, in order.');
  return {directory:CURED_CAPTURE_DIR,backend:'vulkan',gateReportSha256:hash[1]};
}

export function parseFinishOrderMessage(text,listing,binding=FINISH2_BINDING) {
  binding=requireCureBinding(binding);
  need(typeof text==='string'&&!/[\r\0]/.test(text),'inputs: FINISH order requires LF-only text with no CR or NUL bytes.');
  finishSubject(text);
  const lines=text.split('\n');
  const pin=(name)=>{
    const pins=lines.filter(s=>s.trimStart().startsWith(name));
    const match=pins.length===1&&new RegExp(`^${name}: ([a-f0-9]{64})$`).exec(pins[0]);
    need(match,`inputs: the authorized FINISH order must name exactly one ${name}.`);
    return match[1];
  };
  const sha256=pin('FINISH-MANIFEST-SHA256'), toolsSha256=pin('FINISH-TOOLS-SHA256');
  need(sha256===binding.finishManifestSha256,'inputs: the order must carry the independently audited FINISH manifest SHA-256.');
  need(typeof listing==='string'&&listing.length>0&&digest(listing)===toolsSha256,
    'inputs: the order checkout does not contain the exact independently audited tracked tools and inputs.');
  const gate=parseFinishOrderBlock(text,{embedded:true});
  const locators=lines.flatMap((s,i)=>s.includes('Accepted capture.')?[i]:[]);
  const at=locators[0];
  const c4=/^1\. Accepted capture\. The Builder accepts C4 at ([a-f0-9]{40}) on$/.exec(lines[at]??'');
  const folder=/^   handoff\/reports\/windows-rtx5080\/capture-vulkan-report-([1-9][0-9]*)$/.exec(lines[at+2]??'');
  need(locators.length===1&&c4&&lines[at+1]==='   local-render-report, in the folder'&&folder,
    'inputs: FINISH must name the exact accepted C4 commit and numbered public receipt folder.');
  const spelling=lines[at+3], where=`$W/${CURED_CAPTURE_DIR}.`;
  const gateClaim=spelling===`   and accepts the pinned Vulkan LOOK for ${where}`?'LOOK':
    spelling===`   and accepts final Vulkan PASS ${gate.gateReportSha256} for ${where}`?'PASS':null;
  need(gateClaim,'inputs: the accepted capture line must agree with the ordered gate digest and use the exact LOOK or PASS wording.');
  const order={sha256,toolsSha256,...gate,c4:{commit:c4[1],folder:folder[0].trim(),gateClaim}};
  requireBoundOrderLook(binding,order);
  return order;
}

export async function checkFilledFinishMessage(root,text,signal) {
  finishSubject(text);
  const read=async(...args)=>(await run('git',['--no-replace-objects','-C',root,...args],
    {env:gitReadEnv(),signal,ms:45000})).stdout.toString();
  need((await read('config','--local','--get-all','remote.origin.url')).trim()===FILM_ORIGIN,
    'inputs: the checkout origin is not the fixed film repository.');
  need(!(await read('status','--porcelain=v1','--untracked-files=all')).trim(),'inputs: the audited order template checkout is not clean.');
  const prior=(await read('log','--first-parent','--format=%H %s','HEAD')).split(/\r?\n/)
    .find(line=>/^[a-f0-9]{40} (READY|CURE|HALT|FINISH)(?:[ :]|$)/.test(line));
  need(prior?.startsWith(`${FINISH2_BINDING.lockedCommit} CURE: `),'inputs: the audited checkout is not on the bound first-parent CURE.');
  return parseFinishOrderMessage(text,await read('ls-tree','-r','-z','HEAD','--',...TOOL_PATHS));
}

function c4Locator(order) {
  const c4=order?.c4;
  need(plainRecord(c4)&&isCommit(c4.commit)&&typeof c4.folder==='string'&&
    /^handoff\/reports\/windows-rtx5080\/capture-vulkan-report-[1-9][0-9]*$/.test(c4.folder),
    'inputs: no authenticated C4 commit and numbered folder.');
  return c4;
}

function requireBoundOrderLook(binding,order) {
  if(binding.lockedCommit===FINISH2_BINDING.lockedCommit) {
    need(order.c4?.gateClaim==='LOOK'&&order.gateReportSha256===CURE_VULKAN_LOOK,
      'inputs: the bound order requires the exact pinned Vulkan LOOK digest; HOLD.');
  }
}

const pinnedLook = (g) => plainRecord(g)&&g.gateVerdict==='LOOK'&&g.provisional===true&&g.reportSha256===CURE_VULKAN_LOOK;

function assertBoundC4Look(binding,order,initial,final,chunks) {
  if(binding.lockedCommit!==FINISH2_BINDING.lockedCommit)return;
  requireBoundOrderLook(binding,order);
  need(pinnedLook(initial)&&pinnedLook(final)&&chunks.length===112&&chunks.every(c=>c.gateVerdict==='LOOK'&&
    c.provisional===true&&c.gateReportSha256===CURE_VULKAN_LOOK),
  'inputs: the bound order requires all 112 pieces and all C4 gates under the same pinned provisional Vulkan LOOK; HOLD.');
}

const chromeProof = record => plainRecord(record)&&typeof record.path==='string'&&record.path.length>0&&
  isSha256(record.sha256)&&typeof record.version==='string'&&/^\d+\.\d+\.\d+\.\d+$/.test(record.version)&&
  enumString(record.source,['env','pinned','installed']);
const versionProof = (r) => plainRecord(r)&&['ffmpeg','ffprobe'].every(n=>typeof r[n]==='string'&&
  r[n].startsWith(`${n} version `)&&r[n].trim()===r[n]&&!/[\r\n\0]/.test(r[n]));
function gateEvidenceTypes(g) {
  const image=row=>plainRecord(row)&&isSha256(row.sha256);
  return optional(g.chrome,chromeProof)&&optional(g.determinism,x=>listOf(x,row=>plainRecord(row)&&
    isSha256(row.firstSha256)&&isSha256(row.repeatSha256)))&&
    optional(g.frames,x=>listOf(x,row=>plainRecord(row)&&typeof row.unit==='string'&&typeof row.shot==='string'&&
      isSha256(row.rawSha256)&&optional(row.evidence,r=>plainRecord(r)&&optional(r.desktop,d=>listOf(d,image)))))&&
    optional(g.speed,x=>plainRecord(x)&&optional(x.runs,r=>listOf(r,row=>plainRecord(row)&&listOf(row.frameSha256,isSha256))));
}

function proofDocument(bytes,label) {
  let record;
  try { record=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch(error) { throw new Error(`inputs: ${label} must be a valid UTF-8 JSON proof object.`,{cause:error}); }
  need(plainRecord(record),`inputs: ${label} must be a plain JSON proof object.`);
  return record;
}

function publicReportEnv(home) {
  const env={};
  for(const key of Object.keys(process.env)) if(/^(?:PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|LANG|LC_ALL|TZ|TEMP|TMP|TMPDIR)$/i.test(key))
    env[key]=process.env[key];
  return {...env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:home,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:os.devNull,
    GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0',GIT_ASKPASS:'',SSH_ASKPASS:'',GCM_INTERACTIVE:'never'};
}

export async function readAcceptedC4(_root,order,signal,binding=FINISH2_BINDING) {
  const c4=c4Locator(order), scratch=fs.mkdtempSync(path.join(os.tmpdir(),'carcass-c4-public-'));
  const repo=path.join(scratch,'report.git'), env=publicReportEnv(scratch);
  const clock=AbortSignal.timeout(PUBLIC_C4_SECONDS*1000), deadline=signal?AbortSignal.any([signal,clock]):clock;
  let retain=false,failure;
  const git=async(...args)=>{
    try {
      return (await run('git',['--no-replace-objects','-c','credential.helper=','-c','credential.interactive=false',
        '-c','http.followRedirects=false','-c','http.sslVerify=true','-c','http.lowSpeedLimit=1','-c',`http.lowSpeedTime=${PUBLIC_C4_SECONDS}`,
        '-C',scratch,...args],{env,signal:deadline,ms:PUBLIC_C4_SECONDS*1000,processTree:true})).stdout;
    } catch(error) {
      if(error instanceof ProcessTreeClosureError)retain=true;
      throw error;
    }
  };
  const archive=(...args)=>git(`--git-dir=${repo}`,...args);
  try {
    try {
      await git('init','--quiet','--bare','--template=',repo);
      await archive('config','--local','remote.fixed-report.url',FILM_ORIGIN);
      await archive('config','--local','remote.fixed-report.promisor','true');
      await archive('config','--local','remote.fixed-report.partialCloneFilter','blob:none');
      await archive('fetch','--quiet','--filter=blob:none','--no-tags','--no-write-fetch-head','--no-recurse-submodules',
        'fixed-report',`${REPORT_REF}:${FETCHED_REPORT_REF}`);
    } catch(error) {
      throw new Error(`inputs: fresh independent public C4 fetch failed; HOLD. ${singleLine(error)}`,{cause:error});
    }
    const tip=(await archive('rev-parse','--verify',`${FETCHED_REPORT_REF}^{commit}`)).toString().trim();
    need(isCommit(tip),'inputs: the independently fetched public report ref is unavailable; HOLD.');
    try { await archive('merge-base','--is-ancestor',c4.commit,tip); }
    catch(error) { throw new Error('inputs: exact C4 is not on the independently fetched public local-render-report ref; HOLD.',{cause:error}); }
    const raw=await archive('cat-file','commit',c4.commit);
    const divider=raw.indexOf('\n\n');
    need(divider>0,'inputs: the exact public C4 commit object has invalid headers; HOLD.');
    const headers=raw.subarray(0,divider).toString().split('\n');
    const parents=headers.filter(h=>h.startsWith('parent ')).map(h=>h.slice(7));
    need(parents.length===1&&isCommit(parents[0]),'inputs: the public C4 must have one parent to prove pack introduction.');
    const [parent]=parents;
    const previous=await archive('ls-tree','-z',parent,'--',c4.folder);
    need(previous.length===0,'inputs: the nominated public C4 did not introduce the named report pack; HOLD.');
    const checked=await readC4Receipts(repo,order,deadline,binding,archive);
    deadline.throwIfAborted();
    return {...checked,publicC4:{ref:REPORT_REF,commit:c4.commit,parent,observedTip:tip}};
  } catch(error) {
    const suffix=retain?' Disposable C4 scratch retained because Git process-tree closure was not proved.':'';
    failure=clock.aborted?new Error(`inputs: fresh independent public C4 exceeded the ${PUBLIC_C4_SECONDS} s deadline; HOLD. ${singleLine(error)}${suffix}`,{cause:error}):
      signal?.aborted?new Error(`inputs: fresh independent public C4 was interrupted; HOLD. ${singleLine(error)}${suffix}`,{cause:error}):
      retain?new Error(`inputs: fresh independent public C4 failed; HOLD. ${singleLine(error)}${suffix}`,{cause:error}):error;
    throw failure;
  } finally {
    if(!retain)try {fs.rmSync(scratch,{recursive:true,force:true,maxRetries:4,retryDelay:50});}
    catch(error) {
      const why=`Disposable C4 scratch cleanup failed; HOLD. ${singleLine(error)}`;
      throw new Error(failure?`${singleLine(failure)} ${why}`:`inputs: ${why}`,{cause:failure??error});
    }
  }
}

export async function readC4Receipts(root,order,signal,binding=FINISH2_BINDING,git=async(...args)=>(await run('git',
  ['--no-replace-objects','-C',root,...args],{env:gitReadEnv(),signal,ms:45000})).stdout) {
  binding=requireCureBinding(binding);
  const c4=c4Locator(order);
  need((await git('cat-file','-t',c4.commit)).toString().trim()==='commit','inputs: C4 SHA is not an exact Git commit.');
  const files=[...C4_FILES,'capture.exit.txt','capture-log-tail.txt'];
  const paths=files.map(f=>`${c4.folder}/${f}`);
  const rows=(await git('ls-tree','-r','-z',c4.commit,'--',...paths)).toString().split('\0').filter(Boolean);
  const blobs=new Map(rows.map(row=>{
    const m=/^100644 blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    need(m,'inputs: C4 must contain only regular receipt, exit and log blobs.');
    return [m[2],m[1]];
  }));
  need(paths.every(p=>blobs.has(p)),'inputs: C4 lacks a required receipt, exit or log blob.');
  // Do not leave any promisor fetch running when the disposable repo is removed.
  const data=[];
  for(const p of paths)data.push(await git('cat-file','blob',blobs.get(p)));
  const [receipt,inv,report]=data.slice(0,3).map((x,i)=>proofDocument(x,C4_FILES[i]));
  const {chunks,spec,captureKey}=inv;
  need(receipt.schema===RUN&&inv.schema===INVENTORY&&report.schema===REPORT&&report.verdict==='COMPLETE'&&
    [receipt,inv,report].every(r=>isSha256(r.captureKey)&&r.captureKey===captureKey&&plainRecord(r.spec)&&
      equal(r.spec,spec)&&exactCaptureIdentity(r.identity,binding))&&
    spec.rehearsal===false&&enumString(spec.format,[PRODUCTION.format])&&enumString(spec.tier,[PRODUCTION.tier])&&
    ['width','height','rate'].every(k=>spec[k]===PRODUCTION[k])&&
    spec.first===0&&spec.last===11860&&spec.framesTotal===11861&&spec.filmFrames===11861&&
    chunks?.length===112&&report.chunksTotal===112&&report.framesTotal===11861,
  'inputs: the accepted public C4 is not a complete production capture with one CURE identity and capture key.');
  need([receipt,inv,report].every(r=>optional(r.chrome,chromeProof)&&optional(r.currentChrome,chromeProof)&&optional(r.versions,versionProof)),
    'inputs: capture browser digest, source, version or media version lines are malformed.');
  const bytes=assertCaptureLedger(receipt,inv,report,config(),json(rel('cut','CUTLIST.json')),false);
  const initial=receipt.initialGate;
  need(plainRecord(initial)&&isSha256(initial.reportSha256),'inputs: the initial gate report SHA-256 must be a plain lowercase string.');
  const accepted=acceptedOrderGate(order,receipt,inv,report,chunks);
  const {accepted:acceptedProvisional}=acceptedCaptureGate({receipt,inv,report,chunks},accepted);
  const final=receipt.currentGate;
  need((initial?.gateVerdict==='PASS'&&initial.provisional===false)||(initial?.gateVerdict==='LOOK'&&initial.provisional===true),
    'inputs: the initial gate must be a consistent PASS or LOOK.');
  need(initial.reportSha256!==final.reportSha256||initial.gateVerdict===final.gateVerdict,
    'inputs: the initial and final gate cannot assign different verdicts to the same report SHA-256.');
  need(initial.reportSha256!==accepted||initial.gateVerdict==='LOOK',
    'inputs: the initial gate cannot assign a different verdict to the common provisional LOOK SHA-256.');
  need([receipt,inv,report].every(r=>r.gateVerdict===final.gateVerdict&&r.provisional===final.provisional),
    'inputs: a top-level gate verdict or provisional flag disagrees with the nested final gate.');
  assertPinnedCaptureGates({receipt,chunks},binding,binding);
  need(c4.gateClaim===(accepted?'LOOK':'PASS')&&chunks.every(c=>c.provisional||
    (final.gateVerdict==='PASS'&&c.gateReportSha256===final.reportSha256)),
  'inputs: C4 gate roles disagree with the filled order or an indexed PASS piece does not have the final PASS digest.');
  assertBoundC4Look(binding,order,initial,final,chunks);
  need(['0','0\n','0\r\n'].includes(data[3].toString())&&
    data[4].toString().trimEnd().split(/\r?\n/).at(-1)===`CAPTURE: COMPLETE chunks=112 frames=11861 gate=${final.gateVerdict}`,
  'inputs: C4 lacks capture exit 0 and the exact completed gate verdict.');
  const proofs=Object.fromEntries(C4_FILES.map((f,i)=>[f,createHash('sha256').update(data[i]).digest('hex')]));
  return {captureKey,proofs,final,provisionalLook:accepted,acceptedProvisional,bytes};
}

export function assertAcceptedC4Bytes(c4,proofs,captureKey) {
  need(isSha256(captureKey)&&c4.captureKey===captureKey&&plainRecord(proofs)&&C4_FILES.every(f=>isSha256(proofs[f])&&proofs[f]===c4.proofs[f]),
    'inputs: fixed local capture key or receipt bytes differ from the accepted public C4.');
}

export async function checkLocalC4Receipts(dir,c4) {
  safeDir(dir);
  const pairs=await Promise.all(C4_FILES.map(async f=>{
    const file=path.join(dir,f);
    regularFile(file);
    const bytes=fs.readFileSync(file);
    return [f,createHash('sha256').update(bytes).digest('hex'),f==='inventory.json'?proofDocument(bytes,f).captureKey:null];
  }));
  assertAcceptedC4Bytes(c4,Object.fromEntries(pairs.map(([f,h])=>[f,h])),pairs[1][2]);
}

function assertFinalLookConsistency(currentGate,acceptedLook) {
  if(currentGate.gateVerdict==='LOOK') {
    need(acceptedLook&&currentGate.reportSha256===acceptedLook,
      'The final LOOK must match the common provisional LOOK gate report SHA-256.');
  } else {
    need(!acceptedLook||currentGate.reportSha256!==acceptedLook,
      'The same gate report SHA-256 cannot authorize both the final verdict and a provisional LOOK.');
  }
}

export function acceptedOrderGate(order,receipt,inv,report,chunks) {
  need(order?.directory===CURED_CAPTURE_DIR && order.backend==='vulkan' &&
    order.backend===receipt.backend && order.backend===inv.backend && order.backend===report.backend,
    'FINISH order capture directory and completed capture backend disagree.');
  need([receipt.currentGate,inv.gate,report.gate].every(g=>plainRecord(g)&&isSha256(g.reportSha256)&&enumString(g.gateVerdict,['PASS','LOOK']))&&
    equal(receipt.currentGate,inv.gate)&&equal(receipt.currentGate,report.gate),
    'The three capture receipts disagree about the final authorizing gate.');
  need(isSha256(order.gateReportSha256)&&chunks.every(c=>plainRecord(c)&&isSha256(c.gateReportSha256)&&
    enumString(c.gateVerdict,['PASS','LOOK'])),'inputs: the order or an indexed gate does not contain a plain digest and verdict.');
  const looks=chunks.filter(c=>c.provisional||c.gateVerdict==='LOOK');
  if(looks.length) {
    need(looks.every(c=>c.gateReportSha256===order.gateReportSha256),
      'FINISH order does not name the exact gate report SHA-256 for all provisional LOOK chunks.');
    assertFinalLookConsistency(receipt.currentGate,order.gateReportSha256);
    return order.gateReportSha256;
  }
  need(receipt.currentGate.gateVerdict==='PASS'&&receipt.currentGate.reportSha256===order.gateReportSha256,
    'FINISH order does not name the exact completed PASS gate report SHA-256.');
  return null;
}

export function verifyAcceptedGateFiles(work,order,currentGate,acceptedLook,binding=FINISH2_BINDING) {
  binding=requireCureBinding(binding);
  need(order?.directory===CURED_CAPTURE_DIR&&order.backend==='vulkan','The FINISH gate requires the exact CURE Vulkan directory.');
  need(plainRecord(currentGate)&&isSha256(currentGate.reportSha256)&&enumString(currentGate.gateVerdict,['PASS','LOOK'])&&
    isSha256(order.gateReportSha256)&&(acceptedLook===null||isSha256(acceptedLook)),'inputs: numbered gate roles need plain verdict and digest strings.');
  assertFinalLookConsistency(currentGate,acceptedLook);
  if(binding.lockedCommit===FINISH2_BINDING.lockedCommit)need(pinnedLook(currentGate)&&acceptedLook===CURE_VULKAN_LOOK&&
    order.gateReportSha256===CURE_VULKAN_LOOK,'inputs: the numbered gate must be the bound provisional Vulkan LOOK; HOLD.');
  const expected=new Map([[currentGate.reportSha256,currentGate.gateVerdict]]);
  if(acceptedLook&&!expected.has(acceptedLook))expected.set(acceptedLook,'LOOK');
  const found=new Map(), prefix=new RegExp(`^gate-${order.backend}-[1-9]\\d*$`);
  for(const entry of fs.readdirSync(work,{withFileTypes:true}).filter(e=>prefix.test(e.name))) {
    if(!entry.isDirectory()||entry.isSymbolicLink())continue;
    const dir=path.join(work,entry.name), file=path.join(dir,'report.json');
    const stat=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!stat?.isFile()||stat.isSymbolicLink()||stat.size>32*1024*1024)continue;
    directoryIdentity(dir);
    const bytes=fs.readFileSync(file), h=createHash('sha256').update(bytes).digest('hex');
    if(!expected.has(h))continue;
    const g=proofDocument(bytes,'numbered gate report');
    need(!found.has(h)&&g.schema==='the-carcass/desktop-gate/v1'&&g.backend===order.backend&&g.rehearsal===false&&
      g.captureAllowed===true&&enumString(g.verdict,['PASS','LOOK'])&&g.verdict===expected.get(h)&&exactCaptureIdentity(g.identity,binding)&&
      isSha256(g.manifestSha256)&&g.manifestSha256===binding.captureManifestSha256&&gateEvidenceTypes(g),
    `Duplicate or unauthorized numbered gate report for accepted SHA-256 ${h}.`);
    found.set(h,entry.name);
  }
  need([...expected.keys()].every(h=>found.has(h)),'The accepted final and provisional SHA-256s must match their preserved numbered CURE gate reports.');
  if(binding.lockedCommit===FINISH2_BINDING.lockedCommit)need(found.get(CURE_VULKAN_LOOK)==='gate-vulkan-2',
    'inputs: the pinned Vulkan LOOK must remain in gate-vulkan-2; HOLD.');
  return Object.fromEntries(found);
}

export async function manifestAt(root, cfg, cut, manifestFile, { rehearsal = false, authorizedSha256, binding=FINISH2_BINDING } = {}) {
  regularFile(manifestFile);
  const bytes=fs.readFileSync(manifestFile);
  const manifestSha256=createHash('sha256').update(bytes).digest('hex');
  if (!rehearsal) need(typeof authorizedSha256==='string' && isSha256(authorizedSha256) && manifestSha256===authorizedSha256,
    'inputs: bytes do not match the authorized FINISH manifest SHA-256.');
  const mf=proofDocument(bytes,'FINISH manifest');
  need(mf.schema === FINISH_SCHEMA && mf.frameCount === PRODUCTION.frameCount && mf.fps === 60 &&
    mf.release?.repo === PRIVATE_REPO && mf.release?.tag === INPUT_TAG, 'inputs: invalid pinned finish manifest.');
  binding=requireCureBinding(binding);
  need(validBuildIdentity(mf.identity)&&sameBuild(mf.identity,state())&&sameBuild(mf.identity,binding.identity),
    'inputs: manifest/checkout picture identity mismatch.');
  const captureManifest = path.join(root, 'handoff/desktop/manifest.json');
  need(mf.lockedCommit === binding.lockedCommit && mf.captureManifestSha256 === binding.captureManifestSha256 &&
    await sha256File(captureManifest) === mf.captureManifestSha256 &&
    sameBuild(json(captureManifest).identity, mf.identity), 'inputs: frozen capture manifest/identity mismatch.');
  if(rehearsal)need(manifestSha256===binding.finishManifestSha256,'inputs: rehearsal FINISH manifest bytes differ from the independently pinned CURE kit.');
  need(equal(mf.encoder, encoderArguments(cfg)) && cfg.export.master.audioKbps === 320 &&
    cfg.export.master.crf === 15 && cfg.export.hd.crf === 16, 'inputs: stock encoder settings differ from the finish manifest.');
  need(mf.cueFingerprint === filesHash(cueInputFiles), 'inputs: caption render inputs no longer match the finish manifest.');
  for (const [name, expected] of Object.entries(mf.sourceSha256 ?? {})) {
    need(cueInputFiles.includes(name) && isSha256(expected) && await sha256File(path.join(root, name)) === expected,
      `inputs: source checksum mismatch for ${name}.`);
  }
  need(Object.keys(mf.sourceSha256 ?? {}).length === cueInputFiles.length, 'inputs: source checksum list is incomplete.');
  const caption = json(path.join(root, 'cut/CAPTIONS.json'));
  need(equal(mf.cueFirstFrames, cut.lines.map((c) => c.first)), 'inputs: printed cue first frames differ from the cut.');
  const witnesses = cueWitnesses(caption, cut);
  if (!rehearsal) need(mf.cloudProof?.engine === binding.identity.engine && hasCureProofBinding(mf.cloudProof,binding) &&
    mf.cloudProof.nativeReferenceFrame===96 && isSha256(mf.cloudProof.capturedRgbaSha256) &&
    isSha256(mf.cloudProof.sourceCaptureSha256) && isSha256(mf.cloudProof.nativeReferenceDecodedYuvSha256) &&
    Array.isArray(mf.cloudProof.rows)&&mf.cloudProof.rows.length===witnesses.length&&witnesses.every((w,i)=>{
    const actual = mf.cloudProof.rows[i];
    return actual.cue === w.cue && actual.phase === w.phase && actual.frame === w.frame &&
      Number.isFinite(actual.psnrRgbDirect) && actual.psnrRgbDirect >= 50 && actual.outsideYuvExact === true;
  }), 'inputs: cloud strip proof missing, out of order, or below 50 dB.');
  need(mf.rehearsals===undefined||Array.isArray(mf.rehearsals),'inputs: invalid pinned rehearsal media records.');
  const all=[...(mf.production?[mf.production]:[]),...(mf.rehearsals??[])];
  need(Object.keys(mf.production?.assets??{}).length===3 && Object.entries(FROZEN_INPUTS).every(([role,expected])=>{
    const observed=mf.production.assets[role];
    return observed?.name===expected.name && observed.bytes===expected.bytes && observed.sha256===expected.sha256;
  }), 'inputs: production inputs do not match the exact frozen private release records.');
  need(rehearsal ? Array.isArray(mf.rehearsals) && mf.rehearsals.length > 0 : mf.production,
    'inputs: pinned media records for the selected mode are missing.');
  const names = all.flatMap((r) => ['colour', 'alpha', 'aac'].map((key) => r?.assets?.[key]?.name));
  need(new Set(names).size === names.length && names.every(safeName), 'inputs: invalid or duplicate manifest asset names.');
  const assets=all.flatMap(r=>Object.values(r.assets));
  need(assets.every(f=>plainRecord(f)&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&isSha256(f.sha256)),
    'inputs: invalid pinned media byte count or SHA-256.');
  const total=assets.reduce((s,f)=>s+f.bytes,0);
  need(Number.isSafeInteger(total) && total > 0 && total <= 400_000_000, 'inputs: private asset budget exceeded.');
  if (!rehearsal) need(mf.calibration?.engine === binding.identity.engine &&
    mf.calibration?.captureManifestSha256 === binding.captureManifestSha256 && hasCureProofBinding(mf.calibration,binding),
    'inputs: real-size calibration is not bound to the frozen picture.');
  return { mf, witnesses, sha256:manifestSha256, absoluteFloor:rehearsal?null:calibratedFloor(mf.calibration) };
}

export function clipFor(mf, spec) {
  const r = spec.rehearsal ? mf.rehearsals?.find((e) => e.first === spec.first && e.last === spec.last) : mf.production;
  need(r, `inputs: no pinned rehearsal media for f${spec.first}–${spec.last}.`);
  const b = r.band;
  need(r.first === spec.first && r.last === spec.last && r.frames === spec.framesTotal &&
    b?.x===0&&b.width===spec.width&&Number.isSafeInteger(b.y)&&Number.isSafeInteger(b.height)&&
    b.y+b.height===spec.height&&b.y%2===0&&b.height%2===0&&
    b.y > 0 && b.height > 0 && b.pixelFormat === 'yuv420p' && b.composite === 'maskedmerge' && b.opacity === 'full-range-per-plane',
    'inputs: mismatched pinned strip geometry or frame span.');
  return r;
}

async function gh(args, signal, { ms = 2 * 60 * 60 * 1000 } = {}) {
  const env = {...process.env,GH_HOST:PRIVATE_HOST,GH_PROMPT_DISABLED:'1',GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'};
  return (await run('gh', args, { signal, ms, env })).stdout.toString();
}

export async function privateRepo(signal) {
  const d = JSON.parse(await gh(['repo','view',PRIVATE_QUALIFIED_REPO,'--json','visibility,nameWithOwner,url'],signal,{ms:45000}));
  need(d.visibility==='PRIVATE'&&typeof d.nameWithOwner==='string'&&d.nameWithOwner.toLowerCase()===PRIVATE_REPO.toLowerCase(),
    'Private repository identity/visibility check failed.');
  need(d.url===`https://${PRIVATE_QUALIFIED_REPO}`,'Private media repository URL differs from the fixed github.com identity.');
}

export async function inputFiles(input, managed, clip, signal, { allowDownload = false } = {}) {
  try {
    if (!fs.existsSync(input)) {
      need(allowDownload, `explicit asset directory does not exist: ${input}`);
      need(input === path.join(managed, 'inputs') && isWithin(managed, input),
        'optional downloads require the managed inputs folder.');
      await privateRepo(signal);
      const temp=path.join(managed,`download.partial-${randomUUID()}`), owner=exclusiveStage(temp);
      try {
        const expected=Object.values(clip.assets).map((a)=>a.name);
        need(expected.length===3 && expected.every(safeName),'invalid pinned download patterns.');
        owner.assert();
        await gh(['release','download',INPUT_TAG,'--repo',PRIVATE_QUALIFIED_REPO,'--dir',temp,...expected.flatMap((name)=>['--pattern',name])],signal);
        owner.assert();
        await verifyInputs(temp, clip);
        need(!fs.existsSync(input), 'Input destination appeared while downloading.');
        await fs.promises.rename(temp, input);
      } catch(e) {
        // Keep interrupted downloads for inspection and never traverse an
        // unexpected replacement directory during cleanup.
        throw new Error(`Pinned asset download failed; stage retained at ${temp}: ${singleLine(e)}`,{cause:e});
      }
    }
    return await verifyInputs(input, clip);
  } catch (e) { throw new Error(`inputs: ${singleLine(e)}`, { cause:e }); }
}

export async function verifyInputs(input, clip) {
  safeDir(input);
  const files = {};
  for (const key of ['colour','alpha','aac']) {
    const a = clip.assets[key];
    need(safeName(a?.name) && Number.isSafeInteger(a.bytes) && 0 < a.bytes && a.bytes < RELEASE_LIMIT && isSha256(a.sha256),
      `invalid pinned ${key} record.`);
    const f = path.join(input, a.name);
    need(regularFile(f).size === a.bytes, `${a.name}: byte count mismatch.`);
    need(await sha256File(f) === a.sha256, `${a.name}: SHA-256 mismatch.`);
    files[key] = f;
  }
  return files;
}

export const claimCaptureRead = (dir) => claimDesktopFolder(dir, 'capture', { readOnly:true });

export function acceptedCaptureGate({receipt,inv,report,chunks},requested) {
  const v3=[receipt.currentGate,inv.gate,report.gate].some((g)=>g!==undefined) ||
    chunks.some((c)=>c.frameSha256!==undefined || c.gateReportSha256!==undefined || c.provisional!==undefined || c.gateVerdict!==undefined) ||
    inv.containsProvisionalChunks!==undefined || report.containsProvisionalChunks!==undefined;
  if (!v3) {
    need(!requested,'The legacy capture has no provisional gate report to accept.');
    return {v3,accepted:null};
  }
  const gates=[receipt.currentGate,inv.gate,report.gate];
  const provisional=(r)=>r.gateVerdict==='LOOK'&&r.provisional===true;
  const clean=(r)=>r.gateVerdict==='PASS'&&r.provisional===false;
  need(gates.every((g)=>g&&isSha256(g.reportSha256)&& (provisional(g)||clean(g))) &&
    gates.every((g)=>equal(g,gates[0])), 'Capture gate provenance differs across completed v3 receipts.');
  need(chunks.every((c)=>isSha256(c.gateReportSha256) && (provisional(c)||clean(c))),
    'At least one completed v3 chunk lacks unambiguous gate provenance.');
  const look=chunks.filter(provisional);
  need(inv.containsProvisionalChunks===Boolean(look.length) && report.containsProvisionalChunks===Boolean(look.length),
    'Completed receipts disagree with the indexed provisional chunks.');
  if (!look.length) {
    need(!requested,'This capture has no provisional LOOK chunks to accept.');
    assertFinalLookConsistency(gates[0],null);
    return {v3,accepted:null};
  }
  const hashes=[...new Set(look.map((c)=>c.gateReportSha256))];
  need(requested && hashes.length===1 && requested===hashes[0],
    `Provisional LOOK chunks require the Builder's exact accepted gate report SHA-256 via --accept-provisional-gate SHA256; capture records ${hashes.join(', ')}.`);
  assertFinalLookConsistency(gates[0],requested);
  return {v3,accepted:{gateReportSha256:requested,chunks:look.map((c)=>c.index)}};
}

export function assertPinnedCaptureGates({ receipt, chunks }, pin, binding=FINISH2_BINDING) {
  binding=requireCureBinding(binding);
  need(pin?.lockedCommit === binding.lockedCommit &&
    pin.captureManifestSha256 === binding.captureManifestSha256, 'No frozen CURE capture pin was supplied.');
  const samePin=(manifestSha,commit)=>isSha256(manifestSha)&&isCommit(commit)&&
    manifestSha===pin.captureManifestSha256&&commit===pin.lockedCommit;
  need([receipt.initialGate, receipt.currentGate].every((g) => g && isSha256(g.reportSha256) &&
    samePin(g.manifestSha256, g.commit)), 'Initial or current gate did not run under the pinned CURE commit and full capture manifest.');
  need(chunks.every((c) => samePin(c.gateManifestSha256, c.gateCommit)),
    'A completed chunk was authorized under a different CURE commit or capture manifest.');
  const lookHashes=new Set(chunks.filter(c=>c.provisional||c.gateVerdict==='LOOK').map(c=>c.gateReportSha256));
  if(!lookHashes.size) assertFinalLookConsistency(receipt.currentGate,null);
  for(const hash of lookHashes) assertFinalLookConsistency(receipt.currentGate,hash);
}

function assertCaptureLedger(receipt,inv,report,cfg,cut,rehearsal) {
  const {spec,chunks}=inv;
  const plan=chunkPlan({what:'film',first:spec.first,last:spec.last,shots:cut.shots,cfg,format:spec.format,tier:spec.tier,rate:60});
  need(Array.isArray(chunks)&&chunks.length===plan.length&&(rehearsal||plan.length===112)&&
    report.chunksTotal===plan.length&&report.framesTotal===spec.framesTotal,'Wrong number of proof chunks or total frames.');
  need(chunks.every(plainRecord),'A capture chunk must be a plain proof object.');
  validateSpan(chunks,spec,{complete:true});
  const assertPiece=(c,i)=>{
    need(plainRecord(c)&&isSha256(c.sha256)&&Array.isArray(c.frameSha256)&&c.frameSha256.every(isSha256),
      `Chunk ${i} has a missing or invalid proof record: media and raw frame SHA-256s must be plain lowercase strings.`);
    assertRecord(c,plan[i],spec);
    need(optional(c.cutSamples,rows=>listOf(rows,s=>plainRecord(s)&&isSha256(s.sha256)&&isSha256(s.rawSha256)&&
      Number.isSafeInteger(s.frame)&&Number.isSafeInteger(s.chunk)&&Number.isSafeInteger(s.bytes)&&s.bytes>0&&
      typeof s.shotId==='string'&&typeof s.file==='string'&&typeof s.chunkFile==='string')),
    `Chunk ${i} has malformed indexed cut sample evidence.`);
  };
  chunks.forEach(assertPiece);
  need(Array.isArray(report.chunks)&&report.chunks.length===plan.length,'Completed capture report and inventory record different chunk bytes.');
  report.chunks.forEach(assertPiece);
  need(equal(report.chunks,chunks),'Completed capture report and inventory record different chunk bytes.');
  const keyPlan=plan.map(({index,first,last,shot,unit})=>({index,first,last,shot,unit}));
  need(Array.isArray(receipt.plan)&&receipt.plan.every(plainRecord)&&equal(receipt.plan,keyPlan),'Completed run uses a different locked chunk plan.');
  const shadow={...cfg,formats:{master:{id:spec.format,width:spec.width,height:spec.height}},
    export:{...cfg.export,master:{...cfg.export.master,crf:10}}};
  const encoding=chunkArgs({cfg:shadow,format:spec.format,rate:60,out:'<chunk.mp4>'});
  need([receipt,report,inv].every(r=>Array.isArray(r.encoding)&&r.encoding.every(s=>typeof s==='string')&&
    equal(r.encoding,encoding)),'Capture is not stock CRF 10.');
  const bytes=chunks.reduce((sum,c)=>sum+c.bytes,0);
  need(Number.isSafeInteger(bytes)&&bytes===report.bytes,'Capture byte total differs from the completed report.');
  return bytes;
}

export async function assertCureRehearsalSource(dir,{receipt,inv,report,chunks},v3) {
  const commit=FINISH2_BINDING.lockedCommit;
  need([receipt,inv,report].every(r=>r.identity?.commit===commit),
    'Rehearsal source receipts must name the allowlisted CURE lab checkout commit.');
  need(v3,'Rehearsal requires the pinned v3 CURE lab gate and raw-frame receipts.');
  const {reportSha256,manifestSha256}=CURE_LAB_GATE;
  const fromGate=g=>g?.gateVerdict==='PASS'&&g.provisional===false&&g.commit===commit&&
    g.reportSha256===reportSha256&&g.manifestSha256===manifestSha256;
  need([receipt.initialGate,receipt.currentGate,inv.gate,report.gate].every(fromGate)&&
    chunks.every(c=>fromGate({gateVerdict:c.gateVerdict,provisional:c.provisional,commit:c.gateCommit,
      reportSha256:c.gateReportSha256,manifestSha256:c.gateManifestSha256})),
    'Rehearsal initial, final and per-piece gates must match the allowlisted CURE SwiftShader PASS.');
  const file=path.join(dir,'rehearsal-gate.json');
  regularFile(file);
  const bytes=fs.readFileSync(file);
  need(createHash('sha256').update(bytes).digest('hex')===reportSha256,
    'Rehearsal requires the exact archived CURE SwiftShader report bytes.');
  const gate=proofDocument(bytes,'archived rehearsal gate report');
  need(gate.schema==='the-carcass/desktop-gate/v1'&&gate.rehearsal===true&&gate.backend==='swiftshader'&&
    gate.verdict==='PASS'&&gate.captureAllowed===true&&exactCaptureIdentity(gate.identity,FINISH2_BINDING)&&
    gate.manifestSha256===manifestSha256&&gateEvidenceTypes(gate),
    'Rehearsal gate is not the pinned CURE SwiftShader PASS.');
}

export async function captureProof(dir, root, cfg, cut, rehearsal, signal,
  {nativeCalibration=false,acceptedGate=null,productionPin=null,order=null,toolchain=null}={}) {
  if(!rehearsal)need(path.basename(dir)===CURED_CAPTURE_DIR,'Production FINISH requires the fixed capture-vulkan-2 directory.');
  safeDir(dir);
  const receiptFiles = C4_FILES;
  const contents=receiptFiles.map(f=>{const file=path.join(dir,f);regularFile(file);return fs.readFileSync(file);});
  const [receipt,inv,report]=contents.map((x,i)=>proofDocument(x,receiptFiles[i]));
  const proofs=Object.fromEntries(receiptFiles.map((f,i)=>[f,createHash('sha256').update(contents[i]).digest('hex')]));
  need(receipt.schema === RUN && inv.schema === INVENTORY && report.schema === REPORT && report.verdict === 'COMPLETE', 'No COMPLETE capture proof.');
  const { spec, chunks } = inv;
  need(plainRecord(spec)&&Array.isArray(chunks),'No exact capture spec and indexed capture chunks.');
  const captureMediaTools=toolchain?exactCaptureToolVersions(toolchain,receipt.versions,report.versions):null;
  let gateEvidence, publicC4, accepted, bytes;
  if(!rehearsal) {
    const c4=await readAcceptedC4(root,order,signal);
    assertAcceptedC4Bytes(c4,proofs,inv.captureKey);
    need(productionPin?.lockedCommit===FINISH2_BINDING.lockedCommit&&
      productionPin.captureManifestSha256===FINISH2_BINDING.captureManifestSha256,'No frozen CURE capture pin was supplied.');
    ({publicC4,acceptedProvisional:accepted,bytes}=c4);
    gateEvidence=verifyAcceptedGateFiles(path.dirname(dir),order,c4.final,c4.provisionalLook);
  }
  const { first, last, framesTotal } = spec;
  need(spec.rehearsal === rehearsal && spec.rate === 60 && spec.filmFrames === cut.frameCount && cut.frameCount === PRODUCTION.frameCount &&
    (rehearsal ? spec.width === (nativeCalibration?3840:960) && spec.height === (nativeCalibration?2160:540) && spec.framesTotal <= 120 :
      ['format','tier','width','height'].every((k) => spec[k] === PRODUCTION[k]) && first === 0 && last === 11860 && framesTotal === 11861),
    'Capture dimensions, mode or timeline do not match finish.');
  need(equal(receipt.spec, spec) && equal(report.spec, spec), 'Capture spec differs across receipts.');
  need(isSha256(inv.captureKey) && inv.captureKey === receipt.captureKey && inv.captureKey === report.captureKey, 'Capture provenance key disagrees.');
  const identity = state();
  need(sameBuild(identity,FINISH2_BINDING.identity)&&[receipt,inv,report].every(r=>
    validBuildIdentity(r.identity)&&sameBuild(r.identity,identity)&&(rehearsal||r.identity.commit===FINISH2_BINDING.lockedCommit)),
    'Capture does not come from the locked checkout and unit hashes.');
  need(receipt.backend === report.backend && (rehearsal ? receipt.backend === 'swiftshader' : receipt.backend === 'vulkan'), 'Capture backend does not match the completed run.');
  if(rehearsal) {
    const proof=acceptedCaptureGate({receipt,inv,report,chunks},acceptedGate);
    await assertCureRehearsalSource(dir,{receipt,inv,report,chunks},proof.v3);
    accepted=proof.accepted;
    bytes=assertCaptureLedger(receipt,inv,report,cfg,cut,true);
  }
  const checker=path.join(root,'tools/desktop-join-check.mjs');
  const rc=await run(toolchain?.node.file??process.execPath,[checker,dir,...(rehearsal?['--rehearsal']:[]),...(accepted?['--accept-provisional']:[])],
    {signal, ms:2*60*60*1000,env:mediaEnvironment()});
  const files=rc.stdout.toString().trimEnd().split(/\r?\n/);
  need(files.length === chunks.length && files.every((f,i) => f === path.join(dir, ...chunks[i].file.split('/'))),
    'Join check did not print exactly the inventory paths in frame order.');
  for(const [f,h] of Object.entries(proofs))need(await sha256File(path.join(dir,f))===h,`Capture receipt changed during preflight: ${f}.`);
  sameIdentityOnDisk(identity);
  return {dir,identity,backend:receipt.backend,spec,chunks,files,captureKey:inv.captureKey,bytes,proofs,acceptedProvisional:accepted,
    currentGate:receipt.currentGate,gateEvidence,captureMediaTools,publicC4};
}

export function diskFloor(capture, rehearsal) {
  return rehearsal ? Math.max(350_000_000, 5 * capture.bytes) : Math.max(20_000_000_000, 4 * capture.bytes + 4_000_000_000);
}

export function freeBytes(dir) {
  const s = fs.statfsSync(dir, { bigint:true });
  return Number(s.bavail * s.bsize);
}

export async function retryIo(fn) {
  for (let j = 0;; j++) {
    try { return await fn(); }
    catch (e) { if (j === 39 || !['EPERM','EACCES','EBUSY','ETXTBSY'].includes(e.code)) throw e; await pause(Math.min(1000,(j+1)*50)); }
  }
}

async function fileLedger(file) {
  const before=fs.lstatSync(file,{bigint:true});
  need(before.isFile()&&!before.isSymbolicLink(),`Not a regular FINISH file: ${file}`);
  const f=await fs.promises.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
  const stable=(s)=>s.dev===before.dev&&s.ino===before.ino&&s.size===before.size&&s.mtimeNs===before.mtimeNs&&s.ctimeNs===before.ctimeNs;
  try{
    need(stable(await f.stat({bigint:true})),`FINISH file changed while opening: ${file}`);
    const hash=createHash('sha256');
    let bytes=0;
    for await(const b of f.createReadStream({autoClose:false,highWaterMark:1024*1024})){hash.update(b);bytes+=b.length;}
    need(BigInt(bytes)===before.size&&stable(await f.stat({bigint:true}))&&stable(fs.lstatSync(file,{bigint:true})),
      `FINISH file changed while hashing: ${file}`);
    return {bytes,sha256:hash.digest('hex'),id:directoryId(before),links:before.nlink};
  }finally{await f.close();}
}

export async function hashRecord(file) {
  const {bytes,sha256}=await fileLedger(file);
  return {bytes,sha256};
}

export async function hashUniqueRecord(file) {
  const {bytes,sha256,links}=await fileLedger(file);
  need(links===1n,`FINISH staging file has another hard link: ${file}`);
  return {bytes,sha256};
}

export async function validRecord(file, record) {
  if(!plainRecord(record)||!Number.isSafeInteger(record.bytes)||record.bytes<0||!isSha256(record.sha256)||
    !fs.lstatSync(file,{throwIfNoEntry:false}))return false;
  const actual=await fileLedger(file);
  return actual.bytes===record.bytes&&actual.sha256===record.sha256;
}

// Both staging and public-facing names are on one NTFS volume. Create-only
// hard-link is the atomic no-clobber equivalent of a rename on Windows;
// ordinary POSIX rename may silently replace a different existing film.
export async function publishRecord(staged,final,record,{assertPaths=()=>{},link=fs.promises.link}={}) {
  need(plainRecord(record)&&Number.isSafeInteger(record.bytes)&&record.bytes>=0&&isSha256(record.sha256),'Invalid staged FINISH file proof.');
  const match=a=>a.bytes===record.bytes&&a.sha256===record.sha256;
  assertPaths();
  let published;
  if(fs.lstatSync(final,{throwIfNoEntry:false})) {
    published=await fileLedger(final);
    need(match(published),`${final} exists with different bytes; choose another --take.`);
  } else {
    need(fs.lstatSync(staged,{throwIfNoEntry:false}),`Proven staging bytes missing or altered: ${staged}.`);
    const original=await fileLedger(staged);
    need(match(original)&&original.links===1n,`Proven staging bytes altered or aliased: ${staged}.`);
    await retryIo(async()=>{assertPaths();await link(staged,final);});
    assertPaths();
    published=await fileLedger(final);
    need(original.id===published.id&&match(published),`Promoted file failed the identity/byte recheck: ${final}; evidence retained.`);
  }
  const stagedNow=fs.lstatSync(staged,{throwIfNoEntry:false,bigint:true});
  if(stagedNow) {
    assertPaths();
    need(stagedNow.isFile()&&!stagedNow.isSymbolicLink()&&directoryId(stagedNow)===published.id,
      `Staged name no longer belongs to the published file, left untouched: ${staged}.`);
    await retryIo(()=>{assertPaths();need(directoryId(fs.lstatSync(staged,{bigint:true}))===published.id,
      `Refusing cleanup of replaced staging entry: ${staged}.`);return fs.promises.unlink(staged);});
  }
}

export async function writeNewJson(file,value,assertPaths=()=>{}) {
  const stage=`${file}.part-${randomUUID()}`;
  assertPaths();
  const f=await fs.promises.open(stage,'wx',0o600);
  try{await f.writeFile(JSON.stringify(value,null,2)+'\n');await f.sync();}
  finally{await f.close();}
  assertPaths();
  await publishRecord(stage,file,await hashRecord(stage),{assertPaths});
}

export const claimFinish = (dir) => claimDesktopFolder(dir,'finish');

export async function splitFile(file, stem, stage, { threshold = RELEASE_LIMIT, partLimit = PART_LIMIT } = {}) {
  const size = regularFile(file).size;
  if (size < threshold) return null;
  need(safeName(stem) && partLimit > 0 && size / partLimit < 100, 'Too many release parts or invalid output name.');
  const records = [];
  const all = createHash('sha256');
  for (let offset=0, i=1; offset<size; offset+=partLimit, i++) {
    const bytes = Math.min(partLimit,size-offset);
    const name = `${stem}.part${String(i).padStart(2,'0')}`;
    const where = path.join(stage,name);
    const w = await fs.promises.open(where,'wx');
    try {
      for await (const b of fs.createReadStream(file,{start:offset,end:offset+bytes-1,highWaterMark:1024*1024})) {
        all.update(b);
        let at = 0;
        while (at < b.length) {
          const r = await w.write(b,at,b.length-at,null);
          need(r.bytesWritten > 0,`Could not write ${name}.`); at += r.bytesWritten;
        }
      }
      await w.sync();
    } finally { await w.close(); }
    const actual = await hashRecord(where);
    need(actual.bytes === bytes, `Truncated split part ${name}.`);
    records.push({name,...actual});
  }
  const sha256 = await sha256File(file);
  const rebuilt = createHash('sha256');
  for (const p of records) for await (const b of fs.createReadStream(path.join(stage,p.name))) rebuilt.update(b);
  need(all.digest('hex') === sha256 && rebuilt.digest('hex') === sha256, 'Byte parts do not reassemble to the proven film.');
  return { name:stem, bytes:size, sha256, parts:records };
}

export function partsText(splits) {
  return splits.map(({name,bytes,sha256,parts}) => [
    `${name} | ${bytes} bytes | SHA-256 ${sha256}`,
    ...parts.map((p) => `${p.name} | ${p.bytes} bytes | SHA-256 ${p.sha256}`),
    `Git Bash or Linux: cat -- ${parts.map((p)=>`"${p.name}"`).join(' ')} > "${name}"`,
    `Windows cmd.exe: copy /b ${parts.map((p)=>`"${p.name}"`).join('+')} "${name}"`,
  ].join('\n')).join('\n\n') + '\n';
}
