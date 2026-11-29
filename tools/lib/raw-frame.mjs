function invalid({ frame, loop, format, tier }, why) {
  const where = loop == null ? `film frame ${frame}` : `loop frame ${loop}`;
  return new Error(`Raw RGBA rejected for ${where} (${format}, ${tier} tier): ${why}.`);
}

export function assertRawFrame(raw, size, expected, context) {
  const { width, height } = expected ?? {};
  const bytes = width * height * 4;
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1 || !Number.isSafeInteger(bytes)) {
    throw invalid(context, 'configured dimensions are not positive, safely sized integers');
  }
  if (size?.width !== width || size?.height !== height) {
    throw invalid(context, `received dimensions ${size?.width} x ${size?.height}, expected ${width} x ${height}`);
  }
  if (raw.length !== bytes) throw invalid(context, `received ${raw.length} bytes, expected ${bytes}`);

  // Capture reads the default WebGL framebuffer (alpha:false). Check alpha, not RGB:
  // an opaque black frame is valid. Check each pixel once, without copying or flipping.
  for (let i = 3; i < bytes; i += 4) {
    const alpha = raw[i];
    if (alpha !== 255) {
      const pixel = (i - 3) / 4;
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      throw invalid(context, `alpha ${alpha} at pixel ${pixel} (x=${x}, y=${y}, zero-based from bottom-left), expected 255`);
    }
  }
}
