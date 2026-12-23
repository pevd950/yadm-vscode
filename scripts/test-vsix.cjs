const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
  runTests,
} = require('@vscode/test-electron');

const [, , input, ...requestedVersions] = process.argv;

async function smoke(vsix, version) {
  const executable = process.env.VSCODE_TEST_EXECUTABLE ||
    await downloadAndUnzipVSCode(version);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yadm-vsix-'));
  const home = path.join(root, 'home');
  const userData = path.join(root, 'user-data');
  const extensions = path.join(root, 'extensions');
  const driver = path.join(root, 'smoke-driver');
  const workspace = path.join(home, 'workspace');
  const vscodeArgs = ['--user-data-dir', userData, '--extensions-dir', extensions];

  try {
    fs.mkdirSync(workspace, { recursive: true });
    fs.mkdirSync(driver);
    fs.writeFileSync(path.join(driver, 'package.json'), JSON.stringify({
      name: 'yadm-vsix-smoke-driver',
      publisher: 'local-tests',
      version: '0.0.0',
      engines: { vscode: '^1.85.0' },
      main: './smoke.cjs',
    }));
    const driverTest = path.join(driver, 'smoke.cjs');
    fs.copyFileSync(path.join(__dirname, 'vsix-smoke.cjs'), driverTest);
    fs.copyFileSync(path.join(__dirname, 'verify-yadm-core.cjs'), path.join(driver, 'verify-yadm-core.cjs'));

    const env = {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, '.config'),
      XDG_DATA_HOME: path.join(home, '.local', 'share'),
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      YADM_SMOKE_EXTENSIONS: extensions,
      YADM_SMOKE_VERSION: require('../package.json').version,
    };
    execFileSync('yadm', ['init'], { cwd: home, env, stdio: 'inherit' });

    const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(
      executable, { reuseMachineInstall: true },
    );
    console.log(`Installing ${path.basename(vsix)} for VS Code ${version}`);
    execFileSync(cli, [...cliArgs, ...vscodeArgs, '--install-extension', vsix], { env, stdio: 'inherit' });

    // Only the driver is a development extension. Yadm Manager must come from the installed VSIX.
    await runTests({
      vscodeExecutablePath: executable,
      extensionDevelopmentPath: driver,
      extensionTestsPath: driverTest,
      launchArgs: [workspace, ...vscodeArgs, '--disable-telemetry'],
      // Simulate VS Code inheriting ordinary Git settings from its launcher.
      // Keep the fixture's own yadm initialization on the clean environment.
      extensionTestsEnv: { ...env, GIT_GLOB_PATHSPECS: '1', GIT_ICASE_PATHSPECS: '1' },
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function main() {
  if (!input || process.platform !== 'linux') {
    throw new Error('Usage (Linux, with yadm and a display): npm run test:vsix -- <file.vsix> [version ...]');
  }
  const versions = requestedVersions.length ? requestedVersions : ['stable'];
  if (process.env.VSCODE_TEST_EXECUTABLE && versions.length !== 1) {
    throw new Error('Set VSCODE_TEST_EXECUTABLE only when running a single VS Code version.');
  }
  const vsix = fs.realpathSync(input);
  for (const version of versions) {
    await smoke(vsix, version);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
