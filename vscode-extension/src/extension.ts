import * as vscode from "vscode";
import { SvgDocumentSymbolProvider } from "./SvgDocumentSymbolProvider";
import { SvgFileDecorationProvider } from "./SvgFileDecorationProvider";

/**
 * VSCode 扩展入口：向宿主注册文件装饰提供者与原生大纲符号提供者。
 */
export function activate(context: vscode.ExtensionContext): void {
  const decorationProvider = new SvgFileDecorationProvider();
  const symbolProvider = new SvgDocumentSymbolProvider();

  const decorationDisposable = vscode.window.registerFileDecorationProvider(decorationProvider);
  const symbolSelector: vscode.DocumentSelector = [
    { pattern: "**/*.svg" },
    { pattern: "**/*.SVG" },
  ];
  const symbolDisposable = vscode.languages.registerDocumentSymbolProvider(symbolSelector, symbolProvider);

  // 文件创建/重命名时刷新装饰，保证新建 .svg 立即获得 [] 标记
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.{svg,SVG}");
  watcher.onDidCreate(uri => decorationProvider.refresh(uri));
  watcher.onDidDelete(uri => decorationProvider.refresh(uri));

  context.subscriptions.push(
    decorationProvider,
    decorationDisposable,
    symbolDisposable,
    watcher,
  );
}

export function deactivate(): void {
  // 所有订阅均托管于 context.subscriptions，停用时由 VSCode 自动释放。
}
