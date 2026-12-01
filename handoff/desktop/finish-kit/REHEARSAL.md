# Desktop finish: rehearsal evidence

These are short real capture-to-finish rehearsals, not a finished release or proof of Windows GPU operation. Never copy a lab gate or use rehearsal flags on the production PC.

## Builder binding for FINISH-2

STATED: This kit is bound to the elected CURE `f2792c35bbd39629a61384017faefb7343e4184c` for independent audit. This audit branch carries only the FINISH kit and tests on the CURE tree; it is not a FINISH order. The Builder alone can publish an order, and only after this CURE's C4 and independent audit are accepted.

1. Read the actual CURE commit's `handoff/desktop/manifest.json` bytes. Run stock `desktop-identity.mjs`, verify the full manifest SHA-256 and copy its complete `identity` object. Bind `lockedCommit`, `captureManifestSha256` and `identity` in `finish.json`. Keep the old proofs visibly historical until their reuse is independently justified or they are replaced.
2. Obtain and independently verify a new evidence receipt for each of the cloud-strip proof and the native-size calibration. Each corresponding object in `finish.json` needs a `cureEvidence` object with `lockedCommit`, `captureManifestSha256`, full `identity`, `method` (`fresh-cure-proof` or `exact-equivalence`) and `receiptSha256` (the hash of the independently reviewed receipt). Set `cloudProof.engine`, `calibration.engine` and `calibration.captureManifestSha256` to the verified CURE values. Keep the actual earlier witness provenance intact when using equivalence, rather than relabelling a READY or lab receipt as a CURE capture. The checker validates the binding fields; the auditor must independently verify the receipt bytes and the claimed measurements.
3. Use `sha256sum handoff/desktop/finish.json`. Populate the four marked fields in `FINISH2_BINDING` in `tools/lib/desktop-finish-custody.mjs` with the exact CURE SHA, capture manifest SHA-256, full identity and final FINISH manifest SHA-256. Stage the changed kit, and compute the tools pin with `git ls-tree -r -z "$(git write-tree)" -- tools package.json package-lock.json config cut assets-src/subs | sha256sum`. Set both document pin tokens in all three places in SECTION-F: the published message template, launch and recovery/accept. Keep the order block's directory literal. Recompute the manifest and tools hashes from the final audit commit and confirm they did not move.
4. Run both test schedules and portable preflight checks, then independently audit the bound head and both literal bootstraps. The actual Windows native controller, mandatory dual replay, production numbered gate and capture bytes, final whole-film proof, both players and the post-reply S8 are not proved by these Linux fixtures.

MEASURED: In the locked timeline, f96 and f93–100 are in Ribs-01. f1438–1439 are in Ribs-02; f1440–1441 are in Ribs-03, across the real cut. These are outside Breath. The caption proof uses the same native f96 background for all 54 ordered cue witnesses, not the actual background at each global caption index.

MEASURED: This CURE changes the Breath and Eye units. The two exact-equivalence receipts bind the original stock indexed raw RGBA SHA-256s and fresh CURE hashes for all twelve pictures, direct equality of all twelve independently decoded YUV frames, byte equality of the three silent source chunks, and unchanged cue/cut inputs and strip pins. Fresh f96 also decoded byte for byte to the original lossless reference. The old measurements are retained as measurements from the original SwiftShader lab checkout `e55284897a22e8d1b70d5871435b53aee072d47f`, not as CURE composites or production Windows capture. The `cureEvidence` object and outer bindings identify their permitted reuse for CURE. The original measurements and receipt pins inside `calibration.runs` remain historical.

STATED: The independent auditor must check the attached equivalence receipt bytes and source evidence against `finish.json`; matching binding fields alone do not prove equivalence. The strips and AAC remain under the fixed asset pins; recheck those actual input bytes on the PC. No lab PASS or prior player result establishes a production PASS.

STATED: Always do a fresh CURE gate and complete capture, review changed shots and adjacent cuts, accept fresh C4, and run FINISH-2's complete QA, replay, seek, native and player path. Neither unchanged references nor reusable historical calibration clears new capture material.

