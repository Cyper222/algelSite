import { movieSrc } from 'virtual:postcard-media'
import { useCallback, useEffect, useRef, useState, type RefObject, type TouchEvent } from 'react'
import { Play, SkipForward } from 'lucide-react'
import './MovieScene.css'

export type MovieExit = 'completed' | 'skipped' | 'intertitle'
type MovieProps = {
  available: boolean
  preparedVideo?: RefObject<HTMLVideoElement | null>
  startAt?: number
  endAt?: number
  fallbackMs?: number
  paused?: boolean
  muted?: boolean
  onPlaybackChange: (playing: boolean) => void
  onStarted: () => void
  onComplete: () => void
  onContinue: (reason: MovieExit) => void
}

function createClipElement() {
  const element = document.createElement('video')
  element.playsInline = true
  element.setAttribute('webkit-playsinline', '')
  element.disablePictureInPicture = true
  element.preload = 'auto'
  element.setAttribute('aria-label', 'Безумно влюблённый, 1981')
  element.src = movieSrc
  return element
}

function release(element: HTMLVideoElement) {
  element.pause()
  element.removeAttribute('src')
  element.load()
}

/** Safari grants playback permissions per element. Reuse this exact node in the film. */
export function useMoviePrimer(available: boolean) {
  const preparedVideo = useRef<HTMLVideoElement | null>(null)
  const prime = useCallback(() => {
    if (!available || preparedVideo.current) return
    const element = createClipElement()
    preparedVideo.current = element
    // Initiate audible playback in the opening gesture and stop before the event
    // loop can deliver a frame or audio sample. Pause rejection is expected.
    void element.play().catch(() => undefined)
    element.pause()
  }, [available])

  useEffect(() => () => {
    if (preparedVideo.current) release(preparedVideo.current)
    preparedVideo.current = null
  }, [])

  return { prime, preparedVideo }
}

