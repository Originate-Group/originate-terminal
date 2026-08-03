# Originate Terminal

A desktop terminal for running AI coding sessions across many projects at once. Built by [Originate](https://weareoriginate.com) to manage Claude Code sessions without juggling terminal windows, and released as open source.

- Tabbed sessions with a folder sidebar. Pick your code directory once and every new tab starts there.
- Split panes: up to four terminals per tab (`Cmd+D` right, `Cmd+Shift+D` down), and tabs can be merged into one split view.
- Knows what's running: each pane detects its AI CLI (Claude Code, Codex, Gemini, Aider) and shows it.
- Notifications with sound when a background session finishes and needs you.
- Full session restore on relaunch, including terminal scrollback.
- Interface scale, terminal font size, and line height settings.

## Install

### macOS

1. Download the latest `.dmg` from [Releases](../../releases/latest).
2. Open it and drag **Originate Terminal** into Applications.
3. The app is not notarised by Apple, so macOS will block the first launch ("Apple could not verify..." or "app is damaged"). Clear it once in Terminal:

   ```bash
   xattr -cr "/Applications/Originate Terminal.app"
   ```

   Then launch normally from Applications or Spotlight. You only need to do this once.

### Windows

1. Download the latest `.exe` installer from [Releases](../../releases/latest).
2. If SmartScreen appears, click **More info**, then **Run anyway**.

### Linux

Download the `.AppImage` from [Releases](../../releases/latest), then:

```bash
chmod +x originate-terminal-*.AppImage
./originate-terminal-*.AppImage
```

### Prerequisite: an AI CLI

The app hosts real terminals, so you need at least one AI CLI installed. For Claude Code:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

or with Homebrew: `brew install --cask claude-code`. The in-app help panel walks through this too.

## Build from source

Requires Node.js 22+.

```bash
git clone https://github.com/Originate-Group/originate-terminal.git
cd originate-terminal
npm install
npm run dev          # run in development
npm run build:mac    # or build:win / build:linux to package
```

## License

[MIT](LICENSE)
