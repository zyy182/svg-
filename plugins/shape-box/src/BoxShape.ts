import { CompositeShape } from "../../../src/kernel/domain/CompositeShape";
import { EditorError } from "../../../src/kernel/domain/EditorError";
import type { Shape } from "../../../src/kernel/domain/Shape";

/**
 * 复合图形 box：由一个带 data-kind="box" 的容器与内部必要子部件 <id>-rect、<id>-label 组成。
 * 通过覆写内核容器钩子保护复合不变量，内核无需知晓 box 的存在。
 */
export class BoxShape extends CompositeShape {
  constructor(id: string) {
    super(id);
    this.setMetadata("data-kind", "box");
  }

  override get type(): string { return "g"; }
  get rectChildId(): string { return `${this.id}-rect`; }
  get labelChildId(): string { return `${this.id}-label`; }

  rectChild(): Shape {
    const child = this.findDirectChild(this.rectChildId);
    if (!child) throw new EditorError(`invalid box ${this.id}: missing ${this.rectChildId}`);
    return child;
  }

  labelChild(): Shape {
    const child = this.findDirectChild(this.labelChildId);
    if (!child) throw new EditorError(`invalid box ${this.id}: missing ${this.labelChildId}`);
    return child;
  }

  override validateUngroup(): void {
    throw new EditorError(`cannot ungroup box: ${this.id}`);
  }

  protected override validateRemoval(shape: Shape): void {
    if (shape.id === this.rectChildId || shape.id === this.labelChildId) {
      throw new EditorError(`cannot remove required child ${shape.id} from box ${this.id}`);
    }
  }

  override clone(): BoxShape {
    const copy = new BoxShape(this.id);
    this.copyChildrenTo(copy);
    return copy;
  }
}
