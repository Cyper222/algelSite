import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Activity, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Download, Eye, Flower2, KeyRound, LogOut, Trash2 } from 'lucide-react'
import './admin.css'

type EventRow = { sequence:number; kind:string; occurred_at:number }
type Visit = { id:string; opened_at:number; updated_at:number; ended_at:number | null; active_ms:number; events:EventRow[] }
type Report = { stats:{count:number; active_ms:number; first:number | null; latest:number | null; reached_final:number}; visits:Visit[]; page:number; pageSize:number }

const labels: Record<string,string> = {
  open:'Открытие открытки', intro:'Вступление', name:'Появление имени', quote:'Кинематографическая фраза',
  movie:'Экран фильма', message:'Появление послания', bouquet:'Появление букета', music_start:'Начало музыки',
  film_start:'Начало фильма', film_complete:'Завершение фильма', film_skip:'Пропуск фильма',
  view_complete:'Просмотр завершён', end:'Завершение посещения'
}
const sceneLabels: Record<string,string> = {intro:'Вступление',name:'Имя',quote:'Фраза',movie:'Фильм',message:'Послание',bouquet:'Букет'}
const shortDate = new Intl.DateTimeFormat('ru-RU',{day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'})
const fullDate = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
const time = new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
function duration(ms:number) {
  const seconds = Math.floor(ms/1000)
  return [seconds >= 3600 && Math.floor(seconds/3600) + ' ч', seconds >= 60 && Math.floor(seconds%3600/60) + ' мин', (seconds%60) + ' с'].filter(Boolean).join(' ')
}
function facts(visit:Visit) {
  const kinds = new Set(visit.events.map(event => event.kind))
  return {
    scene:[...visit.events].reverse().map(e => sceneLabels[e.kind]).find(Boolean) ?? '—',
    music:kinds.has('music_start') ? 'Запускалась' : 'Без запуска',
    film:kinds.has('film_complete') ? 'Досмотрен' : kinds.has('film_skip') ? 'Пропущен' : kinds.has('film_start') ? 'Начат' : 'Без запуска',
    final:kinds.has('bouquet') ? 'Открыт' : 'Не достигнут'
  }
}
function VisitItem({visit,number}:{visit:Visit;number:number}) {
  const view = facts(visit)
  const ended = visit.ended_at
  const stale = Date.now() - visit.updated_at > 45_000
  return <details className="adm-visit">
    <summary>
      <span className="adm-visit-num">{String(number).padStart(2,'0')}</span>
      <span className="adm-visit-title"><strong>{shortDate.format(visit.opened_at)}</strong><small>{view.scene}</small></span>
      <span className="adm-visit-time">≈ {duration(visit.active_ms)}</span><ChevronDown size={16}/>
    </summary>
    <div className="adm-visit-body">
      <dl className="adm-facts">
        <div><dt>Открытие</dt><dd>{fullDate.format(visit.opened_at)}</dd></div>
        <div><dt>{ended ? 'Завершение' : 'Последний сигнал'}</dt><dd>{fullDate.format(ended ?? visit.updated_at)}{!ended && stale ? ' · связь завершилась' : ''}</dd></div>
        <div><dt>Музыка</dt><dd>{view.music}</dd></div><div><dt>Фильм</dt><dd>{view.film}</dd></div>
        <div><dt>Финальный букет</dt><dd>{view.final}</dd></div><div><dt>Последняя сцена</dt><dd>{view.scene}</dd></div>
      </dl>
      <h3>Хронология</h3>
      <ol className="adm-timeline">{visit.events.map(e => <li key={e.sequence}><time>{time.format(e.occurred_at)}</time><span>{labels[e.kind] ?? e.kind}</span></li>)}</ol>
    </div>
  </details>
}
export default function AdminPanel() {
  const [session,setSession] = useState<'loading'|'guest'|'owner'|'offline'>('loading')
  const [key,setKey] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [page,setPage] = useState(0)
  const [report,setReport] = useState<Report>()
  const [refresh,setRefresh] = useState(0)
  const deletion = useRef<HTMLDialogElement>(null)
  const checkSession = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/session',{cache:'no-store'})
      if (!response.ok) throw new Error()
      setSession((await response.json()).authenticated ? 'owner' : 'guest')
    } catch { setSession('offline') }
  },[])
  useEffect(() => {document.title = 'Журнал просмотров · Angelina'; void checkSession()},[checkSession])
  useEffect(() => {
    if (session !== 'owner') return
    const controller = new AbortController()
    let last = 0
    async function read() {
      const turn = ++last
      try {
        const response = await fetch('/api/admin/stats?page=' + page,{cache:'no-store',signal:controller.signal})
        if (controller.signal.aborted || turn !== last) return
        if (response.status === 401) {setReport(undefined);setSession('guest');return}
        if (!response.ok) throw new Error()
        const data:Report = await response.json()
        if (!controller.signal.aborted && turn === last) {
          if (!data.visits.length && page > 0) setPage(0)
          setReport(data);setError('')
        }
      } catch {
        if (!controller.signal.aborted && turn === last) setError('Не удалось обновить журнал. Повторим при следующем обновлении.')
      }
    }
    void read()
    const visible = () => {if (!document.hidden) void read()}
    const timer = window.setInterval(visible,15_000)
    document.addEventListener('visibilitychange',visible)
    return () => {controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
  },[session,page,refresh])
  async function login(event:FormEvent) {
    event.preventDefault()
    setBusy(true);setError('')
    try {
      const response = await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:key.trim()})})
      if (!response.ok) {setError(response.status === 401 ? 'Ключ не подошёл. Проверьте ввод.' : 'Сервер временно недоступен.');return}
      setKey('');setSession('owner')
    } catch {setError('Не удалось связаться с сервером.')}
    finally {setBusy(false)}
  }
  async function change(path:string,method:string) {
    setBusy(true)
    try {
      const response = await fetch('/api/admin/' + path,{method})
      if (!response.ok) throw new Error()
      if (path === 'logout') {setReport(undefined);setSession('guest');setPage(0)}
      else {deletion.current?.close();setPage(0);setRefresh(r => r+1)}
      setError('')
    } catch {deletion.current?.close();setError('Не удалось выполнить действие. Повторите ещё раз.')}
    finally { setBusy(false) }
  }
  const stats = report?.stats
  return <main className="adm-shell">
    <div className="adm-wrap">
      <header className="adm-head"><a href="/" className="adm-brand">Angelina<span>.</span></a><span>Панель владельца</span></header>
      {session !== 'owner' ? <section className="adm-login">
        <div className="adm-key"><KeyRound size={23}/></div><h1>Вход в журнал</h1>
        {session === 'loading' ? <p role="status">Проверяем доступ…</p> : session === 'offline' ? <>
          <p>Сервис статистики временно недоступен.</p><button className="adm-primary" onClick={checkSession}>Повторить</button>
        </> : <form onSubmit={login}><label htmlFor="owner-key">Ключ владельца</label><input id="owner-key" autoComplete="current-password" type="password" value={key} onChange={e => setKey(e.target.value)} required/>
          <button type="submit" className="adm-primary" disabled={busy}>{busy ? 'Входим…' : 'Открыть журнал'}</button>
        </form>}{error && <p className="adm-error" role="alert">{error}</p>}
      </section> : <>
        <div className="adm-heading"><div><h1>Журнал просмотров</h1>
          {stats && <p>{stats.count ? 'Открытка открыта' : 'Открытка ещё не открыта'}{stats.first ? ' · Впервые ' + fullDate.format(stats.first) : ''}</p>}</div>
          <button className="adm-action" onClick={() => change('logout','POST')} disabled={busy}><LogOut size={15}/>Выйти</button></div>
        {error && <p className="adm-error" role="alert">{error}</p>}
        {stats && report ? <>
          <div className="adm-cards">
            <article><Eye/><h2>Всего открытий</h2><strong>{stats.count}</strong></article>
            <article><Clock3/><h2>Активное время</h2><strong>≈ {duration(stats.active_ms)}</strong></article>
            <article><CalendarDays/><h2>Последнее посещение</h2><strong>{stats.latest ? shortDate.format(stats.latest) : '—'}</strong></article>
            <article><Flower2/><h2>Финальный букет</h2><strong>{stats.reached_final ? 'Достигнут' : 'Не достигнут'}</strong></article>
          </div>
          <section className="adm-list"><div className="adm-list-head"><h2>Посещения</h2><a href="/api/admin/export" download className="adm-action"><Download size={15}/>Выгрузить JSON</a></div>
            {report.visits.map((v,i) => <VisitItem key={v.id} visit={v} number={stats.count-(report.page*report.pageSize+i)}/>)}
            {!stats.count && <div className="adm-empty"><Activity size={20}/><p>Первое открытие появится здесь.</p></div>}
            {stats.count > report.pageSize && <nav aria-label="Страницы журнала" className="adm-pages"><button aria-label="Предыдущая страница" disabled={page === 0} onClick={() => setPage(p => p-1)}><ChevronLeft size={17}/></button><span>{page+1} / {Math.ceil(stats.count/report.pageSize)}</span><button aria-label="Следующая страница" disabled={(page+1)*report.pageSize >= stats.count} onClick={() => setPage(p => p+1)}><ChevronRight size={17}/></button></nav>}
          </section>
          <footer className="adm-foot"><span><Check size={14}/>Обновление каждые 15 секунд</span><button className="adm-action" disabled={!stats.count || busy} onClick={() => deletion.current?.showModal()}><Trash2 size={14}/>Удалить историю</button></footer>
          <dialog className="adm-dialog" ref={deletion}><h2>Удалить историю посещений?</h2><p>Все посещения и события будут удалены из базы. Это действие необратимо.</p><div>
            <button autoFocus className="adm-action" onClick={() => deletion.current?.close()}>Отмена</button><button className="adm-danger" disabled={busy} onClick={() => change('history','DELETE')}>Удалить историю</button></div></dialog>
        </> : <p role="status">Загружаем посещения…</p>}
      </>}
    </div>
  </main>
}
