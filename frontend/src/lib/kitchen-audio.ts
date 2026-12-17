/**
 * Kitchen Display System (KDS) Sound Alert Utility
 * Uses Web Audio API synthesis for zero-dependency, ultra-reliable bell chime.
 */

let sharedAudioContext: AudioContext | null = null;
let audioUnlocked = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  if (!sharedAudioContext) {
    const AudioContextClass =
      window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      sharedAudioContext = new AudioContextClass();
    }
  }

  if (sharedAudioContext && sharedAudioContext.state === "suspended") {
    sharedAudioContext.resume().catch(() => {});
  }

  return sharedAudioContext;
}

export function isAudioUnlocked(): boolean {
  return audioUnlocked;
}

export function unlockAudioContext(): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === "suspended") {
      ctx.resume();
    }

    // Play a brief sub-audible tone to confirm unlock
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    gain.gain.setValueAtTime(0.01, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.05);

    audioUnlocked = true;
    return true;
  } catch (err) {
    console.warn("Could not unlock audio context:", err);
    return false;
  }
}

/**
 * Play authentic restaurant kitchen order bell chime:
 * Note 1: 880 Hz (A5 bell)
 * Note 2: 1318.5 Hz (E6 bright bell chime)
 */
export function playKitchenChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // First Bell Tone (880 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(880, now);
    gain1.gain.setValueAtTime(0.6, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.8);

    // Second Bell Tone (1318.5 Hz) 160ms later
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(1318.5, now + 0.16);
    gain2.gain.setValueAtTime(0.7, now + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.16);
    osc2.stop(now + 1.4);

    audioUnlocked = true;
  } catch (err) {
    console.warn("Failed to play kitchen chime:", err);
  }
}
