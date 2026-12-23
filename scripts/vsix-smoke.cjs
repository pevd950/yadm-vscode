const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');

async function run() {
  const extension = vscode.extensions.getExtension('pevd950.yadm-vscode');
  assert.ok(extension, 'Marketplace identity must resolve after VSIX installation');
  assert.equal(extension.packageJSON.version, process.env.YADM_SMOKE_VERSION);
  assert.equal(path.dirname(extension.extensionPath), process.env.YADM_SMOKE_EXTENSIONS);
  await extension.activate();
  assert.ok(extension.isActive);

  const commands = await vscode.commands.getCommands();
  for (const id of ['yadm.refreshTrackedFiles', 'yadm.track', 'yadm.stopTracking']) {
    assert.ok(commands.includes(id), `Missing installed command ${id}`);
  }

  const home = os.homedir();
  const tracked = 'workspace/sample config.txt';
  const file = path.join(home, tracked);
  fs.writeFileSync(file, 'disposable extension smoke fixture\n');
  await vscode.commands.executeCommand('yadm.track', vscode.Uri.file(file));
  const env = { ...process.env };
  delete env.GIT_GLOB_PATHSPECS;
  delete env.GIT_ICASE_PATHSPECS;
  const staged = execFileSync('yadm', ['ls-files', '-z'], { cwd: home, encoding: 'utf8', env });
  assert.deepEqual(staged.split('\0').filter(Boolean), [tracked]);
  await vscode.commands.executeCommand('yadm.refreshTrackedFiles');
  // Exercise mutation service from the actual installed VSIX, not the source checkout.
  const { YadmWorkspace } = require(path.join(extension.extensionPath, 'out', 'yadm.js'));
  await require('./verify-yadm-core.cjs').verify(YadmWorkspace, home);
  console.log(`PASS: installed yadm Manager ${extension.packageJSON.version} in VS Code ${vscode.version}; activated, registered commands, tracked a file, refreshed`);
}

exports.run = run;
