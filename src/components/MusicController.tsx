import { useCallback, useEffect, useRef, useState } from 'react'
import { pianoSrc } from 'virtual:postcard-media'

type SoundOptions = {
  available: boolean
  onStarted: () => void
}

const MAX_GAIN = 0.60
// Keep the piano 40 dB below its normal level for dialogue.
const FILM_GAIN = MAX_GAIN * 0.01

/** A gesture opens one media element and, on iOS, a gain node for smooth volume ramps. */
class PianoPlayer {
  private readonly audio = new Audio(pianoSrc)
  private context?: AudioContext
  private gain?: GainNode
  private nativeVolumeLocked = false
  private muted = false
  private ducked = false
  private suspended = false
  private started = false
  private reported = false
  private disposed = false
  private pauseTimer = 0
  private fadeFrame = 0

  constructor(private reportStart: () => void, private reportFailure: () => void) {
    this.audio.loop = true
    this.audio.preload = 'auto'
    this.audio.addEventListener('playing', this.onPlaying)
    this.audio.addEventListener('error', this.onError)
    const AudioEngine = window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AudioEngine) {
      try {
        this.context = new AudioEngine()
        this.gain = this.context.createGain()
        this.gain.gain.value = 0
        this.context.createMediaElementSource(this.audio).connect(this.gain)
        this.gain.connect(this.context.destination)
      } catch {
        if (this.context) void this.context.close().catch(() => undefined)
        this.context = undefined
        this.gain = undefined
      }
    }
    if (!this.gain) {
      // Some iPhone browsers let only the hardware controls change element volume.
      try { this.audio.volume = 0 } catch { /* The readback below detects a locked volume. */ }
      this.nativeVolumeLocked = this.audio.volume !== 0
    }
  }

  private onPlaying = () => {
    if (!this.reported && !this.muted && !this.suspended) {
      this.reported = true
      this.reportStart()
    }
  }

  private onError = () => {
    if (!this.disposed) this.reportFailure()
  }

  private fade(target: number, seconds: number) {
    window.cancelAnimationFrame(this.fadeFrame)
    if (this.gain && this.context) {
      const now = this.context.currentTime
      const value = this.gain.gain
      // cancelAndHoldAtTime keeps the instantaneous gain during rapid toggles.
      if (typeof value.cancelAndHoldAtTime === 'function') value.cancelAndHoldAtTime(now)
      else {
        const current = value.value
        value.cancelScheduledValues(now)
        value.setValueAtTime(current, now)
      }
      value.linearRampToValueAtTime(target, now + seconds)
      return
    }
    if (this.nativeVolumeLocked) {
      // Muting this element keeps the composition in time with the rest of the film.
      this.audio.muted = target < MAX_GAIN
      return
    }
    const from = this.audio.volume
    const began = performance.now()
    const frame = () => {
      const progress = Math.min(1, (performance.now() - began) / (seconds * 1000))
      this.audio.volume = from + (target - from) * progress
      if (progress < 1) this.fadeFrame = window.requestAnimationFrame(frame)
    }
    this.fadeFrame = window.requestAnimationFrame(frame)
  }

  private update() {
    window.clearTimeout(this.pauseTimer)
    if (!this.started) return
    if (this.muted || this.suspended) {
      this.fade(0, 0.35)
      this.pauseTimer = window.setTimeout(() => this.audio.pause(), 360)
      return
    }
    // Both calls must originate in the click stack on the first interaction.
    if (this.context?.state !== 'running') void this.context?.resume().catch(() => undefined)
    if (this.audio.paused) {
      void this.audio.play().catch((error: DOMException) => {
        if (error.name !== 'AbortError' && !this.disposed && !this.muted && !this.suspended) this.onError()
      })
    } else this.onPlaying()
    this.applyMix()
  }

  private applyMix() {
    this.fade(this.ducked ? FILM_GAIN : MAX_GAIN, this.ducked ? 0.18 : 1.15)
  }

  start() {
    this.started = true
    this.update()
  }

  mute(value: boolean) {
    this.muted = value
    this.update()
  }

  duck(value: boolean) {
    if (value === this.ducked) return
    this.ducked = value
    if (this.started && !this.muted && !this.suspended) this.applyMix()
  }

  pause(value: boolean) {
    if (value === this.suspended) return
    this.suspended = value
    this.update()
  }

  restart() {
    this.audio.currentTime = 0
    this.reported = false
    this.start()
  }

  dispose() {
    this.disposed = true
    window.clearTimeout(this.pauseTimer)
    window.cancelAnimationFrame(this.fadeFrame)
    this.audio.removeEventListener('playing', this.onPlaying)
    this.audio.removeEventListener('error', this.onError)
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    if (this.context) void this.context.close().catch(() => undefined)
  }
}

export function useMusicController({ available, onStarted }: SoundOptions) {
  const player = useRef<PianoPlayer | null>(null)
  const onStart = useRef(onStarted)
  onStart.current = onStarted
  const muted = useRef(false)
  const paused = useRef(false)
  const ducked = useRef(false)
  const [enabled, setEnabled] = useState(false)
  const [failed, setFailed] = useState(false)

  const getPlayer = useCallback(() => {
    if (!available || failed) return null
    if (!player.current) {
      player.current = new PianoPlayer(
        () => onStart.current(),
        () => setFailed(true),
      )
      player.current.pause(paused.current)
      player.current.duck(ducked.current)
      player.current.mute(muted.current)
    }
    return player.current
  }, [available, failed])

  const start = useCallback(() => {
    const piano = getPlayer()
    setEnabled(!muted.current)
    piano?.start()
  }, [getPlayer])

  const toggle = useCallback(() => {
    const piano = getPlayer()
    muted.current = enabled
    piano?.mute(muted.current)
    setEnabled(!muted.current)
    if (!muted.current) piano?.start()
  }, [enabled, getPlayer])

  const setDucked = useCallback((value: boolean) => {
    ducked.current = value
    player.current?.duck(value)
  }, [])

  const setPaused = useCallback((value: boolean) => {
    paused.current = value
    player.current?.pause(value)
  }, [])

  const restart = useCallback(() => {
    const piano = getPlayer()
    setEnabled(!muted.current)
    piano?.restart()
  }, [getPlayer])

  useEffect(() => () => {
    player.current?.dispose()
    player.current = null
  }, [])

  return { start, toggle, setDucked, setPaused, restart, enabled, available: available && !failed }
}
