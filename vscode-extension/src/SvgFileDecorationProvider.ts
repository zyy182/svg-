import * as vscode from "vscode";
import { SvgFileClassifier } from "./SvgFileClassifier";

/**
 * VSCode 文件装饰提供者：在 Explorer 中为 .svg 文件右侧附加 [] 标记。
 * 不修改实际文件名或文件内容，不对目录及非 SVG 文件附加标记。
 */
export class SvgFileDecorationProvider implements vscode.FileDecorationProvider {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri | vscode.Uri[] | undefined>();
  readonly onDidChangeFileDecorations = this.onDidChangeEmitter.event;

  constructor(private readonly classifier: SvgFileClassifier = new SvgFileClassifier()) {}

  async provideFileDecoration(
    uri: vscode.Uri,
    _token: vscode.CancellationToken,
  ): Promise<vscode.FileDecoration | undefined> {
    if (!this.classifier.shouldDecorate(uri.fsPath || uri.path, false)) {
      return undefined;
    }

    try {
      const stat = await vscode.workspace.fs.stat(uri);
      const isDirectory = (stat.type & vscode.FileType.Directory) !== 0;
      if (!this.classifier.shouldDecorate(uri.fsPath || uri.path, isDirectory)) {
        return undefined;
      }
    } catch {
      // 无法 stat 时（如尚未落盘的虚拟 URI），仅在非目录路径下谨慎回退或跳过
      return undefined;
    }

    const decoration = new vscode.FileDecoration("[]", "SVG vector graphic");
    decoration.propagate = false;
    return decoration;
  }

  refresh(uri?: vscode.Uri | vscode.Uri[]): void {
    this.onDidChangeEmitter.fire(uri);
  }

  dispose(): void {
    this.onDidChangeEmitter.dispose();
  }
}
