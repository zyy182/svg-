import type { Command } from "../../../src/kernel/application/Command";
import type { CommandArguments, CommandContext, CommandProvider } from "../../../src/kernel/extension/CommandProvider";
import { StatsCommand } from "./StatsCommand";

/**
 * stats 命令扩展点提供者。
 */
export class StatsCommandProvider implements CommandProvider {
  get name(): string { return "stats"; }
  get syntax(): string { return "stats (count shapes by type and containers)"; }
  get needsDocument(): boolean { return true; }

  create(args: CommandArguments, context: CommandContext): Command {
    args.expect([0]);
    return new StatsCommand(context.session);
  }
}
