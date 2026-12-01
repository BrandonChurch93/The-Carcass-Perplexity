# The Carcass desktop gate

Verdict: **FAIL**. Backend: d3d11.

Capture: held.

## Reasons to hold capture

- f06158 comparison failed after 3 attempts: page.evaluate: Error: A shader did not compile:     at Lte.renderer.debug.onShaderError (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4819:10)     at S (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4168:563)     at qc.getUniforms (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4175:304)     at Dt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:43000)     at Nl.renderBufferDirect (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:28873)     at xt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37704)     at bt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37248)     at vt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:35351)     at Nl.render (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:33701)     at Object.beforeSample (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:26588:11519)
- f05253 a max local block RGB mean absolute error 14.71845 > 4.500000 (maxWindowBlockRgbMae)

Chrome: 147.0.7727.15 from pinned at `C:\Users\Brandon\AppData\Local\ms-playwright\chromium-1217\chrome-win64\chrome.exe`. Executable SHA-256: `392187401c8583b0312798976fb8d50edb93f143195f3dca7cbf64b9bb314697`. Reference Chrome: 147.0.7727.15.

Graphics: ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 (0x00002C02) Direct3D11 vs_5_0 ps_5_0, D3D11-32.0.16.1692). WebGL: enabled. Live capture WebGL2: true.

Picture: engine `10ef2df13d6e1058`; checkout `79a62f6ffce4922fc880ca0f30668e6e8b6b436a`. Start 2026-12-01T03:23:10.107Z; end 2026-12-01T03:25:29.997Z.

Exact gate manifest SHA-256: `232581864468c59f99d25cc80ed26c78cf6a25d576d83c7f56dc09934e401dc3`.

## Rejection reasons

- f06158 comparison failed after 3 attempts: page.evaluate: Error: A shader did not compile:     at Lte.renderer.debug.onShaderError (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4819:10)     at S (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4168:563)     at qc.getUniforms (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4175:304)     at Dt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:43000)     at Nl.renderBufferDirect (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:28873)     at xt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37704)     at bt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37248)     at vt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:35351)     at Nl.render (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:33701)     at Object.beforeSample (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:26588:11519)
- f05253 a max local block RGB mean absolute error 14.71845 > 4.500000 (maxWindowBlockRgbMae)

## Effective manifest thresholds

- `minBlockCorrelation`: 0.985
- `minCorrelationSpread`: 2
- `maxFarBlockShare`: 0.045
- `farBlockCode`: 8
- `activeBlockCode`: 8
- `maxBlockRgbMae`: 2.5
- `maxWindowBlockRgbMae`: 4.5
- `maxMeanChannelDrift`: 2.5
- `maxChromaDriftRatio`: 0.32
- `minReferenceChromaCode`: 4
- `minLitSignalRatio`: 0.65
- `minLitSignalPixels`: 96
- `minReferenceDetailCode`: 0.13
- `minReferenceContrastCode`: 0.6
- `minNativeDetailRatio`: 0.63
- `maxNativeDetailRatio`: 3
- `minNativeContrastRatio`: 0.67
- `maxNativeContrastRatio`: 1.5
- `maxDeterminismMeanAbsCode`: 0.25
- `maxDeterminismOver8Share`: 0.005
- `softLookMinBlockCorrelation`: 0.95
- `softLookKeys`: ["maxWindowBlockRgbMae","maxBlockRgbMae","maxFarBlockShare","minNativeDetailRatio","maxNativeDetailRatio","minNativeContrastRatio","maxNativeContrastRatio","minBlockCorrelation"]

## Draw speed

Slowest successful draw/readback: f03120 (comparison) at 65.07345 seconds. This is elapsed time, not the duration of a single GPU submission.

The gate did not finish all speed runs.

## Cold frame draws

- f00084 (ribs-01, comparison, attempt 1): 17.53769 s, valid.
- f02081 (ribs-05, comparison, attempt 1): 2.165443 s, valid.
- f03120 (heart-02, comparison, attempt 1): 65.07345 s, valid.
- f04218 (heart-05, comparison, attempt 1): 7.885629 s, valid.
- f04972 (breath-03, comparison, attempt 1): 23.50522 s, valid.
- f05253 (breath-04, comparison, attempt 1): 1.149870 s, valid.
- f06158 (marsh-03, comparison, attempt 1): 4.692868 s, failed.
- f06158 (marsh-03, comparison, attempt 2): 4.720879 s, failed.
- f06158 (marsh-03, comparison, attempt 3): 4.751017 s, failed.

## Frame retries

2 retries needed. Each retry starts a newly opened Chrome capture page.

