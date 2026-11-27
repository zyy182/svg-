import { createReadStream } from "node:fs";
import { AppHost } from "./host/AppHost";

interface ParsedCliArgs {
  readonly scriptPath?: string;
  readonly configPath?: string;
  readonly noPlugins: boolean;
}

function parseArgs(argv: readonly string[]): ParsedCliArgs | undefined {
  let scriptPath: string | undefined;
  let configPath: string | undefined;
  let noPlugins = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--script") {
      if (scriptPath !== undefined || i + 1 >= argv.length) return undefined;
      scriptPath = argv[++i]!;
    } else if (arg === "--config") {
      if (configPath !== undefined || i + 1 >= argv.length) return undefined;
      configPath = argv[++i]!;
    } else if (arg === "--no-plugins") {
      noPlugins = true;
    } else {
      return undefined;
    }
  }
  // --config 与 --no-plugins 语义互斥，拒绝静默忽略
  if (configPath !== undefined && noPlugins) return undefined;
  return { scriptPath, configPath, noPlugins };
}

// 进程启动入口：解析启动参数并委托给 AppHost 组合根（支持方式 A 代码装配与方式 B --config 配置装配）。
const parsed = parseArgs(process.argv.slice(2));
if (!parsed) {
  process.stderr.write("error: usage: npm run cli [-- (--config <plugins.config.json> | --no-plugins)] [--script <commands.txt>]\n");
  process.exitCode = 1;
} else {
  const app = new AppHost().create({
    configPath: parsed.configPath,
    disableOptionalPlugins: parsed.noPlugins,
    workingDirectory: process.cwd(),
    reportError: message => { process.stderr.write(`${message}\n`); },
  });
  const input = parsed.scriptPath ? createReadStream(parsed.scriptPath, { encoding: "utf8" }) : process.stdin;
  const interactive = !parsed.scriptPath && Boolean(process.stdin.isTTY);
  const stopOnError = Boolean(parsed.scriptPath);
  app.cli.run(input, process.stdout, process.stderr, interactive, stopOnError)
    .then(code => { process.exitCode = code; })
    .catch(error => {
      process.stderr.write(`error: ${String(error instanceof Error ? error.message : error).replace(/[\r\n]+/g, " ")}\n`);
      process.exitCode = 1;
    })
    .finally(() => { if (parsed.scriptPath) input.destroy(); });
}
