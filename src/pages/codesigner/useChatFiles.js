import { useCallback, useRef, useState } from 'react'
import { coDesignerApi } from '../../services/accountsApi'
import { MAX_FILES, MAX_FILE_MB } from './codesigner'

// The files waiting to go with the next message.
// -> { files, add(FileList), remove(key), take(), restore(files), busy, error }
export function useChatFiles() {
  const [files, setFiles] = useState([])   // { key, name, status: uploading | ready, id, kind, pages, total_pages }
  const [error, setError] = useState('')
  const next = useRef(0)
  const live = useRef([])                  // the current list, for code that runs after an upload
  const put = useCallback((fn) => { live.current = fn(live.current); setFiles(live.current) }, [])

  const add = useCallback(async (list) => {
    const chosen = Array.from(list || [])
    if (!chosen.length) return
    const room = MAX_FILES - live.current.length
    setError(chosen.length > room ? `Up to ${MAX_FILES} files can go with one message.` : '')
    await Promise.all(chosen.slice(0, Math.max(0, room)).map(async (file) => {
      if (file.size > MAX_FILE_MB * 1024 * 1024) { setError(`${file.name}: files can be up to ${MAX_FILE_MB} MB.`); return }
      const key = `f${next.current++}`
      const name = file.name || 'Pasted picture.png'
      put((l) => [...l, { key, name, status: 'uploading' }])
      try {
        const done = await coDesignerApi.attach(file, name)
        // removed while it was uploading: take it back
        if (!live.current.some((f) => f.key === key)) { coDesignerApi.detach(done.id).catch(() => {}); return }
        put((l) => l.map((f) => f.key === key ? { ...f, ...done, status: 'ready' } : f))
      } catch (e) {
        put((l) => l.filter((f) => f.key !== key))
        setError(`${name}: ${e.message}`)
      }
    }))
  }, [put])

  const remove = useCallback((key) => {
    const f = live.current.find((x) => x.key === key)
    put((l) => l.filter((x) => x.key !== key))
    if (f?.id) coDesignerApi.detach(f.id).catch(() => {})
  }, [put])
  const take = useCallback(() => { const now = live.current; put(() => []); setError(''); return now }, [put])
  const restore = useCallback((l) => put(() => l), [put])

  return { files, add, remove, take, restore, error, busy: files.some((f) => f.status === 'uploading') }
}
