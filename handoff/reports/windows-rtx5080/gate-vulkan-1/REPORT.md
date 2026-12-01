# The Carcass desktop gate

Verdict: **LOOK**. Backend: vulkan.

Capture: provisional only, pending the Builder’s review.

Chrome: 147.0.7727.15 from pinned at `C:\Users\Brandon\AppData\Local\ms-playwright\chromium-1217\chrome-win64\chrome.exe`. Executable SHA-256: `392187401c8583b0312798976fb8d50edb93f143195f3dca7cbf64b9bb314697`. Reference Chrome: 147.0.7727.15.

Graphics: ANGLE (NVIDIA, Vulkan 1.4.351 (NVIDIA NVIDIA GeForce RTX 5080 (0x00002C02)), NVIDIA-616.92.0.0). WebGL: enabled. Live capture WebGL2: true.

Picture: engine `10ef2df13d6e1058`; checkout `79a62f6ffce4922fc880ca0f30668e6e8b6b436a`. Start 2026-12-01T03:30:06.872Z; end 2026-12-01T03:33:17.001Z.

Exact gate manifest SHA-256: `232581864468c59f99d25cc80ed26c78cf6a25d576d83c7f56dc09934e401dc3`.

## Picture differences to inspect

- f02081 b max local block RGB mean absolute error 5.332708 > 4.500000 (maxWindowBlockRgbMae)
- f05253 a max local block RGB mean absolute error 8.420039 > 4.500000 (maxWindowBlockRgbMae)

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

Slowest successful draw/readback: f03120 (comparison) at 34.29245 seconds. This is elapsed time, not the duration of a single GPU submission.

0.9571362 seconds/frame over 66 timed frames. Estimated 3.153498 hours for 11861 frames.
Slowest timed frame: f05260 at 1.154983 seconds.
The estimate excludes the first frame of each run and any later cold frames (shot boundary, discontinuity or page restart). Times include a successful draw and raw readback, not failed attempts, browser restarts, encoding or chunk joins.

| Consecutive run | Excluded first frame (s) | Timed frames | Mean (s) | Slowest timed frame (s) |
| --- | ---: | ---: | ---: | --- |
| f00084 to f00095 | 0.8910584 | 11 | 0.8393757 | f00088 (0.8606741) |
| f03120 to f03131 | 1.006277 | 11 | 0.9864301 | f03122 (1.021023) |
| f05253 to f05264 | 1.149527 | 11 | 1.136960 | f05260 (1.154983) |
| f06158 to f06169 | 0.9812322 | 11 | 0.9389048 | f06159 (0.9840845) |
| f08172 to f08183 | 0.9994056 | 11 | 0.9594987 | f08173 (0.9990559) |
| f10027 to f10038 | 0.9031282 | 11 | 0.8816472 | f10038 (0.8949082) |

## Cold frame draws

- f00084 (ribs-01, comparison, attempt 1): 14.59724 s, valid.
- f02081 (ribs-05, comparison, attempt 1): 1.718009 s, valid.
- f03120 (heart-02, comparison, attempt 1): 34.29245 s, valid.
- f04218 (heart-05, comparison, attempt 1): 1.953158 s, valid.
- f04972 (breath-03, comparison, attempt 1): 15.96450 s, valid.
- f05253 (breath-04, comparison, attempt 1): 1.151920 s, valid.
- f06158 (marsh-03, comparison, attempt 1): 11.65694 s, valid.
- f06420 (marsh-04, comparison, attempt 1): 1.756989 s, valid.
- f07875 (spine-05, comparison, attempt 1): 9.176835 s, valid.
- f08172 (spine-05, comparison, attempt 1): 2.425164 s, valid.
- f08780 (eye-03, comparison, attempt 1): 6.307434 s, valid.
- f09504 (eye-05, comparison, attempt 1): 2.116012 s, valid.
- f10027 (reveal-01, comparison, attempt 1): 1.864538 s, valid.
- f11743 (reveal-01, comparison, attempt 1): 2.084112 s, valid.
- f11744 (reveal-02, comparison, attempt 1): 1.516180 s, valid.
- f04218 (heart-05, determinism repeat, attempt 1): 0.8464612 s, valid.
- f10027 (reveal-01, determinism repeat, attempt 1): 0.8881421 s, valid.
- f00084 (ribs-01, speed 1/12 (untimed warmup), attempt 1): 0.8910584 s, valid.
- f03120 (heart-02, speed 1/12 (untimed warmup), attempt 1): 1.006277 s, valid.
- f05253 (breath-04, speed 1/12 (untimed warmup), attempt 1): 1.149527 s, valid.
- f06158 (marsh-03, speed 1/12 (untimed warmup), attempt 1): 0.9812322 s, valid.
- f08172 (spine-05, speed 1/12 (untimed warmup), attempt 1): 0.9994056 s, valid.
- f10027 (reveal-01, speed 1/12 (untimed warmup), attempt 1): 0.9031282 s, valid.

