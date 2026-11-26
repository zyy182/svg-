import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { ModifiedStarDecorator } from "./ModifiedStarDecorator";

/**
 * modified-star 树标签插件：每次激活创建独立的装饰器实例，保证多会话状态完全隔离。
 */
export class TreeStarPlugin implements PluginModule {
  activate(context: PluginContext): void {
    const decorator = new ModifiedStarDecorator();
    context.registerTreeDecorator(decorator);
    context.onSessionEvent(event => decorator.handleEvent(event));
  }
}
