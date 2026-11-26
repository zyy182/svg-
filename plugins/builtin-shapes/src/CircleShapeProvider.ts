import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Circle } from "./Circle";

export class CircleShapeProvider implements ShapeProvider {
  get name(): string { return "circle"; }
  get helpSyntax(): string { return "create circle <id> <cx> <cy> <r> [fill]"; }

  create(id: string, args: readonly string[]): Circle {
    if (![3, 4].includes(args.length)) throw new EditorError("invalid parameters for circle. use 'help'");
    const shape = new Circle(id, ValueRules.number(args[0]!), ValueRules.number(args[1]!), ValueRules.number(args[2]!));
    if (args[3] !== undefined) shape.set("fill", args[3]);
    return shape;
  }

  matchesSvg(tag: string): boolean { return tag === "circle"; }

  fromSvg(element: SvgElementView, id: string, _context: ShapeSvgContext): Circle {
    if (element.children.length > 0) throw new EditorError("circle cannot contain child elements");
    const num = (key: string, fallback = 0): number => {
      const value = element.attributes[key];
      return value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    };
    const shape = new Circle(id, num("cx"), num("cy"), num("r"));
    shape.loadSvgAttributes(element.attributes);
    shape.acceptSvgText(element.text);
    return shape;
  }
}
