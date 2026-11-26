import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { DirCommandProvider } from "./DirCommandProvider";
import type { DirectoryReader } from "./DirectoryReader";
import { NodeFsDirectoryAdapter } from "./NodeFsDirectoryAdapter";

/**
 * dir 命令插件入口类。
 */
export class DirPlugin implements PluginModule {
  constructor(private readonly reader: DirectoryReader = new NodeFsDirectoryAdapter()) {}

  activate(context: PluginContext): void {
    context.registerCommand(new DirCommandProvider(this.reader));
  }
}
