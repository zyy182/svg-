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

    const pluginsField = (parsed as { plugins?: unknown }).plugins;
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

    const manifest = this.readManifest(entry.module, request, localRequire);
    let loadedModule: unknown;
    try {
      loadedModule = localRequire(resolvedEntry);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      manager.emitError(`error: plugin failed to activate: ${manifest.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return;
    }

    const plugin = this.extractDefaultPlugin(loadedModule);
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

  private readManifest(
    originalSpec: string,
    normalizedRequest: string,
    localRequire: NodeRequire,
  ): ParsedPackageManifest {
    let packageJsonPath: string | undefined;
    try {
      if (path.isAbsolute(normalizedRequest)) {
        const candidate = path.join(normalizedRequest, "package.json");
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          packageJsonPath = candidate;
        }
      } else {
        packageJsonPath = localRequire.resolve(`${normalizedRequest}/package.json`);
      }
    } catch {
      packageJsonPath = undefined;
    }

    if (!packageJsonPath) {
      return { name: originalSpec, contributes: {} };
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as {
        name?: unknown;
        contributes?: unknown;
      };
      const name = typeof parsed.name === "string" && parsed.name.trim() ? parsed.name : originalSpec;
      const contributes = this.parseContributes(parsed.contributes);
      return { name, contributes };
    } catch {
      return { name: originalSpec, contributes: {} };
    }
  }

  private parseContributes(raw: unknown): PluginContributes {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const record = raw as Record<string, unknown>;
    const toList = (value: unknown): readonly string[] =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    return {
      shapes: toList(record.shapes),
      commands: toList(record.commands),
      decorators: toList(record.decorators),
      attributes: toList(record.attributes),
    };
  }

  private extractDefaultPlugin(loaded: unknown): PluginModule | undefined {
    if (!loaded || typeof loaded !== "object") return undefined;
    const candidate = (loaded as { default?: unknown }).default;
    if (!candidate || typeof candidate !== "object") return undefined;
    const activate = (candidate as { activate?: unknown }).activate;
    if (typeof activate !== "function") return undefined;
    return candidate as PluginModule;
  }
}
