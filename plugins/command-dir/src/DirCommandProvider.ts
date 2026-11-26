import type { Command } from "../../../src/kernel/application/Command";
import type { CommandArguments, CommandContext, CommandProvider } from "../../../src/kernel/extension/CommandProvider";
import { DirCommand } from "./DirCommand";
import type { DirectoryReader } from "./DirectoryReader";
import { NodeFsDirectoryAdapter } from "./NodeFsDirectoryAdapter";

/**
 * dir 命令扩展点提供者：将统一的 DirectoryReader 端口注入 DirCommand。
 */
export class DirCommandProvider implements CommandProvider {
  constructor(private readonly reader: DirectoryReader = new NodeFsDirectoryAdapter()) {}

  get name(): string { return "dir"; }
  get syntax(): string { return "dir (list entries in current working directory)"; }
  get needsDocument(): boolean { return false; }

  create(args: CommandArguments, context: CommandContext): Command {
    args.expect([0]);
    return new DirCommand(context.session, this.reader, context.workingDirectory);
  }
}
