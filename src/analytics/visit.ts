import { ActiveClock } from './clock'
import { visitEndpoint } from './endpoint'

import { chapters, type SceneId } from '../story'
export type PlaybackEvent = 'music_start' | 'film_start' | 'film_complete' | 'film_skip' | 'view_complete'
type Kind = SceneId | PlaybackEvent | 'open' | 'end'
type VisitEvent = { seq: number; kind: Kind; offset: number }

function randomId() {
  const values = crypto.getRandomValues(new Uint8Array(16))
  values[6] = (values[6] & 15) | 64
  values[8] = (values[8] & 63) | 128
  const hex = Array.from(values, v => v.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}

function createVisit() {
  const id = randomId(), openedAt = Date.now()
  const clock = new ActiveClock(performance.now(), !document.hidden)
  let pending: VisitEvent[] = []
  let sequence = 0, ended = false, inFlight = false, dirty = false
  function event(kind: Kind) {
    if (ended) return
    pending.push({seq:sequence++, kind, offset: Math.floor(performance.now() - clock.start)})
    // The buffer exists only in this page, including during temporary connection loss.
    if (pending.length > 512) pending.splice(2, 1)
  }
  function payload(last = false) {
    // At pagehide favour recent milestones if an extended outage has filled the buffer.
    const events = last && pending.length > 64 ? [pending[0],...pending.slice(-63)] : pending.slice(0,64)
    return { id, openedAt, ...clock.sample(performance.now()), ended, events }
  }
  async function flush() {
    if (inFlight) { dirty = true; return }
    inFlight = true
    try {
      do {
        dirty = false
        const packet = payload()
        const res = await fetch(visitEndpoint, {method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify(packet),credentials:'omit',referrerPolicy:'no-referrer'})
        if (!res.ok) break
        const through = packet.events.at(-1)?.seq
        if (through !== undefined) pending = pending.filter(e => e.seq > through)
      } while ((dirty || pending.length) && !ended)
    } catch { /* Offline statistics never interrupt playback. */ }
    finally { inFlight = false }
  }
  function beacon() {
    const blob = new Blob([JSON.stringify(payload(true))], {type:'application/json'})
    try {
      if (navigator.sendBeacon?.(visitEndpoint,blob)) return
    } catch { /* Fall back to the keepalive transport. */ }
    void fetch(visitEndpoint, {method:'POST',body:blob,keepalive:true,referrerPolicy:'no-referrer',
      credentials:'omit'}).catch(() => undefined)
  }
  return {
    clock,event,flush,beacon,
    finish() { if (!ended) { event('end'); ended = true; beacon() } }
  }
}

let current: ReturnType<typeof createVisit> | undefined
let scene: SceneId = chapters[0].id
let teardown: (() => void) | undefined

export function startVisit() {
  if (teardown) return
  const open = () => {
    current = createVisit()
    current.event('open')
    current.event(scene)
    void current.flush()
  }
  open()
  const input = () => current?.clock.input(performance.now())
  const visibility = () => {
    current?.clock.visibility(performance.now(),!document.hidden)
    if (document.hidden) current?.beacon()
    else void current?.flush()
  }
  const hide = () => { current?.finish(); current = undefined }
  const show = (event: PageTransitionEvent) => { if (event.persisted && !current) open() }
  const timer = window.setInterval(() => { if (!document.hidden) void current?.flush() },15_000)
  const inputs = ['pointerdown','pointermove','touchstart','keydown','scroll','wheel'] as const
  inputs.forEach(name => window.addEventListener(name,input,{capture:true,passive:true}))
  document.addEventListener('visibilitychange',visibility)
  window.addEventListener('pagehide',hide)
  window.addEventListener('pageshow',show)
  teardown = () => {
    hide()
    clearInterval(timer)
    inputs.forEach(name => window.removeEventListener(name,input,true))
    document.removeEventListener('visibilitychange',visibility)
    window.removeEventListener('pagehide',hide)
    window.removeEventListener('pageshow',show)
    scene = chapters[0].id
    teardown = undefined
  }
}
export function stopVisit() { teardown?.() }
export function trackScene(next: SceneId) {
  if (next === scene) return
  scene = next
  current?.event(next)
  void current?.flush()
}
export function trackEvent(kind: PlaybackEvent) {
  current?.event(kind)
  void current?.flush()
}
