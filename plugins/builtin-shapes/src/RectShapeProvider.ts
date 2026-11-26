import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Rect } from "./Rect";

export class RectShapeProvider implements ShapeProvider {
  get name(): string { return "rect"; }
  get helpSyntax(): string { return "create rect <id> <x> <y> <w> <h> [fill]"; }

  create(id: string, args: readonly string[]): Rect {
    if (![4, 5].includes(args.length)) throw new EditorError("invalid parameters for rect. use 'help'");
    const shape = new Rect(
      id,
      ValueRules.number(args[0]!),
      ValueRules.number(args[1]!),
      ValueRules.number(args[2]!),
      ValueRules.number(args[3]!),
    );
    if (args[4] !== undefined) shape.set("fill", args[4]);
    return shape;
  }

  matchesSvg(tag: string): boolean { return tag === "rect"; }

  fromSvg(element: SvgElementView, id: string, _context: ShapeSvgContext): Rect {
    if (element.children.length > 0) throw new EditorError("rect cannot contain child elements");
    const num = (key: string, fallback = 0): number => {
      const value = element.attributes[key];
      return value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    };
    const shape = new Rect(id, num("x"), num("y"), num("width"), num("height"), num("rx", num("ry")), num("ry", num("rx")));
    shape.loadSvgAttributes(element.attributes);
    shape.acceptSvgText(element.text);
    return shape;
  }
}
