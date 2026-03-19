// Synthesized notification sounds via Web Audio API — no audio files needed
// 10 distinct sound options with configurable volume

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext {
  if (!audioCtx) audioCtx = new AudioContext()
  return audioCtx
}

export type SoundId =
  | 'arpeggio'
  | 'chime'
  | 'ping'
  | 'cascade'
  | 'sparkle'
  | 'soft-bell'
  | 'digital'
  | 'zen'
  | 'chirp'
  | 'pulse'
  | 'handpan-ding'
  | 'handpan-melody'
  | 'handpan-duo'

export interface SoundOption {
  id: SoundId
  label: string
  description: string
}

export const SOUND_OPTIONS: SoundOption[] = [
  { id: 'arpeggio', label: 'Arpeggio', description: 'Rising three-note triad' },
  { id: 'chime', label: 'Chime', description: 'Resonant bell tone' },
  { id: 'ping', label: 'Ping', description: 'Short bright ping' },
  { id: 'cascade', label: 'Cascade', description: 'Descending waterfall' },
  { id: 'sparkle', label: 'Sparkle', description: 'High shimmering notes' },
  { id: 'soft-bell', label: 'Soft Bell', description: 'Warm low bell' },
  { id: 'digital', label: 'Digital', description: 'Electronic beep' },
  { id: 'zen', label: 'Zen', description: 'Calm sustained tone' },
  { id: 'chirp', label: 'Chirp', description: 'Quick ascending tweet' },
  { id: 'pulse', label: 'Pulse', description: 'Rhythmic double-tap' },
  { id: 'handpan-ding', label: 'Handpan Ding', description: 'Warm resonant centre note' },
  { id: 'handpan-melody', label: 'Handpan Melody', description: 'D minor pentatonic phrase' },
  { id: 'handpan-duo', label: 'Handpan Duo', description: 'Two-note harmonic interval' },
]

/** Play a notification sound. Volume 0-100, soundId selects which sound. */
export function playNotificationSound(volume = 50, soundId: SoundId = 'arpeggio'): void {
  if (volume === 0) return
  try {
    const ctx = getAudioContext()
    if (ctx.state === 'suspended') ctx.resume()
    const masterGain = volume / 100

    const player = SOUND_PLAYERS[soundId] ?? SOUND_PLAYERS.arpeggio
    player(ctx, masterGain)
  } catch {
    // Audio not available — silent fail
  }
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  duration: number,
  volume = 0.12,
  type: OscillatorType = 'sine'
): void {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = type
  osc.frequency.setValueAtTime(freq, startTime)

  gain.gain.setValueAtTime(0, startTime)
  gain.gain.linearRampToValueAtTime(volume, startTime + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration)

  osc.connect(gain)
  gain.connect(dest)

  osc.start(startTime)
  osc.stop(startTime + duration + 0.01)
}

function makeMaster(ctx: AudioContext, gain: number): GainNode {
  const master = ctx.createGain()
  master.gain.setValueAtTime(gain * 0.8, ctx.currentTime)
  master.connect(ctx.destination)
  return master
}

// --- Handpan synthesis helper ---
// Handpans produce warm metallic tones with rich harmonics, long sustain, and slight detuning

function playHandpanNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  volume = 0.12
): void {
  // Fundamental
  const osc1 = ctx.createOscillator()
  const g1 = ctx.createGain()
  osc1.type = 'sine'
  osc1.frequency.setValueAtTime(freq, startTime)
  g1.gain.setValueAtTime(0, startTime)
  g1.gain.linearRampToValueAtTime(volume, startTime + 0.005)
  g1.gain.exponentialRampToValueAtTime(volume * 0.4, startTime + 0.3)
  g1.gain.exponentialRampToValueAtTime(0.001, startTime + 1.5)
  osc1.connect(g1)
  g1.connect(dest)
  osc1.start(startTime)
  osc1.stop(startTime + 1.6)

  // 2nd harmonic (octave, slightly detuned for metallic quality)
  const osc2 = ctx.createOscillator()
  const g2 = ctx.createGain()
  osc2.type = 'sine'
  osc2.frequency.setValueAtTime(freq * 2.003, startTime)
  g2.gain.setValueAtTime(0, startTime)
  g2.gain.linearRampToValueAtTime(volume * 0.5, startTime + 0.005)
  g2.gain.exponentialRampToValueAtTime(volume * 0.15, startTime + 0.2)
  g2.gain.exponentialRampToValueAtTime(0.001, startTime + 1.0)
  osc2.connect(g2)
  g2.connect(dest)
  osc2.start(startTime)
  osc2.stop(startTime + 1.1)

  // 3rd harmonic (fifth above octave, detuned)
  const osc3 = ctx.createOscillator()
  const g3 = ctx.createGain()
  osc3.type = 'sine'
  osc3.frequency.setValueAtTime(freq * 3.01, startTime)
  g3.gain.setValueAtTime(0, startTime)
  g3.gain.linearRampToValueAtTime(volume * 0.2, startTime + 0.005)
  g3.gain.exponentialRampToValueAtTime(0.001, startTime + 0.6)
  osc3.connect(g3)
  g3.connect(dest)
  osc3.start(startTime)
  osc3.stop(startTime + 0.7)

  // Sub-octave body resonance
  const osc4 = ctx.createOscillator()
  const g4 = ctx.createGain()
  osc4.type = 'sine'
  osc4.frequency.setValueAtTime(freq * 0.5, startTime)
  g4.gain.setValueAtTime(0, startTime)
  g4.gain.linearRampToValueAtTime(volume * 0.3, startTime + 0.01)
  g4.gain.exponentialRampToValueAtTime(0.001, startTime + 0.8)
  osc4.connect(g4)
  g4.connect(dest)
  osc4.start(startTime)
  osc4.stop(startTime + 0.9)
}

