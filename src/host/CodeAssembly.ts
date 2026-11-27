import dirPlugin from "../../plugins/command-dir/src/index";
import statsPlugin from "../../plugins/command-stats/src/index";
import boxPlugin from "../../plugins/shape-box/src/index";
import treeStarPlugin from "../../plugins/tree-star/src/index";
import { BuiltinAssembly } from "./BuiltinAssembly";
import type { PluginManager } from "./PluginManager";

/**
 * 方式 A 唯一顶层代码装配文件（组合根）。
 * 仅在方式 A 启动时加载；新增插件采用方式 A 接入时，只需修改此文件。
 */
export class CodeAssembly {
  private readonly helper = new BuiltinAssembly();

  activateOptionalPlugins(manager: PluginManager): void {
    this.helper.activatePackage(manager, statsPlugin, "plugins/command-stats");
    this.helper.activatePackage(manager, dirPlugin, "plugins/command-dir");
    this.helper.activatePackage(manager, boxPlugin, "plugins/shape-box");
    this.helper.activatePackage(manager, treeStarPlugin, "plugins/tree-star");
  }
}
