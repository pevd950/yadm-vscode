import { execFile } from 'node:child_process';
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep, dirname } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
type Confirm = (paths: readonly string[]) => Promise<boolean>;

export class YadmWorkspace {
	constructor(readonly home: string, private readonly executable: string) {}

	private environment(): NodeJS.ProcessEnv {
		// Inherited Git path and repository overrides must not redirect a yadm command.
		const env: NodeJS.ProcessEnv = { ...process.env, HOME: this.home };
		for (const key of [
			'GIT_GLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS', 'GIT_NOGLOB_PATHSPECS',
			'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE',
			'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
		]) {
			delete env[key];
		}
		env.GIT_LITERAL_PATHSPECS = '1';
		return env;
	}

	private async run(args: string[]): Promise<string> {
		try {
			const { stdout } = await execFileAsync(this.executable, args, {
				cwd: this.home, env: this.environment(), encoding: 'utf8', maxBuffer: 10 * 1024 * 1024,
			});
			return stdout;
		} catch (error) {
			const e = error as NodeJS.ErrnoException & { stderr?: string };
			if (e.code === 'ENOENT') {
				throw new Error('yadm was not found. Install yadm, or set Yadm: Executable Path.');
			}
			if (/not a git repository|(?:git repo|repository).*does not exist|repository.*not.*initializ/i.test(e.stderr ?? '')) {
				throw new Error('No initialized yadm repository. Run yadm init in your local terminal, then refresh.');
			}
			throw new Error(`yadm ${args[0]} failed. ${e.stderr?.trim().slice(0, 400) || 'Check the executable and repository in your terminal.'}`);
		}
	}

	async assertHomeWorktree(): Promise<string> {
		const home = await realpath(this.home);
		// A forwarded yadm Git command can trigger auto-alt and auto-perms even
		// for a read. Discover the repository with yadm’s internal introspection
		// command, then inspect its effective Git config directly.
		const repo = (await this.run(['introspect', 'repo'])).replace(/\r?\n$/, '');
		if (!isAbsolute(repo) || /[\r\n]/.test(repo)) {
			throw new Error('Could not determine the yadm repository path. Check yadm introspect repo in your terminal.');
		}
		const config = await this.statIfPresent(resolve(repo, 'config'));
		if (!config) {
			throw new Error('No initialized yadm repository. Run yadm init in your local terminal, then refresh.');
		}
		let reported: string;
		try {
			const { stdout } = await execFileAsync('git', ['--git-dir', repo, 'config', '--get', 'core.worktree'], {
				cwd: this.home, env: this.environment(), encoding: 'utf8', maxBuffer: 1024 * 1024,
			});
			reported = stdout.replace(/\r?\n$/, '');
		} catch {
			throw new Error('Could not verify the yadm worktree. Check the Git installation and yadm repository configuration.');
		}
		if (!isAbsolute(reported) || /[\r\n]/.test(reported) || await realpath(reported).catch(() => '') !== home) {
			throw new Error('This preview only supports yadm repositories whose worktree is your home directory. No tracking command was run.');
		}
		return home;
	}

	async list(): Promise<string[]> {
		await this.assertHomeWorktree();
		const stdout = await this.run(['ls-files', '-z']);
		return stdout.split('\0').filter(Boolean);
	}

	// Validate every selection before mutating any of them. A symlink itself is a
	// Git file entry; never traverse a symlinked parent or stage a directory.
	private async statIfPresent(path: string) {
		try {
			return await lstat(path);
		} catch (error) {
			const { code } = error as NodeJS.ErrnoException;
			if (code === 'ENOENT' || code === 'ENOTDIR') {
				return undefined;
			}
			throw error;
		}
	}

	private async filePaths(absolutePaths: readonly string[], allowMissing = false): Promise<string[]> {
		const canonicalHome = await this.assertHomeWorktree();
		const selected = new Set<string>();
		for (const absolute of absolutePaths) {
			const path = relative(this.home, absolute);
			if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) {
				throw new Error('Select individual files inside your home directory.');
			}
			let directory = dirname(absolute);
			while (allowMissing && relative(this.home, directory) && !await this.statIfPresent(directory)) {
				directory = dirname(directory);
			}
			const parent = await realpath(directory).catch(() => '');
			if (parent !== resolve(canonicalHome, relative(this.home, directory))) {
				throw new Error('Select files directly within your home directory, not through a linked folder.');
			}
			const info = await this.statIfPresent(absolute);
			if (info ? !info.isFile() && !info.isSymbolicLink() : !allowMissing) {
				throw new Error('Select individual files, not folders. Tracking requires existing files.');
			}
			selected.add(path);
		}
		return [...selected];
	}

	async track(absolutePaths: readonly string[]): Promise<number> {
		const paths = await this.filePaths(absolutePaths);
		if (paths.length) {
			await this.run(['add', '--', ...paths]);
		}
		return paths.length;
	}

	async stopTracking(absolutePaths: readonly string[], confirm: Confirm): Promise<number> {
		const paths = await this.filePaths(absolutePaths, true);
		if (!paths.length) {
			return 0;
		}
		const tracked = new Set(await this.list());
		if (!paths.every(path => tracked.has(path))) {
			throw new Error('Select only files already tracked by yadm.');
		}
		if (!(await confirm(paths))) {
			return 0;
		}
		// The confirmation can remain open while the selection or worktree changes.
		// Revalidate the entire selection and exact index membership before mutation.
		const current = await this.filePaths(absolutePaths, true);
		const currentTracked = new Set(await this.list());
		if (current.length !== paths.length || current.some((p, i) => p !== paths[i] || !currentTracked.has(p))) {
			throw new Error('The selected files changed while confirming. Refresh and try again.');
		}
		await this.run(['rm', '--cached', '--', ...paths]);
		return paths.length;
	}
}
