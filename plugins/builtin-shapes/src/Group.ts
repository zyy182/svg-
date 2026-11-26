import { CompositeShape } from "../../../src/kernel/domain/CompositeShape";

export class Group extends CompositeShape {
  constructor(id: string) { super(id); }
  override get type(): string { return "g"; }
  override clone(): Group {
    const result = new Group(this.id);
    this.copyChildrenTo(result);
    return result;
  }
}
