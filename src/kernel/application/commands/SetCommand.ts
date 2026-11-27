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

  private feedback(document: Document, fallbackValue?: string): string {
    const shape = document.find(this.id);
    const currentValue = this.attributes.read(document, this.id, this.attribute);
    const shown = currentValue !== undefined ? JSON.stringify(currentValue) : JSON.stringify(fallbackValue);
    return `${shape.label} updated: ${this.attribute}=${shown}`;
  }

  protected override apply(document: Document): string {
    this.attributes.apply(document, this.id, this.attribute, this.value);
    return this.feedback(document, this.value);
  }

  protected override undoFeedback(document: Document): string {
    if (this.attributes.isWriteOnlyHandled(document, this.id, this.attribute)) {
      return `undone: ${document.find(this.id).label} ${this.attribute}`;
    }
    return this.feedback(document);
  }
}
