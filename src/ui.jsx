import { Logo } from './Brand'
import { formats } from '../shared.js'
import { phoneCrop, phoneFits } from '../shared.js'
import React, { useEffect, useState, useRef } from 'react'
import {
  CircleUserRound,
  Mail,
  LockKeyhole,
  Monitor,
  Laptop,
  Smartphone,
  Layers3,
  Heart,
  X,
  Download,
  Expand,
  Shrink,
  Folder,
  Trash2,
  Eye,
  EyeOff,
  FolderPlus,
  LoaderCircle,
  Check,
} from 'lucide-react'
export const devices = formats
export const names = {
  desktop: 'Desktop',
  laptop: 'Laptop',
  mobile: 'Mobile',
  dp: 'DP',
  all: 'All',
}
export const icons = {
  desktop: Monitor,
  laptop: Laptop,
  mobile: Smartphone,
  dp: CircleUserRound,
  all: Layers3,
}
export async function api(path, method = 'GET', body, asFile = false) {
  const multipart = body instanceof FormData
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      'X-32Bit': '1',
      ...(!multipart && body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: multipart ? body : JSON.stringify(body),
  })
  if (!res.ok)
    throw Error((await res.json().catch(() => ({}))).error || 'Request failed. Please try again.')
  return asFile ? res.blob() : res.json()
}
export const unique = (list) => [...new Set(list.filter(Boolean))]
export const busyIcon = <LoaderCircle className="spinner" />
export function Icon({ label, children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={'icon ' + className}
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  )
}
export function HeartButton({ saved, onClick, className = '' }) {
  return (
    <Icon
      className={className + (saved ? ' liked' : '')}
      label={saved ? 'Remove from collection' : 'Save to collection'}
      aria-pressed={saved}
      onClick={onClick}
    >
      <Heart fill={saved ? 'currentColor' : 'none'} />
    </Icon>
  )
}
export function Modal({ children, close, cls = '', label }) {
  const ref = useRef()
  useEffect(() => {
    const e = ref.current
    e.showModal()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      e.close()
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={cls}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <Icon label="Close" className="close" onClick={close}>
          <X />
        </Icon>
        {children}
      </div>
    </dialog>
  )
}
export function Auth({ close, success, notice }) {
  const [signup, mode] = useState(false),
    [busy, working] = useState(false),
    [error, setError] = useState(''),
    [visible, reveal] = useState(false),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState('')
  function switchMode() {
    mode(!signup)
    setError('')
    reveal(false)
    setPassword('')
    setConfirm('')
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (signup && password !== confirm) {
      setError('The two passwords don’t match.')
      return
    }
    const email = e.currentTarget.elements.email.value.trim()
    working(true)
    setError('')
    try {
      await api('auth/' + (signup ? 'signup' : 'login'), 'POST', { email, password })
      await success()
    } catch (e) {
      setError(e.message)
    } finally {
      working(false)
    }
  }
  const caption = signup ? 'Create your account' : 'Welcome back'
  return (
    <Modal label={caption} cls="access" close={() => !busy && close()}>
      <div className="access-art" aria-hidden="true">
        <img
          key={String(signup)}
          src={signup ? '/art/gear-mobile.webp' : '/art/ronin-mobile.webp'}
          alt=""
        />
        <Logo />
        <div className="art-caption">
          <span>32 Bit Originals</span>
          <strong>{signup ? 'Midnight Run' : 'Crimson Ronin'}</strong>
        </div>
      </div>
      <section className="access-fields">
        <h2>{caption}</h2>
        <p>
          {notice ||
            (signup
              ? 'Save matching wallpapers and profile pictures in one collection.'
              : 'Sign in to see your collection and downloads.')}
        </p>
        <form onSubmit={submit}>
          <label htmlFor="auth-email">Email address</label>
          <div className="field-icon">
            <Mail />
            <input
              id="auth-email"
              name="email"
              autoComplete="email"
              inputMode="email"
              type="email"
              placeholder="you@example.com"
              maxLength={254}
              required
            />
          </div>
          <label htmlFor="auth-pass">Password</label>
          <div className="field-icon field-secret">
            <LockKeyhole />
            <input
              id="auth-pass"
              name="password"
              autoComplete={signup ? 'new-password' : 'current-password'}
              type={visible ? 'text' : 'password'}
              placeholder={signup ? 'At least 10 characters' : 'Enter your password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setError('')
              }}
              minLength={10}
              maxLength={128}
              required
            />
            <Icon
              label={visible ? 'Hide password' : 'Show password'}
              onClick={() => reveal(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </Icon>
          </div>
          {signup && (
            <>
              <label htmlFor="auth-confirm">Confirm password</label>
              <div className="field-icon">
                <LockKeyhole />
                <input
                  id="auth-confirm"
                  type={visible ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value)
                    setError('')
                  }}
                  minLength={10}
                  maxLength={128}
                  required
                />
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? busyIcon : signup ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <div className="switch-auth">
          {signup ? 'Already have an account?' : 'New to 32 Bit?'}{' '}
          <button onClick={switchMode} disabled={busy}>
            {signup ? 'Sign in' : 'Sign up'}
          </button>
        </div>
      </section>
    </Modal>
  )
}
export function DeviceBar({ value, change, all = false }) {
  return (
    <div className="devices">
      {(all ? ['all', ...devices] : devices).map((d) => {
        const Glyph = icons[d]
        return (
          <button
            key={d}
            title={d === 'dp' ? 'Profile pictures' : names[d]}
            aria-pressed={value === d}
            className={value === d ? 'chosen' : ''}
            onClick={() => change(d)}
          >
            <Glyph />
            {names[d]}
          </button>
        )
      })}
    </div>
  )
}
export function FolderDialog({ close, save, folders, current }) {
  const [title, set] = useState(current || '')
  const [err, setErr] = useState('')
  return (
    <Modal label="Organize" cls="small" close={close}>
      <h2>Organize set</h2>
      <p>All available formats stay together.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await save(title.trim())
            close()
          } catch (e) {
            setErr(e.message)
          }
        }}
      >
        <label>
          Collection name
          <input
            maxLength={40}
            value={title}
            placeholder="All saved"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="choices">
          {['', ...folders].map((f) => (
            <button
              className={title === f ? 'chosen' : ''}
              key={f}
              type="button"
              onClick={() => set(f)}
            >
              {f || 'All saved'}
            </button>
          ))}
        </div>
        {err && <p className="error">{err}</p>}
        <button className="primary">Save collection</button>
      </form>
    </Modal>
  )
}
export function Viewer({ set, initial, close, saved, like, organize, download, pending }) {
  const [view, viewSet] = useState(
    initial === 'all' ? (window.innerWidth < 650 ? 'mobile' : 'desktop') : initial,
  )
  const [round, setRound] = useState(false)
  const [big, zoom] = useState(false),
    [desk, setDesk] = useState(false),
    [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)
  const a = set.assets[view]
  const [fit, chooseFit] = useState('')
  const crop = view === 'mobile' ? phoneCrop(a, fit) : null
  const output = crop || a
  const [loaded, show] = useState('')
  const src = '/api/original/' + encodeURIComponent(set.id) + '/' + view + '?v=' + a.bytes
  const shape =
    Math.max(screen.width, screen.height) / Math.max(1, Math.min(screen.width, screen.height))
  const suggested = Object.keys(phoneFits).find(
    (k) => Math.abs(shape - phoneFits[k].y / phoneFits[k].x) < 0.02,
  )
  async function get(d) {
    setError('')
    try {
      await download(set, d, d === 'mobile' ? fit : '')
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <Modal
      label={set.title}
      cls={'viewer ' + (big ? 'full' : '')}
      close={() => (big ? zoom(false) : close())}
    >
      <div className={'preview ' + view} key={view}>
        <div
          className={'mock ' + (view === 'dp' && round ? 'round-mask' : '')}
          style={
            view === 'mobile' ? { aspectRatio: output.width + '/' + output.height } : undefined
          }
        >
          {loaded !== src && !unavailable && (
            <div className="loading-file" role="status">
              {busyIcon} Opening original
            </div>
          )}
          {unavailable ? (
            <span>Preview unavailable</span>
          ) : (
            <img
              src={src}
              key={src}
              onLoad={() => show(src)}
              style={loaded === src ? {} : { opacity: 0 }}
              alt={set.title + ' • ' + view}
              onError={() => setUnavailable(true)}
            />
          )}
          {desk && ['desktop', 'laptop'].includes(view) && (
            <div className="icons-demo">
              <Monitor />
              <Folder />
              <Trash2 />
            </div>
          )}
        </div>
        <div className="preview-controls">
          {view === 'dp' && (
            <button aria-pressed={round} onClick={() => setRound(!round)}>
              <CircleUserRound />
              {round ? 'Square preview' : 'Circle preview'}
            </button>
          )}
          {['desktop', 'laptop'].includes(view) && (
            <button onClick={() => setDesk(!desk)}>
              <Monitor />
              {desk ? 'Hide icons' : 'Preview icons'}
            </button>
          )}
          <Icon onClick={() => zoom(!big)} label={big ? 'Exit fullscreen' : 'Fullscreen preview'}>
            {big ? <Shrink /> : <Expand />}
          </Icon>
        </div>
      </div>
      {!big && (
        <div className="viewinfo">
          <div className="row">
            <div>
              <h2>{set.title}</h2>
              <span className="muted">
                {view === 'dp'
                  ? 'Profile picture · Square download'
                  : set.category + ' · ' + set.mood + ' · ' + set.position + ' aligned'}
              </span>
            </div>
            <div className="inline">
              <Icon onClick={() => organize(set)} label="Organize in a collection">
                <FolderPlus />
              </Icon>
              <HeartButton saved={saved} onClick={() => like(set)} />
            </div>
          </div>
          <div className={'threes ' + (set.assets.dp ? 'four-choices' : '')}>
            {devices
              .filter((d) => set.assets[d])
              .map((d) => {
                const Glyph = icons[d],
                  f = set.assets[d]
                return (
                  <button
                    key={d}
                    className={d === view ? 'selected' : ''}
                    title={d === 'dp' ? 'Profile picture' : names[d]}
                    aria-pressed={view === d}
                    onClick={() => {
                      viewSet(d)
                      setUnavailable(false)
                      setError('')
                    }}
                  >
                    <img src={f.thumb} alt="" />
                    <span>
                      <b>
                        <Glyph />
                        {names[d]}
                      </b>
                      <small>
                        {f.width} × {f.height}
                      </small>
                    </span>
                    {d === view && <Check />}
                  </button>
                )
              })}
          </div>
          {view === 'mobile' && (
            <div className="format-controls">
              <label htmlFor="screen-ratio">Phone size</label>
              <select
                aria-label="Phone size"
                id="screen-ratio"
                value={fit}
                onChange={(e) => {
                  chooseFit(e.target.value)
                  setError('')
                }}
              >
                <option value="">
                  Original · {a.width} × {a.height}
                </option>
                {Object.entries(phoneFits).map(([key, value]) => {
                  const target = phoneCrop(a, key)
                  if (!target) return null
                  return (
                    <option key={key} value={key}>
                      {value.label} · {target.width} × {target.height}
                      {suggested === key ? ' (this screen)' : ''}
                    </option>
                  )
                })}
              </select>
              <small>{crop ? 'Center crop · PNG' : 'Full image'}</small>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div className="download-actions">
            <button className="primary" disabled={pending} onClick={() => get(view)}>
              {pending ? busyIcon : <Download />}Download {names[view]}
              <small>
                {crop ? crop.width + ' × ' + crop.height : (a.bytes / 1000000).toFixed(1) + ' MB'}
              </small>
            </button>
            <button className="secondary" disabled={pending} onClick={() => get('all')}>
              <Layers3 />
              All originals (.zip)
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
