import { keySeconds, WIND } from '../shared/anchors';

const f = (v: number): string => Number.isInteger(v) ? `${v}.0` : String(v);

export const VEILS_GLSL = /* glsl */ `
#if defined(RIBS_COLONY_VEIL) || defined(RIBS_BORE_VEIL)
float bankPrimitive(float q) {
  float qq = q * q;
  return q * (1.0 + qq * (-0.6666667 + 0.2 * qq));
}

// Integrate the compact (1-r*r)^2 body on the ray interval in front of the actual scene depth.
// Unlike a few broad march strides, this cannot let a bank jump from behind a hook to its front.
// Shape stores y/x and z/x shear, extinction per metre, and texture phase; tone.w is sunlight through the bank.
void integrateBank(inout vec3 sum, inout float trans, vec3 ro, vec3 rd, float reach,
    vec3 centre, vec3 support, vec4 shape, vec4 tone, vec3 ambient, vec3 sunshine, vec3 baseFill, float baseTrans) {
  vec3 o = ro - centre;
  vec3 q = vec3(o.x, o.y - shape.x * o.x, o.z - shape.y * o.x) / support;
  vec3 d = vec3(rd.x, rd.y - shape.x * rd.x, rd.z - shape.y * rd.x) / support;
  float metre = length(d);
  vec3 direction = d / metre;
  float closest = -dot(q, direction);
  vec3 normal = q + closest * direction;
  float inside = 1.0 - dot(normal, normal);
  if (inside <= 0.0) return;
  float radius = sqrt(inside);
  float from = max(-radius, -closest);
  float to = min(radius, reach * metre - closest);
  if (to <= from) return;
  float integral = max(0.0, bankPrimitive(to / radius) - bankPrimitive(from / radius));
  float lengthOptical = inside * inside * radius * integral / metre;
  float mid = (closest + 0.5 * (from + to)) / metre;
  vec3 p = ro + rd * mid;
  vec2 scudAt = vec2(p.x + 0.29 * p.z, p.y + 0.07 * p.z) / vec2(620.0, 410.0)
    + shape.w * vec2(0.31, 0.73) - uDrift.x * vec2(0.0031, 0.0013);
  vec3 cloud = textureLod(tCloudShade, scudAt, 2.4).rgb;
  float ragged = smoothstep(0.23, 0.71, 0.59 * cloud.r + 0.41 * cloud.g);
  float cover = 1.0 - exp(-lengthOptical * shape.z * (0.32 + 1.16 * ragged));
  float underside = clamp(0.50 + (p.y - centre.y - shape.x * (p.x - centre.x)) / support.y * 0.27, 0.0, 1.0);
  float rim = smoothstep(0.26, 0.76, 0.66 * underside + 0.34 * cloud.b);
  float silver = dot(ambient, vec3(0.25, 0.52, 0.23)) * (0.82 + 0.24 * cloud.g + 0.12 * underside);
  vec3 colour = silver * tone.rgb + sunshine * (tone.w * rim);
  // Attenuate the bank by the base haze in front of it; don't lay a remote bank over the whole image.
  float front = max(baseTrans, exp(-uAir.x * layerDepth(ro.y, rd.y, mid, uAir.y)));
  sum = mix(sum, baseFill * (1.0 - front) + colour * front, cover);
  trans *= 1.0 - cover;
}

vec3 bankDrift(float key) {
  return vec3(${f(WIND.to[0])}, 0.0, ${f(WIND.to[1])}) * (5.5 * (uDrift.x - key));
}

void localVeils(inout vec3 sum, inout float trans, vec3 ro, vec3 rd, float reach, vec3 ambient, vec3 sunlit) {
  if (reach < 118.0) return;
  float baseTrans = trans;
  vec3 baseFill = sum / max(0.001, 1.0 - baseTrans);
  vec3 shine = sunlit * (0.38 + 0.62 * weatherAperture(rd, 0.67));
#ifdef RIBS_COLONY_VEIL
  vec3 wind = bankDrift(${f(keySeconds('ribs-3'))});
  // Back scud hangs in the open aisle, well behind the shoulder.
  integrateBank(sum, trans, ro, rd, reach, vec3(379.0, 161.0, -1480.0) + wind * 0.56,
      vec3(338.0, 178.0, 250.0), vec4(0.08, -0.29, 0.0048, 0.63), vec4(0.71, 0.86, 1.04, 0.10), ambient, shine, baseFill, baseTrans);
  // A shallow sheet skirts the sloping crown, separate from the lifted tail on the broad upper flank.
  integrateBank(sum, trans, ro, rd, reach, vec3(302.0, 283.0, -872.0) + wind * 0.89,
      vec3(174.0, 61.0, 113.0), vec4(-0.37, -0.12, 0.017, 1.73), vec4(0.32, 0.45, 0.60, 0.024), ambient, shine, baseFill, baseTrans);
  integrateBank(sum, trans, ro, rd, reach, vec3(178.0, 267.0, -817.0) + wind,
      vec3(154.0, 115.0, 143.0), vec4(0.38, -0.18, 0.022, 2.84), vec4(0.34, 0.46, 0.60, 0.035), ambient, shine, baseFill, baseTrans);
#elif defined(RIBS_BORE_VEIL)
  vec3 wind = bankDrift(${f(keySeconds('ribs-4'))});
  // All support hangs high and far behind the wave. The long hook at the back takes the heavy scud,
  // but the nearer hook only grazes the underside of a thinner sheet; the gap and the tip read between.
  integrateBank(sum, trans, ro, rd, reach, vec3(220.0, 371.0, -2414.0) + 0.53 * wind,
      vec3(195.0, 109.0, 208.0), vec4(-0.15, 0.20, 0.0104, 4.28), vec4(0.45, 0.59, 0.76, 0.038), ambient, shine, baseFill, baseTrans);
  integrateBank(sum, trans, ro, rd, reach, vec3(193.0, 244.0, -1907.0) + 0.71 * wind,
      vec3(107.0, 64.0, 130.0), vec4(-0.29, 0.14, 0.0065, 5.36), vec4(0.62, 0.72, 0.86, 0.12), ambient, shine, baseFill, baseTrans);
  // A separate shred drifts in the open aisle, not over the left plume or the warm curl.
  integrateBank(sum, trans, ro, rd, reach, vec3(128.0, 142.0, -1662.0) + wind,
      vec3(81.0, 38.0, 96.0), vec4(0.12, -0.16, 0.0048, 6.42), vec4(0.71, 0.82, 0.98, 0.15), ambient, shine, baseFill, baseTrans);
#endif
}
#endif
`;
