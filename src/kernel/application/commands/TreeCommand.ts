import { TreeRenderer } from "../../extension/TreeRenderer";
import type { DocumentSession } from "../DocumentSession";
import { SessionCommand } from "../SessionCommand";

export class TreeCommand extends SessionCommand {
  constructor(
    session: DocumentSession,
    private readonly id?: string,
    private readonly renderer: TreeRenderer = new TreeRenderer(),
  ) {
    super(session);
  }

  override execute(): string {
    return this.renderer.render(this.session.requireDocument(), this.id);
  }
}
