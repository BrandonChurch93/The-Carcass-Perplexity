// Match the reference backend's sequential binary32 hash at integral lattice coordinates.
// This only replaces the water bend2 call; other shaders retain their original noise.
export const EXACT_BEND_GLSL = /* glsl */ `
const uint HASH_UNIT = 0x00800000u;
const uint HASH_MASK = HASH_UNIT - 1u;
const uint HASH_SCALE = 0x3dd32618u; // binary32 representation of 0.1031
const uint HASH_BIAS = 0x420551ecu; // binary32 representation of 33.33

uint hashRoundEven(uint n, uint shift) {
  uint middle = 1u << (shift - 1u);
  uint kept = n >> shift;
  uint rest = n & ((middle << 1u) - 1u);
  return kept + uint(rest > middle || (rest == middle && (kept & 1u) != 0u));
}

// Round each positive binary32 operation explicitly, so the dot cannot be fused or reordered.
// On this water sheet all nonzero intermediates are normal binary32 numbers.
uint hashMul32(uint a, uint b) {
  if (a == 0u || b == 0u) return 0u;
  uint m = (a & HASH_MASK) | HASH_UNIT;
  uint n = (b & HASH_MASK) | HASH_UNIT;
  uint lowPair = (m & 65535u) * (n & 65535u);
  uint crossPair = (m & 65535u) * (n >> 16u) + (m >> 16u) * (n & 65535u);
  uint lo = lowPair + (crossPair << 16u);
  uint hi = (m >> 16u) * (n >> 16u) + (crossPair >> 16u) + uint(lo < lowPair);
  uint shift = hi >= 32768u ? 24u : 23u;
  uint sig = (hi << (32u - shift)) + hashRoundEven(lo, shift);
  int exponent = int(a >> 23u) + int(b >> 23u) - 127 + int(shift) - 23;
  return (uint(exponent) << 23u) + sig - HASH_UNIT;
}

uint hashAdd32(uint a, uint b) {
  uint large = max(a, b), small = min(a, b);
  if (small == 0u) return large;
  uint exponent = large >> 23u;
  uint delta = min(exponent - (small >> 23u), 27u);
  uint tail = ((small & HASH_MASK) | HASH_UNIT) << 3u;
  // The last guard bit remembers every discarded nonzero bit.
  tail = (tail >> delta) | uint((tail & ((1u << delta) - 1u)) != 0u);
  uint sum = (((large & HASH_MASK) | HASH_UNIT) << 3u) + tail;
  if (sum >= (HASH_UNIT << 4u)) {
    sum = (sum >> 1u) | (sum & 1u);
    ++exponent;
  }
  return (exponent << 23u) + hashRoundEven(sum, 3u) - HASH_UNIT;
}

uint hashFract32(uint p, bool negative) {
  if (p == 0u) return 0u;
  if (!negative && p < 0x3f800000u) return p;
  int places = 150 - int(p >> 23u);
  if (places <= 0) return 0u;
  uint shift = uint(places);
  uint n = ((p & HASH_MASK) | HASH_UNIT) & ((1u << shift) - 1u);
  if (negative && n != 0u) {
    n = (1u << shift) - n;
    if (shift > 24u) n = hashRoundEven(n, shift - 24u) << (shift - 24u);
  }
  // n now has at most 24 significant bits; conversion and power-of-two scaling are exact.
  return floatBitsToUint(float(n) * uintBitsToFloat((127u - shift) << 23u));
}

uint hashCoord32(int p) {
  // Water lattice coordinates are exactly representable as binary32 integers.
  return hashFract32(hashMul32(floatBitsToUint(float(abs(p))), HASH_SCALE), p < 0);
}

float bendHashExact(ivec2 p) {
  uint x = hashCoord32(p.x), y = hashCoord32(p.y);
  uint xk = hashAdd32(x, HASH_BIAS), yk = hashAdd32(y, HASH_BIAS);
  uint dot32 = hashAdd32(hashAdd32(hashMul32(x, yk), hashMul32(y, xk)), hashMul32(x, xk));
  uint xd = hashAdd32(x, dot32), yd = hashAdd32(y, dot32);
  return uintBitsToFloat(hashFract32(hashMul32(hashAdd32(xd, yd), xd), false));
}

float bendNoiseExact(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bendHashExact(i), bendHashExact(i + ivec2(1, 0)), u.x), mix(bendHashExact(i + ivec2(0, 1)), bendHashExact(i + ivec2(1, 1)), u.x), u.y);
}`;
