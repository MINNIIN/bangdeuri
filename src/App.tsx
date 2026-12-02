import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { CreateScreen } from './components/CreateScreen'
import { Gallery } from './components/Gallery'
import { Home } from './components/Home'
import { InboxScreen } from './components/InboxScreen'
import { StatsScreen } from './components/StatsScreen'
import { ProfileScreen } from './components/ProfileScreen'
import { AlarmWatcher } from './components/AlarmWatcher'
import { armChime } from './lib/chime'
import { TimerDock } from './components/TimerDock'
import { backend } from './lib/backend'
import { detectEntry, stripTags } from './lib/entry'
import { LOGIN_REQUIRED } from './lib/flags'
import { RETURN_KEY, roomIdFrom, roomUrl } from './lib/links'
import type { AuthUser, Profile } from './lib/types'

// 방 화면(3D 동네)은 three.js가 커서 들어갈 때 불러온다
const RoomScreen = lazy(() => import('./components/RoomScreen').then((m) => ({ default: m.RoomScreen })))

export type Route =
  | { kind: 'home' }
  | { kind: 'create' }
  | { kind: 'login' }
  | { kind: 'me' }
  | { kind: 'inbox' }
  | { kind: 'stats' }
  | { kind: 'room'; slug: string }

export interface AppContext {
  go: (route: Route) => void
  /** 주소만 바꾼다 (방 링크를 새로 만들었을 때) */
  replace: (route: Route) => void
  toast: (text: string) => void
  user: AuthUser | null
  profile: Profile | null
  setProfile: (p: Profile) => void
  /**
   * '내 방 만들기': 로그인했으면 방 만들기로, 로그인을 꺼 뒀으면(VITE_LOGIN=off) 익명 계정으로 바로,
   * 아니면 로그인 화면으로
   */
  start: () => void
}

const QUERY_ROUTES = ['new', 'login', 'me', 'inbox', 'stats'] as const

const routeFromUrl = (): Route => {
  const slug = roomIdFrom(window.location.href)
  if (slug) return { kind: 'room', slug }
  const q = new URL(window.location.href).searchParams
  if (q.has('new')) return { kind: 'create' }
  if (q.has('login')) return { kind: 'login' }
  if (q.has('me')) return { kind: 'me' }
  if (q.has('inbox')) return { kind: 'inbox' }
  if (q.has('stats')) return { kind: 'stats' }
  return { kind: 'home' }
}

function urlFor(route: Route) {
  if (route.kind === 'room') return roomUrl(window.location.href, route.slug)
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  const q = route.kind === 'create' ? 'new' : route.kind === 'home' ? null : route.kind
  if (q && (QUERY_ROUTES as readonly string[]).includes(q)) url.search = `?${q}`
  return url.toString()
}

const ENTRY_KEY = 'bangdeuri:entry'

/**
 * 이 탭에서 처음 열었을 때 한 번만 유입 경로를 센다 (새로고침·화면 이동은 안 센다).
 * 개발 서버는 운영 DB에 붙어 있어도 세지 않는다. 링크 꼬리표(?from=)는 세고 나서 주소에서 지운다
 */
function countEntry() {
  const href = window.location.href
  const clean = stripTags(href)
  if (clean) window.history.replaceState(null, '', clean)
  if (import.meta.env.DEV) return
  try {
    if (sessionStorage.getItem(ENTRY_KEY)) return
    sessionStorage.setItem(ENTRY_KEY, '1')
  } catch {
    // 저장소를 못 쓰면 그냥 센다
  }
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  const entry = detectEntry({
    href,
    referrer: document.referrer,
    ua: navigator.userAgent,
    standalone,
    landing: roomIdFrom(href) ? 'room' : 'home',
  })
  void backend.logEntry(entry)
}

