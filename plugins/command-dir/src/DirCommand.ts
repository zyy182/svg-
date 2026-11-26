import type { DocumentSession } from "../../../src/kernel/application/DocumentSession";
import { SessionCommand } from "../../../src/kernel/application/SessionCommand";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import type { DirectoryEntry, DirectoryEntryKind, DirectoryReader } from "./DirectoryReader";

/**
 * 目录查看命令（Adapter 模式的 Client）：
 * 仅依赖 DirectoryReader 端口列出当前工作目录的直接子项，不依赖 SVG 文档，不影响会话与撤销历史。
 */
export class DirCommand extends SessionCommand {
  private static readonly kindOrder: Readonly<Record<DirectoryEntryKind, number>> = {
    dir: 0,
    file: 1,
    link: 2,
    other: 3,
  };

  private static readonly kindTag: Readonly<Record<DirectoryEntryKind, string>> = {
    dir: "[DIR]",
    file: "[FILE]",
    link: "[LINK]",
    other: "[OTHER]",
  };

  constructor(
    session: DocumentSession,
    private readonly reader: DirectoryReader,
    private readonly dirPath: string,
  ) {
    super(session);
  }

  override execute(): string {
    let raw: readonly DirectoryEntry[];
    try {
      raw = this.reader.readEntries(this.dirPath);
    } catch (error) {
      if (error instanceof EditorError && error.message.startsWith("cannot read directory:")) throw error;
      throw new EditorError(`cannot read directory: ${this.dirPath}`);
    }

    const visible = raw.filter(entry => entry.name !== "." && entry.name !== "..");
    if (visible.length === 0) return "(empty directory)";

    const sorted = [...visible].sort((a, b) => {
      const rankDiff = DirCommand.kindOrder[a.kind] - DirCommand.kindOrder[b.kind];
      if (rankDiff !== 0) return rankDiff;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });

    return sorted.map(entry => `${DirCommand.kindTag[entry.kind]}  ${entry.name}`).join("\n");
  }
}
