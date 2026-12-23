import { homedir } from 'node:os';
import { resolve } from 'node:path';
import * as vscode from 'vscode';

import { YadmWorkspace } from './yadm';

interface TrackedNode {
	name: string;
	relativePath: string;
	isDirectory: boolean;
	children: TrackedNode[];
}

class TrackedFilesProvider implements vscode.TreeDataProvider<TrackedNode> {
	setMessage: (value: string | undefined) => void = () => {};
	private readonly changes = new vscode.EventEmitter<TrackedNode | undefined>();
	readonly onDidChangeTreeData = this.changes.event;

	refresh(): void {
		this.changes.fire(undefined);
	}

	getTreeItem(node: TrackedNode): vscode.TreeItem {
		const collapsibleState = node.isDirectory
			? vscode.TreeItemCollapsibleState.Collapsed
			: vscode.TreeItemCollapsibleState.None;
		const item = new vscode.TreeItem(node.name, collapsibleState);

		if (node.isDirectory) {
			item.contextValue = 'yadmTrackedDirectory';
			item.iconPath = new vscode.ThemeIcon('folder');
			return item;
		}

		item.contextValue = 'yadmTrackedFile';
		item.resourceUri = vscode.Uri.file(`${homedir()}/${node.relativePath}`);
		item.command = {
			command: 'vscode.open',
			title: 'Open File',
			arguments: [item.resourceUri],
		};
		item.tooltip = node.relativePath;
		return item;
	}

	async getChildren(node?: TrackedNode): Promise<TrackedNode[]> {
		if (node) {
			return node.children;
		}

		try {
			const paths = await workspace().list();
			this.setMessage(paths.length ? undefined : 'No files tracked. Select an individual file and choose Track with Yadm.');
			return buildTree(paths);
		} catch (error) {
			this.setMessage(error instanceof Error ? error.message : String(error));
			return [];
		}
	}
}

function getYadmExecutable(): string {
	const configuredPath = vscode.workspace.getConfiguration('yadm').get<string>('executablePath');
	if (configuredPath) {
		return configuredPath;
	}

	const gitPath = vscode.workspace.getConfiguration('git').get<string | string[]>('path');
	if (typeof gitPath === 'string' && /(^|[/\\])yadm$/.test(gitPath)) {
		return gitPath;
	}

	return 'yadm';
}

function workspace(): YadmWorkspace {
	if (vscode.env.remoteName || vscode.env.uiKind !== vscode.UIKind.Desktop || process.platform === 'win32') {
		throw new Error('This preview supports local desktop VS Code on Linux and macOS. Remote, browser and Windows workspaces are not supported.');
	}
	return new YadmWorkspace(homedir(), getYadmExecutable());
}

function selectedUris(first?: vscode.Uri | TrackedNode, selection?: vscode.Uri[]): vscode.Uri[] {
	if (selection?.length) {
		return selection;
	}

	if (first instanceof vscode.Uri) {
		return [first];
	}

	if (first) {
		return [vscode.Uri.file(resolve(homedir(), first.relativePath))];
	}

	const activeUri = vscode.window.activeTextEditor?.document.uri;
	return activeUri?.scheme === 'file' ? [activeUri] : [];
}

function selectedFiles(uris: vscode.Uri[]): string[] {
	return uris.map(uri => {
		if (uri.scheme !== 'file') {
			throw new Error('Yadm can only manage local files.');
		}
		return uri.fsPath;
	});
}

async function refresh(provider: TrackedFilesProvider): Promise<void> {
	provider.refresh();
	await vscode.commands.executeCommand('git.refresh');
}

async function track(
	provider: TrackedFilesProvider,
	first?: vscode.Uri | TrackedNode,
	selection?: vscode.Uri[],
): Promise<void> {
	const files = selectedFiles(selectedUris(first, selection));
	if (!files.length) {
		void vscode.window.showInformationMessage('Open or select individual files inside your home directory first.');
		return;
	}
	const count = await workspace().track(files);
	await refresh(provider);
	void vscode.window.showInformationMessage(`Yadm is now tracking ${count} selected file(s).`);
}

async function stopTracking(
	provider: TrackedFilesProvider,
	first?: vscode.Uri | TrackedNode,
	selection?: vscode.Uri[],
): Promise<void> {
	const files = selectedFiles(selectedUris(first, selection));
	if (!files.length) {
		void vscode.window.showInformationMessage('Open or select tracked files inside your home directory first.');
		return;
	}
	const count = await workspace().stopTracking(files, async paths => {
		const confirmation = await vscode.window.showWarningMessage(
			`Stop tracking ${paths.length} selected file(s)? The local files will be kept.`,
			{ modal: true, detail: paths.map(path => JSON.stringify(path)).join('\n') },
			'Stop Tracking',
		);
		return confirmation === 'Stop Tracking';
	});
	if (count) {
		await refresh(provider);
		void vscode.window.showInformationMessage(`Yadm stopped tracking ${count} selected file(s).`);
	}
}

function showCommandError(error: unknown): void {
	const message = error instanceof Error ? error.message : String(error);
	void vscode.window.showErrorMessage(`Yadm: ${message}`);
}

export function buildTree(paths: string[]): TrackedNode[] {
	const root: TrackedNode = { name: '', relativePath: '', isDirectory: true, children: [] };

	for (const relativePath of paths) {
		const segments = relativePath.split('/');
		let parent = root;

		for (const [index, segment] of segments.entries()) {
			const nodePath = segments.slice(0, index + 1).join('/');
			const isDirectory = index < segments.length - 1;
			let child = parent.children.find(candidate => candidate.name === segment);

			if (!child) {
				child = { name: segment, relativePath: nodePath, isDirectory, children: [] };
				parent.children.push(child);
			}

			parent = child;
		}
	}

	const sortNodes = (nodes: TrackedNode[]): TrackedNode[] => nodes
		.sort((left, right) => Number(right.isDirectory) - Number(left.isDirectory)
			|| left.name.localeCompare(right.name))
		.map(node => ({ ...node, children: sortNodes(node.children) }));

	return sortNodes(root.children);
}

export function activate(context: vscode.ExtensionContext): void {
	const provider = new TrackedFilesProvider();
	const view = vscode.window.createTreeView('yadm.trackedFiles', { treeDataProvider: provider });
	provider.setMessage = value => { view.message = value; };

	context.subscriptions.push(
		view,
		vscode.commands.registerCommand('yadm.refreshTrackedFiles', () => provider.refresh()),
		vscode.commands.registerCommand('yadm.track', (first?: vscode.Uri, selection?: vscode.Uri[]) =>
			track(provider, first, selection).catch(showCommandError)),
		vscode.commands.registerCommand('yadm.stopTracking', (first?: vscode.Uri | TrackedNode, selection?: vscode.Uri[]) =>
			stopTracking(provider, first, selection).catch(showCommandError)),
	);
}

export function deactivate(): void {}
