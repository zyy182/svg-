import type { AttributeHandler } from "./AttributeHandler";
import type { CommandProvider } from "./CommandProvider";
import type { SessionEventListener } from "./SessionEvent";
import type { ShapeProvider } from "./ShapeProvider";
import type { TreeDecorator } from "./TreeDecorator";

/**
 * 插件清单中声明的扩展点贡献项（对应 package.json 的 contributes 字段）。
 */
export interface PluginContributes {
  readonly shapes?: readonly string[];
  readonly commands?: readonly string[];
  readonly decorators?: readonly string[];
  readonly attributes?: readonly string[];
}

/**
 * 宿主向插件激活方法注入的统一注册上下文（方式 A 与方式 B 共用）。
 */
export interface PluginContext {
  registerShape(provider: ShapeProvider): void;
  registerCommand(provider: CommandProvider): void;
  registerTreeDecorator(decorator: TreeDecorator): void;
  registerAttributeHandler(handler: AttributeHandler): void;
  onSessionEvent(listener: SessionEventListener): () => void;
}

/**
 * 插件默认导出对象契约。
 */
export interface PluginModule {
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void;
}
