import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import type { PluginContributes, PluginModule } from "../kernel/extension/PluginContext";
import type { PluginManager } from "./PluginManager";

interface PluginConfigEntry {
  readonly module: string;
  readonly enabled?: boolean;
  readonly options?: Readonly<Record<string, unknown>>;
}

interface ParsedPackageManifest {
  readonly name: string;
  readonly contributes: PluginContributes;
}

/**
 * 方式 B 配置驱动插件加载器（装配层）：
 * 仅依据配置文件中的模块名动态解析与加载插件，不包含任何具体插件的静态导入、名称映射或分支。
 */
export class PluginLoader {
  private static readonly allowedTopKeys = new Set(["plugins"]);
  private static readonly allowedEntryKeys = new Set(["module", "enabled", "options"]);
  private static readonly allowedContributeKeys = new Set(["shapes", "commands", "decorators", "attributes"]);

  loadFromConfig(configPath: string, manager: PluginManager): void {
    const resolvedConfigPath = path.resolve(configPath);
    const entries = this.parseConfigFile(resolvedConfigPath, manager);
    if (!entries) return;

    const configDir = path.dirname(resolvedConfigPath);
    const localRequire = createRequire(path.join(configDir, "__svgframe_config_anchor__.js"));

    for (const entry of entries) {
      if (entry.enabled === false) continue;
      this.loadSingleEntry(entry, configDir, localRequire, manager);
    }
  }

