/** Lightweight Web Audio synth chimes */

let ctx: AudioContext | null = null
let muted = false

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

export function setMuted(m: boolean) {
  muted = m
}

export function isMuted() {
  return muted
}

function tone(
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType = 'sine',
  gain = 0.08,
) {
  const ac = getCtx()
  if (!ac || muted) return
  if (ac.state === 'suspended') void ac.resume()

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

export function playWordSuccess(points: number) {
  const ac = getCtx()
  if (!ac || muted) return
  const t = ac.currentTime
  const base = 440 + Math.min(points, 2200) / 10
  tone(base, t, 0.12, 'triangle', 0.1)
  tone(base * 1.25, t + 0.06, 0.14, 'sine', 0.07)
}

export function playWordFail() {
  const ac = getCtx()
  if (!ac || muted) return
  const t = ac.currentTime
  tone(180, t, 0.15, 'sawtooth', 0.04)
}

export function playCountdownTick() {
  const ac = getCtx()
  if (!ac || muted) return
  tone(660, ac.currentTime, 0.08, 'square', 0.05)
}

export function playElimination() {
  const ac = getCtx()
  if (!ac || muted) return
  const t = ac.currentTime
  tone(320, t, 0.2, 'sawtooth', 0.06)
  tone(200, t + 0.15, 0.3, 'triangle', 0.05)
}

export function playVictory() {
  const ac = getCtx()
  if (!ac || muted) return
  const t = ac.currentTime
  ;[523, 659, 784, 1046].forEach((f, i) => {
    tone(f, t + i * 0.12, 0.25, 'triangle', 0.08)
  })
}

export function playDangerPulse() {
  const ac = getCtx()
  if (!ac || muted) return
  tone(140, ac.currentTime, 0.1, 'sine', 0.03)
}