const showGallery = import.meta.env.DEV && new URL(window.location.href).searchParams.has('gallery')

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromUrl)
  const [toastText, setToastText] = useState<string | null>(null)
  const toastTimer = useRef<number>(undefined)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authReady, setAuthReady] = useState(false)

  // 알람·타이머 소리를 첫 터치 때 미리 깨워 둔다 (아이폰)
  useEffect(armChime, [])

  useEffect(countEntry, [])

  useEffect(() => {
    const onPop = () => setRoute(routeFromUrl())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // 로그인 상태와 내 프로필
  useEffect(() => {
    let alive = true
    const load = async (u: AuthUser | null) => {
      const p = u ? await backend.getProfile().catch(() => null) : null
      if (!alive) return
      setUser(u)
      setProfile(p)
      setAuthReady(true)
    }
    backend.getUser().then(load)
    const off = backend.onAuthChange((u) => {
      // 토큰만 새로 받은 경우(같은 사람)는 다시 부르지 않는다
      setUser((prev) => {
        if (prev?.id !== u?.id) void load(u)
        return u
      })
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  const go = useCallback((next: Route) => {
    window.history.pushState(null, '', urlFor(next))
    setRoute(next)
    window.scrollTo(0, 0)
  }, [])

  const replace = useCallback((next: Route) => {
    window.history.replaceState(null, '', urlFor(next))
    setRoute(next)
  }, [])

  const toast = useCallback((text: string) => {
    setToastText(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastText(null), 2400)
  }, [])

  // 로그인 화면에서 로그인하면 (소셜 로그인에서 돌아와도) 첫 화면으로
  useEffect(() => {
    // 바로 시작한 익명 계정은 기존 회원으로 로그인하러 온 것이라 로그인 화면을 그대로 둔다
    if (!authReady || !user || user.anon || route.kind !== 'login') return
    // 남의 방에서 로그인하러 왔으면 그 방으로 돌아간다
    let back: string | null = null
    try {
      back = sessionStorage.getItem(RETURN_KEY)
      sessionStorage.removeItem(RETURN_KEY)
    } catch {
      // 저장소를 못 쓰면 첫 화면으로
    }
    replace(back ? { kind: 'room', slug: back } : { kind: 'home' })
  }, [authReady, user, route.kind, replace])

  // 두 번 눌러도 익명 계정은 하나만 만든다
  const starting = useRef(false)
  const start = useCallback(() => {
    if (user) return go({ kind: 'create' })
    if (LOGIN_REQUIRED) return go({ kind: 'login' })
    if (starting.current) return
    starting.current = true
    backend
      .signInAnonymously()
      .then((u) => {
        // onAuthChange를 기다리지 않고 바로 넘긴다 (새 계정이라 프로필은 아직 없다)
        setUser(u)
        setProfile(null)
        go({ kind: 'create' })
      })
      .catch(() => {
        toast('지금은 바로 시작이 안 돼요. 로그인해서 시작해 주세요')
        go({ kind: 'login' })
      })
      .finally(() => {
        starting.current = false
      })
  }, [user, go, toast])

  const ctx: AppContext = { go, replace, toast, user, profile, setProfile, start }

  if (showGallery) return <Gallery />

  let screen
  if (!authReady) screen = <main className="screen center muted">문 여는 중…</main>
  // 처음 가입하면 닉네임과 내 미니미부터 만든다 (방 링크로 왔어도 만들고 나면 그 방으로).
  // 바로 시작한 익명 계정은 방을 만들 때만 (미니미를 안 만들고 나갔다가 친구 방 링크로 와도 막지 않는다)
  else if (user && !profile && (user.anon ? route.kind === 'create' : route.kind !== 'login')) screen = <ProfileScreen ctx={ctx} first />
  else if (route.kind === 'login') screen = <AuthScreen ctx={ctx} />
  else if (route.kind === 'me') screen = user ? <ProfileScreen ctx={ctx} /> : <AuthScreen ctx={ctx} />
  else if (route.kind === 'inbox') screen = user ? <InboxScreen ctx={ctx} /> : <AuthScreen ctx={ctx} reason="받은 메시지함은 개발자 계정으로 로그인해야 볼 수 있어요" />
  else if (route.kind === 'stats') screen = user ? <StatsScreen ctx={ctx} /> : <AuthScreen ctx={ctx} reason="유입 통계는 개발자 계정으로 로그인해야 볼 수 있어요" />
  else if (route.kind === 'create')
    screen = user ? (
      <CreateScreen ctx={ctx} />
    ) : LOGIN_REQUIRED ? (
      <AuthScreen ctx={ctx} reason="방을 만들려면 로그인해 주세요" />
    ) : (
      <AutoStart ctx={ctx} />
    )
  else if (route.kind === 'room') screen = (
      <Suspense fallback={<main className="screen center muted">동네 골목 들어가는 중…</main>}>
        <RoomScreen key={route.slug} ctx={ctx} slug={route.slug} />
      </Suspense>
    )
  else screen = <Home ctx={ctx} />

  return (
    <div className="app">
      {screen}
      <TimerDock />
      {user && <AlarmWatcher key={user.id} />}
      <div className={`toast ${toastText ? 'is-on' : ''}`} role="status" aria-live="polite">
        {toastText}
      </div>
    </div>
  )
}

/** 로그인 없이 방 만들기 주소(?new)로 바로 왔을 때: 익명 계정을 만들고 넘어간다 */
function AutoStart({ ctx }: { ctx: AppContext }) {
  const { start } = ctx
  useEffect(start, [start])
  return <main className="screen center muted">문 여는 중…</main>
}