## Frozen-picture calibration

MEASURED: The short Cloud native captures use engine `10ef2df13d6e1058` with the unit hashes from the frozen production capture manifest. They use a separate SwiftShader lab gate and cannot authorize production capture. The production colour/opacity input files were verified, then cut into temporary lossless samples with each decoded YUV hash matched to the exact global index. The calibrations used only a temporary silence clock, not the private production AAC.

MEASURED: The f93–100 rehearsal at 3840×2160 CRF 15 and the one-pass Lanczos 1920×1080 CRF 16 output measured minima of 48.021 dB and 45.773 dB, both at f100. The indexed blend and outside-band bytes before encode were exact across all eight sampled frames. All relative position checks passed.

MEASURED: The f1438–1441 rehearsal used separate silent chunks on both sides of the actual cut at f1440. Both real output sizes passed the strict positional comparison. The nearest-scoring distinct neighbour at f1440 was f1441, with margins of 15.144 dB in 4K and 12.015 dB in 1080p. The indexed blend and outside-band bytes before encode were exact across all four sampled frames.

MEASURED: The global real-size minima were 44.2291757 dB in 4K and 41.4899878 dB in 1080p, both at f1440. The active gross-fault floor is 37.489 dB. It is the lower unrounded measured minimum minus 4 dB, rounded down to 0.001 dB and capped at 38 dB. Both calibration minima had to reach 38 dB before setting any floor. The strict relative frame-position rule still applies independently.

MEASURED: The independent strip test used the decoded f96 picture from that capture as the same background for all 54 ordered cue witnesses. It compared each witness to stock `Renderer.over()` in direct RGB. All 54 cleared 50 dB and kept every outside-band YUV byte exact; the minimum was 52.3038 dB at f353 and the final fade at f10799 measured 55.1103 dB. The background extraction independently reconfirmed exact decoded YUV from the COMPLETE chunk. This is a timed strip-index and blend witness, not a reread of the Windows picture at each caption position.

### Decoded full-size bounds and exact replay

MEASURED on Linux FFmpeg/ffprobe 8.0.1-3ubuntu2: 162 short calibration frames used the actual production strips at all 54 cue witness indices and both immediate neighbouring strip indices, over the same frozen native f96 silent background. Stock CRF 15/16 encoded both locally muxed sizes with a temporary silence clock. Native 4K caption band and glyph-support minima were 49.075 dB at f3258 and 23.765 dB at f1182. Lanczos HD minima were 47.014 dB at f8812 and 21.329 dB at f1182. The 36 dB band and 8 dB glyph-support floors therefore leave 11.014 dB and 13.329 dB to the weakest measured true witness across either size. Minimum signed spatial margins were positive, 0.9156 (4K) and 0.9392 (HD).

MEASURED: 12 of 108 native and 13 of 108 HD raw alternate caption timing comparisons were ambiguous even in the genuine clips. The independent stock AVC replay at both sizes matched the correct full indexed packet ledgers. Every-index local decoded QA took 27.31 seconds and exact replay took 19.67 seconds at 162 frames. A simple Linux scale-out gives 33.3 and 24.0 minutes for the full count, not a measured full render or PC forecast. The audited mode always requires both exact replays. The least local tile readings in this held-native calibration were 29.415 dB (4K) and 31.500 dB (HD) against a 27 dB floor. Scene-specific margins on the complete RTX capture are UNKNOWN.

STATED: At 23:38 UTC on 30 November 2026, the Builder retained both exact replays as mandatory for PASS. The estimated Linux cost was accepted because the finishing proof is not reduced for speed. There is no lower-cost PASS path and no PC time budget is inferred from this measurement.

MEASURED: Synthetic stock-encoded and actually muxed test clips preserved the legal video grid while removing, moving or substituting a caption, changing a single fade frame, blanking an opening frame, partially drawing a piece endpoint, swapping or duplicating pictures. The proof refused each. The single-frame fade negative cleared all generic raster bounds and was refused by the exact AVC ledger. A mux with AAC delayed by exactly 800 stereo sample pairs retained the legal playback length, but was refused because the pinned packet and PCM hashes changed. This does not certify the originally authored mix sync.

