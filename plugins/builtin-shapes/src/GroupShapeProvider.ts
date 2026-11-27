import { EditorError } from "../../../src/kernel/domain/EditorError";
import type { ShapeProvider, ShapeSvgContext, SvgElementView } from "../../../src/kernel/extension/ShapeProvider";
import { Group } from "./Group";

export class GroupShapeProvider implements ShapeProvider {
  get name(): string { return "g"; }
  get helpSyntax(): string { return "create g <id>"; }
  get isDefaultGroup(): boolean { return true; }

  create(id: string, args: readonly string[]): Group {
    if (args.length !== 0) throw new EditorError("invalid parameters for g. use 'help'");
    return new Group(id);
  }

  matchesSvg(tag: string): boolean { return tag === "g"; }

  fromSvg(element: SvgElementView, id: string, context: ShapeSvgContext): Group {
    const group = new Group(id);
    group.loadSvgAttributes(element.attributes);
    group.acceptSvgText(element.text);
    for (const child of element.children) {
      group.insert(context.convertChild(child));
    }
    return group;
  }
}
