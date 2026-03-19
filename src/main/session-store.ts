import { app } from 'electron'
import { readFileSync, writeFileSync, writeFile, renameSync, rename } from 'fs'
import { join } from 'path'

export interface SerializedTab {
  id: string
  label: string
  cwd: string
  sidebarRoot: string
  scrollback: string // from @xterm/addon-serialize
  cols: number // terminal dimensions at save time
  rows: number
}

export interface SessionData {
  version: 1
  tabs: SerializedTab[]
  activeTabId: string | null
  sidebarExpandedPaths: Record<string, string[]>
}

export class SessionStore {
  private filePath: string
  private tempPath: string

  constructor() {
    this.filePath = join(app.getPath('userData'), 'session.json')
    this.tempPath = this.filePath + '.tmp'
  }

  load(): SessionData | null {
    try {
      const raw = readFileSync(this.filePath, 'utf-8')
      const data = JSON.parse(raw) as SessionData
      if (data.version !== 1) return null
      return data
    } catch {
      return null // File doesn't exist or is corrupt
    }
  }

  save(data: SessionData): void {
    writeFileSync(this.tempPath, JSON.stringify(data, null, 2), 'utf-8')
    renameSync(this.tempPath, this.filePath)
  }

  saveAsync(data: SessionData): void {
    const json = JSON.stringify(data, null, 2)
    writeFile(this.tempPath, json, 'utf-8', (err) => {
      if (err) {
        console.error('SessionStore: async write failed', err)
        return
      }
      rename(this.tempPath, this.filePath, (renameErr) => {
        if (renameErr) {
          console.error('SessionStore: async rename failed', renameErr)
        }
      })
    })
  }
}
