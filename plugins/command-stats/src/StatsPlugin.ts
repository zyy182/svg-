import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { StatsCommandProvider } from "./StatsCommandProvider";

/**
 * stats 命令插件入口类。
 */
export class StatsPlugin implements PluginModule {
  activate(context: PluginContext): void {
    context.registerCommand(new StatsCommandProvider());
  }
}
