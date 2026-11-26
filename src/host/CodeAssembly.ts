import * as fs from "node:fs";
import * as path from "node:path";
import builtinShapesPlugin from "../../plugins/builtin-shapes/src/index";
import dirPlugin from "../../plugins/command-dir/src/index";
import statsPlugin from "../../plugins/command-stats/src/index";
import boxPlugin from "../../plugins/shape-box/src/index";
import treeStarPlugin from "../../plugins/tree-star/src/index";
import type { PluginContributes, PluginModule } from "../kernel/extension/PluginContext";
import type { PluginManager } from "./PluginManager";

/**
 * 方式 A 唯一顶层代码装配文件（组合根）。
 * 新增插件采用方式 A 接入时，仅修改此文件；内核、加载器与既有插件保持零修改。
 */
export class CodeAssembly {
  activateBuiltinShapes(manager: PluginManager): void {
    this.activateWithPackageManifest(manager, builtinShapesPlugin, "plugins/builtin-shapes");
  }

  activateOptionalPlugins(manager: PluginManager): void {
    this.activateWithPackageManifest(manager, statsPlugin, "plugins/command-stats");
    this.activateWithPackageManifest(manager, dirPlugin, "plugins/command-dir");
    this.activateWithPackageManifest(manager, boxPlugin, "plugins/shape-box");
    this.activateWithPackageManifest(manager, treeStarPlugin, "plugins/tree-star");
  }

  private activateWithPackageManifest(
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
    // 兼容从 src/host（ts）或 dist/src/host（编译后 js）运行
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
