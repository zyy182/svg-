import type { Command } from "../application/Command";
import type { DocumentSession } from "../application/DocumentSession";
import { EditorError } from "../domain/EditorError";
import { AttributeHandlerRegistry } from "../extension/AttributeHandlerRegistry";
import type { CommandContext, CommandProvider } from "../extension/CommandProvider";
import { ShapeRegistry } from "../extension/ShapeRegistry";
import { TreeRenderer } from "../extension/TreeRenderer";
import { Arguments } from "./Arguments";

/**
 * 纯命令注册表（内核侧）：仅依赖 CommandProvider 接口，不硬编码具体内置或插件命令文案。
 */
export class CommandRegistry {
  private readonly providers = new Map<string, CommandProvider>();
  private readonly context: CommandContext;
  private helpFooter = "";

  constructor(
    private readonly session: DocumentSession,
    private readonly shapeRegistry: ShapeRegistry = new ShapeRegistry(),
    private readonly attributeRegistry: AttributeHandlerRegistry = new AttributeHandlerRegistry(),
    private readonly treeRenderer: TreeRenderer = new TreeRenderer(),
    private readonly workingDirectory: string = process.cwd(),
  ) {
    this.context = {
      session: this.session,
      shapeRegistry: this.shapeRegistry,
      attributeRegistry: this.attributeRegistry,
      treeRenderer: this.treeRenderer,
      getHelpText: () => this.help(),
      workingDirectory: this.workingDirectory,
    };
  }

  /** 由装配层注入可选帮助页尾说明，保持内核注册表与具体命令语法解耦。 */
  setHelpFooter(footer: string): void {
    this.helpFooter = footer;
  }

  static validate(provider: CommandProvider): void {
    if (!provider || typeof provider !== "object") {
      throw new EditorError("invalid command provider: expected object");
    }
    if (typeof provider.name !== "string" || !/^\S+$/.test(provider.name)) {
      throw new EditorError("invalid command provider: name must be a non-empty token without whitespace");
    }
    if (typeof provider.syntax !== "string" || !provider.syntax.trim()) {
      throw new EditorError(`invalid command provider '${provider.name}': missing syntax`);
    }
    if (typeof provider.needsDocument !== "boolean") {
      throw new EditorError(`invalid command provider '${provider.name}': needsDocument must be boolean`);
    }
    if (typeof provider.create !== "function") {
      throw new EditorError(`invalid command provider '${provider.name}': missing create method`);
    }
  }

  register(provider: CommandProvider): void {
    CommandRegistry.validate(provider);
    if (this.providers.has(provider.name)) {
      throw new EditorError(`duplicate registration: commands/${provider.name}`);
    }
    this.providers.set(provider.name, provider);
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  names(): readonly string[] {
    return [...this.providers.keys()];
  }

  build(name: string, tokens: readonly string[]): Command {
    const provider = this.providers.get(name);
    if (!provider) throw new EditorError(`unknown command: ${name}`);
    if (provider.needsDocument) this.session.requireDocument();
    return provider.create(new Arguments(tokens), this.context);
  }

  help(): string {
    const commandLines = [...this.providers.values()].map(item => item.syntax).join("\n");
    const shapeLines = this.shapeRegistry.all().map(item => item.helpSyntax).join("\n");
    const sections = [commandLines];
    const tail = [shapeLines, this.helpFooter].filter(Boolean).join("\n");
    if (tail) sections.push(tail);
    return sections.join("\n\n");
  }
}
