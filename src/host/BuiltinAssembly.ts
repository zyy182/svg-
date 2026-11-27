import * as fs from "node:fs";
import * as path from "node:path";
import builtinShapesPlugin from "../../plugins/builtin-shapes/src/index";
import type { PluginContributes, PluginModule } from "../kernel/extension/PluginContext";
import type { PluginManager } from "./PluginManager";

/**
 * 内置能力装配器：仅负责注册 Phase 1 内置六类图形插件，绝不导入任何可选扩展插件。
 * 确保方式 B（--config）与 --no-plugins 启动时与可选插件实现保持彻底的模块级隔离。
 */
export class BuiltinAssembly {
  activateBuiltinShapes(manager: PluginManager): void {
    this.activatePackage(manager, builtinShapesPlugin, "plugins/builtin-shapes");
  }

  activatePackage(
    manager: PluginManager,
    plugin: PluginModule,
    relativePluginDir: string,
    options?: Readonly<Record<string, unknown>>,
  ): void {
    const manifest = this.readPackageManifest(relativePluginDir);
    manager.activatePlugin({
      name: manifest.name,
      plugin,
      contributes: manifest.contributes,
      options,
      enforceManifest: true,
    });
  }

  private readPackageManifest(relativePluginDir: string): { name: string; contributes: PluginContributes } {
    const repoRoot = this.locateRepoRoot();
    const pkgPath = path.join(repoRoot, relativePluginDir, "package.json");
    const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      name: string;
      contributes?: PluginContributes;
    };
    return { name: parsed.name, contributes: parsed.contributes ?? {} };
  }

  private locateRepoRoot(): string {
    let current = __dirname;
    for (let depth = 0; depth < 6; depth++) {
      if (fs.existsSync(path.join(current, "package.json")) && fs.existsSync(path.join(current, "plugins"))) {
        return current;
      }
      current = path.dirname(current);
    }
    return process.cwd();
  }
}
