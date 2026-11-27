import type { DocumentSession } from "../kernel/application/DocumentSession";
import type { CommandRegistry } from "../kernel/cli/CommandRegistry";
import type { AttributeHandler } from "../kernel/extension/AttributeHandler";
import type { AttributeHandlerRegistry } from "../kernel/extension/AttributeHandlerRegistry";
import type { CommandProvider } from "../kernel/extension/CommandProvider";
import type { PluginContributes, PluginModule } from "../kernel/extension/PluginContext";
import type { ShapeProvider } from "../kernel/extension/ShapeProvider";
import type { ShapeRegistry } from "../kernel/extension/ShapeRegistry";
import type { TreeDecorator } from "../kernel/extension/TreeDecorator";
import type { TreeDecoratorRegistry } from "../kernel/extension/TreeDecoratorRegistry";
import { StagedPluginContext } from "./StagedPluginContext";

export interface PluginActivationSpec {
  readonly name: string;
  readonly plugin: PluginModule;
  readonly contributes?: PluginContributes;
  readonly options?: Readonly<Record<string, unknown>>;
  readonly enforceManifest?: boolean;
}

export type ErrorReporter = (message: string) => void;

/**
 * 统一插件管理器（装配层）：
 * 方式 A（代码装配）与方式 B（配置装配）必须共用此注册、契约校验、清单核对、防重与失败回滚路径。
 */
export class PluginManager {
  private readonly loadedPlugins: string[] = [];

  constructor(
    private readonly session: DocumentSession,
    private readonly shapes: ShapeRegistry,
    private readonly commands: CommandRegistry,
    private readonly decorators: TreeDecoratorRegistry,
    private readonly attributes: AttributeHandlerRegistry,
    private readonly reportError: ErrorReporter = (message: string) => { process.stderr.write(`${message}\n`); },
  ) {}

  get loaded(): readonly string[] {
    return Object.freeze([...this.loadedPlugins]);
  }

  emitError(message: string): void {
    this.reportError(message.startsWith("error:") ? message : `error: ${message}`);
  }

