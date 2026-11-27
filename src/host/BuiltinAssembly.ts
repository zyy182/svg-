import builtinShapesPlugin from "../../plugins/builtin-shapes/src/index";
import { PackageManifestReader } from "./PackageManifestReader";
import type { PluginManager } from "./PluginManager";

/**
 * 内置能力装配器：仅负责注册 Phase 1 内置六类图形插件，绝不导入任何可选扩展插件。
 */
export class BuiltinAssembly {
  private readonly manifests = new PackageManifestReader();

  activateBuiltinShapes(manager: PluginManager): void {
    const manifest = this.manifests.readFromRepoDir("plugins/builtin-shapes");
    manager.activatePlugin({
      name: manifest.name,
      plugin: builtinShapesPlugin,
      contributes: manifest.contributes,
      enforceManifest: true,
    });
  }
}
