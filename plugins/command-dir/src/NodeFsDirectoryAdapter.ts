import * as fs from "node:fs";
import type { DirectoryEntry, DirectoryEntryKind, DirectoryReader } from "./DirectoryReader";

export type FsReaddirSync = (dirPath: string, options: { withFileTypes: true }) => readonly fs.Dirent[];

/**
 * 适配器模式 Adapter（面向对象端口适配器）：
 * 持有可替换的 Node.js 目录读取原语（默认 fs.readdirSync），将底层 fs.Dirent[] 适配为领域无关的 DirectoryEntry[]。
 * 不跟随符号链接目标；底层读取或分类异常统一包装为普通 Error 向上抛给 Client（DirCommand）转为领域错误。
 */
export class NodeFsDirectoryAdapter implements DirectoryReader {
  constructor(private readonly readdir: FsReaddirSync = (target, opts) => fs.readdirSync(target, opts)) {}

  readEntries(dirPath: string): readonly DirectoryEntry[] {
    try {
      const rawEntries = this.readdir(dirPath, { withFileTypes: true });
      const entries: DirectoryEntry[] = [];
      for (const dirent of rawEntries) {
        if (dirent.name === "." || dirent.name === "..") continue;
        entries.push({ name: dirent.name, kind: this.classify(dirent) });
      }
      return entries;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`failed to read directory '${dirPath}': ${detail}`);
    }
  }

  private classify(dirent: fs.Dirent): DirectoryEntryKind {
    if (dirent.isSymbolicLink()) return "link";
    if (dirent.isDirectory()) return "dir";
    if (dirent.isFile()) return "file";
    return "other";
  }
}
