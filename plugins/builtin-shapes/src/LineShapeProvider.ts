import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Line } from "./Line";

export class LineShapeProvider implements ShapeProvider {
  get name(): string { return "line"; }
  get helpSyntax(): string { return "create line <id> <x1> <y1> <x2> <y2> [stroke]"; }

  create(id: string, args: readonly string[]): Line {
    if (![4, 5].includes(args.length)) throw new EditorError("invalid parameters for line. use 'help'");
    const shape = new Line(
      id,
      ValueRules.number(args[0]!),
      ValueRules.number(args[1]!),
      ValueRules.number(args[2]!),
      ValueRules.number(args[3]!),
    );
    if (args[4] !== undefined) shape.set("stroke", args[4]);
    return shape;
  }

  matchesSvg(tag: string): boolean { return tag === "line"; }

  fromSvg(element: SvgElementView, id: string, _context: ShapeSvgContext): Line {
    if (element.children.length > 0) throw new EditorError("line cannot contain child elements");
    const num = (key: string, fallback = 0): number => {
      const value = element.attributes[key];
      return value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    };
    const shape = new Line(id, num("x1"), num("y1"), num("x2"), num("y2"));
    shape.loadSvgAttributes(element.attributes);
    shape.acceptSvgText(element.text);
    return shape;
  }
}
