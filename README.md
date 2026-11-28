# Originate Terminal

A desktop terminal for running AI coding sessions across many projects at once. Built by [Originate](https://weareoriginate.com) to manage Claude Code sessions without juggling terminal windows, and released as open source.

- Tabbed sessions with a folder sidebar. Pick your code directory once and every new tab starts there.
- Named projects with their own tab sets, switched from the sidebar.
- Split panes: up to four terminals per tab (`Cmd+D` right, `Cmd+Shift+D` down), and tabs can be merged into one split view.
- In-app browser beside each terminal (`Cmd+Shift+B`) with its own tabs, for localhost dev servers, docs, and reports.
- Knows what's running: each pane detects its AI CLI (Claude Code, Codex, Gemini, Aider) and shows it.
- Notifications with sound when a background session finishes and needs you.
- Full session restore on relaunch, including terminal scrollback.
- Interface scale, terminal font size, and line height settings.

## Install

### macOS

1. Download the latest `.dmg` from [Releases](../../releases/latest): `arm64` for Apple Silicon (M1 and later), `x64` for Intel Macs.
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

The app hosts real terminals, so you need at least one AI CLI installed. It checks for Claude Code on launch; if you use a different CLI, choose **Continue Without It**. For Claude Code:

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

or with Homebrew: `brew install --cask claude-code`. The in-app help panel walks through this too.

## The in-app browser and AI sessions

Each tab can open a browser panel next to the terminal (globe icon in the tab bar, or `Cmd+Shift+B`), with its own tabs, address bar, and support for web pages, localhost servers, HTML files, and PDFs.

Shells spawned by the app are wired into it automatically, no configuration needed:

- Clicking a URL in terminal output opens it in the panel (`Cmd+click` for your system browser).
- `open <url>` and `open <document>` route to the panel on macOS; apps, folders, and flags still use the real `open`.
- `appopen <url-or-file>` opens anything in the panel explicitly, and `$BROWSER` is set to it for CLIs that honour it.

This works when AI CLIs like Claude Code run those commands too. The transport is a local socket, so it works even when a tool captures command output. To make Claude Code open documents proactively, add the snippet from the in-app help panel to your `~/.claude/CLAUDE.md`.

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
