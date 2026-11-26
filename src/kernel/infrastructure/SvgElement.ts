import type { SvgElementView } from "../extension/ShapeProvider";

/** XML 解析阶段的中间节点，不作为可编辑领域模型使用。 */
export class SvgElement implements SvgElementView {
  private readonly items: SvgElement[] = [];
  private content = "";

  constructor(private readonly tag: string, private readonly attrs: Readonly<Record<string, string>>) {}

  get name(): string { return this.tag; }
  get attributes(): Readonly<Record<string, string>> { return this.attrs; }
  get children(): readonly SvgElement[] { return this.items; }
  get text(): string { return this.content; }
  addChild(child: SvgElement): void { this.items.push(child); }
  appendText(text: string): void { this.content += text; }
  all(): readonly SvgElement[] { return [this, ...this.items.flatMap(child => child.all())]; }
}
