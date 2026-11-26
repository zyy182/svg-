import type { AttributeHandler } from "../kernel/extension/AttributeHandler";
import type { CommandProvider } from "../kernel/extension/CommandProvider";
import type { PluginContext } from "../kernel/extension/PluginContext";
import type { SessionEventListener } from "../kernel/extension/SessionEvent";
import type { ShapeProvider } from "../kernel/extension/ShapeProvider";
import type { TreeDecorator } from "../kernel/extension/TreeDecorator";

/**
 * 事务性暂存插件上下文：在插件激活期间仅暂存注册项，待校验无误后再原子提交至内核。
 */
export class StagedPluginContext implements PluginContext {
  private readonly stagedShapes: ShapeProvider[] = [];
  private readonly stagedCommands: CommandProvider[] = [];
  private readonly stagedDecorators: TreeDecorator[] = [];
  private readonly stagedAttributes: AttributeHandler[] = [];
  private readonly stagedListeners: SessionEventListener[] = [];

  registerShape(provider: ShapeProvider): void {
    this.stagedShapes.push(provider);
  }

  registerCommand(provider: CommandProvider): void {
    this.stagedCommands.push(provider);
  }

  registerTreeDecorator(decorator: TreeDecorator): void {
    this.stagedDecorators.push(decorator);
  }

  registerAttributeHandler(handler: AttributeHandler): void {
    this.stagedAttributes.push(handler);
  }

  onSessionEvent(listener: SessionEventListener): () => void {
    this.stagedListeners.push(listener);
    return () => {
      const index = this.stagedListeners.indexOf(listener);
      if (index >= 0) this.stagedListeners.splice(index, 1);
    };
  }

  get shapes(): readonly ShapeProvider[] { return this.stagedShapes; }
  get commands(): readonly CommandProvider[] { return this.stagedCommands; }
  get decorators(): readonly TreeDecorator[] { return this.stagedDecorators; }
  get attributes(): readonly AttributeHandler[] { return this.stagedAttributes; }
  get listeners(): readonly SessionEventListener[] { return this.stagedListeners; }
}