### Short finish CLI rehearsal

MEASURED: Before the CURE, the short f88–112 capture came from the SwiftShader lab checkout `e55284897a22e8d1b70d5871435b53aee072d47f`, READY picture `79a62f6ffce4922fc880ca0f30668e6e8b6b436a`, engine `10ef2df13d6e1058`, Breath `a50bc51f294f7a1c` and Eye `29bc6d19859873e9` (the other six units match the CURE). The prior-picture fix-4 kit snapshot, committed as `52e8f31ca864fd690e03b2356d4c8c2bd4e048c0`, recorded fresh and reuse PASS by 02:24:57 UTC on 1 December 2026, from the same 942,535-byte preview chunk. Its 960×540 and Lanczos 480×270 outside-band minima were 44.312 dB and 42.494 dB, both at f112. Both strict media proofs passed, all 25 audited pre-encode samples kept the outside band exact, and the capture file SHA-256 ledger was unchanged. A prior run also confirmed Node v24.13.0 rejected the existing Node v22.23.5 proof. These smaller rasters did not set the production floor.

STATED: To rehearse the bound kit, use a COMPLETE f88–112 SwiftShader capture with the three verified `Rehearsal-88-112-*` inputs pinned in `finish.json`. The allowlisted lab source checkout is the actual CURE `f2792c35bbd39629a61384017faefb7343e4184c`; all three v3 receipts must identify it. The checker requires the preserved CURE lab SwiftShader PASS `report.json` at `$CAPTURE_DIR/rehearsal-gate.json`, SHA-256 `4bfd9ff9cc20d72dacff94e9f45423bcf301c0a176d502a02bd5e7657a33e6a3`, with lab manifest SHA-256 `dfe3d4ba85cc3c79a49463cb0a96e8fa236db94e7500e8680b0bb1aab556a595`. The initial, final and every piece must match those exact gate pins. The gate is archived in the equivalent CURE source capture evidence for f93–100 and f1438–1441, not the historical pre-CURE f88–112 run. Legacy receipts, relabelled sources and a different gate are not allowed; if another lab gate is needed, audit a separate pin before use. Do not copy a lab gate into a production capture.

STATED: Use Node 22 or newer and the same FFmpeg/ffprobe builds as the capture, then run `node tools/desktop-finish.mjs --rehearsal --capture "$CAPTURE_DIR" --assets "$REHEARSAL_ASSETS"` in the clean bound checkout, twice. The second run must say `reused=yes` and all capture bytes must match. Under changed checker/Node/media provenance, a stale same-take journal must refuse, not upgrade itself. UNKNOWN: A new stock end-to-end f88–112 rehearsal on this CURE and the current kit has not been run.

Native Windows fault coverage is separate. On a disposable native Windows NTFS host with Node 22, matching FFmpeg/ffprobe and the audited checkout, run `npm test -- tests/desktop-finish.test.ts`; the test fixtures are synthetic and local. The cross-platform tests exercise directory/junction overlap, stale file and hard-link refusals, active lock and interrupted publication, Unicode and spaced paths, plus a controlled ENOSPC error. The Windows branch also checks refusal of UNC, alternate-stream, trailing-dot and extended-length directory spellings. Actual NTFS and disk exhaustion on the film PC, full RTX capture, and both production players remain UNKNOWN until run with the Builder's authorization. Do not fill the film drive to test this.

## Historical kit, prior picture

MEASURED: The archive rehearsals below used `8003b2c47e4b914a5b7c8a05a0c0c063624c33a4`, picture engine `4c711b8d6f06f3f4`, on Node 22, FFmpeg/ffprobe 8.0.1 and Chrome 159.0.8154.6 SwiftShader. Neither their source evidence nor their numerical floor applies to the frozen picture.

