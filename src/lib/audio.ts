/** Lightweight Web Audio synth chimes */

let ctx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    try {
      ctx = new AudioContext()
    } catch {
      return null
    }
  }
  return ctx
}

/** Play one note, `delay` seconds from now. */
function tone(
  freq: number,
  delay: number,
  dur: number,
  type: OscillatorType,
  gain: number,
) {
  const ac = getCtx()
  if (!ac) return
  if (ac.state === 'suspended') void ac.resume()

  const start = ac.currentTime + delay
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0, start)
  g.gain.linearRampToValueAtTime(gain, start + 0.02)
  g.gain.exponentialRampToValueAtTime(0.001, start + dur)
  osc.connect(g)
  g.connect(ac.destination)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

/** Pitched higher the more the word scored. */
export function playWordSuccess(points: number) {
  const base = 440 + Math.min(points, 2200) / 10
  tone(base, 0, 0.12, 'triangle', 0.1)
  tone(base * 1.25, 0.06, 0.14, 'sine', 0.07)
}

export function playWordFail() {
  tone(180, 0, 0.15, 'sawtooth', 0.04)
}

export function playCountdownTick() {
  tone(660, 0, 0.08, 'square', 0.05)
}

export function playElimination() {
  tone(320, 0, 0.2, 'sawtooth', 0.06)
  tone(200, 0.15, 0.3, 'triangle', 0.05)
}

export function playVictory() {
  ;[523, 659, 784, 1046].forEach((freq, i) => {
    tone(freq, i * 0.12, 0.25, 'triangle', 0.08)
  })
}

export function playDangerPulse() {
  tone(140, 0, 0.1, 'sine', 0.03)
}
