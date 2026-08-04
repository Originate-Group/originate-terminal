import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Plus,
  X,
  Globe,
  ExternalLink,
  PanelRightClose
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/stores/app-store'
import type { Tab } from '@/stores/app-store'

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
  // src set once per browser tab; navigation happens via loadURL so React
  // re-renders never reset the guest page
  const initialUrlsRef = useRef(new Map<string, string>())

  const activeBt = browser?.tabs.find((bt) => bt.id === browser.activeTabId)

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

  const wireWebview = useCallback(
    (browserTabId: string, el: WebviewElement | null) => {
      const map = webviewsRef.current
      if (!el) {
        map.delete(browserTabId)
        return
      }
      if (map.get(browserTabId) === el) return
      map.set(browserTabId, el)

      el.addEventListener('page-title-updated', (e) => {
        const title = (e as Event & { title: string }).title
        if (title) updateBrowserTab(tab.id, browserTabId, { title })
      })
      const onNavigate = (e: Event): void => {
        const url = (e as Event & { url: string }).url
        if (url) updateBrowserTab(tab.id, browserTabId, { url })
      }
      el.addEventListener('did-navigate', onNavigate)
      el.addEventListener('did-navigate-in-page', (e) => {
        if ((e as Event & { isMainFrame: boolean }).isMainFrame) onNavigate(e)
      })
      el.addEventListener('did-fail-load', (e) => {
        const { errorCode, errorDescription, validatedURL, isMainFrame } = e as Event & {
          errorCode: number
          errorDescription: string
          validatedURL: string
          isMainFrame: boolean
        }
        // -3 = ERR_ABORTED (normal during redirects/cancelled loads)
        if (!isMainFrame || errorCode === -3) return
        toast.error(`Page failed to load: ${errorDescription || errorCode}`, {
          description: validatedURL
        })
      })
    },
    [tab.id, updateBrowserTab]
  )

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

      {/* Webviews: all kept mounted so pages survive tab switches */}
      <div className="relative flex-1 min-h-0">
        {browser.tabs.map((bt) => {
          if (!initialUrlsRef.current.has(bt.id)) {
            initialUrlsRef.current.set(bt.id, bt.url)
          }
          const isActive = bt.id === browser.activeTabId
          return (
            <webview
              key={bt.id}
              ref={(el) => wireWebview(bt.id, el as WebviewElement | null)}
              src={initialUrlsRef.current.get(bt.id)}
              partition="persist:inapp-browser"
              allowpopups
              className="absolute inset-0 w-full h-full bg-white"
              style={isActive ? {} : { visibility: 'hidden', pointerEvents: 'none' }}
            />
          )
        })}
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