### Positive 540p capture through verified finish

MEASURED: The stock renderer captured native film indices f88–112 at 960×540 and 60 fps into one silent CRF 10 chunk (1,063,512 bytes). The ordered finish path decoded that chunk, applied the pinned rehearsal caption pair, copied the prepared AAC, and encoded both outputs with the production CRFs (15 and 16). The smaller raster in this analogue was 480×270; its absolute scores are not used to set any production floor.

For a Cloud reproduction, use a separately prepared, matching SwiftShader lab manifest and gate:

```bash
node tools/desktop-capture.mjs --rehearsal --format preview --tier draft --first 88 --last 112 \
  --manifest "$LAB_MANIFEST" --gate "$LAB_GATE" --dir "$CAPTURE_DIR"
node tools/desktop-finish.mjs --rehearsal --capture "$CAPTURE_DIR" --assets "$PRIVATE_INPUTS"
node tools/desktop-finish.mjs --rehearsal --capture "$CAPTURE_DIR" --assets "$PRIVATE_INPUTS"
```

MEASURED: The final two lines on a clean run were:

```text
finish: measured outside-band minimum master=43.559dB@f112 hd=41.868dB@f112
FINISH: PASS frames=25 master540=564511 scaled270=125658
```

MEASURED: The second call exited 0, printed the same minima, and appended `reused=yes` to the same verdict. On the measured clean repetition, the compose and verification stage took 7.29 s. The finish drive had 1,428,783,104 bytes available at preflight, 350,000,000 bytes required and 1,425,358,848 bytes available at proof. Neither local run uploaded anything.

| Output | Frames | Duration | Bytes | SHA-256 |
| --- | ---: | ---: | ---: | --- |
| 960×540 | 25 | 0.416667 s | 564,511 | `84d3fa191f2807d4ac3b116b524b0d0160271eb8a559ca5db1a8662ef23ec2b4` |
| 480×270 | 25 | 0.416667 s | 125,658 | `fe32fd538bac2a3f7aa18267dfe47c38c4349f759a6aee30df5d3cd30e395a8d` |

MEASURED: Both media streams decoded strictly and were fast-start MP4; each had the same 21 exact AAC packets (packet-ledger SHA-256 `64deceb9307d32cdb328206c634458124d9bc32eca88263b2d220d6871bcaabd`) and the same 20,000 stereo sample pairs over the playback span (decoded PCM SHA-256 `597fb92cd76f1c62d60f5d971746e273909a75a54dcc3d8651ecb9fcb137ad06`). All 25 audited compositor indices matched: exact YUV outside the band, exact independently blended colour/opacity samples at the expected index inside. The tool wrote 24 review JPEGs.

MEASURED: A forced split of the genuine 564,511-byte rehearsal master yielded exact 250,000, 250,000 and 64,511-byte parts. Ordered reassembly matched the full SHA-256 above. This forced threshold exercised the actual byte function without creating a 1.9 GB test film. `git status --short` was identical before and after the repeated finish and ignored split staging. Production uses its separate ordered byte limits.

### Recorded refusal cases

MEASURED: The earlier, unlabelled FFmpeg graph variant returned a nonzero verdict on the same caption capture at f112: 39.752 dB for 480×270. The correct frame still beat its neighbour. The final graph labels picture, colour and opacity identically and forbids automatic matrix/range conversion. The final 540p run retained the specified CRFs. The analogue’s scores did not set any production floor.

MEASURED: Providing an existing directory without the expected asset caused exit 1 and an exact `FINISH: FAIL inputs:` prefix. There was no fallback to alternate media or a replacement download.

MEASURED: The explicit missing `--assets` path also failed without a replacement download. Cloud regressions covered a killed finish releasing its OS lock, a read-only capture lock preserving its stale informational receipt byte-for-byte, and a provisional LOOK binding to the exact prior gate report hash even when a later PASS finished the capture. The exact v3 join-check command accepted the right digest and refused the missing and wrong ones in a synthetic provenance fixture containing 25 genuine rehearsal frames. It was not a provisional production run.