## Frame retries

0 retries needed. Each retry starts a newly opened Chrome capture page.


## Repeatability

| Frame | Raw hash repeated | Changed pixels | Pixels over 8 codes | Mean absolute RGBA code | Peak code delta |
| --- | --- | ---: | ---: | ---: | ---: |
| f04218 | yes | 0 | 0 | 0 | 0 |
| f10027 | yes | 0 | 0 | 0 | 0 |

## Reference comparisons

The block tests compare broad shape and colour rather than matching individual pixels. Far-block share is the fraction of active blocks whose largest channel difference exceeds the allowed code difference. Native detail and contrast compare fine texture in the three full-size crops. Codes run from 0 to 255; the fine PSNR numbers are for inspection only.

### f00084 (ribs-01)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 14.59724 s.
[Desktop and reference JPEG sheet](sheet-f00084.jpg). Lossless desktop pictures: [whole](desktop/f00084-whole.png), [a](desktop/f00084-a.png), [b](desktop/f00084-b.png), [c](desktop/f00084-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999960 | 0 (0/576) | 0.07003151 | 0.1064892 | 0.06700424 | 0.002318387 | 0.9945017 | 0.9998101 | 54.53674 | 49.97576 |
| a | 518400 / 518400 | 0.9999946 | 0 (0/576) | 0.06046618 | 0.08566358 | 0.04902778 | 0.003447233 | 0.9483149 | 0.9902169 | 49.91249 | 45.84198 |
| b | 518400 / 518400 | 0.9999973 | 0 (0/576) | 0.07626865 | 0.1182870 | 0.07694252 | 0.002566231 | 0.9921411 | 0.9976994 | 53.02521 | 49.68870 |
| c | 518400 / 518400 | 0.9998229 | 0.001736111 (1/576) | 0.09050154 | 0.3569444 | 0.07943287 | 0.004248570 | 0.9620755 | 0.9914449 | 48.07114 | 40.19881 |

### f02081 (ribs-05)

Fail, expected lit. Full readback: 7724291 pixels over code 8. Draw and readback: 1.718009 s.
[Desktop and reference JPEG sheet](sheet-f02081.jpg). Lossless desktop pictures: [whole](desktop/f02081-whole.png), [a](desktop/f02081-a.png), [b](desktop/f02081-b.png), [c](desktop/f02081-c.png).

- f02081 b max local block RGB mean absolute error 5.332708 > 4.500000 (maxWindowBlockRgbMae)
| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 486238 / 488046 | 0.9987148 | 0.02966841 (17/573) | 0.6873518 | 3.091960 | 0.7510166 | 0.01530476 | 0.9874585 | 0.9930222 | 37.51711 | 31.29256 |
| a | 450517 / 455118 | 0.9846529 | 0.03052065 (17/557) | 0.6171354 | 3.932477 | 0.6204340 | 0.01479320 | 0.9841299 | 0.9842250 | 39.89358 | 31.11978 |
| b | 507486 / 511059 | 0.9963843 | 0.05034722 (29/576) | 1.112127 | 5.332708 | 1.069049 | 0.01633832 | 0.9769657 | 0.9841166 | 35.35164 | 28.06130 |
| c | 518400 / 518400 | 0.9999932 | 0 (0/576) | 0.1065599 | 0.1707407 | 0.08835648 | 0.004592058 | 1.000810 | 1.001229 | 57.54056 | 55.87070 |

### f03120 (heart-02)

Pass, expected lit. Full readback: 8221752 pixels over code 8. Draw and readback: 34.29245 s.
[Desktop and reference JPEG sheet](sheet-f03120.jpg). Lossless desktop pictures: [whole](desktop/f03120-whole.png), [a](desktop/f03120-a.png), [b](desktop/f03120-b.png), [c](desktop/f03120-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 514226 / 514157 | 0.9986305 | 0.003490401 (2/573) | 1.060098 | 2.367870 | 1.026264 | 0.02903248 | 0.9836080 | 0.9959745 | 34.99496 | 26.58675 |
| a | 518400 / 518400 | 0.9990867 | 0 (0/576) | 1.006312 | 2.176883 | 1.014109 | 0.02589029 | 0.9780189 | 1.000000 | 37.41718 | 27.61962 |
| b | 518400 / 518400 | 0.9965734 | 0 (0/576) | 1.709876 | 3.909807 | 1.212114 | 0.05138242 | 0.9067174 | 0.9724338 | 39.74831 | 36.19232 |
| c | 518400 / 518400 | 0.9981222 | 0 (0/576) | 1.327568 | 1.840648 | 1.556115 | 0.03261615 | 0.9979239 | 0.9813243 | 44.31738 | 41.84020 |

### f04218 (heart-05)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 1.953158 s.
[Desktop and reference JPEG sheet](sheet-f04218.jpg). Lossless desktop pictures: [whole](desktop/f04218-whole.png), [a](desktop/f04218-a.png), [b](desktop/f04218-b.png), [c](desktop/f04218-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999148 | 0 (0/576) | 0.1328286 | 0.4310957 | 0.08769097 | 0.01215784 | 0.9953673 | 0.9974902 | 41.15714 | 34.47733 |
| a | 518400 / 518400 | 0.9991935 | 0 (0/576) | 0.1851980 | 0.2754707 | 0.2283063 | 0.01907015 | 0.9831010 | 0.9908725 | 46.93556 | 44.45102 |
| b | 518400 / 518400 | 0.9992779 | 0.008680556 (5/576) | 0.3251788 | 1.044591 | 0.07157793 | 0.008947925 | 0.9720004 | 0.9970487 | 32.10538 | 26.28400 |
| c | 518400 / 518400 | 0.9999881 | 0 (0/576) | 0.04590406 | 0.05827160 | 0.04695988 | 0.007899297 | 0.9805917 | 0.9948617 | 55.90197 | 48.63038 |

### f04972 (breath-03)

Pass, expected lit. Full readback: 8294220 pixels over code 8. Draw and readback: 15.96450 s.
[Desktop and reference JPEG sheet](sheet-f04972.jpg). Lossless desktop pictures: [whole](desktop/f04972-whole.png), [a](desktop/f04972-a.png), [b](desktop/f04972-b.png), [c](desktop/f04972-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999967 | 0 (0/576) | 0.1404900 | 0.2557562 | 0.1437442 | 0.001523096 | 0.9983022 | 1.000174 | 51.14822 | 47.85127 |
| a | 518400 / 518400 | 0.9999603 | 0 (0/576) | 0.2531346 | 0.5814815 | 0.2981944 | 0.003458069 | 0.9659369 | 0.9960822 | 49.84537 | 45.77297 |
| b | 518400 / 518400 | 0.9999860 | 0 (0/576) | 0.1676370 | 0.2934105 | 0.1448418 | 0.002351863 | 0.9975767 | 0.9987946 | 48.29541 | 44.98751 |
| c | 518400 / 518400 | 0.9999570 | 0 (0/576) | 0.1722492 | 0.3506713 | 0.1459356 | 0.001860856 | 0.9991781 | 1.001126 | 50.24974 | 44.90942 |

### f05253 (breath-04)

Fail, expected lit. Full readback: 8213723 pixels over code 8. Draw and readback: 1.151920 s.
[Desktop and reference JPEG sheet](sheet-f05253.jpg). Lossless desktop pictures: [whole](desktop/f05253-whole.png), [a](desktop/f05253-a.png), [b](desktop/f05253-b.png), [c](desktop/f05253-c.png).

- f05253 a max local block RGB mean absolute error 8.420039 > 4.500000 (maxWindowBlockRgbMae)
| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 513497 / 513592 | 0.9999243 | 0.001736111 (1/576) | 0.2081089 | 0.8759568 | 0.1744734 | 0.002153348 | 0.9993272 | 1.000095 | 38.70260 | 27.14065 |
| a | 518400 / 518400 | 0.9738990 | 0.05381944 (31/576) | 1.436654 | 8.420039 | 0.4907369 | 0.01155531 | 0.9962780 | 0.9895727 | 27.59439 | 18.41379 |
| b | 518400 / 518400 | 0.9999125 | 0 (0/576) | 0.1423945 | 0.2583410 | 0.09011188 | 0.001236204 | 1.005301 | 1.000600 | 44.24350 | 38.61795 |
| c | 518400 / 518400 | 0.9998689 | 0 (0/576) | 0.2620120 | 0.6634105 | 0.09429012 | 0.002498862 | 0.9940687 | 1.002430 | 42.84126 | 34.72098 |

### f06158 (marsh-03)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 11.65694 s.
[Desktop and reference JPEG sheet](sheet-f06158.jpg). Lossless desktop pictures: [whole](desktop/f06158-whole.png), [a](desktop/f06158-a.png), [b](desktop/f06158-b.png), [c](desktop/f06158-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999503 | 0 (0/576) | 0.2291345 | 0.6883410 | 0.1385243 | 0.003748789 | 0.9990677 | 1.001045 | 48.52351 | 44.93563 |
| a | 518400 / 518400 | 0.9999872 | 0 (0/576) | 0.1887365 | 0.2445679 | 0.1665914 | 0.002593170 | 0.9995283 | 0.9991890 | 54.97425 | 53.94002 |
| b | 518400 / 518400 | 0.9999511 | 0 (0/576) | 0.1071785 | 0.1511728 | 0.1052276 | 0.003928934 | 0.9986194 | 1.003462 | 53.74248 | 48.51454 |
| c | 518400 / 518400 | 0.9999950 | 0 (0/576) | 0.1187397 | 0.1844599 | 0.09943094 | 0.003274456 | 0.9988015 | 1.000104 | 49.98424 | 44.19312 |

### f06420 (marsh-04)

Pass, expected lit. Full readback: 8292284 pixels over code 8. Draw and readback: 1.756989 s.
[Desktop and reference JPEG sheet](sheet-f06420.jpg). Lossless desktop pictures: [whole](desktop/f06420-whole.png), [a](desktop/f06420-a.png), [b](desktop/f06420-b.png), [c](desktop/f06420-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518335 / 518334 | 0.9998193 | 0 (0/576) | 0.7014384 | 1.854244 | 0.5815181 | 0.008761449 | 0.9927510 | 0.9945370 | 36.61156 | 28.54201 |
| a | 518051 / 517857 | 0.9956690 | 0.006944444 (4/576) | 0.9035693 | 2.343457 | 0.4269020 | 0.01108990 | 0.9839144 | 0.9963401 | 31.72539 | 24.21936 |
| b | 518384 / 518354 | 0.9996545 | 0 (0/576) | 0.4767612 | 1.474815 | 0.4201620 | 0.006746150 | 0.9383732 | 0.9778499 | 34.28708 | 24.95581 |
| c | 518400 / 518400 | 0.9998782 | 0 (0/576) | 0.5192014 | 1.163704 | 0.4313117 | 0.009783375 | 0.9584063 | 0.9977599 | 44.06681 | 37.45693 |

### f07875 (spine-05)

Pass, expected lit. Full readback: 6845511 pixels over code 8. Draw and readback: 9.176835 s.
[Desktop and reference JPEG sheet](sheet-f07875.jpg). Lossless desktop pictures: [whole](desktop/f07875-whole.png), [a](desktop/f07875-a.png), [b](desktop/f07875-b.png), [c](desktop/f07875-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 432548 / 433046 | 0.9999958 | 0 (0/498) | 0.1154418 | 0.1858796 | 0.1131636 | 0.004666095 | 0.9912587 | 0.9985505 | 52.13876 | 45.54049 |
| a | 518400 / 518400 | 0.9999829 | 0 (0/576) | 0.1272197 | 0.2017670 | 0.1079514 | 0.002831254 | 0.9704712 | 0.9883182 | 49.69394 | 41.71167 |
| b | 517772 / 517759 | 0.9999916 | 0 (0/576) | 0.1764551 | 0.3399074 | 0.2050579 | 0.008695852 | 0.9400299 | 0.9867234 | 47.16194 | 43.68523 |
| c | 389202 / 389680 | 0.9999928 | 0 (0/453) | 0.1314741 | 0.2340278 | 0.1208951 | 0.008470892 | 0.9319945 | 0.9732892 | 51.51422 | 47.35492 |

### f08172 (spine-05)

Pass, expected lit. Full readback: 8124615 pixels over code 8. Draw and readback: 2.425164 s.
[Desktop and reference JPEG sheet](sheet-f08172.jpg). Lossless desktop pictures: [whole](desktop/f08172-whole.png), [a](desktop/f08172-a.png), [b](desktop/f08172-b.png), [c](desktop/f08172-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 508722 / 508773 | 0.9999886 | 0 (0/575) | 0.1230673 | 0.3095602 | 0.1118133 | 0.004337896 | 0.9941936 | 0.9991073 | 47.49360 | 37.54536 |
| a | 518172 / 518178 | 0.9999946 | 0 (0/576) | 0.09045589 | 0.1376775 | 0.08955054 | 0.005445059 | 0.9658547 | 0.9922111 | 54.04494 | 51.87433 |
| b | 518152 / 518167 | 0.9998924 | 0 (0/576) | 0.1980433 | 0.8134336 | 0.2004745 | 0.004775543 | 0.9404711 | 0.9871662 | 46.84952 | 39.38297 |
| c | 518400 / 518400 | 0.9999891 | 0 (0/576) | 0.08978524 | 0.1308873 | 0.07096644 | 0.002160999 | 1.003716 | 1.002916 | 56.37000 | 53.30321 |

### f08780 (eye-03)

Pass, expected lit. Full readback: 8245493 pixels over code 8. Draw and readback: 6.307434 s.
[Desktop and reference JPEG sheet](sheet-f08780.jpg). Lossless desktop pictures: [whole](desktop/f08780-whole.png), [a](desktop/f08780-a.png), [b](desktop/f08780-b.png), [c](desktop/f08780-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 515805 / 515808 | 0.9997353 | 0.001736111 (1/576) | 0.4462558 | 1.919606 | 0.1243866 | 0.007715904 | 0.9781864 | 0.9936090 | 29.05571 | 20.73558 |
| a | 518400 / 518400 | 0.9984656 | 0 (0/576) | 0.6652469 | 1.345177 | 0.1819406 | 0.008981498 | 0.9649891 | 0.9831872 | 28.27610 | 25.38914 |
| b | 518165 / 518158 | 0.9942414 | 0.02083333 (12/576) | 1.557042 | 2.428627 | 0.2867458 | 0.03665820 | 0.9898779 | 0.9840807 | 23.86831 | 21.56601 |
| c | 507334 / 507273 | 0.9998314 | 0 (0/567) | 0.1792782 | 0.7471914 | 0.06496721 | 0.007402395 | 0.9861950 | 0.9723735 | 40.12991 | 31.59284 |

### f09504 (eye-05)

Pass, expected lit. Full readback: 8294400 pixels over code 8. Draw and readback: 2.116012 s.
[Desktop and reference JPEG sheet](sheet-f09504.jpg). Lossless desktop pictures: [whole](desktop/f09504-whole.png), [a](desktop/f09504-a.png), [b](desktop/f09504-b.png), [c](desktop/f09504-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 518400 / 518400 | 0.9999903 | 0 (0/576) | 0.08402070 | 0.1611497 | 0.08310764 | 0.003466923 | 1.001629 | 1.000180 | 52.99016 | 46.66362 |
| a | 518400 / 518400 | 0.9999976 | 0 (0/576) | 0.09525913 | 0.2035031 | 0.08568094 | 0.005768613 | 0.9995972 | 1.000582 | 56.97934 | 54.73367 |
| b | 518400 / 518400 | 0.9999453 | 0 (0/576) | 0.1242368 | 0.5290278 | 0.08740741 | 0.007911914 | 1.000825 | 1.000496 | 51.88955 | 45.27852 |
| c | 518400 / 518400 | 0.9999981 | 0 (0/576) | 0.07554977 | 0.09541667 | 0.07694637 | 0.003228339 | 1.000016 | 0.9998672 | 58.19798 | 56.94148 |

### f10027 (reveal-01)

Pass, expected lit. Full readback: 8174074 pixels over code 8. Draw and readback: 1.864538 s.
[Desktop and reference JPEG sheet](sheet-f10027.jpg). Lossless desktop pictures: [whole](desktop/f10027-whole.png), [a](desktop/f10027-a.png), [b](desktop/f10027-b.png), [c](desktop/f10027-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 511060 / 511069 | 0.9999745 | 0 (0/570) | 0.07845029 | 0.2481327 | 0.07951968 | 0.002024578 | 1.000236 | 0.9999780 | 53.81877 | 46.49355 |
| a | 518400 / 518400 | 0.9999969 | 0 (0/576) | 0.08063143 | 0.1502238 | 0.07130015 | 0.001489213 | 1.004564 | 1.000148 | 55.31572 | 50.68546 |
| b | 518400 / 518400 | 0.9999946 | 0 (0/576) | 0.06508359 | 0.1226157 | 0.05151042 | 0.003044379 | 1.002613 | 1.000492 | 51.40031 | 44.23606 |
| c | 518400 / 518400 | 0.9999940 | 0 (0/576) | 0.07322724 | 0.1198611 | 0.05543981 | 0.001609396 | 1.005290 | 1.000885 | 54.18517 | 46.06810 |

### f11743 (reveal-01)

Pass, expected lit. Full readback: 6525976 pixels over code 8. Draw and readback: 2.084112 s.
[Desktop and reference JPEG sheet](sheet-f11743.jpg). Lossless desktop pictures: [whole](desktop/f11743-whole.png), [a](desktop/f11743-a.png), [b](desktop/f11743-b.png), [c](desktop/f11743-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 414726 / 414899 | 0.9999965 | 0 (0/490) | 0.04292139 | 0.08179012 | 0.05181327 | 0.002407840 | 0.9966184 | 0.9994327 | 56.12838 | 51.38452 |
| a | 483881 / 484237 | 0.9999952 | 0 (0/575) | 0.04474911 | 0.05982253 | 0.04704861 | 0.002276723 | 1.001590 | 1.000543 | 57.17217 | 53.99863 |
| b | 442764 / 442925 | 0.9999937 | 0 (0/574) | 0.04205059 | 0.07733796 | 0.03410494 | 0.003001386 | 1.003328 | 1.000295 | 54.71861 | 49.91888 |
| c | 505347 / 505535 | 0.9999919 | 0 (0/574) | 0.04727771 | 0.08139660 | 0.04539738 | 0.002300452 | 1.000679 | 1.000209 | 57.31615 | 53.71802 |

### f11744 (reveal-02)

Pass, expected black. Full readback: 0 pixels over code 8. Draw and readback: 1.516180 s.
[Desktop and reference JPEG sheet](sheet-f11744.jpg). Lossless desktop pictures: [whole](desktop/f11744-whole.png), [a](desktop/f11744-a.png), [b](desktop/f11744-b.png), [c](desktop/f11744-c.png).

| Picture | Pixels over 8, desktop / reference | Block correlation | Far-block share | Block RGB MAE | Worst local block MAE | Max mean channel drift | Chroma drift ratio | Native detail ratio | 8px contrast ratio | Fine PSNR dB | Worst-tile PSNR dB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| whole | 0 / 0 | 0.7389338 | 0 (0/0) | 0 | 0.1068981 | 0.1006887 | 0 | 0.8339971 | 0.8553339 | 56.34855 | 56.20592 |
| a | 0 / 0 | 0.9369376 | 0 (0/0) | 0 | 0.03037037 | 0.02834298 | 0 | 0.8413969 | 0.8369903 | 63.60635 | 63.35066 |
| b | 0 / 0 | 0.9329894 | 0 (0/0) | 0 | 0.03000000 | 0.02841628 | 0 | 0.8411466 | 0.8360185 | 63.59513 | 63.48194 |
| c | 0 / 0 | 0.9295173 | 0 (0/0) | 0 | 0.02965278 | 0.02804784 | 0 | 0.8428167 | 0.8391598 | 63.65181 | 63.35959 |