// --- Sound Implementations ---

const SOUND_PLAYERS: Record<SoundId, (ctx: AudioContext, gain: number) => void> = {
  // 1. Rising C-E-G triad with sparkle overtone
  arpeggio(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 523.25, now, 0.12, 0.12)
    playTone(ctx, master, 659.25, now + 0.08, 0.12, 0.12)
    playTone(ctx, master, 783.99, now + 0.16, 0.18, 0.12)
    playTone(ctx, master, 1567.98, now + 0.16, 0.15, 0.06)
  },

  // 2. Single resonant bell with harmonics
  chime(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 880, now, 0.6, 0.15)
    playTone(ctx, master, 1760, now, 0.4, 0.06)
    playTone(ctx, master, 2640, now, 0.3, 0.03)
    playTone(ctx, master, 440, now, 0.8, 0.08)
  },

  // 3. Short bright high-frequency ping
  ping(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 1200, now, 0.08, 0.18)
    playTone(ctx, master, 1800, now + 0.02, 0.12, 0.08)
  },

  // 4. Descending G-E-C waterfall
  cascade(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 783.99, now, 0.14, 0.12)
    playTone(ctx, master, 659.25, now + 0.1, 0.14, 0.12)
    playTone(ctx, master, 523.25, now + 0.2, 0.2, 0.12)
    playTone(ctx, master, 261.63, now + 0.3, 0.3, 0.06)
  },

  // 5. High shimmering staccato notes
  sparkle(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    const notes = [2093, 2637, 3136, 2637, 3520]
    notes.forEach((freq, i) => {
      playTone(ctx, master, freq, now + i * 0.05, 0.06, 0.1)
    })
  },

  // 6. Warm low bell
  'soft-bell'(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 330, now, 0.8, 0.15)
    playTone(ctx, master, 660, now, 0.5, 0.06)
    playTone(ctx, master, 165, now, 1.0, 0.08)
  },

  // 7. Electronic two-tone beep
  digital(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 800, now, 0.06, 0.15, 'square')
    playTone(ctx, master, 1000, now + 0.08, 0.06, 0.15, 'square')
    playTone(ctx, master, 1200, now + 0.16, 0.08, 0.10, 'square')
  },

  // 8. Calm sustained pad tone
  zen(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 396, now, 0.8, 0.1, 'sine')
    playTone(ctx, master, 528, now + 0.1, 0.7, 0.08, 'sine')
    playTone(ctx, master, 639, now + 0.2, 0.6, 0.05, 'sine')
  },

  // 9. Quick ascending tweet
  chirp(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1000, now)
    osc.frequency.exponentialRampToValueAtTime(3000, now + 0.1)
    g.gain.setValueAtTime(0, now)
    g.gain.linearRampToValueAtTime(0.15, now + 0.01)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
    osc.connect(g)
    g.connect(master)
    osc.start(now)
    osc.stop(now + 0.16)
  },

  // 10. Rhythmic double-tap
  pulse(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playTone(ctx, master, 600, now, 0.05, 0.18)
    playTone(ctx, master, 600, now + 0.1, 0.05, 0.18)
  },

  // 11. Handpan centre "ding" — D4 (293.66Hz), warm and resonant
  'handpan-ding'(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playHandpanNote(ctx, master, 293.66, now, 0.18)
  },

  // 12. Handpan melody — D minor pentatonic phrase (D4, F4, A4, D5)
  'handpan-melody'(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playHandpanNote(ctx, master, 293.66, now, 0.14)         // D4
    playHandpanNote(ctx, master, 349.23, now + 0.18, 0.12)  // F4
    playHandpanNote(ctx, master, 440.00, now + 0.36, 0.13)  // A4
    playHandpanNote(ctx, master, 587.33, now + 0.54, 0.10)  // D5
  },

  // 13. Handpan duo — A3 + D4 harmonic fifth, struck together
  'handpan-duo'(ctx, gain) {
    const master = makeMaster(ctx, gain)
    const now = ctx.currentTime
    playHandpanNote(ctx, master, 220.00, now, 0.14)          // A3
    playHandpanNote(ctx, master, 293.66, now + 0.04, 0.14)   // D4
  },
}