  /**
   * 事务性地激活单个插件：任何激活错误、契约不合法、重复注册或清单不一致均全部回滚，不影响既有状态。
   */
  activatePlugin(spec: PluginActivationSpec): boolean {
    const staged = new StagedPluginContext();

    try {
      spec.plugin.activate(staged, spec.options);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.emitError(`error: plugin failed to activate: ${spec.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return false;
    }

    // 1. 激活期前置校验所有扩展实现的方法签名与数值约束，避免运行期崩溃
    const contractFailure = this.validateStagedContracts(staged);
    if (contractFailure) {
      this.emitError(`error: plugin failed to activate: ${spec.name} (${contractFailure})`);
      return false;
    }

    const categories: readonly {
      readonly key: keyof PluginContributes;
      readonly items: readonly { readonly name: string }[];
      readonly exists: (name: string) => boolean;
    }[] = [
      { key: "shapes", items: staged.shapes, exists: name => this.shapes.has(name) },
      { key: "commands", items: staged.commands, exists: name => this.commands.has(name) },
      { key: "decorators", items: staged.decorators, exists: name => this.decorators.has(name) },
      { key: "attributes", items: staged.attributes, exists: name => this.attributes.has(name) },
    ];

    // 2. 防重复检查（包括插件内部重复及与已有注册表重复）
    for (const category of categories) {
      const seenInPlugin = new Set<string>();
      for (const item of category.items) {
        if (seenInPlugin.has(item.name) || category.exists(item.name)) {
          this.emitError(`error: duplicate registration: ${category.key}/${item.name}`);
          return false;
        }
        seenInPlugin.add(item.name);
      }
    }

    // 3. 校验 contributes 声明与实际注册集合是否完全一致
    if (spec.enforceManifest !== false) {
      const declared = this.normalizeContributes(spec.contributes);
      const registered = this.normalizeContributes({
        shapes: staged.shapes.map(item => item.name),
        commands: staged.commands.map(item => item.name),
        decorators: staged.decorators.map(item => item.name),
        attributes: staged.attributes.map(item => item.name),
      });
      if (!this.sameManifest(declared, registered)) {
        this.emitError(
          `error: plugin manifest mismatch: ${spec.name} ` +
          `(declared: ${this.formatContributes(declared)}, registered: ${this.formatContributes(registered)})`,
        );
        return false;
      }
    }

    // 4. 全部通过：原子提交到各内核注册表与会话事件总线，并绑定退订回调
    for (const shape of staged.shapes) this.shapes.register(shape);
    for (const command of staged.commands) this.commands.register(command);
    for (const decorator of staged.decorators) this.decorators.register(decorator);
    for (const attribute of staged.attributes) this.attributes.register(attribute);
    for (const sub of staged.subscriptions) {
      if (!sub.disposed) {
        sub.bindUnsubscribe(this.session.subscribe(sub.listener));
      }
    }

    this.loadedPlugins.push(spec.name);
    return true;
  }

  private validateStagedContracts(staged: StagedPluginContext): string | undefined {
    for (const provider of staged.shapes) {
      const err = this.validateShape(provider);
      if (err) return err;
    }
    for (const provider of staged.commands) {
      const err = this.validateCommand(provider);
      if (err) return err;
    }
    for (const decorator of staged.decorators) {
      const err = this.validateDecorator(decorator);
      if (err) return err;
    }
    for (const handler of staged.attributes) {
      const err = this.validateAttributeHandler(handler);
      if (err) return err;
    }
    for (const sub of staged.subscriptions) {
      if (typeof sub.listener !== "function") return "session event listener must be a function";
    }
    return undefined;
  }

  private validateShape(provider: ShapeProvider): string | undefined {
    if (!provider || typeof provider !== "object" || typeof provider.name !== "string" || !provider.name.trim()) {
      return "invalid shapes registration name";
    }
    if (typeof provider.helpSyntax !== "string" || !provider.helpSyntax.trim()) {
      return `shape provider '${provider.name}' missing helpSyntax`;
    }
    if (typeof provider.create !== "function" || typeof provider.matchesSvg !== "function" || typeof provider.fromSvg !== "function") {
      return `shape provider '${provider.name}' missing required methods`;
    }
    if (provider.svgMatchPriority !== undefined && (typeof provider.svgMatchPriority !== "number" || !Number.isFinite(provider.svgMatchPriority))) {
      return `shape provider '${provider.name}' svgMatchPriority must be a finite number`;
    }
    return undefined;
  }

  private validateCommand(provider: CommandProvider): string | undefined {
    if (!provider || typeof provider !== "object" || typeof provider.name !== "string" || !provider.name.trim()) {
      return "invalid commands registration name";
    }
    if (typeof provider.syntax !== "string" || !provider.syntax.trim()) {
      return `command provider '${provider.name}' missing syntax`;
    }
    if (typeof provider.needsDocument !== "boolean" || typeof provider.create !== "function") {
      return `command provider '${provider.name}' missing required contract fields`;
    }
    return undefined;
  }

  private validateDecorator(decorator: TreeDecorator): string | undefined {
    if (!decorator || typeof decorator !== "object" || typeof decorator.name !== "string" || !decorator.name.trim()) {
      return "invalid decorators registration name";
    }
    if (typeof decorator.decorate !== "function") {
      return `tree decorator '${decorator.name}' missing decorate method`;
    }
    if (decorator.order !== undefined && (typeof decorator.order !== "number" || !Number.isFinite(decorator.order))) {
      return `tree decorator '${decorator.name}' order must be a finite number`;
    }
    return undefined;
  }

  private validateAttributeHandler(handler: AttributeHandler): string | undefined {
    if (!handler || typeof handler !== "object" || typeof handler.name !== "string" || !handler.name.trim()) {
      return "invalid attributes registration name";
    }
    if (typeof handler.handles !== "function" || typeof handler.apply !== "function") {
      return `attribute handler '${handler.name}' missing handles or apply method`;
    }
    if (handler.read !== undefined && typeof handler.read !== "function") {
      return `attribute handler '${handler.name}' read must be a function`;
    }
    if (handler.priority !== undefined && (typeof handler.priority !== "number" || !Number.isFinite(handler.priority))) {
      return `attribute handler '${handler.name}' priority must be a finite number`;
    }
    return undefined;
  }

  private normalizeContributes(source?: PluginContributes): Record<keyof Required<PluginContributes>, readonly string[]> {
    const clean = (values?: readonly string[]): readonly string[] =>
      [...(values ?? [])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return {
      shapes: clean(source?.shapes),
      commands: clean(source?.commands),
      decorators: clean(source?.decorators),
      attributes: clean(source?.attributes),
    };
  }

  private sameManifest(
    left: Record<keyof Required<PluginContributes>, readonly string[]>,
    right: Record<keyof Required<PluginContributes>, readonly string[]>,
  ): boolean {
    const keys: readonly (keyof Required<PluginContributes>)[] = ["shapes", "commands", "decorators", "attributes"];
    for (const key of keys) {
      if (left[key].length !== right[key].length) return false;
      for (let i = 0; i < left[key].length; i++) {
        if (left[key][i] !== right[key][i]) return false;
      }
    }
    return true;
  }

  private formatContributes(manifest: Record<keyof Required<PluginContributes>, readonly string[]>): string {
    const parts: string[] = [];
    const keys: readonly (keyof Required<PluginContributes>)[] = ["shapes", "commands", "decorators", "attributes"];
    for (const key of keys) {
      if (manifest[key].length > 0) parts.push(`${key}=[${manifest[key].join(",")}]`);
    }
    return parts.length > 0 ? parts.join(" ") : "none";
  }
}
