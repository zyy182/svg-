import type { DocumentSession } from "../kernel/application/DocumentSession";
import { CommandRegistry } from "../kernel/cli/CommandRegistry";
import { AttributeHandlerRegistry } from "../kernel/extension/AttributeHandlerRegistry";
import type { PluginContributes, PluginModule } from "../kernel/extension/PluginContext";
import { ShapeRegistry } from "../kernel/extension/ShapeRegistry";
import { TreeDecoratorRegistry } from "../kernel/extension/TreeDecoratorRegistry";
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
 * 方式 A（代码装配）与方式 B（配置装配）共用同一事务化激活、内核契约校验、清单核对、防重与失败回滚路径。
 */
export class PluginManager {
  private readonly loadedPlugins = new Set<string>();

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
    if (this.loadedPlugins.has(spec.name)) {
      this.emitError(`error: duplicate registration: plugins/${spec.name}`);
      return false;
    }

    const staged = new StagedPluginContext();
    try {
      spec.plugin.activate(staged, spec.options);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.emitError(`error: plugin failed to activate: ${spec.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return false;
    }

    // 1. 直接复用四个内核注册表的统一静态契约校验，消除双份校验漂移
    try {
      this.validateStagedContracts(staged);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.emitError(`error: plugin failed to activate: ${spec.name} (${reason.replace(/[\r\n]+/g, " ")})`);
      return false;
    }

    // 2. 防重复检查（含插件内部重名、跨插件重名及多默认容器冲突）
    const duplicateError = this.findDuplicateRegistration(staged);
    if (duplicateError) {
      this.emitError(duplicateError);
      return false;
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

    this.loadedPlugins.add(spec.name);
    return true;
  }

  private validateStagedContracts(staged: StagedPluginContext): void {
    for (const provider of staged.shapes) ShapeRegistry.validate(provider);
    for (const provider of staged.commands) CommandRegistry.validate(provider);
    for (const decorator of staged.decorators) TreeDecoratorRegistry.validate(decorator);
    for (const handler of staged.attributes) AttributeHandlerRegistry.validate(handler);
    for (const sub of staged.subscriptions) {
      if (typeof sub.listener !== "function") throw new Error("session event listener must be a function");
    }
  }

  private findDuplicateRegistration(staged: StagedPluginContext): string | undefined {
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
    for (const category of categories) {
      const seen = new Set<string>();
      for (const item of category.items) {
        if (seen.has(item.name) || category.exists(item.name)) {
          return `error: duplicate registration: ${category.key}/${item.name}`;
        }
        seen.add(item.name);
      }
    }
    const defaultContainers = staged.shapes.filter(provider => provider.isDefaultGroup === true);
    if (defaultContainers.length > 1 || (defaultContainers.length === 1 && this.shapes.hasDefaultGroup())) {
      return `error: duplicate registration: shapes/${defaultContainers[0]!.name}`;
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
