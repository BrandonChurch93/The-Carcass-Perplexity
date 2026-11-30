export const COLD_FRAME_MS = 15 * 60000;
export const WARM_FRAME_MS = 4 * 60000;
export const COLD_HEARTBEAT_MS = 30000;

// The film exposes primary (nonoverlapping) shot bounds, not secondary
// transition layers. Conservatively give every first shot frame and every
// discontinuous seek the cold window, even when the shader may be cached.
export function coldFrameTracker(shots = [], onCold = () => {}) {
  let previous = null;
  return {
    reset() { previous = null; },
    begin(frame) {
      const shot = shots.find(({ first, last }) => frame >= first && frame <= last);
      const id = shot?.id ?? null;
      return { frame, shot: id, cold: previous === null || previous.shot !== id || frame !== previous.frame + 1 || shot?.first === frame };
    },
    finish(current, seconds, ok, fields = {}) {
      if (ok) previous = current;
      if (current.cold) onCold({ frame: current.frame, shot: current.shot, seconds, ok, at: new Date().toISOString(), ...fields });
    },
  };
}

export function coldHeartbeat({ frame, shot, cold }, started, prefix, say, every = COLD_HEARTBEAT_MS) {
  if (!cold) return () => {};
  const pulse = setInterval(() => say(`${prefix} frame=${frame} shot=${shot ?? 'unknown'} secondsWaited=${Math.floor((performance.now() - started) / 1000)}`), every);
  return () => clearInterval(pulse);
}
