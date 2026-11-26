import * as vscode from "vscode";
import { SvgOutlineNode, SvgOutlineParser } from "./SvgOutlineParser";

/**
 * VSCode 原生 Outline（大纲）符号提供者。
 * 将 SvgOutlineParser 解析出的 SVG 嵌套元素适配为 vscode.DocumentSymbol 树，
 * 支持点击节点定位源码以及编辑时的实时刷新；XML 不完整时安全返回空数组。
 */
export class SvgDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
  constructor(private readonly parser: SvgOutlineParser = new SvgOutlineParser()) {}

  provideDocumentSymbols(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken,
  ): vscode.DocumentSymbol[] {
    const nodes = this.parser.parse(document.getText());
    return nodes.map(node => this.toDocumentSymbol(node));
  }

  private toDocumentSymbol(node: SvgOutlineNode): vscode.DocumentSymbol {
    const range = new vscode.Range(
      new vscode.Position(node.range.start.line, node.range.start.character),
      new vscode.Position(node.range.end.line, node.range.end.character),
    );
    const selectionRange = new vscode.Range(
      new vscode.Position(node.selectionRange.start.line, node.selectionRange.start.character),
      new vscode.Position(node.selectionRange.end.line, node.selectionRange.end.character),
    );
    const symbol = new vscode.DocumentSymbol(
      node.label,
      "",
      vscode.SymbolKind.Object,
      range,
      selectionRange,
    );
    symbol.children = node.children.map(child => this.toDocumentSymbol(child));
    return symbol;
  }
}
