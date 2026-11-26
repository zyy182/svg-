export type DirectoryEntryKind = "dir" | "file" | "link" | "other";

export interface DirectoryEntry {
  readonly name: string;
  readonly kind: DirectoryEntryKind;
}

/**
 * 适配器模式 Target（目标接口）：目录访问抽象端口。
 * DirCommand 仅依赖此接口，从而与具体文件系统 API 解耦并支持测试替身独立测试。
 */
export interface DirectoryReader {
  readEntries(dirPath: string): readonly DirectoryEntry[];
}
