import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { BoxAttributeHandler } from "./BoxAttributeHandler";
import { BoxShapeProvider } from "./BoxShapeProvider";
import { BoxTypeDecorator } from "./BoxTypeDecorator";

/**
 * box 复合图形插件：同时通过三个扩展点注册图形类型、领域属性与树类型标签。
 */
export class BoxPlugin implements PluginModule {
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void {
    const defaultFill = typeof options?.fill === "string" && options.fill.trim() ? options.fill : undefined;
    context.registerShape(new BoxShapeProvider(defaultFill));
    context.registerAttributeHandler(new BoxAttributeHandler());
    context.registerTreeDecorator(new BoxTypeDecorator());
  }
}
