import { Logo } from './Brand'
import { phoneCrop } from '../shared.js'
import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Search,
  X,
  UserRound,
  Clock3,
  Download,
  LogOut,
  Shield,
  SlidersHorizontal,
  Layers3,
  FolderPlus,
  Trash2,
  Images,
  Compass,
} from 'lucide-react'
import {
  api,
  Icon,
  HeartButton,
  Auth,
  Viewer,
  DeviceBar,
  FolderDialog,
  Modal,
  icons,
  devices,
  names,
  unique,
  busyIcon,
} from './ui'
import Admin from './Admin'
import './style.css'

const pages = { explore: 'Explore', saved: 'My Collection', history: 'History', admin: 'Studio' }
const blank = { category: '', position: '', color: '', mood: '', res: '' }
const labels = {
  category: 'Category',
  mood: 'Mood',
  color: 'Color',
  position: 'Subject position',
  res: 'Resolution',
}
const clean = (s) => s.toLowerCase().trim()
function App() {
  const [items, setItems] = useState(null),
    [loadError, loadErr] = useState('')
  const [profile, me] = useState({ user: null, likes: [], history: [] })
  const { user, likes, history } = profile
  const [page, go] = useState('explore'),
    [menu, showMenu] = useState(false)
  const [q, query] = useState(''),
    [device, pick] = useState('all'),
    [filters, filter] = useState(blank),
    [sort, sortBy] = useState('Latest'),
    [folder, folderSet] = useState('')
  const [active, activeSet] = useState(false),
    [index, slide] = useState(0),
    [viewer, open] = useState(null),
    [auth, login] = useState(null),
    [editFolder, organize] = useState(null)
  const [toast, tell] = useState(''),
    [pending, setPending] = useState(false),
    [clearAsk, setClear] = useState(false)
  const search = useRef(null),
    timer = useRef(),
    dropdown = useRef(null)
  const notify = (t) => {
    clearTimeout(timer.current)
    tell(t)
    timer.current = setTimeout(() => tell(''), 3500)
  }
  const refresh = async () => me(await api('me'))
  async function reload() {
    const [data, session] = await Promise.all([api('catalog'), api('me')])
    setItems(data)
    me(session)
    loadErr('')
  }
  useEffect(() => {
    reload().catch((e) => loadErr(e.message))
    const keys = (e) => {
      if (e.key === 'Escape') showMenu(false)
      if (
        e.key === '/' &&
        search.current &&
        !document.querySelector('dialog[open]') &&
        !['INPUT', 'TEXTAREA'].includes(e.target.tagName)
      ) {
        e.preventDefault()
        search.current.focus()
      }
    }
    const outside = (e) => {
      if (!dropdown.current?.contains(e.target)) showMenu(false)
    }
    window.addEventListener('keydown', keys)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', keys)
      window.removeEventListener('pointerdown', outside)
    }
  }, [])
  const clear = () => {
    filter(blank)
    query('')
    pick('all')
    sortBy('Latest')
    folderSet('')
    activeSet(false)
  }
  function navigate(next, logged = user) {
    showMenu(false)
    if (next !== 'explore' && !logged) {
      login({ next })
      return
    }
    go(next)
    clear()
    window.scrollTo(0, 0)
  }
  async function afterAuth() {
    const record = await api('me')
    me(record)
    if (auth.like) await save(auth.like)
    if (auth.organize) organize(auth.organize)
    if (auth.next) navigate(auth.next, record.user)
    login(null)
  }
  async function logout() {
    try {
      await api('auth/logout', 'POST')
      me({ user: null, likes: [], history: [] })
      navigate('explore')
    } catch (e) {
      notify(e.message)
    }
  }
  const saved = (s) => likes.find((l) => l.sid === s.id)
  const folders = unique(likes.map((l) => l.folder))
  async function save(s, folder = '') {
    await api('likes/' + s.id, 'PUT', { folder })
    await refresh()
    notify('Saved to ' + (folder || 'My Collection'))
  }
  async function like(s) {
    if (!user) return login({ like: s })
    try {
      if (saved(s)) {
        await api('likes/' + s.id, 'DELETE')
        await refresh()
        notify('Removed from collection')
      } else await save(s)
    } catch (e) {
      notify(e.message)
    }
  }
  const move = (s) => (user ? organize(s) : login({ organize: s }))
  async function download(s, d, fit = '') {
    if (pending) return
    setPending(true)
    try {
      const crop = d === 'mobile' ? phoneCrop(s.assets.mobile, fit) : null
      const blob = await api(
        'download/' + s.id + '/' + d + (crop ? '?fit=' + encodeURIComponent(fit) : ''),
        'POST',
        undefined,
        true,
      )
      if (!blob.size || (d !== 'all' && !crop && blob.size !== s.assets[d].bytes))
        throw Error('Incomplete file. Try downloading again.')
      const size = crop || s.assets[d]
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download =
        '32 Bit-' +
        s.title.replace(/[^a-zA-Z0-9_-]+/g, '-') +
        '-' +
        d +
        (d === 'all' ? '' : '-' + size.width + 'x' + size.height) +
        '.' +
        (d === 'all' ? 'zip' : crop ? 'png' : s.assets[d].ext)
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      setItems((all) => all.map((x) => (x.id === s.id ? { ...x, downloads: x.downloads + 1 } : x)))
      if (user) refresh().catch(() => {})
      notify('Download started')
    } finally {
      setPending(false)
    }
  }
  const isExplore = page === 'explore',
    isHistory = page === 'history'
  const resolve = (id) => items?.find((s) => s.id === id)
  const featured = [...(items || [])]
    .sort((a, b) => Number(b.featured) - Number(a.featured))
    .slice(0, 5)
  const hero = featured[index] || featured[0]
  const count = Object.values(filters).filter(Boolean).length
  const matches = (s) => {
    const text = clean([s.title, s.category, s.tags, s.color, s.position, s.mood].join(' '))
    if (
      !clean(q)
        .split(/\s+/)
        .every((word) => text.includes(word))
    )
      return false
    if (
      !['position', 'category', 'mood', 'color'].every(
        (k) => !filters[k] || clean(s[k]) === clean(filters[k]),
      )
    )
      return false
    const d =
      device === 'all' ? (s.h?.device && s.h.device !== 'all' ? s.h.device : 'desktop') : device
    const a = s.assets[d]
    if (!a) return false
    if (d === 'dp')
      return (
        !filters.res ||
        a.width >= { 'HD+': 720, 'Full HD+': 1080, 'QHD+': 1440, '4K+': 2160 }[filters.res]
      )
    return (
      !filters.res ||
      (Math.max(a.width, a.height) >=
        { 'HD+': 1280, 'Full HD+': 1920, 'QHD+': 2560, '4K+': 3840 }[filters.res] &&
        Math.min(a.width, a.height) >=
          { 'HD+': 720, 'Full HD+': 1080, 'QHD+': 1440, '4K+': 2160 }[filters.res])
    )
  }
  let list = isExplore
    ? items || []
    : isHistory
      ? history
          .map((h) => ({ set: resolve(h.sid), h }))
          .filter(
            ({ set, h }) => set && (device === 'all' || h.device === device || h.device === 'all'),
          )
          .map(({ set, h }) => ({ ...set, h }))
      : likes
          .filter((l) => !folder || l.folder === folder)
          .map((l) => resolve(l.sid))
          .filter(Boolean)
  list = list.filter(matches)
  if (sort === 'Popular') list.sort((a, b) => b.downloads - a.downloads)
  if (sort === 'Name') list.sort((a, b) => a.title.localeCompare(b.title))
  const view = (s, d = device) => open({ s, d: s.assets[d] ? d : 'all' })
  const shift = (i) => slide((i + featured.length) % featured.length)
  const nav = (
    <>
      {['explore', 'saved', 'history', ...(user?.admin ? ['admin'] : [])].map((k) => {
        const Glyph = { explore: Compass, saved: Heart, history: Clock3, admin: Shield }[k]
        return (
          <button key={k} className={page === k ? 'active' : ''} onClick={() => navigate(k)}>
            <Glyph />
            {pages[k]}
          </button>
        )
      })}
    </>
  )
  const selected = viewer && resolve(viewer.s.id)
  return (
    <>
      <header>
        <div className="wrap navbar">
          <button className="home" onClick={() => navigate('explore')} aria-label="32 Bit home">
            <Logo />
          </button>
          <nav>{nav}</nav>
          <div className="header-end">
            {page !== 'admin' && (
              <div className="search">
                <Search />
                <input
                  aria-label="Search wallpapers"
                  value={q}
                  ref={search}
                  onChange={(e) => query(e.target.value)}
                  placeholder="Search wallpapers..."
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      query('')
                      e.target.blur()
                    }
                  }}
                />
                {q ? (
                  <Icon label="Clear search" onClick={() => query('')}>
                    <X />
                  </Icon>
                ) : (
                  <kbd>/</kbd>
                )}
              </div>
            )}
            {user ? (
              <div ref={dropdown} className="account">
                <button
                  className="avatar"
                  aria-label="Account menu"
                  onClick={() => showMenu(!menu)}
                >
                  {user.email[0].toUpperCase()}
                </button>
                {menu && (
                  <div className="dropdown">
                    <small>{user.email}</small>
                    {nav}
                    <button onClick={logout}>
                      <LogOut />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button className="signin" onClick={() => login({})}>
                <UserRound />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {loadError ? (
          <div className="empty">
            <h2>Gallery unavailable</h2>
            <p>{loadError}</p>
            <button className="primary" onClick={() => reload().catch((e) => loadErr(e.message))}>
              Retry
            </button>
          </div>
        ) : !items ? (
          <div className="loading">{busyIcon}</div>
        ) : page === 'admin' && user?.admin ? (
          <Admin {...{ items, reload, notify, view }} />
        ) : (
          <>
            {isExplore && !q && hero && (
              <section
                className={'hero ' + (hero.position === 'Left' ? 'subject-left' : '')}
                aria-label="Featured wallpapers"
              >
                <img
                  key={hero.id}
                  fetchPriority="high"
                  src={hero.hero}
                  alt=""
                  className={'wall ' + hero.position}
                />
                <div className="hero-content">
                  <div className="eyebrow">
                    <i />
                    Featured set
                  </div>
                  <h1 className={hero.title.length > 23 ? 'long' : ''}>{hero.title}</h1>
                  <div className="formats">
                    {devices
                      .filter((d) => hero.assets[d])
                      .map((d) => {
                        const Glyph = icons[d]
                        return (
                          <button onClick={() => view(hero, d)} key={d}>
                            <Glyph />
                            {names[d]}
                          </button>
                        )
                      })}
                  </div>
                  <div className="hero-actions">
                    <button className="primary" onClick={() => view(hero)}>
                      <Layers3 />
                      View set
                    </button>
                    <HeartButton
                      saved={!!saved(hero)}
                      onClick={() => like(hero)}
                      className="glass"
                    />
                  </div>
                </div>
                {featured.length > 1 && (
                  <>
                    <div className="dots">
                      {featured.map((s, i) => (
                        <button
                          aria-label={'Feature ' + s.title}
                          key={s.id}
                          className={hero.id === s.id ? 'on' : ''}
                          onClick={() => shift(i)}
                        >
                          <i />
                        </button>
                      ))}
                    </div>
                    <div className="slide">
                      <Icon label="Previous set" className="glass" onClick={() => shift(index - 1)}>
                        <ChevronLeft />
                      </Icon>
                      <Icon label="Next set" className="glass" onClick={() => shift(index + 1)}>
                        <ChevronRight />
                      </Icon>
                    </div>
                  </>
                )}
              </section>
            )}
            {!isExplore && (
              <div className="row pagetitle">
                <h1>{isHistory ? 'Download history' : pages[page]}</h1>
                {isHistory && !!history.length && (
                  <button className="secondary" onClick={() => setClear(true)}>
                    <Trash2 />
                    Clear history
                  </button>
                )}
              </div>
            )}
            {page === 'saved' && !!folders.length && (
              <div className="choices folderrow">
                {['', ...folders].map((f) => (
                  <button
                    key={f}
                    className={f === folder ? 'chosen' : ''}
                    onClick={() => folderSet(f)}
                  >
                    {f || 'All saved'}
                  </button>
                ))}
              </div>
            )}
            {q && (
              <div className="pagetitle">
                <h2>Results for “{q}”</h2>
              </div>
            )}
            <div className="toolbar">
              <DeviceBar all value={device} change={pick} />
              <div className="tools">
                <button
                  className={'tool ' + (active || count ? 'highlight' : '')}
                  aria-expanded={active}
                  onClick={() => activeSet(!active)}
                >
                  <SlidersHorizontal />
                  Filters{count ? ' (' + count + ')' : ''}
                </button>
                <div className="sort">
                  <select
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => sortBy(e.target.value)}
                  >
                    <option>Latest</option>
                    <option>Popular</option>
                    <option value="Name">A to Z</option>
                  </select>
                  <ChevronDown />
                </div>
              </div>
            </div>
            {active && (
              <div className="filterpanel">
                {Object.keys(blank).map((k) => (
                  <label key={k}>
                    {labels[k]}
                    <div className="sort">
                      <select
                        value={filters[k]}
                        onChange={(e) => filter({ ...filters, [k]: e.target.value })}
                      >
                        <option value="">Any</option>
                        {(k === 'res'
                          ? ['HD+', 'Full HD+', 'QHD+', '4K+']
                          : k === 'position'
                            ? ['Left', 'Center', 'Right']
                            : unique(items.map((s) => s[k])).sort()
                        ).map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                      <ChevronDown />
                    </div>
                  </label>
                ))}
                <button className="link" onClick={() => filter(blank)}>
                  Reset
                </button>
              </div>
            )}
            {!active && !!count && (
              <div className="choices applied">
                {Object.entries(filters).map(
                  ([k, v]) =>
                    v && (
                      <button key={k} onClick={() => filter({ ...filters, [k]: '' })}>
                        {v}
                        <X />
                      </button>
                    ),
                )}
              </div>
            )}
            <section
              aria-label="Wallpapers"
              className={
                'gallery ' + (device === 'mobile' ? 'portraits' : device === 'dp' ? 'avatars' : '')
              }
            >
              {list.map((s) => {
                const selectedDevice = device !== 'all' ? device : s.h?.device || device
                const d = selectedDevice === 'all' ? 'desktop' : selectedDevice
                const photo = s.assets[d]
                const glyph = !!s.h
                  ? names[selectedDevice] + ' · ' + new Date(s.h.created).toLocaleDateString()
                  : device === 'all'
                    ? s.category + (s.assets.dp ? ' · 4 formats' : ' · 3 formats')
                    : (d === 'dp' ? 'DP · ' : '') + photo.width + ' × ' + photo.height
                return (
                  <article className="card" key={s.id + selectedDevice}>
                    <div
                      className="picture"
                      style={
                        device !== 'all'
                          ? { aspectRatio: photo.width + '/' + photo.height }
                          : undefined
                      }
                    >
                      <button
                        className="poster"
                        onClick={() => view(s, selectedDevice)}
                        aria-label={'View matching set for ' + s.title}
                      >
                        <img loading="lazy" src={photo.thumb} alt={s.title} />
                        <span>
                          <Layers3 />
                          View set
                        </span>
                      </button>
                      <HeartButton saved={!!saved(s)} onClick={() => like(s)} className="glass" />
                    </div>
                    <div className="card-meta">
                      <button onClick={() => view(s, selectedDevice)}>
                        <b>{s.title}</b>
                        <small>{glyph}</small>
                      </button>
                      <div className="inline">
                        {page === 'saved' && (
                          <Icon label="Organize" onClick={() => move(s)}>
                            <FolderPlus />
                          </Icon>
                        )}
                        <Icon
                          label={
                            'Download ' + s.title + ' ' + (selectedDevice === 'all' ? 'ZIP' : d)
                          }
                          disabled={pending}
                          onClick={() =>
                            download(s, selectedDevice).catch((e) => notify(e.message))
                          }
                        >
                          <Download />
                        </Icon>
                      </div>
                    </div>
                  </article>
                )
              })}
            </section>
            {!list.length && (
              <div className="empty">
                <Images />
                <h2>
                  {q || count || folder
                    ? 'No matching wallpapers'
                    : page === 'saved'
                      ? 'Your collection is empty'
                      : isHistory
                        ? 'No downloads yet'
                        : 'No wallpapers yet'}
                </h2>
                <p>
                  {q || count || folder
                    ? 'Try another search or remove a filter.'
                    : page === 'saved'
                      ? 'Tap a heart to save every format in the set.'
                      : isHistory
                        ? 'Download a wallpaper to see it here.'
                        : 'New sets will appear here.'}
                </p>
                <button
                  className="secondary"
                  onClick={() => (q || count || folder ? clear() : navigate('explore'))}
                >
                  {q || count || folder ? 'Clear filters' : 'Explore'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
      <footer className="wrap">
        <Logo />
        <span>One vision. Four formats.</span>
      </footer>
      {selected && (
        <Viewer
          key={selected.id}
          set={selected}
          initial={viewer.d}
          close={() => open(null)}
          saved={!!saved(selected)}
          {...{ like, organize: move, download, pending }}
        />
      )}
      {auth && (
        <Auth
          close={() => login(null)}
          success={afterAuth}
          notice={auth.like || auth.organize ? 'Sign in to save this set to your collection.' : ''}
        />
      )}
      {editFolder && (
        <FolderDialog
          folders={folders}
          close={() => organize(null)}
          current={saved(editFolder)?.folder}
          save={(f) => save(editFolder, f)}
        />
      )}
      {clearAsk && (
        <Modal cls="small" label="Clear download history" close={() => setClear(false)}>
          <h2>Clear history?</h2>
          <p>Your downloaded files and saved collections will stay intact.</p>
          <button
            className="danger"
            onClick={async () => {
              try {
                await api('history', 'DELETE')
                await refresh()
              } catch (e) {
                notify(e.message)
              }
              setClear(false)
            }}
          >
            Clear history
          </button>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
