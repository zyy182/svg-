import dirPlugin from "../../plugins/command-dir/src/index";
import statsPlugin from "../../plugins/command-stats/src/index";
import boxPlugin from "../../plugins/shape-box/src/index";
import treeStarPlugin from "../../plugins/tree-star/src/index";
import type { PluginModule } from "../kernel/extension/PluginContext";
import { PackageManifestReader } from "./PackageManifestReader";
import type { PluginManager } from "./PluginManager";

export interface CodeAssemblyOptions {
  readonly pluginOptions?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

/**
 * 方式 A 唯一顶层代码装配文件（组合根）。
 * 仅在方式 A 启动时加载；新增插件采用方式 A 接入时，只需修改此文件。
 */
export class CodeAssembly {
  private readonly manifests = new PackageManifestReader();

  activateOptionalPlugins(manager: PluginManager, options?: CodeAssemblyOptions): void {
    const entries: readonly { readonly dir: string; readonly plugin: PluginModule }[] = [
      { dir: "plugins/command-stats", plugin: statsPlugin },
      { dir: "plugins/command-dir", plugin: dirPlugin },
      { dir: "plugins/shape-box", plugin: boxPlugin },
      { dir: "plugins/tree-star", plugin: treeStarPlugin },
    ];
    for (const entry of entries) {
      const manifest = this.manifests.readFromRepoDir(entry.dir);
      manager.activatePlugin({
        name: manifest.name,
        plugin: entry.plugin,
        contributes: manifest.contributes,
        options: options?.pluginOptions?.[manifest.name] ?? options?.pluginOptions?.[entry.dir],
        enforceManifest: true,
      });
    }
  }
}
