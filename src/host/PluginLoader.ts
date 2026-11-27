import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import type { PluginModule } from "../kernel/extension/PluginContext";
import { PackageManifestReader, type ParsedPackageManifest } from "./PackageManifestReader";
import type { PluginManager } from "./PluginManager";

interface PluginConfigEntry {
  readonly module: string;
  readonly enabled?: boolean;
  readonly options?: Readonly<Record<string, unknown>>;
}

/**
 * 方式 B 配置驱动插件加载器（装配层）：
 * 仅依据配置文件中的模块名动态解析与加载插件，不包含任何具体插件的静态导入、名称映射或分支。
 */
export class PluginLoader {
  private static readonly allowedTopKeys = new Set(["plugins"]);
  private static readonly allowedEntryKeys = new Set(["module", "enabled", "options"]);
  private readonly manifests = new PackageManifestReader();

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
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
    } catch {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    if (!this.isPlainObject(parsed) || Object.keys(parsed).some(k => !PluginLoader.allowedTopKeys.has(k)) || !Array.isArray(parsed.plugins)) {
      manager.emitError("error: invalid plugin config");
      return undefined;
    }

    const entries: PluginConfigEntry[] = [];
    for (const item of parsed.plugins) {
      const entry = this.parseEntry(item);
      if (!entry) {
        manager.emitError("error: invalid plugin config");
        return undefined;
      }
      entries.push(entry);
    }
    return entries;
  }

  private parseEntry(item: unknown): PluginConfigEntry | undefined {
    if (!this.isPlainObject(item) || Object.keys(item).some(k => !PluginLoader.allowedEntryKeys.has(k))) {
      return undefined;
    }
    if (typeof item.module !== "string" || !item.module.trim() || item.module !== item.module.trim()) {
      return undefined;
    }
    if (item.enabled !== undefined && typeof item.enabled !== "boolean") return undefined;
    if (item.options !== undefined && !this.isPlainObject(item.options)) return undefined;
    return {
      module: item.module,
      enabled: item.enabled,
      options: item.options as Readonly<Record<string, unknown>> | undefined,
    };
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  private loadSingleEntry(
    entry: PluginConfigEntry,
    configDir: string,
    localRequire: NodeRequire,
    manager: PluginManager,
  ): void {
    const request = entry.module.startsWith(".") || path.isAbsolute(entry.module)
      ? path.resolve(configDir, entry.module)
      : entry.module;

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
      this.reportActivationError(manager, entry.module, error);
      return;
    }

    let loadedModule: unknown;
    try {
      loadedModule = localRequire(resolvedEntry);
    } catch (error) {
      this.reportActivationError(manager, manifest.name, error);
      return;
    }

    let plugin: PluginModule | undefined;
    try {
      plugin = this.extractDefaultPlugin(loadedModule);
    } catch (error) {
      this.reportActivationError(manager, manifest.name, error);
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

  private reportActivationError(manager: PluginManager, name: string, error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error);
    manager.emitError(`error: plugin failed to activate: ${name} (${reason.replace(/[\r\n]+/g, " ")})`);
  }

  private readManifest(
    originalSpec: string,
    normalizedRequest: string,
    resolvedEntry: string,
    localRequire: NodeRequire,
  ): ParsedPackageManifest {
    const pkgPath = this.locatePackageJson(normalizedRequest, resolvedEntry, localRequire);
    if (!pkgPath) return { name: originalSpec, contributes: {} };
    return this.manifests.readFromFile(pkgPath, originalSpec);
  }

  private locatePackageJson(
    normalizedRequest: string,
    resolvedEntry: string,
    localRequire: NodeRequire,
  ): string | undefined {
    const hostRoot = this.manifests.locateRepoRoot();
    const hostPkgPath = path.join(hostRoot, "package.json");

    if (path.isAbsolute(normalizedRequest)) {
      if (fs.existsSync(normalizedRequest) && fs.statSync(normalizedRequest).isDirectory()) {
        const direct = path.join(normalizedRequest, "package.json");
        if (fs.existsSync(direct) && fs.statSync(direct).isFile() && direct !== hostPkgPath) return direct;
      }
    } else {
      try {
        return localRequire.resolve(`${normalizedRequest}/package.json`);
      } catch { /* 若包通过 exports 封锁 ./package.json，回退到向上查找 */ }
    }

    // 兼容直接指向宿主 dist/plugins/<pkg>/... 编译产物的路径，映射回源插件目录的 package.json
    const distPluginsDir = path.join(hostRoot, "dist", "plugins");
    const relFromDist = path.relative(distPluginsDir, resolvedEntry);
    if (relFromDist && !relFromDist.startsWith("..") && !path.isAbsolute(relFromDist)) {
      const pkgFolder = relFromDist.split(path.sep)[0]!;
      const mappedPkg = path.join(hostRoot, "plugins", pkgFolder, "package.json");
      if (fs.existsSync(mappedPkg) && fs.statSync(mappedPkg).isFile()) return mappedPkg;
    }

    let current = path.dirname(resolvedEntry);
    while (true) {
      const candidate = path.join(current, "package.json");
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate === hostPkgPath ? undefined : candidate;
      }
      const parent = path.dirname(current);
      if (parent === current || path.basename(current) === "node_modules") return undefined;
      current = parent;
    }
  }

  /** 支持 ESM export default（实例或类）及纯 CommonJS 导出类（module.exports = class）；拒绝仅有命名导出 exports.activate 的模块。 */
  private extractDefaultPlugin(loaded: unknown): PluginModule | undefined {
    if (!loaded) return undefined;
    const rawCandidate = typeof loaded === "function"
      ? loaded
      : (typeof loaded === "object" && "default" in loaded ? (loaded as { default?: unknown }).default : undefined);
    if (!rawCandidate) return undefined;
    if (typeof rawCandidate === "object" && typeof (rawCandidate as { activate?: unknown }).activate === "function") {
      return rawCandidate as PluginModule;
    }
    if (
      typeof rawCandidate === "function" &&
      rawCandidate.prototype &&
      typeof (rawCandidate.prototype as { activate?: unknown }).activate === "function"
    ) {
      return new (rawCandidate as new () => PluginModule)();
    }
    return undefined;
  }
}
