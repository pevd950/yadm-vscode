# Publishing

## GitHub release

Update `package.json` and `package-lock.json` together and update
`CHANGELOG.md` in the release-prep PR. For example, run
`npm version patch --no-git-tag-version` if the new version was not already set.
After the PR passes and is merged, tag the reviewed commit on `main`:

```bash
version=$(node -p "require('./package.json').version")
git tag -a "v$version" -m "Release v$version"
git push origin "refs/tags/v$version"
```

The Release workflow checks the tag and commit, packages the VSIX, smoke-tests
that exact file, and attaches it and its SHA-256 checksum to a GitHub release.
It does not publish to Marketplace.

## VS Code Marketplace

1. Sign in at https://marketplace.visualstudio.com/manage and verify you have
   access to the permanent `pevd950` publisher.
2. Download the approved GitHub release VSIX and its checksum, then verify the
   file before uploading it. In the publisher portal, use **New extension** to
   upload that exact VSIX. Manual upload does not require a PAT.
3. After Marketplace validation, install into the intended VS Code profile and
   verify the extension version:

   ```bash
   code --profile Dotfiles --install-extension pevd950.yadm-vscode --force
   code --profile Dotfiles --list-extensions --show-versions
   ```

For future automation, use
[GitHub Actions Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing)
in a separate, approval-gated workflow. Give only the publishing job
`id-token: write` and publish the verified VSIX (replace the example filename for later releases):

```bash
npx --no-install vsce publish --oidc --packagePath ./yadm-vscode-0.0.2.vsix
```

Global Azure DevOps PATs were retired on December 1, 2026.
