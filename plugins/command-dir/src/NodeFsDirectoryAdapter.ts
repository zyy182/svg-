import * as fs from "node:fs";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import type { DirectoryEntry, DirectoryEntryKind, DirectoryReader } from "./DirectoryReader";

/**
 * 适配器模式 Adapter（适配器）：将 Node.js 原生 fs.readdirSync（Adaptee）适配为 DirectoryReader 接口。
 * 不跟随符号链接目标，仅识别直接子项类型，并将底层系统异常转换为统一的领域错误。
 */
export class NodeFsDirectoryAdapter implements DirectoryReader {
  readEntries(dirPath: string): readonly DirectoryEntry[] {
    let rawEntries: fs.Dirent[];
    try {
      rawEntries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      throw new EditorError(`cannot read directory: ${dirPath}`);
    }

    const entries: DirectoryEntry[] = [];
    for (const dirent of rawEntries) {
      if (dirent.name === "." || dirent.name === "..") continue;
      entries.push({ name: dirent.name, kind: this.classify(dirent) });
    }
    return entries;
  }

  private classify(dirent: fs.Dirent): DirectoryEntryKind {
    if (dirent.isSymbolicLink()) return "link";
    if (dirent.isDirectory()) return "dir";
    if (dirent.isFile()) return "file";
    return "other";
  }
}
