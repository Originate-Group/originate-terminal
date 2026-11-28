import { ipcMain } from 'electron'
import { mkdir, stat, writeFile } from 'fs/promises'
import { join, resolve } from 'path'

export interface ObservationPoint {
  x: number
  y: number
}

export interface ObservationSavePayload {
  projectRoot: string
  page: string
  title: string
  points: ObservationPoint[]
  viewport: { width: number; height: number }
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : 0
}

export function registerObservationHandlers(): void {
  ipcMain.handle('observation:save', async (_event, payload: ObservationSavePayload) => {
    const root = resolve(payload.projectRoot)
    const rootStat = await stat(root).catch(() => null)
    if (!rootStat?.isDirectory()) throw new Error(`Project folder not found: ${root}`)
    if (!Array.isArray(payload.points) || payload.points.length < 2) {
      throw new Error('The observation has no visible mark')
    }

    const capturedAt = new Date().toISOString()
    const observation = {
      capturedAt,
      page: String(payload.page || 'about:blank'),
      title: String(payload.title || 'Untitled'),
      viewport: {
        width: safeNumber(payload.viewport.width),
        height: safeNumber(payload.viewport.height)
      },
      points: payload.points.slice(0, 5000).map((point) => ({
        x: safeNumber(point.x),
        y: safeNumber(point.y)
      }))
    }

    const outputDir = join(root, 'observations')
    const observationName = `${capturedAt.replace(/[:.]/g, '-')}.json`
    const content = JSON.stringify(observation, null, 2) + '\n'
    await mkdir(outputDir, { recursive: true })
    await Promise.all([
      writeFile(join(outputDir, observationName), content, 'utf8'),
      writeFile(join(outputDir, 'latest.json'), content, 'utf8')
    ])

    return {
      observationPath: `observations/${observationName}`,
      latestObservationPath: 'observations/latest.json'
    }
  })
}
