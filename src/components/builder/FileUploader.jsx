import { useRef, useState } from 'react'
import { ALLOWED_UPLOAD_TYPES, UPLOAD_ACCEPT, formatFileSize } from '../../data/builder'
import { deleteUpload, uploadFile } from '../../lib/builderApi'

function newUid() {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// Image thumbnails are local blob previews keyed by server upload id. Keeping
// them here (rather than inside wizard state) means moving between wizard
// steps keeps previews alive, while a restored draft simply shows the IMG
// badge until a file is uploaded again.
const previewCache = new Map()

function previewFor(item) {
  return item?.id ? previewCache.get(item.id) || '' : ''
}

function releasePreview(id) {
  const url = previewCache.get(id)
  if (!url) return
  previewCache.delete(id)
  // Defer revocation until React has removed the thumbnail from the DOM.
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

// Multi-file uploader with per-file progress, image thumbnails for supported
// images, PDF badges, remove/replace controls and client-side pre-checks
// (the server independently validates type and size).
export default function FileUploader({ attachments, onChange, limits, disabled = false }) {
  const inputRef = useRef(null)
  const replaceInputRef = useRef(null)
  const replaceTargetRef = useRef(null)
  const itemsRef = useRef(attachments)
  const filesRef = useRef(new Map())
  const [errors, setErrors] = useState([])
  const [dragging, setDragging] = useState(false)
  const [expandedError, setExpandedError] = useState('')

  itemsRef.current = attachments

  const commit = (next) => {
    itemsRef.current = next
    onChange(next)
  }

  const patchItem = (uid, patch) => {
    commit(itemsRef.current.map((item) => (item.uid === uid ? { ...item, ...patch } : item)))
  }

  const validateFile = (file) => {
    if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
      return 'Unsupported file type. Upload JPG, PNG or WebP images, or PDF drawings.'
    }
    if (file.size <= 0) return 'The selected file is empty.'
    const maxBytes = limits.maxFileSizeMb * 1024 * 1024
    if (file.size > maxBytes) {
      return `${file.name} is larger than ${limits.maxFileSizeMb} MB.`
    }
    return ''
  }

  const revokeItem = (item) => {
    if (item?.id) releasePreview(item.id)
  }

  const removeItem = (uid, { notifyServer = true } = {}) => {
    const item = itemsRef.current.find((entry) => entry.uid === uid)
    if (!item) return
    if (notifyServer && item.id && item.token && item.status === 'done') {
      deleteUpload(item.id, item.token).catch(() => {})
    }
    filesRef.current.delete(uid)
    revokeItem(item)
    commit(itemsRef.current.filter((entry) => entry.uid !== uid))
  }

  const runUpload = async (uid, file, { replaceUid = null } = {}) => {
    try {
      const saved = await uploadFile(file, {
        onProgress: (progress) => patchItem(uid, { progress }),
      })
      if (saved.kind === 'image') {
        previewCache.set(saved.id, URL.createObjectURL(file))
      }
      patchItem(uid, {
        id: saved.id,
        token: saved.token,
        name: saved.name,
        size: saved.size,
        type: saved.type,
        kind: saved.kind,
        status: 'done',
        progress: 100,
      })
      filesRef.current.delete(uid)
      if (replaceUid) {
        // Remove the superseded file once its replacement is safely stored.
        const previous = itemsRef.current.find((entry) => entry.uid === replaceUid)
        if (previous?.id && previous?.token) {
          deleteUpload(previous.id, previous.token).catch(() => {})
        }
        revokeItem(previous)
        filesRef.current.delete(replaceUid)
        commit(itemsRef.current.filter((entry) => entry.uid !== replaceUid))
      }
    } catch (error) {
      patchItem(uid, {
        status: 'error',
        error: error?.message || 'Upload failed. Please try again.',
      })
    }
  }

  const addFiles = (fileList, { replaceUid = null } = {}) => {
    const files = Array.from(fileList || [])
    if (files.length === 0) return
    const nextErrors = []

    if (replaceUid) {
      const file = files[0]
      const problem = validateFile(file)
      if (problem) {
        setErrors([problem])
        return
      }
      setErrors([])
      const uid = newUid()
      filesRef.current.set(uid, file)
      commit([
        ...itemsRef.current,
        {
          uid,
          name: file.name,
          size: file.size,
          type: file.type,
          kind: file.type === 'application/pdf' ? 'pdf' : 'image',
          status: 'uploading',
          progress: 0,
          replacing: true,
        },
      ])
      runUpload(uid, file, { replaceUid })
      return
    }

    const currentCount = itemsRef.current.filter((item) => item.status !== 'error').length
    const accepted = []
    for (const file of files) {
      if (currentCount + accepted.length >= limits.maxFiles) {
        nextErrors.push(`You can upload up to ${limits.maxFiles} files.`)
        break
      }
      const problem = validateFile(file)
      if (problem) {
        nextErrors.push(problem)
        continue
      }
      accepted.push(file)
    }
    setErrors(nextErrors)

    if (accepted.length === 0) return
    const placeholders = accepted.map((file) => {
      const uid = newUid()
      filesRef.current.set(uid, file)
      return {
        uid,
        name: file.name,
        size: file.size,
        type: file.type,
        kind: file.type === 'application/pdf' ? 'pdf' : 'image',
        status: 'uploading',
        progress: 0,
      }
    })
    commit([...itemsRef.current, ...placeholders])
    placeholders.forEach((placeholder, index) => {
      runUpload(placeholder.uid, accepted[index])
    })
  }

  const onInputChange = (event) => {
    addFiles(event.target.files)
    event.target.value = ''
  }

  const onReplaceChange = (event) => {
    const target = replaceTargetRef.current
    replaceTargetRef.current = null
    if (target) addFiles(event.target.files, { replaceUid: target })
    event.target.value = ''
  }

  const triggerReplace = (uid) => {
    replaceTargetRef.current = uid
    replaceInputRef.current?.click()
  }

  const retry = (uid) => {
    const file = filesRef.current.get(uid)
    if (!file) return
    patchItem(uid, { status: 'uploading', progress: 0, error: '' })
    runUpload(uid, file)
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    addFiles(event.dataTransfer?.files)
  }

  const remaining = Math.max(0, limits.maxFiles - attachments.length)

  return (
    <div className="uploader">
      <div
        className={`uploader__drop${dragging ? ' is-dragging' : ''}${disabled ? ' is-disabled' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <svg className="uploader__icon" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" focusable="false">
          <path d="M16 21V7m0 0l-5 5m5-5l5 5M6 22v3a2 2 0 002 2h16a2 2 0 002-2v-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="uploader__copy">
          <label className="uploader__label" htmlFor="builder-files-input">
            Add project photographs or PDF drawings
          </label>
          <p className="uploader__hint" id="builder-files-hint">
            Drag and drop files here, or choose files. Up to {limits.maxFiles} files — JPG, PNG, WebP
            or PDF, {limits.maxFileSizeMb} MB each. Files are stored privately for the Renocon team.
          </p>
        </div>
        <input
          id="builder-files-input"
          ref={inputRef}
          className="sr-only"
          type="file"
          accept={UPLOAD_ACCEPT}
          multiple
          onChange={onInputChange}
          disabled={disabled || remaining === 0}
          aria-describedby="builder-files-hint"
        />
        <button
          type="button"
          className="btn btn--ghost uploader__browse"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || remaining === 0}
        >
          {remaining === 0 ? 'File limit reached' : 'Choose files'}
        </button>
      </div>

      {errors.length > 0 ? (
        <div className="uploader__errors" role="alert">
          {errors.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <ul className="uploader__list" aria-label="Uploaded files">
          {attachments.map((item) => (
            <li
              key={item.uid}
              className={`uploader__item is-${item.status}${item.replacing ? ' is-replacing' : ''}`}
            >
              <span className="uploader__thumb" aria-hidden="true">
                {item.status === 'done' && item.kind === 'image' && previewFor(item) ? (
                  <img src={previewFor(item)} alt="" />
                ) : item.kind === 'pdf' ? (
                  <span className="uploader__filebadge uploader__filebadge--pdf">PDF</span>
                ) : (
                  <span className="uploader__filebadge uploader__filebadge--img">IMG</span>
                )}
              </span>
              <span className="uploader__info">
                <span className="uploader__name" title={item.name}>
                  {item.name}
                </span>
                <span className="uploader__meta">
                  {item.kind === 'pdf' ? 'PDF drawing' : 'Image'} · {formatFileSize(item.size)}
                  {item.status === 'uploading'
                    ? ` · Uploading ${item.progress}%`
                    : item.status === 'done'
                      ? ' · Uploaded'
                      : item.status === 'error'
                        ? ' · Failed'
                        : ''}
                </span>
                {item.status === 'uploading' ? (
                  <span
                    className="uploader__progress"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={item.progress}
                    aria-label={`Uploading ${item.name}`}
                  >
                    <span style={{ width: `${item.progress}%` }} />
                  </span>
                ) : null}
                {item.status === 'error' ? (
                  <span className="uploader__error" role="alert">
                    {item.error}
                  </span>
                ) : null}
              </span>
              <span className="uploader__actions">
                {item.status === 'error' && filesRef.current.has(item.uid) ? (
                  <button type="button" className="text-btn" onClick={() => retry(item.uid)} disabled={disabled}>
                    Retry
                  </button>
                ) : null}
                {item.status === 'done' && !item.replacing ? (
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => triggerReplace(item.uid)}
                    disabled={disabled}
                  >
                    Replace
                  </button>
                ) : null}
                <button
                  type="button"
                  className="text-btn text-btn--danger"
                  onClick={() => removeItem(item.uid)}
                  disabled={disabled}
                >
                  Remove<span className="sr-only"> {item.name}</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={replaceInputRef}
        className="sr-only"
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        accept={UPLOAD_ACCEPT}
        onChange={onReplaceChange}
      />
    </div>
  )
}