export function MovieScene(props: MovieProps) {
  const { available, preparedVideo, startAt = 0, endAt, fallbackMs = 9000, paused = false, muted = false } = props
  const callbacks = useRef(props)
  callbacks.current = props
  const viewport = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [unusable, setUnusable] = useState(false)
  const [tapRequired, setTapRequired] = useState(false)
  const [ready, setReady] = useState(false)
  const [buffering, setBuffering] = useState(true)
  const [left, setLeft] = useState(false)
  const started = useRef(false)
  const exited = useRef(false)
  const remaining = useRef(fallbackMs)
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null)
  const actualMovie = available && !unusable

  const leave = useCallback((reason: MovieExit) => {
    if (exited.current) return
    exited.current = true
    setLeft(true)
    video.current?.pause()
    callbacks.current.onPlaybackChange(false)
    if (reason === 'completed') callbacks.current.onComplete()
    callbacks.current.onContinue(reason)
  }, [])

  useEffect(() => {
    if (actualMovie || paused || left) return
    const began = performance.now()
    const timer = window.setTimeout(() => leave('intertitle'), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (performance.now() - began))
    }
  }, [actualMovie, left, paused, leave])

  const play = useCallback(() => {
    const element = video.current
    if (!element || callbacks.current.paused || exited.current) return
    setTapRequired(false)
    void element.play().catch((error: DOMException) => {
      if (error.name === 'AbortError' || video.current !== element || exited.current) return
      if (error.name === 'NotAllowedError') setTapRequired(true)
      else setUnusable(true)
    })
  }, [])

  useEffect(() => {
    if (!actualMovie || !viewport.current) return
    const element = preparedVideo?.current || createClipElement()
    element.muted = callbacks.current.muted ?? false
    viewport.current.appendChild(element)
    video.current = element
    let finish = Infinity
    let seekPending = false
    const begin = Math.max(0, startAt)
    const prepare = () => {
      finish = Math.min(endAt ?? element.duration, element.duration)
      if (!Number.isFinite(begin) || !Number.isFinite(finish) || finish <= begin) {
        setUnusable(true)
      } else if (Math.abs(element.currentTime - begin) < .04 && !element.ended) {
        setReady(true)
      } else {
        seekPending = true
        element.currentTime = begin
      }
    }
    const seeked = () => {
      if (!seekPending) return
      seekPending = false
      if (Math.abs(element.currentTime - begin) >= .25) setUnusable(true)
      else setReady(true)
    }
    const playing = () => {
      if (exited.current) return
      setBuffering(false)
      setTapRequired(false)
      callbacks.current.onPlaybackChange(true)
      if (!started.current) {
        started.current = true
        callbacks.current.onStarted()
      }
    }
    const progress = () => {
      if (!started.current || exited.current) return
      if (element.currentTime >= finish) leave('completed')
    }
    const waiting = () => { setBuffering(true); callbacks.current.onPlaybackChange(false) }
    const onPause = () => callbacks.current.onPlaybackChange(false)
    const ended = () => { if (started.current) leave('completed') }
    const error = () => setUnusable(true)
    const events: Record<string, () => void> = {
      loadedmetadata: prepare, seeked, playing, waiting,
      pause: onPause, timeupdate: progress, ended, error,
    }
    for (const [type, handler] of Object.entries(events)) element.addEventListener(type, handler)
    if (element.error) error()
    else if (element.readyState >= HTMLMediaElement.HAVE_METADATA) prepare()

    return () => {
      for (const [type, handler] of Object.entries(events)) element.removeEventListener(type, handler)
      element.pause()
      element.remove()
      video.current = null
      callbacks.current.onPlaybackChange(false)
      if (element !== preparedVideo?.current) release(element)
    }
  }, [actualMovie, preparedVideo, startAt, endAt, leave])

  useEffect(() => {
    if (video.current) video.current.muted = muted
  }, [muted])

  useEffect(() => {
    if (!actualMovie || !ready || left) return
    if (paused) video.current?.pause()
    else play()
  }, [actualMovie, ready, left, paused, play])

  useEffect(() => {
    if (!actualMovie || !buffering || paused || tapRequired || left) return
    const timeout = window.setTimeout(() => setUnusable(true), 9000)
    return () => clearTimeout(timeout)
  }, [actualMovie, buffering, paused, tapRequired, left])

  function startSwipe(event: TouchEvent<HTMLElement>) {
    swipe.current = null
    if (paused || event.touches.length !== 1 || (event.target as Element).closest('button')) return
    const touch = event.touches[0]
    swipe.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY }
  }

  function endSwipe(event: TouchEvent<HTMLElement>) {
    const from = swipe.current
    swipe.current = null
    const touch = event.changedTouches[0]
    if (paused || !from || !touch || touch.identifier !== from.id || event.touches.length) return
    const leftward = from.x - touch.clientX
    const vertical = Math.abs(touch.clientY - from.y)
    if (leftward >= 80 && leftward > vertical * 2) leave('skipped')
  }

  return (
    <section className={`movie-scene${actualMovie ? ' movie-scene--film' : ''}`}
      aria-label="Фрагмент фильма" aria-describedby="movie-swipe-hint"
      onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { swipe.current = null }}>
      <span className="sr-only" id="movie-swipe-hint">Чтобы пропустить сцену, смахните влево.</span>
      {actualMovie ? (
        <div className="movie-projection">
          <div className="movie-viewport" ref={viewport} />
          {tapRequired && !paused && (
            <button className="movie-play" type="button" onClick={play}>
              <Play aria-hidden size={16} fill="currentColor" /> Смотреть фрагмент
            </button>
          )}
        </div>
      ) : (
        <div className="movie-frame movie-frame--title">
          <div className="movie-intertitle">
            <div className="movie-credits"><span>Italia</span><i aria-hidden /><span>1981</span></div>
            <h2 lang="it">Innamorato <em>pazzo</em></h2>
            <p>Безумно влюблённый</p>
          </div>
        </div>
      )}
      <button className="movie-skip" type="button" onClick={() => leave('skipped')} disabled={left}>
        Пропустить сцену <SkipForward aria-hidden size={14} strokeWidth={1.6} />
      </button>
    </section>
  )
}

export default MovieScene
