import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Ellipse } from "./Ellipse";

export class EllipseShapeProvider implements ShapeProvider {
  get name(): string { return "ellipse"; }
  get helpSyntax(): string { return "create ellipse <id> <cx> <cy> <rx> <ry> [fill]"; }

  create(id: string, args: readonly string[]): Ellipse {
    if (![4, 5].includes(args.length)) throw new EditorError("invalid parameters for ellipse. use 'help'");
    const shape = new Ellipse(
      id,
      ValueRules.number(args[0]!),
      ValueRules.number(args[1]!),
      ValueRules.number(args[2]!),
      ValueRules.number(args[3]!),
    );
    if (args[4] !== undefined) shape.set("fill", args[4]);
    return shape;
  }

  matchesSvg(tag: string): boolean { return tag === "ellipse"; }

  fromSvg(element: SvgElementView, id: string, _context: ShapeSvgContext): Ellipse {
    if (element.children.length > 0) throw new EditorError("ellipse cannot contain child elements");
    const num = (key: string, fallback = 0): number => {
      const value = element.attributes[key];
      return value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    };
    const shape = new Ellipse(id, num("cx"), num("cy"), num("rx"), num("ry"));
    shape.loadSvgAttributes(element.attributes);
    shape.acceptSvgText(element.text);
    return shape;
  }
}
