/**
 * SVG 文件判定器（纯逻辑，不依赖 vscode 运行时，便于独立单元测试）。
 */
export class SvgFileClassifier {
  /**
   * 判断路径是否指向应显示标记的 SVG 文件。
   * 仅匹配非目录且扩展名为 .svg（不区分大小写）的条目。
   */
  shouldDecorate(filePath: string, isDirectory: boolean): boolean {
    if (isDirectory) return false;
    const normalized = filePath.replace(/\\/g, "/");
    const baseName = normalized.slice(normalized.lastIndexOf("/") + 1);
    return baseName.length > 4 && baseName.toLowerCase().endsWith(".svg");
  }
}
