# Yadm Manager

Manage yadm-tracked dotfiles without asking Git to scan every untracked file in
your home directory.

> **Preview:** this release deliberately supports individual files in a local yadm home worktree.

## Requirements

- [yadm](https://yadm.io/) installed and initialized.
- Local desktop VS Code 1.85 or newer on Linux or macOS with yadm on PATH.
- The effective yadm worktree must be your home directory. A non-default root is
  rejected before forwarding a tracking or listing Git command. Yadm's own introspection may still run configured hooks.
- Remote SSH, WSL, dev containers, native Windows, browser-only, virtual and
  untrusted workspaces are not supported by this preview.
- Automated installed-extension testing uses Linux; macOS is not yet covered by
  that automated test.

## Features

- Browse tracked files in the **Yadm Tracked Files** Explorer view.
- Track selected individual Explorer files or the active editor with **Yadm: Track with Yadm**. Folder staging and linked-folder traversal are rejected; a symlink file itself can be tracked.
- Stop tracking selected individual tracked files while keeping them locally with **Yadm: Stop Tracking with Yadm**. Review the exact path list in the confirmation. Folder and untracked selections are rejected. Already-tracked files that have been deleted locally can still be untracked.
- Refresh the tracked-files tree on demand. Tracking and untracking also
  refresh VS Code's built-in Git Source Control view.

The extension always passes selected paths directly to yadm without invoking a
shell. It never runs a whole-home untracked-file scan. Opening the tracked-files
view runs yadm to check the configured worktree and list tracked files; yadm may
run your configured local hooks. Stop Tracking uses non-recursive
`yadm rm --cached` and requires confirmation. If yadm is missing or uninitialized,
the view explains the prerequisite; it never initializes or changes your setup
automatically.

## Configuration

`yadm.executablePath` optionally sets the yadm executable. When empty, the
extension uses `git.path` if it points to yadm, then falls back to `yadm` on
`PATH`.

To use VS Code's built-in Source Control UI with yadm as well, create a dedicated
VS Code profile and set these profile settings:

```json
{
	"git.path": "/path/to/yadm",
	"git.untrackedChanges": "hidden"
}
```

Hiding untracked changes is important because otherwise VS Code runs
`git status -uall` across the entire home directory. New files can still be
added with **Yadm: Track with Yadm**.

## Installation

Install from the VS Code Marketplace when available. GitHub releases also
contain a VSIX that can be installed into a specific profile:

```bash
code --profile Dotfiles --install-extension yadm-vscode-0.0.2.vsix
```

## Development

Use Node.js 22.13 or later on the 22.x line, or Node.js 24 or later,
for development and packaging. This does not change the extension’s VS Code compatibility.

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
