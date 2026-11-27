import type { AttributeHandler } from "../kernel/extension/AttributeHandler";
import type { CommandProvider } from "../kernel/extension/CommandProvider";
import type { PluginContext } from "../kernel/extension/PluginContext";
import type { SessionEventListener } from "../kernel/extension/SessionEvent";
import type { ShapeProvider } from "../kernel/extension/ShapeProvider";
import type { TreeDecorator } from "../kernel/extension/TreeDecorator";

export interface StagedSubscription {
  readonly listener: SessionEventListener;
  disposed: boolean;
  bindUnsubscribe(fn: () => void): void;
}

/**
 * 事务性暂存插件上下文：在插件激活期间仅暂存注册项，待校验无误后再原子提交至内核。
 * onSessionEvent 返回的退订回调在激活期与提交后均有效。
 */
export class StagedPluginContext implements PluginContext {
  private readonly stagedShapes: ShapeProvider[] = [];
  private readonly stagedCommands: CommandProvider[] = [];
  private readonly stagedDecorators: TreeDecorator[] = [];
  private readonly stagedAttributes: AttributeHandler[] = [];
  private readonly stagedSubscriptions: StagedSubscription[] = [];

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
    let realUnsubscribe: (() => void) | undefined;
    const handle: StagedSubscription = {
      listener,
      disposed: false,
      bindUnsubscribe: (fn: () => void) => {
        if (handle.disposed) fn();
        else realUnsubscribe = fn;
      },
    };
    this.stagedSubscriptions.push(handle);
    return () => {
      handle.disposed = true;
      if (realUnsubscribe) {
        realUnsubscribe();
        realUnsubscribe = undefined;
      } else {
        const index = this.stagedSubscriptions.indexOf(handle);
        if (index >= 0) this.stagedSubscriptions.splice(index, 1);
      }
    };
  }

  get shapes(): readonly ShapeProvider[] { return this.stagedShapes; }
  get commands(): readonly CommandProvider[] { return this.stagedCommands; }
  get decorators(): readonly TreeDecorator[] { return this.stagedDecorators; }
  get attributes(): readonly AttributeHandler[] { return this.stagedAttributes; }
  get subscriptions(): readonly StagedSubscription[] { return this.stagedSubscriptions; }
}
