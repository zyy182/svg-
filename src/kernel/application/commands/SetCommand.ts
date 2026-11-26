import type { Document } from "../../domain/Document";
import { AttributeHandlerRegistry } from "../../extension/AttributeHandlerRegistry";
import type { DocumentSession } from "../DocumentSession";
import { EditCommand } from "../EditCommand";

export class SetCommand extends EditCommand {
  constructor(
    session: DocumentSession,
    private readonly id: string,
    private readonly attribute: string,
    private readonly value: string,
    private readonly attributes: AttributeHandlerRegistry = new AttributeHandlerRegistry(),
  ) {
    super(session);
  }

  private feedback(document: Document): string {
    const shape = document.find(this.id);
    const currentValue = this.attributes.read(document, this.id, this.attribute);
    return `${shape.label} updated: ${this.attribute}=${JSON.stringify(currentValue)}`;
  }

  protected override apply(document: Document): string {
    this.attributes.apply(document, this.id, this.attribute, this.value);
    return this.feedback(document);
  }

  protected override undoFeedback(document: Document): string {
    return this.feedback(document);
  }
}
