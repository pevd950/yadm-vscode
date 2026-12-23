# Yadm Manager

**Your dotfiles, right in VS Code.**

Browse the files you already manage with [yadm](https://yadm.io/), add individual
files to its index, and stop tracking files without deleting your local copies.
The extension does not ask Git to scan every untracked file in your home
directory.

> **Preview:** For local desktop VS Code on Linux and macOS, with an initialized
> yadm repository whose worktree is your home directory.

## What you can do

- **Browse your dotfiles.** Open **Yadm Tracked Files** in the Explorer to see
  your tracked files in a familiar folder tree. Click a file to open it.
- **Track individual files.** Select one or more files in the Explorer, or open
  a file in the editor, and run **Yadm: Track with Yadm**.
- **Stop tracking, keep the files.** Run **Yadm: Stop Tracking with Yadm...** on
  selected tracked files and review the exact paths before confirming. Local
  files stay in place; tracked entries for already-deleted files can be removed
  from the index too.
- **Refresh when you need to.** Use the refresh action in the tracked-files view.
  Tracking and untracking also refresh VS Code's built-in Git Source Control
  view.

## Get started

1. Install and initialize [yadm](https://yadm.io/) independently; this extension
   does not initialize a repository for you.
2. Install **Yadm Manager** in local desktop VS Code 1.85 or newer.
3. Open a trusted local workspace, then expand **Yadm Tracked Files** in the
   Explorer. If the view reports a prerequisite, check your yadm installation
   and configured home worktree.
4. Use the Explorer context menu or the Command Palette to track and stop
   tracking individual files.

## Designed for a local home worktree

The preview deliberately limits operations to individual files in a yadm home
worktree. Folder staging and linked-folder traversal are rejected; a symlink
file itself can be tracked. Untracking folders and untracked selections is
rejected.

Selected paths are passed directly to yadm without invoking a shell. A
non-default worktree is rejected before forwarding a tracking or listing Git
command. Opening the tracked-files view runs yadm to verify your worktree and
list tracked files; yadm can run your configured local hooks, including during
introspection. Stop Tracking uses non-recursive `yadm rm --cached` after
confirmation.

**Supported:** local desktop VS Code 1.85+ on Linux or macOS. Automated
installed-extension tests run on Linux; they do not yet cover macOS.

**Not supported in this preview:** Remote SSH, WSL, dev containers, native
Windows, browser-only, virtual, or untrusted workspaces.

## Configuration

`yadm.executablePath` optionally sets the yadm executable. When empty, the
extension uses `git.path` if it points to yadm, then falls back to `yadm` on
`PATH`.

If you also want to use VS Code's built-in Source Control UI with yadm, create a
dedicated VS Code profile and set these profile settings:

```json
{
  "git.path": "/path/to/yadm",
  "git.untrackedChanges": "hidden"
}
```

Hiding untracked changes is important because otherwise VS Code runs
`git status -uall` across your entire home directory. New files can still be
added using **Yadm: Track with Yadm**.

## Installation and feedback

Install from the VS Code Marketplace when available. [GitHub releases](https://github.com/pevd950/yadm-vscode/releases)
also provide a VSIX and checksum. You can install a downloaded VSIX in a
specific profile:

```bash
code --profile Dotfiles --install-extension yadm-vscode-0.0.3.vsix
```

Found a problem? [Open an issue](https://github.com/pevd950/yadm-vscode/issues)
with your VS Code version, yadm version, operating system, and a reproducible
example that does not contain your private configuration files.

## Development

Use Node.js 22.13 or later on the 22.x line, or Node.js 24 or later, for
development and packaging. This does not change the extension's VS Code
compatibility.

```bash
npm ci
npm run compile
npm run lint
npm run test:core # Requires yadm on PATH; disposable home
npm test
npm run package
```

On Linux with yadm and Xvfb available, install and smoke-test a packaged VSIX
in a disposable VS Code profile and yadm home:

```bash
npm run package -- --out yadm-vscode.vsix
xvfb-run -a npm run test:vsix -- yadm-vscode.vsix stable 1.85.2
```
