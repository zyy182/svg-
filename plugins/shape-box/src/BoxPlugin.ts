import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { PluginContext, PluginModule } from "../../../src/kernel/extension/PluginContext";
import { BoxAttributeHandler } from "./BoxAttributeHandler";
import { BoxShapeProvider } from "./BoxShapeProvider";
import { BoxTypeDecorator } from "./BoxTypeDecorator";

/**
 * box 复合图形插件：同时通过三个扩展点注册图形类型、领域属性与树类型标签。
 * 激活期对 options.fill 执行 Fail-Fast 合法性校验。
 */
export class BoxPlugin implements PluginModule {
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void {
    let defaultFill: string | undefined;
    if (options?.fill !== undefined) {
      if (typeof options.fill !== "string" || !options.fill.trim()) {
        throw new Error("box plugin option 'fill' must be a non-empty string");
      }
      ValueRules.xmlText(options.fill);
      defaultFill = options.fill;
    }
    context.registerShape(new BoxShapeProvider(defaultFill));
    context.registerAttributeHandler(new BoxAttributeHandler());
    context.registerTreeDecorator(new BoxTypeDecorator());
  }
}
