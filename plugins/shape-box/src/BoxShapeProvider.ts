import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type {
  ShapeCreateContext,
  ShapeProvider,
  ShapeSvgContext,
  SvgElementView,
} from "../../../src/kernel/extension/ShapeProvider";
import { BoxShape } from "./BoxShape";

/**
 * box 图形扩展点提供者：
 * - 创建时通过 ShapeCreateContext 委托创建 rect 与 text 子部件，不耦合其他插件包；
 * - 序列化使用 data-kind="box"，读回时高优先级匹配并严格校验必要子部件不变量。
 */
export class BoxShapeProvider implements ShapeProvider {
  constructor(private readonly defaultFill?: string) {}

  get name(): string { return "box"; }
  get helpSyntax(): string { return 'create box <id> <x> <y> <w> <h> "label" [fill]'; }
  get svgMatchPriority(): number { return 10; }

  create(id: string, args: readonly string[], context: ShapeCreateContext): BoxShape {
    if (![5, 6].includes(args.length)) {
      throw new EditorError("invalid parameters for box. use 'help'");
    }
    const x = ValueRules.number(args[0]!);
    const y = ValueRules.number(args[1]!);
    const width = ValueRules.nonnegative(args[2]!, "width");
    const height = ValueRules.nonnegative(args[3]!, "height");
    const labelText = args[4]!;
    ValueRules.xmlText(labelText);
    const fill = args[5] ?? this.defaultFill;

    const box = new BoxShape(id);
    const rectArgs = fill !== undefined
      ? [String(x), String(y), String(width), String(height), fill]
      : [String(x), String(y), String(width), String(height)];
    const rect = context.createShape("rect", box.rectChildId, rectArgs);

    const textX = x + 20;
    const textY = y + height / 2 + 5;
    const label = context.createShape("text", box.labelChildId, [String(textX), String(textY), labelText]);

    box.insert(rect);
    box.insert(label);
    return box;
  }

  matchesSvg(tag: string, attributes: Readonly<Record<string, string>>): boolean {
    return tag === "g" && attributes["data-kind"] === "box";
  }

  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): BoxShape {
    const box = new BoxShape(id);
    box.loadSvgAttributes(element.attributes);
    box.acceptSvgText(element.text);
    const childTags = new Map<string, string>();
    for (const child of element.children) {
      const converted = context.convertChild(child);
      box.insert(converted);
      childTags.set(converted.id, child.name);
    }

    if (childTags.get(box.rectChildId) !== "rect" || childTags.get(box.labelChildId) !== "text") {
      throw new EditorError(
        `invalid box ${id}: expected direct children ${box.rectChildId} (rect) and ${box.labelChildId} (text)`,
      );
    }
    return box;
  }
}
