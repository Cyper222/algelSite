/** Monotonic milliseconds; reading and playback count for one minute after the last input. */
export class ActiveClock {
  readonly start: number
  private lastTick: number
  private lastInput: number
  private visible: boolean
  private accrued = 0

  constructor(now: number, visible: boolean) {
    this.start = this.lastTick = this.lastInput = now
    this.visible = visible
  }
  sample(now: number) {
    if (this.visible) {
      this.accrued += Math.max(0, Math.min(now, this.lastInput + 60_000) - this.lastTick)
    }
    this.lastTick = now
    return { activeMs: Math.floor(this.accrued), elapsedMs: Math.floor(now - this.start) }
  }
  input(now: number) {
    this.sample(now)
    if (this.visible) this.lastInput = now
  }
  visibility(now: number, visible: boolean) {
    this.sample(now)
    this.visible = visible
    if (visible) this.lastInput = now
  }
}
