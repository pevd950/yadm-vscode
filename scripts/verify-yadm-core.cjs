const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function fixtureEnv(home) {
  return {
    ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'),
    XDG_DATA_HOME: path.join(home, '.local', 'share'), GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
}
function yadm(home, args) {
  const env = fixtureEnv(home);
  for (const key of ['GIT_GLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS', 'GIT_NOGLOB_PATHSPECS']) delete env[key];
  return execFileSync('yadm', args, { cwd: home, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
async function withHome(home, fn) {
  const fields = ['HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'];
  const before = Object.fromEntries(fields.map(key => [key, process.env[key]]));
  const next = fixtureEnv(home);
  for (const key of fields) process.env[key] = next[key];
  try { return await fn(); }
  finally {
    for (const key of fields) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
}

async function verify(YadmWorkspace, home) {
  const f = path.join(home, 'workspace', 'selected [x].txt');
  const other = path.join(home, 'workspace', 'selected x.txt');
  const dir = path.join(home, 'workspace', 'folder');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, 'keep local bytes\n');
  fs.writeFileSync(other, 'not selected\n');
  fs.writeFileSync(path.join(dir, 'child.txt'), 'never stage recursively\n');
  const linkedParent = path.join(home, 'linked-folder');
  fs.symlinkSync(dir, linkedParent);
  const core = new YadmWorkspace(home, 'yadm');
  const baseline = await core.list();
  await assert.rejects(core.track([f, dir]), /Select individual files, not folders/);
  assert.deepEqual(await core.list(), baseline, 'mixed selection must not be partially staged');
  await assert.rejects(core.track([path.join(linkedParent, 'child.txt')]), /linked folder/);
  await assert.rejects(core.track([path.dirname(home)]), /inside your home/);
  assert.equal(await core.track([f, f]), 1);
  assert.deepEqual(await core.list(), [...baseline, 'workspace/selected [x].txt'].sort());
  let asked = false;
  await assert.rejects(core.stopTracking([dir], async () => { asked = true; return true; }), /Select individual files, not folders/);
  assert.equal(asked, false);
  await assert.rejects(core.stopTracking([other], async () => { asked = true; return true; }), /already tracked/);
  assert.equal(asked, false);
  assert.equal(await core.stopTracking([f], async paths => {
    assert.deepEqual(paths, ['workspace/selected [x].txt']);
    return false;
  }), 0);
  assert.ok((await core.list()).includes('workspace/selected [x].txt'));
  // Revalidation must reject a file replaced with a directory during the modal.
  const backup = f + '.backup';
  try {
    await assert.rejects(core.stopTracking([f], async () => {
      fs.renameSync(f, backup);
      fs.mkdirSync(f);
      return true;
    }), /Select individual files, not folders/);
    assert.ok((await core.list()).includes('workspace/selected [x].txt'));
  } finally {
    if (fs.existsSync(backup)) {
      fs.rmdirSync(f);
      fs.renameSync(backup, f);
    }
  }
  assert.equal(await core.stopTracking([f], async paths => {
    assert.deepEqual(paths, ['workspace/selected [x].txt']);
    return true;
  }), 1);
  assert.deepEqual(await core.list(), baseline);
  assert.equal(fs.readFileSync(f, 'utf8'), 'keep local bytes\n');
  assert.equal(fs.readFileSync(other, 'utf8'), 'not selected\n');
  assert.equal(fs.readFileSync(path.join(dir, 'child.txt'), 'utf8'), 'never stage recursively\n');
  const link = path.join(home, 'workspace', 'link-to-file');
  fs.symlinkSync(other, link);
  assert.equal(await core.track([link]), 1);
  assert.ok((await core.list()).includes('workspace/link-to-file'));
  assert.ok(!(await core.list()).includes('workspace/selected x.txt'));
  assert.equal(await core.stopTracking([link], async () => true), 1);
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.deepEqual(await core.list(), baseline);

  const gone = path.join(home, 'workspace', 'gone.txt');
  const goneDir = path.join(home, 'workspace', 'gone-folder');
  const goneChild = path.join(goneDir, 'child.txt');
  fs.mkdirSync(goneDir);
  fs.writeFileSync(gone, 'deleted tracked file');
  fs.writeFileSync(goneChild, 'deleted tracked child');
  assert.equal(await core.track([gone, goneChild]), 2);
  fs.unlinkSync(gone);
  fs.unlinkSync(goneChild);
  fs.rmdirSync(goneDir);
  assert.equal(await core.stopTracking([gone, goneChild], async paths => {
    assert.deepEqual(paths, ['workspace/gone.txt', 'workspace/gone-folder/child.txt']);
    return true;
  }), 2);
  assert.deepEqual(await core.list(), baseline);
  assert.ok(!fs.existsSync(gone) && !fs.existsSync(goneDir));
  await assert.rejects(core.track([gone]), /Tracking requires existing files/);
  await assert.rejects(core.stopTracking([gone], async () => true), /already tracked/);

  const replacedDir = path.join(home, 'workspace', 'replaced-folder');
  const replacedChild = path.join(replacedDir, 'child.txt');
  const replacedNested = path.join(replacedDir, 'nested', 'child.txt');
  fs.mkdirSync(path.dirname(replacedNested), { recursive: true });
  fs.writeFileSync(replacedChild, 'previous tracked file');
  fs.writeFileSync(replacedNested, 'previous nested tracked file');
  assert.equal(await core.track([replacedChild, replacedNested]), 2);
  fs.rmSync(replacedDir, { recursive: true });
  fs.writeFileSync(replacedDir, 'replacement local file');
  assert.equal(await core.stopTracking([replacedChild, replacedNested], async paths => {
    assert.deepEqual(paths, ['workspace/replaced-folder/child.txt', 'workspace/replaced-folder/nested/child.txt']);
    return true;
  }), 2);
  assert.deepEqual(await core.list(), baseline);
  assert.equal(fs.readFileSync(replacedDir, 'utf8'), 'replacement local file');
  await assert.rejects(core.track([replacedChild]));
  await assert.rejects(core.stopTracking([replacedNested], async () => true), /already tracked/);

  const missing = new YadmWorkspace(home, path.join(home, 'missing-yadm'));
  await assert.rejects(missing.list(), /Install yadm/);
  const alternateHome = fs.mkdtempSync(path.join(os.tmpdir(), 'yadm-alternate-'));
  try {
    const alternate = path.join(alternateHome, 'alternate');
    fs.mkdirSync(alternate);
    fs.writeFileSync(path.join(alternateHome, 'file.txt'), 'home fixture\n');
    fs.writeFileSync(path.join(alternate, 'file.txt'), 'alternate fixture\n');
    await withHome(alternateHome, async () => {
      const alt = new YadmWorkspace(alternateHome, 'yadm');
      await assert.rejects(alt.list(), /Run yadm init/);
      yadm(alternateHome, ['init', '-w', alternate]);
      const altFile = path.join(alternate, 'link##default');
      const generated = path.join(alternate, 'link');
      fs.writeFileSync(altFile, 'tracked alternate fixture\n');
      // Direct Git fixture setup avoids yadm automatic processing.
      const repo = yadm(alternateHome, ['introspect', 'repo']).trim();
      execFileSync('git', ['--git-dir', repo, '--work-tree', alternate, 'add', '--', 'link##default'], {
        cwd: alternate, env: fixtureEnv(alternateHome), stdio: 'pipe',
      });
      fs.rmSync(generated, { force: true });
      await assert.rejects(alt.list(), /worktree is your home directory/);
      assert.ok(!fs.existsSync(generated), 'alternate rejection must not trigger auto-alt');
      await assert.rejects(alt.track([path.join(alternateHome, 'file.txt')]), /worktree is your home directory/);
      assert.ok(!fs.existsSync(generated), 'alternate tracking rejection must not trigger auto-alt');
      const index = execFileSync('git', ['--git-dir', repo, 'ls-files', '-z'], { cwd: alternate, env: fixtureEnv(alternateHome), encoding: 'utf8' });
      assert.equal(index, 'link##default\0');
      assert.equal(fs.readFileSync(path.join(alternate, 'file.txt'), 'utf8'), 'alternate fixture\n');
    });
  } finally { fs.rmSync(alternateHome, { recursive: true, force: true }); }
  console.log('PASS: literal multi-select, file-only atomic rejection, linked parent, outside home, cancel/confirm, post-confirm revalidation, symlink file, deleted tracked file/parent and file-replaced parent, index removal and local preservation, missing/uninitialized yadm, alternate worktree with no auto-alt');
}

async function standalone() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yadm-core-'));
  try {
    await withHome(root, async () => {
      yadm(root, ['init']);
      await verify(require('../out/yadm.js').YadmWorkspace, root);
    });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

if (require.main === module) standalone().catch(error => { console.error(error); process.exitCode = 1; });
exports.verify = verify;
