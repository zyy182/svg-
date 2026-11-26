import type { DocumentStore } from "../kernel/application/DocumentStore";
import { DocumentSession } from "../kernel/application/DocumentSession";
import { BuiltinCommandRegistrar } from "../kernel/cli/BuiltinCommandRegistrar";
import { Cli } from "../kernel/cli/Cli";
import { CommandRegistry } from "../kernel/cli/CommandRegistry";
import { EditorError } from "../kernel/domain/EditorError";
import type { Shape } from "../kernel/domain/Shape";
import type { ShapeContainer } from "../kernel/domain/ShapeContainer";
import { AttributeHandlerRegistry } from "../kernel/extension/AttributeHandlerRegistry";
import { ShapeRegistry } from "../kernel/extension/ShapeRegistry";
import { TreeDecoratorRegistry } from "../kernel/extension/TreeDecoratorRegistry";
import { TreeRenderer } from "../kernel/extension/TreeRenderer";
import { SvgCodec } from "../kernel/infrastructure/SvgCodec";
import { SvgFileStore } from "../kernel/infrastructure/SvgFileStore";
import { CodeAssembly } from "./CodeAssembly";
import { PluginLoader } from "./PluginLoader";
import { type ErrorReporter, PluginManager } from "./PluginManager";

export interface AppHostOptions {
  readonly store?: DocumentStore;
  readonly workingDirectory?: string;
  readonly reportError?: ErrorReporter;
  /** 不传则走方式 A（代码装配）；传入路径则走方式 B（配置装配）。 */
  readonly configPath?: string;
  /** 为 true 时禁用全部可选插件，仅保留内置命令与内置六类图形（用于 Phase 1 兼容性基线）。 */
  readonly disableOptionalPlugins?: boolean;
}

export interface AssembledApp {
  readonly cli: Cli;
  readonly session: DocumentSession;
  readonly shapeRegistry: ShapeRegistry;
  readonly commandRegistry: CommandRegistry;
  readonly attributeRegistry: AttributeHandlerRegistry;
  readonly decoratorRegistry: TreeDecoratorRegistry;
  readonly treeRenderer: TreeRenderer;
  readonly codec: SvgCodec;
  readonly pluginManager: PluginManager;
}

/**
 * 宿主组合根工厂：装配内核各注册表、会话、存储适配器以及方式 A / 方式 B 插件体系。
 */
export class AppHost {
  create(options: AppHostOptions = {}): AssembledApp {
    const shapeRegistry = new ShapeRegistry();
    const attributeRegistry = new AttributeHandlerRegistry();
    const decoratorRegistry = new TreeDecoratorRegistry();
    const treeRenderer = new TreeRenderer(decoratorRegistry);
    const groupFactory = (id: string): Shape & ShapeContainer => {
      const shape = shapeRegistry.create("g", id, []);
      const container = shape.asContainer();
      if (!container) throw new EditorError("registered 'g' provider did not produce a container");
      return shape as Shape & ShapeContainer;
    };

    const codec = new SvgCodec(shapeRegistry, groupFactory);
    const store = options.store ?? new SvgFileStore(codec);
    const session = new DocumentSession(store, groupFactory);
    const commandRegistry = new CommandRegistry(
      session,
      shapeRegistry,
      attributeRegistry,
      treeRenderer,
      options.workingDirectory ?? process.cwd(),
    );

    // 通过统一扩展注册机制装配内置命令
    new BuiltinCommandRegistrar().registerAll(commandRegistry);

    const pluginManager = new PluginManager(
      session,
      shapeRegistry,
      commandRegistry,
      decoratorRegistry,
      attributeRegistry,
      options.reportError,
    );

    // 内置六类图形通过同一插件注册路径接入，禁用任何可选扩展时保持完整 Phase 1 能力
    const codeAssembly = new CodeAssembly();
    codeAssembly.activateBuiltinShapes(pluginManager);

    if (!options.disableOptionalPlugins) {
      if (options.configPath !== undefined) {
        new PluginLoader().loadFromConfig(options.configPath, pluginManager);
      } else {
        codeAssembly.activateOptionalPlugins(pluginManager);
      }
    }

    const cli = new Cli(session, commandRegistry);
    return {
      cli,
      session,
      shapeRegistry,
      commandRegistry,
      attributeRegistry,
      decoratorRegistry,
      treeRenderer,
      codec,
      pluginManager,
    };
  }
}