MEASURED: A separate 960×540 capture covered f11739–11747 across the actual cut at f11744, in the original two chunks f11739–11743 and f11744–11747. The first finish attempt refused its position proof: the other shot was far worse, but a same-shot neighbour f11745 had slightly smaller SSE than indexed f11744 (1097 versus 1165). The final graph still refused, with 759 neighbour SSE against 827 indexed SSE. When distinct captured neighbours are too similar for the encoded raster to identify strictly, the tool does not silently pass them.

### Real-size gross-fault check

MEASURED: An isolated genuine SwiftShader capture of f96 encoded at 3840×2160 CRF 15 and at Lanczos 1920×1080 CRF 16 produced outside-band PSNR of 46.102 dB and 44.514 dB respectively. A separate real native f93–100 capture reached minima of 46.290 dB at f99 (4K) and 44.712 dB at f100 (1080p); its relative-position checks passed. The indexed strip blend and the out-of-band pre-encode bytes were exact throughout both runs. The archived manifest recorded these historical samples independently of the 540p data.

MEASURED: A third genuine rehearsal covered f1438–1441 in two native chunks, f1438–1439 and f1440–1441, on each side of the real cut at f1440. It set the calibration minima: 42.695 dB for 4K CRF 15 and 39.924 dB for Lanczos 1080p CRF 16, both at f1440. All relative checks passed. At f1440 the correct capture beat the nearest-scoring distinct neighbour f1441 by 15.909 dB in 4K and 12.756 dB in 1080p. The pinned gross-fault floor is 35.924 dB, 4.0004 dB below the lowest measured PSNR before rounding. Neither encoder CRF changed.

STATED: The absolute floor comes from the minimum measured at the real sizes, with a margin of at least 4 dB and capped at 38 dB. A native rehearsal below 38 dB is a production calibration failure. A passing release also needs the strict relative comparison, which is a separate check.

### Full private strip proof

MEASURED: The final Colour and Alpha files each decoded strictly to 11,861 frames on the exact 60 kHz packet grid. The native 3840×802 crop starts at y=1358 and contains only the stock caption colour and opacity, not the picture. Against the pinned stock renderer on a genuine native reference, all 54 canonical witnesses scored at least 50 dB in direct RGB; the minimum was 52.2845 dB at f353. On all 54, the sampled pixels outside the band were byte-identical before final encoding. The final fade-out witness is f10799 (its direct RGB score was 55.1157 dB).

MEASURED: The Colour strip is 79,719,653 bytes and the Alpha strip is 178,939,511 bytes. Along with the prepared AAC below, these three production inputs total 266,357,310 bytes. The pinned manifest gives exact SHA-256 values for these files and the six short rehearsal inputs; it does not contain a production picture.

### Prepared final audio

MEASURED: The private R2-derived AAC-LC asset is 7,698,146 bytes, SHA-256 `407db22639b838df8b2ce704ad8e8a2b347fc245498ac1a8df2092300ac404ee`. Its 48 kHz stereo playback edit is 9,488,800 sample pairs (197.683333 s), with 9,268 AAC packets and 1,024 priming samples skipped. The packet-ledger SHA-256 is `f361b81f95050d83593eccdfe386581dfe23b94772d1fa43e6aee24513c6cbee`; the decoded playback PCM SHA-256 is `55ec19a9b550dff2f29fee176689daea1a90ffba4d5f0213907d539d9616240f`. The full mix measured −14.0 LUFS and −1.1 dBTP.

STATED: The source FLAC was encoded at the 320 kb/s AAC setting once for the full asset. Its measured average can differ from the requested setting. The final mux copies the packets and verifies both their ledger and the exact playback PCM at both output sizes.

UNKNOWN: Windows 11 and RTX 5080 runtime, actual 4K and 1080p file sizes, local disk consumption during the full run, and player-specific presentation are not measurable from these rehearsals. The tool checks the local drive and writes actual metrics to `finish-report.json`.
