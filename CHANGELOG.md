# Changelog

## 0.0.3

- Polish the Marketplace listing with an original icon, concise description, and clearer setup and usage guidance.
- No changes to tracking, untracking, or worktree validation from 0.0.2.

## 0.0.2

- Handle selected paths literally when adding or removing tracked files.
- Restrict the preview to local Linux/macOS desktop and home-root yadm repositories.
- Track and stop tracking individual files only; show exact paths before removal,
  and retain local bytes, including untracking already-deleted files. Reject mixed invalid selections.
- Show missing-yadm, uninitialized repository, and empty-tree guidance.
- Declare desktop and workspace trust requirements, and document local hooks.
- Update the packaging toolchain.

## 0.0.1 - 2026-09-02

- Added a hierarchical view of yadm-tracked files.
- Added commands to track files and stop tracking files without deleting them.
- Added safe refresh integration with VS Code's built-in Git provider.
