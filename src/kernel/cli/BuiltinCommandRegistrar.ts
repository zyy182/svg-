import { AddToCommand } from "../application/commands/AddToCommand";
import { BackCommand } from "../application/commands/BackCommand";
import { CanvasCommand } from "../application/commands/CanvasCommand";
import { CreateCommand } from "../application/commands/CreateCommand";
import { DeleteCommand } from "../application/commands/DeleteCommand";
import { FrontCommand } from "../application/commands/FrontCommand";
import { GroupCommand } from "../application/commands/GroupCommand";
import { HelpCommand } from "../application/commands/HelpCommand";
import { InitCommand } from "../application/commands/InitCommand";
import { MoveCommand } from "../application/commands/MoveCommand";
import { QuitCommand } from "../application/commands/QuitCommand";
import { ReadCommand } from "../application/commands/ReadCommand";
import { RedoCommand } from "../application/commands/RedoCommand";
import { SaveCommand } from "../application/commands/SaveCommand";
import { ScaleCommand } from "../application/commands/ScaleCommand";
import { SetCommand } from "../application/commands/SetCommand";
import { ShowCommand } from "../application/commands/ShowCommand";
import { TreeCommand } from "../application/commands/TreeCommand";
import { UndoCommand } from "../application/commands/UndoCommand";
import { UngroupCommand } from "../application/commands/UngroupCommand";
import { EditorError } from "../domain/EditorError";
import type { CommandProvider } from "../extension/CommandProvider";
import type { CommandRegistry } from "./CommandRegistry";

/**
 * 内置命令装配器：通过 CommandRegistry 统一的 CommandProvider 扩展点注册 Phase 1 全部内置命令。
 */
export class BuiltinCommandRegistrar {
  registerAll(registry: CommandRegistry): void {
    const providers: readonly CommandProvider[] = [
      {
        name: "init", syntax: "init [w] [h]", needsDocument: false,
        create: (args, ctx) => {
          args.expect([0, 1, 2]);
          return new InitCommand(ctx.session, args.length ? args.number(0) : 800, args.length > 1 ? args.number(1) : 600);
        },
      },
      {
        name: "read", syntax: "read <file.svg>", needsDocument: false,
        create: (args, ctx) => { args.expect([1]); return new ReadCommand(ctx.session, args.at(0)); },
      },
      {
        name: "save", syntax: "save [file.svg]", needsDocument: true,
        create: (args, ctx) => { args.expect([0, 1]); return new SaveCommand(ctx.session, args.optional(0)); },
      },
      {
        name: "canvas", syntax: "canvas [w] [h]", needsDocument: true,
        create: (args, ctx) => {
          args.expect([0, 1, 2]);
          return new CanvasCommand(ctx.session, args.length ? args.number(0) : undefined, args.length > 1 ? args.number(1) : undefined);
        },
      },
      {
        name: "create", syntax: "create <type> <id> [params...] [in <containerId>]", needsDocument: true,
        create: (args, ctx) => {
          const { parameters, parent } = args.withParent();
          if (parameters.length < 2) throw new EditorError("create requires a type and an explicit id");
          return new CreateCommand(ctx.session, ctx.shapeRegistry, parameters.at(0), parameters.at(1), parameters.slice(2), parent);
        },
      },
      {
        name: "delete", syntax: "delete <id>", needsDocument: true,
        create: (args, ctx) => { args.expect([1]); return new DeleteCommand(ctx.session, args.at(0)); },
      },
      {
        name: "move", syntax: "move <id> <dx> <dy>", needsDocument: true,
        create: (args, ctx) => { args.expect([3]); return new MoveCommand(ctx.session, args.at(0), args.number(1), args.number(2)); },
      },
      {
        name: "scale", syntax: "scale <id> <factor>", needsDocument: true,
        create: (args, ctx) => { args.expect([2]); return new ScaleCommand(ctx.session, args.at(0), args.number(1)); },
      },
      {
        name: "set", syntax: "set <id> <attr> <value>", needsDocument: true,
        create: (args, ctx) => {
          args.expect([3]);
          return new SetCommand(ctx.session, args.at(0), args.at(1), args.at(2), ctx.attributeRegistry);
        },
      },
      {
        name: "group", syntax: "group <newGid> <id1> <id2>...", needsDocument: true,
        create: (args, ctx) => {
          if (args.length < 2) throw new EditorError("group requires an explicit id and at least one member");
          return new GroupCommand(ctx.session, args.at(0), args.slice(1));
        },
      },
      {
        name: "ungroup", syntax: "ungroup <gid>", needsDocument: true,
        create: (args, ctx) => { args.expect([1]); return new UngroupCommand(ctx.session, args.at(0)); },
      },
      {
        name: "addto", syntax: "addto <gid> <id>", needsDocument: true,
        create: (args, ctx) => { args.expect([2]); return new AddToCommand(ctx.session, args.at(0), args.at(1)); },
      },
      {
        name: "front", syntax: "front <id>", needsDocument: true,
        create: (args, ctx) => { args.expect([1]); return new FrontCommand(ctx.session, args.at(0)); },
      },
      {
        name: "back", syntax: "back <id>", needsDocument: true,
        create: (args, ctx) => { args.expect([1]); return new BackCommand(ctx.session, args.at(0)); },
      },
      {
        name: "tree", syntax: "tree [id]", needsDocument: true,
        create: (args, ctx) => { args.expect([0, 1]); return new TreeCommand(ctx.session, args.optional(0), ctx.treeRenderer); },
      },
      {
        name: "show", syntax: "show <id>", needsDocument: true,
        create: (args, ctx) => { args.expect([1]); return new ShowCommand(ctx.session, args.at(0)); },
      },
      {
        name: "help", syntax: "help", needsDocument: false,
        create: (args, ctx) => { args.expect([0]); return new HelpCommand(ctx.session, ctx.getHelpText()); },
      },
      {
        name: "undo", syntax: "undo", needsDocument: true,
        create: (args, ctx) => { args.expect([0]); return new UndoCommand(ctx.session); },
      },
      {
        name: "redo", syntax: "redo", needsDocument: true,
        create: (args, ctx) => { args.expect([0]); return new RedoCommand(ctx.session); },
      },
      {
        name: "quit", syntax: "quit (exit the CLI)", needsDocument: false,
        create: (args, ctx) => { args.expect([0]); return new QuitCommand(ctx.session); },
      },
    ];

    for (const provider of providers) {
      registry.register(provider);
    }
    registry.setHelpFooter(
      "All create forms accept a trailing in <containerId>. IDs are mandatory and case-sensitive.\n" +
      "set: fill, stroke, stroke-width, type geometry; text content uses text.\n" +
      "Comments begin with # at the start of a line. IO commands block undo/redo until the next edit.",
    );
  }
}
