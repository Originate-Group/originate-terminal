import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Plus,
  X,
  Globe,
  ExternalLink,
  PanelRightClose,
  Pencil
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/stores/app-store'
import type { Tab } from '@/stores/app-store'
import {
  CANCEL_OBSERVATION_SCRIPT,
  parseObservationMessage,
  START_OBSERVATION_SCRIPT,
  type ObservationMessage
} from './observation'

// Turn address-bar input into a loadable URL: schemes pass through, absolute
// paths become file://, bare domains get https://, anything else is a search.
export function normalizeUrl(input: string): string {
  const t = input.trim()
  if (!t) return 'about:blank'
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return t
  if (t.startsWith('/')) return 'file://' + encodeURI(t)
  if (/^localhost(:\d+)?([/?#]|$)/.test(t)) return 'http://' + t
  if (!t.includes(' ') && t.includes('.')) return 'https://' + t
  return 'https://www.google.com/search?q=' + encodeURIComponent(t)
}

function displayUrl(url: string): string {
  return url === 'about:blank' ? '' : url
}

// In-app browser panel for one working tab: its own tab strip, address bar,
// and one persistent <webview> per browser tab.
export function BrowserPanel({ tab }: { tab: Tab }) {
  const browser = tab.browser
  const setActiveBrowserTab = useAppStore((s) => s.setActiveBrowserTab)
  const addBrowserTab = useAppStore((s) => s.addBrowserTab)
  const closeBrowserTab = useAppStore((s) => s.closeBrowserTab)
  const updateBrowserTab = useAppStore((s) => s.updateBrowserTab)
  const toggleTabBrowser = useAppStore((s) => s.toggleTabBrowser)

  const webviewsRef = useRef(new Map<string, WebviewElement>())
  const webviewCleanupsRef = useRef(new Map<string, () => void>())
  // src set once per browser tab; navigation happens via loadURL so React
  // re-renders never reset the guest page
  const initialUrlsRef = useRef(new Map<string, string>())

  const activeBt = browser?.tabs.find((bt) => bt.id === browser.activeTabId)
  const activeBrowserTabId = activeBt?.id

  // Address bar: mirrors the active tab's URL unless the user is typing
  const [addressValue, setAddressValue] = useState(() => displayUrl(activeBt?.url ?? ''))
  const [addressFocused, setAddressFocused] = useState(false)
  const addressRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!addressFocused) setAddressValue(displayUrl(activeBt?.url ?? ''))
  }, [activeBt?.id, activeBt?.url, addressFocused])

  // Focus the address bar on blank tabs (new-tab flow)
  useEffect(() => {
    if (activeBt?.url === 'about:blank') {
      requestAnimationFrame(() => addressRef.current?.focus())
    }
  }, [activeBt?.id, activeBt?.url])

  // Observation mode draws inside the guest page. That makes the mark visible
  // to browser inspection instead of requiring a saved screenshot.
  const [annotating, setAnnotating] = useState(false)
  const canAnnotate = !!activeBt && activeBt.url !== 'about:blank'

  const observationMessageRef = useRef<(browserTabId: string, message: ObservationMessage) => void>(
    () => {}
  )
  observationMessageRef.current = (browserTabId, message) => {
    // Any page can console.log the marker, so only accept one while the user
    // is actually drawing; otherwise a site could write files into the project
    if (!annotating) return
    const state = useAppStore.getState()
    const currentTab = state.tabs.find((candidate) => candidate.id === tab.id)
    if (state.activeTabId !== tab.id || currentTab?.browser?.activeTabId !== browserTabId) {
      return
    }
    setAnnotating(false)
    if (message.type === 'cancelled') return

    void window.api
      .observationSave({
        projectRoot: currentTab.sidebarRoot,
        page: message.page,
        title: message.title,
        points: message.points,
        viewport: message.viewport
      })
      .then((result) => {
        toast.success('Observation marked', {
          description: `Visible on the page · ${result.latestObservationPath}`
        })
      })
      .catch((err) => {
        toast.error('Could not record observation', {
          description: err instanceof Error ? err.message : String(err)
        })
      })
  }

  const startObservation = (): void => {
    if (!activeBt || !canAnnotate) return
    const el = webviewsRef.current.get(activeBt.id)
    if (!el) return
    setAnnotating(true)
    el.executeJavaScript(START_OBSERVATION_SCRIPT).catch((err) => {
      setAnnotating(false)
      toast.error('Could not start observation mode', {
        description: err instanceof Error ? err.message : String(err)
      })
    })
  }

  const cancelObservation = (): void => {
    if (activeBt) {
      webviewsRef.current
        .get(activeBt.id)
        ?.executeJavaScript(CANCEL_OBSERVATION_SCRIPT)
        .catch(() => {})
    }
    setAnnotating(false)
  }

  const toggleAnnotation = (): void => {
    if (annotating) cancelObservation()
    else startObservation()
  }

  // Do not leave a click-blocking drawing layer behind when switching page
  // or browser tab. Completed marks are intentionally preserved.
  useEffect(() => {
    const browserTabId = activeBt?.id
    return () => {
      if (browserTabId) {
        webviewsRef.current
          .get(browserTabId)
          ?.executeJavaScript(CANCEL_OBSERVATION_SCRIPT)
          .catch(() => {})
      }
      setAnnotating(false)
    }
  }, [activeBt?.id, activeBt?.url])

  // The application-menu accelerator also fires while a webview has focus.
  useEffect(() => {
    return window.api.onToggleBrowserAnnotation(() => {
      const state = useAppStore.getState()
      if (state.activeTabId !== tab.id || !canAnnotate) return
      if (annotating) cancelObservation()
      else startObservation()
    })
  }, [activeBt?.id, annotating, canAnnotate, tab.id])

  const wireWebview = useCallback(
    (browserTabId: string, el: WebviewElement | null) => {
      const map = webviewsRef.current
      if (!el) {
        webviewCleanupsRef.current.get(browserTabId)?.()
        webviewCleanupsRef.current.delete(browserTabId)
        map.delete(browserTabId)
        return
      }
      if (map.get(browserTabId) === el) return

      // A ref can be replaced without an intermediate null callback. Remove
      // listeners from the old guest before wiring the replacement.
      webviewCleanupsRef.current.get(browserTabId)?.()
      map.set(browserTabId, el)

      const onTitleUpdated = (e: Event): void => {
        const title = (e as Event & { title: string }).title
        if (title) updateBrowserTab(tab.id, browserTabId, { title })
      }
      const onNavigate = (e: Event): void => {
        const url = (e as Event & { url: string }).url
        if (url) updateBrowserTab(tab.id, browserTabId, { url })
      }
      const onNavigateInPage = (e: Event): void => {
        if ((e as Event & { isMainFrame: boolean }).isMainFrame) onNavigate(e)
      }
      const onConsoleMessage = (e: Event): void => {
        const message = parseObservationMessage((e as Event & { message: string }).message)
        if (message) observationMessageRef.current(browserTabId, message)
      }
      const onFailLoad = (e: Event): void => {
        const { errorCode, errorDescription, validatedURL, isMainFrame } = e as Event & {
          errorCode: number
          errorDescription: string
          validatedURL: string
          isMainFrame: boolean
        }
        // -3 = ERR_ABORTED (normal during redirects/cancelled loads)
        if (!isMainFrame || errorCode === -3) return

        // Restored browser tabs all stay mounted so their pages survive tab
        // switches. A stopped dev server can therefore make several hidden
        // webviews fail together; only surface the failure the user can see.
        const state = useAppStore.getState()
        const currentTab = state.tabs.find((candidate) => candidate.id === tab.id)
        if (state.activeTabId !== tab.id || currentTab?.browser?.activeTabId !== browserTabId) {
          return
        }

        toast.error(`Page failed to load: ${errorDescription || errorCode}`, {
          description: validatedURL,
          // Electron can emit the same failure more than once for a single
          // navigation. Updating one toast keeps the app usable.
          id: `browser-load-error:${tab.id}:${browserTabId}`
        })
      }

      el.addEventListener('page-title-updated', onTitleUpdated)
      el.addEventListener('did-navigate', onNavigate)
      el.addEventListener('did-navigate-in-page', onNavigateInPage)
      el.addEventListener('console-message', onConsoleMessage)
      el.addEventListener('did-fail-load', onFailLoad)

      webviewCleanupsRef.current.set(browserTabId, () => {
        el.removeEventListener('page-title-updated', onTitleUpdated)
        el.removeEventListener('did-navigate', onNavigate)
        el.removeEventListener('did-navigate-in-page', onNavigateInPage)
        el.removeEventListener('console-message', onConsoleMessage)
        el.removeEventListener('did-fail-load', onFailLoad)
      })
    },
    [tab.id, updateBrowserTab]
  )

  const setActiveWebviewRef = useCallback(
    (el: WebviewElement | null) => {
      if (activeBrowserTabId) wireWebview(activeBrowserTabId, el)
    },
    [activeBrowserTabId, wireWebview]
  )

  // The ref callback normally performs this cleanup. Keep an unmount fallback
  // so no guest listener can retain the BrowserPanel after a workspace switch.
  useEffect(() => {
    return () => {
      for (const cleanup of webviewCleanupsRef.current.values()) cleanup()
      webviewCleanupsRef.current.clear()
      webviewsRef.current.clear()
    }
  }, [])

  if (!browser?.open) return null

  const navigate = (input: string): void => {
    if (!activeBt) return
    const url = normalizeUrl(input)
    updateBrowserTab(tab.id, activeBt.id, { url })
    webviewsRef.current.get(activeBt.id)?.loadURL(url)
  }

  const activeWebview = activeBt ? webviewsRef.current.get(activeBt.id) : undefined

  return (
    <div className="flex flex-col h-full min-w-0 bg-background border-l border-border">
      {/* Browser tab strip */}
      <div className="flex items-center h-8 bg-muted/50 border-b border-border overflow-x-auto tab-bar-scroll shrink-0">
        {browser.tabs.map((bt) => {
          const isActive = bt.id === browser.activeTabId
          return (
            <button
              key={bt.id}
              className={`group flex items-center gap-1.5 px-2.5 h-full text-xs shrink-0 max-w-44 transition-colors border-b-2 ${
                isActive
                  ? 'bg-background text-foreground border-accent'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50 border-transparent'
              }`}
              onClick={() => setActiveBrowserTab(tab.id, bt.id)}
              title={bt.url}
            >
              <Globe className="size-3 shrink-0 opacity-60" />
              <span className="truncate">{bt.title || 'New Tab'}</span>
              <span
                className={`inline-flex items-center justify-center rounded-sm p-0.5 ${
                  isActive
                    ? 'opacity-60 hover:opacity-100 hover:bg-muted'
                    : 'opacity-0 group-hover:opacity-60 hover:!opacity-100 hover:bg-muted'
                }`}
                onClick={(e) => {
                  e.stopPropagation()
                  closeBrowserTab(tab.id, bt.id)
                }}
                role="button"
                tabIndex={-1}
              >
                <X className="size-3" />
              </span>
            </button>
          )
        })}
        <button
          className="flex items-center justify-center shrink-0 w-7 h-full text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => addBrowserTab(tab.id)}
          title="New browser tab"
        >
          <Plus className="size-3.5" />
        </button>
        <div className="flex-1" />
        <button
          className="flex items-center justify-center shrink-0 w-7 h-full text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => toggleTabBrowser(tab.id)}
          title="Close browser panel"
        >
          <PanelRightClose className="size-3.5" />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-1 px-1.5 py-1 border-b border-border shrink-0">
        <button
          className="flex items-center justify-center size-6 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => activeWebview?.goBack()}
          title="Back"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <button
          className="flex items-center justify-center size-6 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => activeWebview?.goForward()}
          title="Forward"
        >
          <ArrowRight className="size-3.5" />
        </button>
        <button
          className="flex items-center justify-center size-6 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => activeWebview?.reload()}
          title="Reload"
        >
          <RotateCw className="size-3.5" />
        </button>
        <div className="w-px h-4 mx-0.5 bg-border shrink-0" />
        <button
          className={`flex items-center justify-center size-6 rounded-sm transition-colors ${
            annotating
              ? 'text-accent bg-accent/15'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
          }`}
          onClick={toggleAnnotation}
          disabled={!canAnnotate}
          title="Draw an observation (⌘⌥B)"
        >
          <Pencil className="size-3.5" />
        </button>
        <div className="w-px h-4 mx-0.5 bg-border shrink-0" />
        <input
          ref={addressRef}
          className="flex-1 min-w-0 h-6 px-2 rounded-sm bg-muted/50 border border-transparent focus:border-accent/50 focus:bg-background outline-none text-xs text-foreground placeholder:text-muted-foreground/60 transition-colors"
          placeholder="Search or enter address / file path"
          value={addressValue}
          onChange={(e) => setAddressValue(e.target.value)}
          onFocus={(e) => {
            setAddressFocused(true)
            e.target.select()
          }}
          onBlur={() => setAddressFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              navigate(addressValue)
              addressRef.current?.blur()
            }
            if (e.key === 'Escape') addressRef.current?.blur()
          }}
        />
        <button
          className="flex items-center justify-center size-6 rounded-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          onClick={() => {
            if (activeBt && activeBt.url !== 'about:blank') window.api.openExternal(activeBt.url)
          }}
          title="Open in default browser"
        >
          <ExternalLink className="size-3.5" />
        </button>
      </div>

      {/* Only the active page is mounted. Saved background pages keep their
          URL/title state without consuming a renderer process. */}
      <div className="relative flex-1 min-h-0">
        {activeBt && activeBt.url !== 'about:blank' && (() => {
          // Refresh the mount URL whenever a previously unmounted browser tab
          // becomes active, while navigation within a mounted guest continues
          // through loadURL and did-navigate.
          if (!webviewsRef.current.has(activeBt.id)) {
            initialUrlsRef.current.set(activeBt.id, activeBt.url)
          }
          return (
            <webview
              key={activeBt.id}
              ref={setActiveWebviewRef}
              src={initialUrlsRef.current.get(activeBt.id)}
              partition="persist:inapp-browser"
              allowpopups
              className="absolute inset-0 w-full h-full bg-white"
            />
          )
        })()}
        {/* Blank tab: dark empty state instead of a white about:blank guest */}
        {(browser.tabs.length === 0 || activeBt?.url === 'about:blank') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background text-muted-foreground">
            <Globe className="size-6 opacity-30" />
            <span className="text-xs">Search or enter an address above</span>
          </div>
        )}
      </div>
    </div>
  )
}
