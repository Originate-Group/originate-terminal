// Methods on Electron's <webview> element used by the in-app browser.
// React's own types cover the JSX attributes (src, partition, allowpopups);
// this avoids importing electron types into the sandboxed renderer build.
interface WebviewElement extends HTMLElement {
  loadURL(url: string): Promise<void>
  getURL(): string
  getTitle(): string
  goBack(): void
  goForward(): void
  canGoBack(): boolean
  canGoForward(): boolean
  reload(): void
  stop(): void
  isLoading(): boolean
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>
}
