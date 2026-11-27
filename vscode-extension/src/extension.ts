import * as vscode from "vscode";
import { SvgDocumentSymbolProvider } from "./SvgDocumentSymbolProvider";
import { SvgFileDecorationProvider } from "./SvgFileDecorationProvider";

/**
 * VSCode 扩展入口：向宿主注册文件装饰提供者、原生大纲符号提供者及完整的文件变更监听。
 * 支持任意大小写组合的 .svg 文件（含 .Svg / .SVG），所有 Disposable 均受控释放。
 */
export function activate(context: vscode.ExtensionContext): void {
  const decorationProvider = new SvgFileDecorationProvider();
  const symbolProvider = new SvgDocumentSymbolProvider();

  const svgGlob = "**/*.[sS][vV][gG]";
  const decorationDisposable = vscode.window.registerFileDecorationProvider(decorationProvider);
  const symbolSelector: vscode.DocumentSelector = [
    { scheme: "file", pattern: svgGlob },
    { scheme: "untitled", pattern: svgGlob },
  ];
  const symbolDisposable = vscode.languages.registerDocumentSymbolProvider(symbolSelector, symbolProvider);

  const watcher = vscode.workspace.createFileSystemWatcher(svgGlob);
  const onCreate = watcher.onDidCreate(uri => decorationProvider.refresh(uri));
  const onDelete = watcher.onDidDelete(uri => decorationProvider.refresh(uri));
  const onRename = vscode.workspace.onDidRenameFiles(event => {
    const affected = event.files.flatMap(file => [file.oldUri, file.newUri]);
    decorationProvider.refresh(affected);
  });

  context.subscriptions.push(
    decorationProvider,
    decorationDisposable,
    symbolDisposable,
    watcher,
    onCreate,
    onDelete,
    onRename,
  );
}

export function deactivate(): void {
  // 所有订阅均托管于 context.subscriptions，停用时由 VSCode 自动释放。
}
