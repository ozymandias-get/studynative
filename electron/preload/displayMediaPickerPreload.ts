import { contextBridge, ipcRenderer } from 'electron'

/**
 * Read the dynamic channel names passed via additionalArguments.
 * Each picker window gets its own isolated channels so multiple
 * pickers cannot collide if opened concurrently.
 */
const argPrefix = '--picker-ch-'
const readChannelArg = (name: string): string | undefined => {
  const prefix = `${argPrefix}${name}=`
  const value = process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length)
  return value && value.length > 0 ? value : undefined
}
const selectCh = readChannelArg('select')
const cancelCh = readChannelArg('cancel')
const sourcesCh = readChannelArg('sources')

// Fallback to static names (shouldn't happen in normal operation).
const SELECT = selectCh ?? 'display-media-picker:select'
const CANCEL = cancelCh ?? 'display-media-picker:cancel'
const SOURCES = sourcesCh ?? 'display-media-picker:sources'

type SourceRow = { id: string; name: string; thumbnailDataUrl: string }

contextBridge.exposeInMainWorld('displayMediaPicker', {
  onSources: (sourcesCallback: (sources: SourceRow[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, sources: SourceRow[]) => {
      sourcesCallback(sources)
    }
    ipcRenderer.once(SOURCES, listener)
    return () => {
      ipcRenderer.removeListener(SOURCES, listener)
    }
  },
  select: (index: number) => {
    if (!Number.isInteger(index) || index < 0) return
    ipcRenderer.send(SELECT, index)
  },
  cancel: () => ipcRenderer.send(CANCEL)
})
