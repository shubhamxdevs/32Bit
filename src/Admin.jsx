import { meetsMinimum, requirements } from '../shared.js'
import React, { useState, useEffect } from 'react'
import { Plus, Pencil, Trash2, CloudUpload, Star, Pause, Play, RefreshCcw } from 'lucide-react'
import { api, Modal, Icon, devices, names, icons, unique, busyIcon } from './ui'
function Slot({ d, file, select, report }) {
  const [src, url] = useState('')
  useEffect(() => {
    if (!file) {
      url('')
      return
    }
    const source = URL.createObjectURL(file)
    url(source)
    let live = true
    const img = new Image()
    img.onload = () => {
      if (live)
        report({
          width: img.naturalWidth,
          height: img.naturalHeight,
          ok: meetsMinimum(d, img.naturalWidth, img.naturalHeight),
        })
    }
    img.onerror = () => {
      if (live) report({ error: true })
    }
    img.src = source
    return () => {
      live = false
      URL.revokeObjectURL(source)
    }
  }, [file])
  const Glyph = icons[d]
  return (
    <label className="slot">
      <span>
        <Glyph />
        {names[d]}
      </span>
      <div>
        {src ? (
          <img src={src} alt="Selected" />
        ) : (
          <>
            <CloudUpload />
            <span>Choose file</span>
          </>
        )}
      </div>
      <small>
        {file?.name ||
          {
            desktop: '≥1600 × 900',
            laptop: '≥1440 × 900',
            mobile: '≥800 × 1600',
            dp: 'Square ≥1024 px',
          }[d]}
      </small>
      <input
        type="file"
        required
        accept="image/jpeg,image/png,image/webp"
        aria-label={names[d] + ' wallpaper'}
        onChange={(e) => select(e.target.files[0])}
      />
    </label>
  )
}
function Editor({ items, item, close, published }) {
  const dpOnly = !!item.dpOnly
  const edit = Boolean(item.id) && !dpOnly
  const required = dpOnly ? ['dp'] : devices
  const [files, choose] = useState({}),
    [error, setError] = useState(''),
    [busy, loading] = useState(false)
  const selected = required.filter((d) => files[d])
  const [checks, setChecks] = useState({})
  const ready = selected.length === required.length && selected.every((d) => checks[d]?.ok)
  const wrong = selected.find((d) => checks[d] && !checks[d].ok)
  const invalid = wrong
    ? checks[wrong].error
      ? 'Cannot read ' + names[wrong] + ' image.'
      : names[wrong] +
        ' is ' +
        checks[wrong].width +
        ' × ' +
        checks[wrong].height +
        '. Choose ' +
        requirements[wrong] +
        '.'
    : selected.some((d) => files[d].size > 30000000)
      ? 'Each upload must be under 30 MB.'
      : new Set(selected.map((d) => files[d].name + ':' + files[d].size)).size !== selected.length
        ? 'Use four different images.'
        : ''
  async function submit(e) {
    e.preventDefault()
    if (busy || (!edit && (!ready || invalid))) return
    const data = new FormData(e.currentTarget)
    setError('')
    loading(true)
    try {
      if (edit) await api('admin/sets/' + item.id, 'PATCH', Object.fromEntries(data))
      else {
        for (const d of required) data.append(d, files[d])
        await api(dpOnly ? 'admin/sets/' + item.id + '/dp' : 'admin/sets', 'POST', data)
      }
      published()
    } catch (e) {
      setError(e.message)
    } finally {
      loading(false)
    }
  }
  return (
    <Modal
      cls="editor"
      label={dpOnly ? 'Add DP' : edit ? 'Edit set' : 'Upload set'}
      close={() => !busy && close()}
    >
      <h2>{dpOnly ? 'Add a profile picture' : edit ? 'Edit details' : 'Upload a set'}</h2>
      {!edit && (
        <p>
          {dpOnly
            ? 'Choose a square image for ' + item.title + '. The three wallpapers stay unchanged.'
            : 'Choose four originals, up to 30 MB each. Use a centered square portrait for the DP.'}
        </p>
      )}
      <form onSubmit={submit}>
        {!edit && (
          <div className={dpOnly ? 'slots only-dp' : 'slots quad-slots'}>
            {required.map((d) => (
              <Slot
                key={d}
                d={d}
                file={files[d]}
                report={(info) => setChecks((prev) => ({ ...prev, [d]: info }))}
                select={(v) => {
                  setError('')
                  setChecks((prev) => ({ ...prev, [d]: undefined }))
                  choose({ ...files, [d]: v })
                }}
              />
            ))}
          </div>
        )}
        {!dpOnly && (
          <>
            <label>
              Set title
              <input
                name="title"
                required
                maxLength={70}
                defaultValue={item.title}
                placeholder="e.g. Crimson Ronin"
              />
            </label>
            <div className="fields">
              {['category', 'mood', 'color'].map((k) => (
                <label key={k}>
                  {k}
                  <input
                    name={k}
                    list={k}
                    required
                    maxLength={32}
                    defaultValue={item[k]}
                    placeholder={{ category: 'Samurai', mood: 'Dark', color: 'Red' }[k]}
                  />
                  <datalist id={k}>
                    {unique(items.map((s) => s[k])).map((v) => (
                      <option value={v} key={v} />
                    ))}
                  </datalist>
                </label>
              ))}
              <label>
                Subject position
                <select name="position" defaultValue={item.position || 'Right'}>
                  <option>Right</option>
                  <option>Center</option>
                  <option>Left</option>
                </select>
              </label>
            </div>
            <label>
              Tags
              <input
                name="tags"
                maxLength={260}
                defaultValue={item.tags}
                placeholder="Night, forest, Japan"
              />
            </label>
          </>
        )}
        {(error || invalid) && (
          <div className="error" role="alert">
            {error || invalid}
          </div>
        )}
        <button className="primary" disabled={busy || (!edit && (!ready || !!invalid))}>
          {busy ? (
            <>{busyIcon}Saving…</>
          ) : edit ? (
            'Save details'
          ) : ready ? (
            dpOnly ? (
              'Add DP'
            ) : (
              'Publish set'
            )
          ) : selected.length === required.length ? (
            wrong ? (
              'Replace invalid image'
            ) : (
              'Checking files…'
            )
          ) : dpOnly ? (
            'Choose a DP'
          ) : (
            'Choose all 4 images (' + selected.length + '/4)'
          )}
        </button>
      </form>
    </Modal>
  )
}
export default function Admin({ items, reload, notify, view }) {
  const [usage, set] = useState(null),
    [editing, edit] = useState(null),
    [target, remove] = useState(null),
    [busy, working] = useState(false),
    [error, message] = useState('')
  async function refresh() {
    set(await api('admin/usage'))
  }
  useEffect(() => {
    refresh().catch((e) => message(e.message))
  }, [])
  async function act(path, method, body, success) {
    if (busy) return
    working(true)
    message('')
    try {
      const data = await api('admin/' + path, method, body)
      remove(null)
      await Promise.all([refresh(), reload()])
      notify(data.pending ? 'Unpublished. File cleanup will retry.' : success)
    } catch (e) {
      remove(null)
      message(e.message)
    } finally {
      working(false)
    }
  }
  return (
    <div className="admin">
      <div className="pagetitle row">
        <h1>Studio</h1>
        <button className="primary" disabled={usage?.paused || busy} onClick={() => edit({})}>
          <Plus />
          Upload set
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {usage && (
        <section className="monitor">
          <div className="row">
            <h3>
              {usage.local ? 'Local demo' : 'R2 usage estimates'} ·{' '}
              {usage.paused ? 'Paused' : 'Active'}
            </h3>
            <div className="inline">
              <Icon
                label="Refresh usage"
                onClick={() => refresh().catch((e) => message(e.message))}
              >
                <RefreshCcw />
              </Icon>
              <button
                className="secondary"
                disabled={usage.locked || busy}
                onClick={() =>
                  act(
                    'pause',
                    'PUT',
                    { paused: !usage.paused },
                    usage.paused ? 'Storage resumed' : 'Storage paused',
                  )
                }
              >
                {usage.paused ? <Play /> : <Pause />}
                {usage.paused ? 'Resume' : 'Pause'}
              </button>
            </div>
          </div>
          <div className="meters">
            {['bytes', 'reads', 'writes'].map((k) => (
              <div key={k}>
                <small>
                  {{ bytes: 'Stored', reads: 'Read requests', writes: 'Write requests' }[k]}
                </small>
                <p>
                  {k === 'bytes'
                    ? (usage[k] / 1e6).toFixed(1) + ' / ' + usage.caps[k] / 1e6 + ' MB'
                    : usage[k].toLocaleString() + ' / ' + usage.caps[k].toLocaleString()}
                </p>
                <progress max={usage.caps[k] || 1} value={usage[k]} />
              </div>
            ))}
          </div>
          <small>
            {usage.local
              ? 'Files stay on this computer. No cloud services are connected.'
              : 'App requests since ' +
                usage.period +
                '. Other clients and billing delays can affect your actual bill.'}{' '}
            Pause blocks new uploads and reads of stored images. Bundled samples remain available.
          </small>
          {!!usage.pending && (
            <button
              className="link"
              onClick={() => act('retry', 'POST', undefined, 'Cleanup checked')}
            >
              Retry cleanup ({usage.pending})
            </button>
          )}
        </section>
      )}
      <h2>Wallpaper sets ({items.length})</h2>
      {items.map((s) => (
        <div key={s.id} className="adminrow">
          <button onClick={() => view(s)}>
            <img alt="" src={s.assets.desktop.thumb} />
            <span>
              <b>{s.title}</b>
              <small>
                {s.sample ? 'Sample · ' : ''}
                {s.downloads} downloads
              </small>
            </span>
          </button>
          <div className="inline">
            {!s.assets.dp && (
              <button
                className="add-dp"
                disabled={usage?.paused || busy}
                onClick={() => edit({ ...s, dpOnly: true })}
              >
                Add DP
              </button>
            )}
            <Icon
              label={s.featured ? 'Featured' : 'Feature set'}
              disabled={busy || s.featured}
              onClick={() => act('feature/' + s.id, 'PUT', undefined, 'Featured set updated')}
            >
              <Star fill={s.featured ? 'currentColor' : 'none'} />
            </Icon>
            <Icon label="Edit details" onClick={() => edit(s)}>
              <Pencil />
            </Icon>
            <Icon label="Delete set" onClick={() => remove(s)}>
              <Trash2 />
            </Icon>
          </div>
        </div>
      ))}
      {editing && (
        <Editor
          item={editing}
          items={items}
          close={() => edit(null)}
          published={() => {
            notify(
              editing.dpOnly
                ? 'Profile picture added'
                : editing.id
                  ? 'Details saved'
                  : 'Set published',
            )
            edit(null)
            Promise.all([refresh(), reload()]).catch((e) => message(e.message))
          }}
        />
      )}
      {target && (
        <Modal label="Delete set" cls="small" close={() => remove(null)}>
          <h2>Delete {target.title}?</h2>
          <p>
            This removes the entire set, its likes and history.{' '}
            {target.sample
              ? 'The bundled sample files will remain in the source project.'
              : 'All files and their previews will be deleted.'}
          </p>
          <button
            className="danger"
            disabled={busy}
            onClick={() => act('sets/' + target.id, 'DELETE', undefined, 'Set deleted')}
          >
            Delete set
          </button>
        </Modal>
      )}
    </div>
  )
}