  private parseConfigFile(configPath: string, manager: PluginManager): readonly PluginConfigEntry[] | undefined {
    let rawText: string;
    try {
      rawText = fs.readFileSync(configPath, "utf8");
    } catch {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    const topRecord = parsed as Record<string, unknown>;
    if (Object.keys(topRecord).some(key => !PluginLoader.allowedTopKeys.has(key))) {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    const pluginsField = topRecord.plugins;
    if (!Array.isArray(pluginsField)) {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    const entries: PluginConfigEntry[] = [];
    for (const item of pluginsField) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      const record = item as Record<string, unknown>;
      if (Object.keys(record).some(key => !PluginLoader.allowedEntryKeys.has(key))) {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      if (typeof record.module !== "string" || !record.module.trim()) {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      if (record.enabled !== undefined && typeof record.enabled !== "boolean") {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      if (
        record.options !== undefined &&
        (typeof record.options !== "object" || record.options === null || Array.isArray(record.options))
      ) {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      entries.push({
        module: record.module,
        enabled: record.enabled,
        options: record.options as Readonly<Record<string, unknown>> | undefined,
      });
    }

    return entries;
  }

  private loadSingleEntry(
    entry: PluginConfigEntry,
    configDir: string,
    localRequire: NodeRequire,
    manager: PluginManager,
  ): void {
    const request = this.normalizeModuleRequest(entry.module, configDir);
    let resolvedEntry: string;
    try {
      resolvedEntry = localRequire.resolve(request);
    } catch {
      manager.emitError(`error: plugin not found: ${entry.module}`);
      return;
    }

    let manifest: ParsedPackageManifest;
    try {
      manifest = this.readManifest(entry.module, request, resolvedEntry, localRequire);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      manager.emitError(`error: plugin failed to activate: ${entry.module} (${reason.replace(/[\r\n]+/g, " ")})`);
      return;
    }

    let loadedModule: unknown;
    try {
      loadedModule = localRequire(resolvedEntry);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      manager.emitError(`error: plugin failed to activate: ${manifest.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return;
    }

    let plugin: PluginModule | undefined;
    try {
      plugin = this.extractDefaultPlugin(loadedModule);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      manager.emitError(`error: plugin failed to activate: ${manifest.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return;
    }
    if (!plugin) {
      manager.emitError(`error: plugin has no default export: ${entry.module}`);
      return;
    }

    manager.activatePlugin({
      name: manifest.name,
      plugin,
      contributes: manifest.contributes,
      options: entry.options,
      enforceManifest: true,
    });
  }

  private normalizeModuleRequest(moduleSpec: string, configDir: string): string {
    if (moduleSpec.startsWith(".") || path.isAbsolute(moduleSpec)) {
      return path.resolve(configDir, moduleSpec);
    }
    return moduleSpec;
  }

  /**
   * 定位插件 package.json：先检查显式插件目录或包根目录，再从已解析入口路径向上搜索最近一层 package.json
   * （支持单文件入口、dist 产物入口及受 exports 封装未导出 ./package.json 的 npm 包）。
   */
  private readManifest(
    originalSpec: string,
    normalizedRequest: string,
    resolvedEntry: string,
    localRequire: NodeRequire,
  ): ParsedPackageManifest {
    const packageJsonPath = this.locatePackageJson(normalizedRequest, resolvedEntry, localRequire);
    if (!packageJsonPath) {
      return { name: originalSpec, contributes: {} };
    }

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
    const name = typeof record.name === "string" && record.name.trim() ? record.name : originalSpec;
    const contributes = this.parseContributes(record.contributes);
    return { name, contributes };
  }

  private locatePackageJson(
    normalizedRequest: string,
    resolvedEntry: string,
    localRequire: NodeRequire,
  ): string | undefined {
    // 1. 相对目录指向插件包根目录（如 ./plugins/shape-box）
    if (path.isAbsolute(normalizedRequest)) {
      try {
        if (fs.existsSync(normalizedRequest) && fs.statSync(normalizedRequest).isDirectory()) {
          const direct = path.join(normalizedRequest, "package.json");
          if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
        }
      } catch { /* 继续向上查找 */ }
    } else {
      // 2. npm 包允许直接解析 <pkg>/package.json
      try {
        return localRequire.resolve(`${normalizedRequest}/package.json`);
      } catch { /* 若包使用 exports 封锁 ./package.json，则回退到从 resolvedEntry 向上搜索 */ }
    }

    // 3. 从解析出的入口文件所在目录向上找最近一层 package.json（排除宿主的 dist 根与 node_modules 边界）
    let current = path.dirname(resolvedEntry);
    while (true) {
      const candidate = path.join(current, "package.json");
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        // 跳过不含 contributes 且同时包含 plugins/ 目录的宿主仓库根 package.json
        const looksLikeHostRoot = fs.existsSync(path.join(current, "plugins")) && fs.existsSync(path.join(current, "src", "host"));
        if (!looksLikeHostRoot) return candidate;
        return undefined;
      }
      const parent = path.dirname(current);
      if (parent === current || path.basename(current) === "node_modules") return undefined;
      current = parent;
    }
  }

  private parseContributes(raw: unknown): PluginContributes {
    if (raw === undefined) return {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("invalid contributes field in package.json");
    }
    const record = raw as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!PluginLoader.allowedContributeKeys.has(key)) {
        throw new Error(`unknown contributes category: ${key}`);
      }
    }
    const toList = (key: string, value: unknown): readonly string[] => {
      if (value === undefined) return [];
      if (!Array.isArray(value)) throw new Error(`contributes.${key} must be an array of strings`);
      const seen = new Set<string>();
      const items: string[] = [];
      for (const entry of value) {
        if (typeof entry !== "string" || !entry.trim()) {
          throw new Error(`contributes.${key} contains invalid entry`);
        }
        if (seen.has(entry)) {
          throw new Error(`contributes.${key} contains duplicate entry: ${entry}`);
        }
        seen.add(entry);
        items.push(entry);
      }
      return items;
    };
    return {
      shapes: toList("shapes", record.shapes),
      commands: toList("commands", record.commands),
      decorators: toList("decorators", record.decorators),
      attributes: toList("attributes", record.attributes),
    };
  }

  /** 支持默认导出插件实例对象或默认导出含 activate() 方法的插件类。 */
  private extractDefaultPlugin(loaded: unknown): PluginModule | undefined {
    if (!loaded || typeof loaded !== "object") return undefined;
    const candidate = (loaded as { default?: unknown }).default;
    if (!candidate) return undefined;
    if (typeof candidate === "object" && typeof (candidate as { activate?: unknown }).activate === "function") {
      return candidate as PluginModule;
    }
    if (
      typeof candidate === "function" &&
      candidate.prototype &&
      typeof (candidate.prototype as { activate?: unknown }).activate === "function"
    ) {
      return new (candidate as new () => PluginModule)();
    }
    return undefined;
  }
}
