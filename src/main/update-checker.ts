import { app, BrowserWindow, net } from 'electron'
import { gt, valid, clean } from 'semver'

interface GitHubRelease {
  tag_name: string
  name: string
  body: string
  html_url: string
  assets: Array<{
    name: string
    browser_download_url: string
  }>
}

export interface UpdateInfo {
  version: string
  currentVersion: string
  releaseUrl: string
  releaseNotes: string
  downloadUrl?: string
}

function getPlatformAssetSuffix(): string {
  switch (process.platform) {
    case 'darwin':
      return '.dmg'
    case 'win32':
      return '-setup.exe'
    case 'linux':
      return '.AppImage'
    default:
      return ''
  }
}

const GITHUB_OWNER = 'Originate-Group'
const GITHUB_REPO = 'originate-terminal'
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000 // 4 hours

export class UpdateChecker {
  private win: BrowserWindow
  private initialTimeout: ReturnType<typeof setTimeout> | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(win: BrowserWindow) {
    this.win = win
  }

  start(): void {
    // Check shortly after launch (30s delay to not block startup)
    this.initialTimeout = setTimeout(() => {
      this.check()
      // Then check periodically
      this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS)
    }, 30_000)
  }

  stop(): void {
    if (this.initialTimeout) {
      clearTimeout(this.initialTimeout)
      this.initialTimeout = null
    }
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  async check(): Promise<UpdateInfo | null> {
    try {
      const response = await net.fetch(
        `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `OriginateTerminal/${app.getVersion()}`
          }
        }
      )

      if (!response.ok) return null

      const release: GitHubRelease = await response.json()
      const remoteVersion = clean(release.tag_name) ?? release.tag_name.replace(/^v/, '')
      const localVersion = app.getVersion()

      if (!valid(remoteVersion) || !gt(remoteVersion, localVersion)) {
        return null
      }

      // Releases can carry one installer per CPU architecture: prefer ours
      const suffix = getPlatformAssetSuffix()
      const candidates = suffix ? release.assets.filter((a) => a.name.endsWith(suffix)) : []
      const platformAsset =
        candidates.find((a) => a.name.includes(process.arch)) ??
        (candidates.length === 1 ? candidates[0] : undefined)

      const info: UpdateInfo = {
        version: remoteVersion,
        currentVersion: localVersion,
        releaseUrl: release.html_url,
        releaseNotes: release.body || '',
        downloadUrl: platformAsset?.browser_download_url
      }

      // Notify renderer
      if (!this.win.isDestroyed()) {
        this.win.webContents.send('update:available', info)
      }

      return info
    } catch {
      // Network errors are expected (offline, rate limited)
      return null
    }
  }
}
