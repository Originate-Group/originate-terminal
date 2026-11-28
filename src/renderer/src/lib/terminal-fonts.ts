// Terminal font choices, ordered easiest-to-read first.
// Web fonts are self-hosted in assets/fonts (see @font-face rules in app.css).

export type TerminalFontId = 'atkinson' | 'plex' | 'jetbrains' | 'menlo'

export interface TerminalFontOption {
  id: TerminalFontId
  label: string
  description: string
  family: string
}

export const TERMINAL_FONT_OPTIONS: TerminalFontOption[] = [
  {
    id: 'atkinson',
    label: 'Atkinson Hyperlegible Mono',
    description: 'Built for legibility, look-alike characters kept distinct',
    family: '"Atkinson Hyperlegible Mono"'
  },
  {
    id: 'plex',
    label: 'IBM Plex Mono',
    description: 'Open, friendly shapes with generous spacing',
    family: '"IBM Plex Mono"'
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono',
    description: 'Tall, compact letters (original default)',
    family: '"JetBrains Mono"'
  },
  {
    id: 'menlo',
    label: 'Menlo',
    description: 'macOS system monospace',
    family: 'Menlo'
  }
]

export const DEFAULT_TERMINAL_FONT: TerminalFontId = 'jetbrains'

export function isTerminalFontId(value: unknown): value is TerminalFontId {
  return TERMINAL_FONT_OPTIONS.some((opt) => opt.id === value)
}

export function terminalFontStack(id: TerminalFontId): string {
  const opt = TERMINAL_FONT_OPTIONS.find((o) => o.id === id)
  return `${opt?.family ?? 'Menlo'}, Menlo, monospace`
}

// xterm measures and rasterises glyphs straight away, so the font file must be
// loaded first or it renders (and caches) the fallback font instead.
// Sample text covers both the latin and latin-ext subsets.
export async function loadTerminalFont(id: TerminalFontId): Promise<void> {
  const family = TERMINAL_FONT_OPTIONS.find((o) => o.id === id)?.family
  if (!family) return
  try {
    await Promise.all([
      document.fonts.load(`13px ${family}`, 'aĀ'),
      document.fonts.load(`bold 13px ${family}`, 'aĀ')
    ])
  } catch {
    // Fallback stack still renders
  }
}
