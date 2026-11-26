import type { Command } from "../application/Command";
import type { DocumentSession } from "../application/DocumentSession";
import { EditorError } from "../domain/EditorError";
import { AttributeHandlerRegistry } from "../extension/AttributeHandlerRegistry";
import type { CommandContext, CommandProvider } from "../extension/CommandProvider";
import { ShapeRegistry } from "../extension/ShapeRegistry";
import { TreeRenderer } from "../extension/TreeRenderer";
import { Arguments } from "./Arguments";

/**
 * 纯命令注册表（内核侧）：仅依赖 CommandProvider 接口，不硬编码具体内置或插件命令。
 */
export class CommandRegistry {
  private readonly providers = new Map<string, CommandProvider>();
  private readonly context: CommandContext;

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

  register(provider: CommandProvider): void {
    if (!provider || typeof provider.name !== "string" || !provider.name.trim()) {
      throw new EditorError("invalid command provider: missing name");
    }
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
    return `${commandLines}\n\n${shapeLines}\n` +
      "All create forms accept a trailing in <containerId>. IDs are mandatory and case-sensitive.\n" +
      "set: fill, stroke, stroke-width, type geometry; text content uses text.\n" +
      "Comments begin with # at the start of a line. IO commands block undo/redo until the next edit.";
  }
}
