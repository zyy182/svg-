import * as fs from "node:fs";
import * as path from "node:path";
import type { PluginContributes } from "../kernel/extension/PluginContext";

export interface ParsedPackageManifest {
  readonly name: string;
  readonly contributes: PluginContributes;
}

/**
 * 统一插件清单读取与校验器（装配层）：
 * 供 BuiltinAssembly、CodeAssembly 与 PluginLoader 共用，确保方式 A 与方式 B 的清单解析与校验规则 100% 一致。
 */
export class PackageManifestReader {
  private static readonly allowedContributeKeys = new Set(["shapes", "commands", "decorators", "attributes"]);

  /** 定位当前宿主仓库根目录（兼容从 src/host 或 dist/src/host 运行）。 */
  locateRepoRoot(): string {
    let current = __dirname;
    while (true) {
      if (fs.existsSync(path.join(current, "package.json")) && fs.existsSync(path.join(current, "plugins"))) {
        return current;
      }
      const parent = path.dirname(current);
      if (parent === current) return process.cwd();
      current = parent;
    }
  }

  /** 按仓库相对插件目录读取并严格校验 package.json。 */
  readFromRepoDir(relativePluginDir: string): ParsedPackageManifest {
    const pkgPath = path.join(this.locateRepoRoot(), relativePluginDir, "package.json");
    return this.readFromFile(pkgPath, relativePluginDir);
  }

  /** 从指定 package.json 文件路径读取并严格校验 name 与 contributes。 */
  readFromFile(packageJsonPath: string, fallbackName: string): ParsedPackageManifest {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
    } catch {
      throw new Error(`invalid package.json at ${packageJsonPath}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`invalid package.json structure at ${packageJsonPath}`);
    }
    const record = parsed as { name?: unknown; contributes?: unknown };
    const name = typeof record.name === "string" && record.name.trim() ? record.name : fallbackName;
    return { name, contributes: this.parseContributes(record.contributes) };
  }

  private parseContributes(raw: unknown): PluginContributes {
    if (raw === undefined) return {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("invalid contributes field in package.json");
    }
    const record = raw as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!PackageManifestReader.allowedContributeKeys.has(key)) {
        throw new Error(`unknown contributes category: ${key}`);
      }
    }
    return {
      shapes: this.parseCategoryList("shapes", record.shapes),
      commands: this.parseCategoryList("commands", record.commands),
      decorators: this.parseCategoryList("decorators", record.decorators),
      attributes: this.parseCategoryList("attributes", record.attributes),
    };
  }

  private parseCategoryList(key: string, value: unknown): readonly string[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(`contributes.${key} must be an array of strings`);
    const seen = new Set<string>();
    const items: string[] = [];
    for (const entry of value) {
      if (typeof entry !== "string" || !/^\S+$/.test(entry)) {
        throw new Error(`contributes.${key} contains invalid entry`);
      }
      if (seen.has(entry)) {
        throw new Error(`contributes.${key} contains duplicate entry: ${entry}`);
      }
      seen.add(entry);
      items.push(entry);
    }
    return items;
  }
}