- f06158 comparison, attempt 1: page.evaluate: Error: A shader did not compile:     at Lte.renderer.debug.onShaderError (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4819:10)     at S (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4168:563)     at qc.getUniforms (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4175:304)     at Dt (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:43000)     at Nl.renderBufferDirect (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:28873)     at xt (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:37704)     at bt (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:37248)     at vt (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:35351)     at Nl.render (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:4226:33701)     at Object.beforeSample (http://127.0.0.1:51847/assets/film-k-3c8b_K.js:26588:11519)
- f06158 comparison, attempt 2: page.evaluate: Error: A shader did not compile:     at Lte.renderer.debug.onShaderError (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4819:10)     at S (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4168:563)     at qc.getUniforms (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4175:304)     at Dt (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:43000)     at Nl.renderBufferDirect (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:28873)     at xt (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:37704)     at bt (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:37248)     at vt (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:35351)     at Nl.render (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:4226:33701)     at Object.beforeSample (http://127.0.0.1:65394/assets/film-k-3c8b_K.js:26588:11519)
- f06158 comparison, attempt 3: page.evaluate: Error: A shader did not compile:     at Lte.renderer.debug.onShaderError (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4819:10)     at S (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4168:563)     at qc.getUniforms (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4175:304)     at Dt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:43000)     at Nl.renderBufferDirect (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:28873)     at xt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37704)     at bt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:37248)     at vt (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:35351)     at Nl.render (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:4226:33701)     at Object.beforeSample (http://127.0.0.1:52961/assets/film-k-3c8b_K.js:26588:11519)

## Repeatability

No repeat readback was completed.

## Reference comparisons

The block tests compare broad shape and colour rather than matching individual pixels. Far-block share is the fraction of active blocks whose largest channel difference exceeds the allowed code difference. Native detail and contrast compare fine texture in the three full-size crops. Codes run from 0 to 255; the fine PSNR numbers are for inspection only.

### f00084 (ribs-01)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 17.53769 s.
[Desktop and reference JPEG sheet](sheet-f00084.jpg). Lossless desktop pictures: [whole](desktop/f00084-whole.png), [a](desktop/f00084-a.png), [b](desktop/f00084-b.png), [c](desktop/f00084-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999890 | 0 (0/576) | 0.1339731 | 0.3487500 | 0.1425096 | 0.003026300 | 1.002509 | 1.000755 | 53.93818 | 49.82336 |
| a | 518400 / 518400 | 0.9998977 | 0 (0/576) | 0.3876511 | 0.7708256 | 0.4361150 | 0.01008269 | 0.9867868 | 1.003822 | 49.63741 | 47.17527 |
| b | 518400 / 518400 | 0.9999953 | 0 (0/576) | 0.08602173 | 0.1833410 | 0.08530093 | 0.002654341 | 0.9979073 | 0.9997238 | 52.75123 | 49.69978 |
| c | 518400 / 518400 | 0.9998200 | 0.001736111 (1/576) | 0.1261426 | 0.4172994 | 0.1295679 | 0.004218654 | 0.9850639 | 0.9989215 | 48.82435 | 40.15413 |

### f02081 (ribs-05)

Pass, expected lit. Full readback: 7745624 pixels over code 8. Draw and readback: 2.165443 s.
[Desktop and reference JPEG sheet](sheet-f02081.jpg). Lossless desktop pictures: [whole](desktop/f02081-whole.png), [a](desktop/f02081-a.png), [b](desktop/f02081-b.png), [c](desktop/f02081-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 487368 / 488046 | 0.9999862 | 0 (0/573) | 0.2044276 | 0.5497068 | 0.2002469 | 0.005083309 | 0.9966844 | 0.9994530 | 47.60105 | 42.62020 |
| a | 452008 / 455118 | 0.9978064 | 0.003590664 (2/557) | 0.1979108 | 0.8718056 | 0.2259703 | 0.009613889 | 0.9954486 | 0.9939121 | 45.44681 | 36.56122 |
| b | 510939 / 511059 | 0.9999668 | 0 (0/576) | 0.2093885 | 0.4704784 | 0.1093403 | 0.004638418 | 0.9937240 | 0.9983221 | 42.46986 | 36.41209 |
| c | 518400 / 518400 | 0.9999112 | 0 (0/576) | 0.3198727 | 0.9194213 | 0.3500887 | 0.009904360 | 1.001017 | 1.004890 | 52.58215 | 48.23444 |

### f03120 (heart-02)

Pass, expected lit. Full readback: 8218819 pixels over code 8. Draw and readback: 65.07345 s.
[Desktop and reference JPEG sheet](sheet-f03120.jpg). Lossless desktop pictures: [whole](desktop/f03120-whole.png), [a](desktop/f03120-a.png), [b](desktop/f03120-b.png), [c](desktop/f03120-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 514033 / 514157 | 0.9998719 | 0 (0/573) | 0.2297382 | 0.5994522 | 0.1014622 | 0.009939682 | 0.9952567 | 0.9991557 | 38.74418 | 30.07086 |
| a | 518400 / 518400 | 0.9997690 | 0 (0/576) | 0.3025289 | 1.041636 | 0.1624441 | 0.009865363 | 0.9891170 | 1.002801 | 36.85781 | 25.98278 |
| b | 518400 / 518400 | 0.9991739 | 0 (0/576) | 0.5745010 | 1.488673 | 0.9565721 | 0.02856871 | 0.9630100 | 0.9847013 | 44.93297 | 40.00296 |
| c | 518400 / 518400 | 0.9978761 | 0 (0/576) | 0.1838079 | 0.7846682 | 0.2479552 | 0.008899347 | 1.002341 | 1.002713 | 52.53035 | 44.99612 |

### f04218 (heart-05)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 7.885629 s.
[Desktop and reference JPEG sheet](sheet-f04218.jpg). Lossless desktop pictures: [whole](desktop/f04218-whole.png), [a](desktop/f04218-a.png), [b](desktop/f04218-b.png), [c](desktop/f04218-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999227 | 0 (0/576) | 0.1499968 | 0.3871914 | 0.1589988 | 0.006635605 | 0.9964524 | 0.9983235 | 42.79177 | 35.27641 |
| a | 518400 / 518400 | 0.9999378 | 0 (0/576) | 0.09922518 | 0.1305941 | 0.1105073 | 0.002757745 | 0.9840512 | 0.9940630 | 52.34071 | 48.52163 |
| b | 518400 / 518400 | 0.9995311 | 0.008680556 (5/576) | 0.2898810 | 0.9021296 | 0.1646161 | 0.006963035 | 0.9784721 | 0.9960760 | 33.06516 | 25.21665 |
| c | 518400 / 518400 | 0.9999828 | 0 (0/576) | 0.08218493 | 0.09941358 | 0.09401813 | 0.003000532 | 0.9802089 | 0.9945579 | 55.75874 | 49.78552 |

### f04972 (breath-03)

Pass, expected lit. Full readback: 8294175 pixels over code 8. Draw and readback: 23.50522 s.
[Desktop and reference JPEG sheet](sheet-f04972.jpg). Lossless desktop pictures: [whole](desktop/f04972-whole.png), [a](desktop/f04972-a.png), [b](desktop/f04972-b.png), [c](desktop/f04972-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999980 | 0 (0/576) | 0.1314223 | 0.2144830 | 0.1308198 | 0.001323429 | 0.9998307 | 1.000051 | 51.74145 | 48.58173 |
| a | 518400 / 518400 | 0.9999926 | 0 (0/576) | 0.1511439 | 0.2350694 | 0.1630421 | 0.001789602 | 0.9940344 | 0.9996177 | 53.20764 | 49.57140 |
| b | 518400 / 518400 | 0.9999894 | 0 (0/576) | 0.1780478 | 0.3502932 | 0.1840856 | 0.002363262 | 0.9989550 | 0.9986637 | 48.66416 | 45.11919 |
| c | 518400 / 518400 | 0.9999690 | 0 (0/576) | 0.1516866 | 0.3139583 | 0.1159954 | 0.001745970 | 0.9991696 | 1.000883 | 50.58966 | 45.01348 |

### f05253 (breath-04)

Fail, expected lit. Full readback: 8213825 pixels over code 8. Draw and readback: 1.149870 s.
[Desktop and reference JPEG sheet](sheet-f05253.jpg). Lossless desktop pictures: [whole](desktop/f05253-whole.png), [a](desktop/f05253-a.png), [b](desktop/f05253-b.png), [c](desktop/f05253-c.png).

- f05253 a max local block RGB mean absolute error 14.71845 > 4.500000 (maxWindowBlockRgbMae)
| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 513506 / 513592 | 0.9998874 | 0.005208333 (3/576) | 0.2100013 | 1.123619 | 0.1921644 | 0.002192961 | 0.9973514 | 0.9993696 | 36.54175 | 24.64471 |
| a | 518400 / 518400 | 0.9578184 | 0.08333333 (48/576) | 2.137738 | 14.71845 | 1.104549 | 0.01900508 | 0.9914635 | 0.9718461 | 24.97249 | 15.78808 |
| b | 518400 / 518400 | 0.9999726 | 0 (0/576) | 0.07972287 | 0.2046373 | 0.07850694 | 0.0008679651 | 0.9966548 | 0.9996729 | 52.21084 | 47.43731 |
| c | 518400 / 518400 | 0.9998962 | 0 (0/576) | 0.2495968 | 0.5624151 | 0.1071528 | 0.002313495 | 0.9893865 | 1.001455 | 43.63889 | 34.92019 |

