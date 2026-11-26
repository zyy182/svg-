import { EditorError } from "../../../src/kernel/domain/EditorError";
import { ValueRules } from "../../../src/kernel/domain/ValueRules";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Text } from "./Text";

export class TextShapeProvider implements ShapeProvider {
  get name(): string { return "text"; }
  get helpSyntax(): string { return 'create text <id> <x> <y> "content"'; }

  create(id: string, args: readonly string[]): Text {
    if (args.length !== 3) throw new EditorError("invalid parameters for text. use 'help'");
    return new Text(id, ValueRules.number(args[0]!), ValueRules.number(args[1]!), args[2]!);
  }

  matchesSvg(tag: string): boolean { return tag === "text"; }

  fromSvg(element: SvgElementView, id: string, _context: ShapeSvgContext): Text {
    if (element.children.length > 0) throw new EditorError("text cannot contain child elements");
    const num = (key: string, fallback = 0): number => {
      const value = element.attributes[key];
      return value === undefined ? fallback : ValueRules.number(value.endsWith("px") ? value.slice(0, -2) : value);
    };
    const shape = new Text(id, num("x"), num("y"), element.text);
    shape.loadSvgAttributes(element.attributes);
    shape.acceptSvgText(element.text);
    return shape;
  }
}
