import * as THREE from 'three';

// The tacks are in the body sheet's own pixels. Between them each hem has its own
// fall and stand-off: a broad wet fold, a short tear, or just a pointed scrap.
type Tack = readonly [x: number, y: number, drift: number, fall: number, lift: number];
const TEARS: readonly (readonly Tack[])[] = [
  [[547, 158, 1, 11, 0.023], [559, 152, -3, 30, 0.084], [572, 150, -9, 57, 0.187],
    [585, 150, -6, 43, 0.137], [597, 151, 2, 36, 0.148], [607, 153, 10, 70, 0.194],
    [613, 154, 14, 81, 0.208], [618, 156, 12, 76, 0.193], [624, 158, 7, 59, 0.152],
    [635, 163, 3, 24, 0.093], [647, 171, 2, 35, 0.106],
    [661, 178, 1, 9, 0.034]],
  [[667, 185, 1, 8, 0.026], [678, 189, 1, 20, 0.089], [686, 193, 2, 20, 0.095],
    [698, 198, 5, 58, 0.161], [705, 202, 11, 75, 0.188], [711, 207, 10, 78, 0.199],
    [716, 213, 7, 67, 0.179], [722, 220, 5, 49, 0.153],
    [730, 226, 8, 38, 0.131], [741, 238, 2, 9, 0.036]],
  [[519, 134, -1, 7, 0.023], [529, 137, 1, 21, 0.079], [538, 139, 3, 39, 0.132],
    [546, 145, 2, 16, 0.089], [554, 150, -1, 7, 0.031]],
];

export function looseHideGeometry(from: number, to: number): THREE.BufferGeometry {
  const position: number[] = [];
  const hide: number[] = [];
  const faces: number[] = [];
  const rows = 12;
  TEARS.forEach((tacks, piece) => {
    const splits = 5;
    const columns = (tacks.length - 1) * splits;
    const start = position.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      for (let c = 0; c <= columns; c++) {
        const j = Math.min(Math.floor(c / splits), tacks.length - 2);
        const u = c / splits - j;
        const eased = u * u * (3 - 2 * u);
        const a = tacks[j] as Tack;
        const b = tacks[j + 1] as Tack;
        const across = c / columns;
        const at = (k: 0 | 1 | 2 | 3 | 4, f: number): number => a[k] + (b[k] - a[k]) * f;
        const scallop = Math.sin(at(0, u) * 0.62 + piece * 6.1) * Math.sin(Math.PI * across) * 1.3;
        const x = at(0, u) + t * at(2, eased) + t * t * scallop * 0.7;
        const y = at(1, u) + (at(3, eased) + scallop) * t;
        const bow = 0.04 * Math.sin(t * Math.PI) * Math.sin(across * Math.PI);
        const lift = 0.017 + at(4, eased) * Math.sin(t * 2.2) + bow;
        position.push((x / 1448 - from) / (to - from), y / 1086, 0);
        hide.push(across, t, lift, piece);
        if (c !== columns && r !== rows) {
          const i = start + r * (columns + 1) + c;
          faces.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
        }
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aHide', new THREE.Float32BufferAttribute(hide, 4));
  geometry.setIndex(faces);
  return geometry;
}

export const LOOSE_HIDE_FRAGMENT = /* glsl */ `
  // This is a second, thin surface. The ribs actually show through the slack ends;
  // opacity changes with thickness rather than punching circular holes in the hide.
  vec2 pixels = vUv * vec2(1448.0, 1086.0);
  vec2 span = max(abs(dFdx(pixels)), abs(dFdy(pixels)));
  float mip = max(0.0, log2(max(max(span.x, span.y), 1e-3)));
  vec3 local = textureLod(tCarcass, vUv, mip).rgb;
  vec2 graftUV = vUv + vec2(-0.007, 0.030 + 0.006 * vHide.w) * smoothstep(0.05, 0.8, vHide.y);
  vec3 fibres = textureLod(tCarcass, graftUV, mip + 0.15).rgb;
  float hide = textureLod(tRelief, vUv, mip).r;
  vec3 cross_ = cross(dFdx(vWorld), dFdy(vWorld));
  vec3 fold = cross_ / max(length(cross_), 1e-8);
  if (dot(fold, uProud) < 0.0) fold = -fold;
  vec3 v = normalize(cameraPosition - vWorld);
  float fall = vHide.y;
  float web = vnoise(pixels * vec2(0.092, 0.044) + 4.91 * vHide.w);
  float grain = vnoise(pixels * vec2(0.31, 0.22) + 7.3);
  float roots = vnoise(pixels * vec2(0.28, 0.092) + 2.4 * vHide.w);
  float closeDetail = 1.0 - smoothstep(0.45, 2.3, mip);
  vec3 n = normalize(mix(uProud, fold, 0.79) + closeDetail * (normalize(uAxis) * 0.13 * (roots - 0.5)
    + normalize(uDrop) * 0.084 * (grain - 0.5)));
  float soaked = smoothstep(0.42, 0.72, 0.76 * web + 0.24 * grain);
  float thin = smoothstep(0.27, 1.0, fall) * (0.48 + 0.52 * web);
  vec3 pigment = mix(local, fibres, 0.71) * vec3(1.60, 1.63, 1.64);
  pigment *= mix(vec3(0.98, 1.0, 1.0), vec3(0.64, 0.69, 0.71), soaked);
  // The turned shoulder has a little more scatter; keep its broad translucence, not a hot silver streak.
  float shoulder = (1.0 - step(0.25, abs(vHide.w - 1.0))) * smoothstep(0.48, 0.90, fall);
  vec3 col = rigShade(vLay, n, v, pigment, mix(0.43, 0.19 + 0.055 * shoulder, soaked), 0.86);
  float across = sin(3.14159 * vHide.x);
  float glint = smoothstep(0.60, 0.80, 0.54 * roots + 0.46 * web) * smoothstep(0.38, 0.94, fall);
  float grazing = 1.0 - abs(dot(n, v));
  col += skyIrradiance(-n) * (0.038 * thin + (0.136 - 0.065 * shoulder) * grazing * grazing * glint);
  float opacity = (0.63 + 0.20 * grain - 0.43 * thin) * smoothstep(0.0, 0.19, fall);
  opacity *= smoothstep(0.0, 0.17, across) * smoothstep(0.055, 0.12, hide);
  gl_FragColor = vec4(rigOut(col), opacity);
`;
