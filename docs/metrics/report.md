# 代码结构与复杂度指标报告

> 由 [scripts/generate-metrics.mjs](../../scripts/generate-metrics.mjs) 自动从 Git 历史生成（基线标签 `final` @ `cf9e8e1` → 当前 `9ff1028`）。
> 统计范围排除 `node_modules/`、`dist/` 与测试文件；VSCode 扩展单独统计，不混入 CLI 重构增量。

## 1. CLI 代码行数与圈复杂度对比（`final` → 当前）

| 分类 | `final` 文件数 | 当前文件数 | `final` 总行数 | 当前总行数 | 行数变化 | `final` 圈复杂度 | 当前圈复杂度 | 圈复杂度增量 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 内核 | 46 | 51 | 1261 | 2014 | +753 | 558 | 629 | +71 |
| 装配处 | 1 | 6 | 19 | 617 | +598 | 10 | 144 | +134 |
| 插件 | 0 | 33 | 0 | 832 | +832 | 0 | 217 | +217 |
| **CLI 合计** | **47** | **90** | **1280** | **3463** | **+2183** | **568** | **990** | **+422** |

## 2. VSCode 扩展独立统计（不计入 CLI 增量）

| 模块 | 文件数 | 总行数 | 非空行数 | 圈复杂度 |
|---|---:|---:|---:|---:|
| `vscode-extension/src/` | 6 | 517 | 458 | 106 |

## 3. 文件清单与职责明细

| 分类 | 文件路径 | 职责 | 总行数 | 圈复杂度 |
|---|---|---|---:|---:|
| 插件 | `plugins/builtin-shapes/src/BuiltinShapesPlugin.ts` | 内置图形插件（BuiltinShapesPlugin） | 21 | 1 |
| 插件 | `plugins/builtin-shapes/src/Circle.ts` | 内置图形插件（Circle） | 18 | 6 |
| 插件 | `plugins/builtin-shapes/src/CircleShapeProvider.ts` | 内置图形插件（CircleShapeProvider） | 30 | 11 |
| 插件 | `plugins/builtin-shapes/src/Ellipse.ts` | 内置图形插件（Ellipse） | 18 | 6 |
| 插件 | `plugins/builtin-shapes/src/EllipseShapeProvider.ts` | 内置图形插件（EllipseShapeProvider） | 36 | 11 |
| 插件 | `plugins/builtin-shapes/src/Group.ts` | 内置图形插件（Group） | 11 | 3 |
| 插件 | `plugins/builtin-shapes/src/GroupShapeProvider.ts` | 内置图形插件（GroupShapeProvider） | 25 | 7 |
| 插件 | `plugins/builtin-shapes/src/Line.ts` | 内置图形插件（Line） | 18 | 6 |
| 插件 | `plugins/builtin-shapes/src/LineShapeProvider.ts` | 内置图形插件（LineShapeProvider） | 36 | 11 |
| 插件 | `plugins/builtin-shapes/src/Rect.ts` | 内置图形插件（Rect） | 18 | 6 |
| 插件 | `plugins/builtin-shapes/src/RectShapeProvider.ts` | 内置图形插件（RectShapeProvider） | 36 | 11 |
| 插件 | `plugins/builtin-shapes/src/Text.ts` | 内置图形插件（Text） | 28 | 13 |
| 插件 | `plugins/builtin-shapes/src/TextShapeProvider.ts` | 内置图形插件（TextShapeProvider） | 28 | 10 |
| 插件 | `plugins/builtin-shapes/src/index.ts` | 内置图形插件（index） | 17 | 1 |
| 插件 | `plugins/command-dir/src/DirCommand.ts` | dir 目录命令插件与适配器（DirCommand） | 53 | 13 |
| 插件 | `plugins/command-dir/src/DirCommandProvider.ts` | dir 目录命令插件与适配器（DirCommandProvider） | 21 | 5 |
| 插件 | `plugins/command-dir/src/DirPlugin.ts` | dir 目录命令插件与适配器（DirPlugin） | 15 | 2 |
| 插件 | `plugins/command-dir/src/DirectoryReader.ts` | dir 目录命令插件与适配器（DirectoryReader） | 14 | 1 |
| 插件 | `plugins/command-dir/src/NodeFsDirectoryAdapter.ts` | dir 目录命令插件与适配器（NodeFsDirectoryAdapter） | 32 | 9 |
| 插件 | `plugins/command-dir/src/index.ts` | dir 目录命令插件与适配器（index） | 9 | 1 |
| 插件 | `plugins/command-stats/src/StatsCommand.ts` | stats 统计命令插件（StatsCommand） | 39 | 8 |
| 插件 | `plugins/command-stats/src/StatsCommandProvider.ts` | stats 统计命令插件（StatsCommandProvider） | 17 | 4 |
| 插件 | `plugins/command-stats/src/StatsPlugin.ts` | stats 统计命令插件（StatsPlugin） | 11 | 1 |
| 插件 | `plugins/command-stats/src/index.ts` | stats 统计命令插件（index） | 7 | 1 |
| 插件 | `plugins/shape-box/src/BoxAttributeHandler.ts` | box 复合图形/属性/标签插件（BoxAttributeHandler） | 32 | 10 |
| 插件 | `plugins/shape-box/src/BoxPlugin.ts` | box 复合图形/属性/标签插件（BoxPlugin） | 16 | 3 |
| 插件 | `plugins/shape-box/src/BoxShape.ts` | box 复合图形/属性/标签插件（BoxShape） | 46 | 13 |
| 插件 | `plugins/shape-box/src/BoxShapeProvider.ts` | box 复合图形/属性/标签插件（BoxShapeProvider） | 72 | 14 |
| 插件 | `plugins/shape-box/src/BoxTypeDecorator.ts` | box 复合图形/属性/标签插件（BoxTypeDecorator） | 14 | 4 |
| 插件 | `plugins/shape-box/src/index.ts` | box 复合图形/属性/标签插件（index） | 9 | 1 |
| 插件 | `plugins/tree-star/src/ModifiedStarDecorator.ts` | modified-star 树标签插件（ModifiedStarDecorator） | 66 | 21 |
| 插件 | `plugins/tree-star/src/TreeStarPlugin.ts` | modified-star 树标签插件（TreeStarPlugin） | 13 | 2 |
| 插件 | `plugins/tree-star/src/index.ts` | modified-star 树标签插件（index） | 6 | 1 |
| 装配处 | `src/host/AppHost.ts` | 宿主组合根工厂，装配内核与双模式插件 | 105 | 7 |
| 装配处 | `src/host/CodeAssembly.ts` | 方式 A 顶层代码装配入口 | 64 | 9 |
| 装配处 | `src/host/PluginLoader.ts` | 方式 B 配置驱动动态插件加载器 | 201 | 53 |
| 装配处 | `src/host/PluginManager.ts` | 统一插件激活、清单校验、防重与回滚管理器 | 146 | 45 |
| 装配处 | `src/host/StagedPluginContext.ts` | 事务性暂存插件注册上下文 | 47 | 12 |
| 内核 | `src/kernel/application/Command.ts` | 命令模式抽象基类 | 10 | 6 |
| 内核 | `src/kernel/application/CommandHistory.ts` | Undo/Redo 历史栈与 IO 屏障 | 29 | 13 |
| 内核 | `src/kernel/application/DocumentSession.ts` | 会话状态管理与事件派发 | 94 | 23 |
| 内核 | `src/kernel/application/DocumentStore.ts` | 文档存储端口抽象 | 7 | 2 |
| 内核 | `src/kernel/application/EditCommand.ts` | 文档快照事务编辑命令基类 | 47 | 9 |
| 内核 | `src/kernel/application/SessionCommand.ts` | 非编辑类会话命令基类 | 9 | 3 |
| 内核 | `src/kernel/application/commands/AddToCommand.ts` | 内置命令实现：AddToCommand | 10 | 2 |
| 内核 | `src/kernel/application/commands/BackCommand.ts` | 内置命令实现：BackCommand | 8 | 2 |
| 内核 | `src/kernel/application/commands/CanvasCommand.ts` | 内置命令实现：CanvasCommand | 11 | 5 |
| 内核 | `src/kernel/application/commands/CreateCommand.ts` | 内置命令实现：CreateCommand | 24 | 3 |
| 内核 | `src/kernel/application/commands/DeleteCommand.ts` | 内置命令实现：DeleteCommand | 13 | 3 |
| 内核 | `src/kernel/application/commands/FrontCommand.ts` | 内置命令实现：FrontCommand | 8 | 2 |
| 内核 | `src/kernel/application/commands/GroupCommand.ts` | 内置命令实现：GroupCommand | 10 | 2 |
| 内核 | `src/kernel/application/commands/HelpCommand.ts` | 内置命令实现：HelpCommand | 7 | 2 |
| 内核 | `src/kernel/application/commands/InitCommand.ts` | 内置命令实现：InitCommand | 8 | 3 |
| 内核 | `src/kernel/application/commands/MoveCommand.ts` | 内置命令实现：MoveCommand | 11 | 3 |
| 内核 | `src/kernel/application/commands/QuitCommand.ts` | 内置命令实现：QuitCommand | 5 | 1 |
| 内核 | `src/kernel/application/commands/ReadCommand.ts` | 内置命令实现：ReadCommand | 8 | 3 |
| 内核 | `src/kernel/application/commands/RedoCommand.ts` | 内置命令实现：RedoCommand | 5 | 1 |
| 内核 | `src/kernel/application/commands/SaveCommand.ts` | 内置命令实现：SaveCommand | 8 | 3 |
| 内核 | `src/kernel/application/commands/ScaleCommand.ts` | 内置命令实现：ScaleCommand | 12 | 2 |
| 内核 | `src/kernel/application/commands/SetCommand.ts` | 内置命令实现：SetCommand | 31 | 4 |
| 内核 | `src/kernel/application/commands/ShowCommand.ts` | 内置命令实现：ShowCommand | 7 | 2 |
| 内核 | `src/kernel/application/commands/TreeCommand.ts` | 内置命令实现：TreeCommand | 17 | 2 |
| 内核 | `src/kernel/application/commands/UndoCommand.ts` | 内置命令实现：UndoCommand | 5 | 1 |
| 内核 | `src/kernel/application/commands/UngroupCommand.ts` | 内置命令实现：UngroupCommand | 8 | 2 |
| 内核 | `src/kernel/cli/Arguments.ts` | 命令参数解析视图 | 29 | 12 |
| 内核 | `src/kernel/cli/BuiltinCommandRegistrar.ts` | 内置命令注册装配器 | 133 | 28 |
| 内核 | `src/kernel/cli/Cli.ts` | REPL 与脚本执行器 | 70 | 20 |
| 内核 | `src/kernel/cli/CommandRegistry.ts` | 纯命令扩展点注册表 | 67 | 15 |
| 内核 | `src/kernel/cli/Tokenizer.ts` | 命令行词法分词器 | 23 | 15 |
| 内核 | `src/kernel/domain/AffineTransform.ts` | SVG 仿射变换解析与复合 | 59 | 30 |
| 内核 | `src/kernel/domain/CompositeShape.ts` | 容器图形抽象基类与不变量保护钩子 | 82 | 31 |
| 内核 | `src/kernel/domain/Document.ts` | SVG 文档根容器与结构操作 | 241 | 96 |
| 内核 | `src/kernel/domain/EditorError.ts` | 单行终端领域错误类型 | 7 | 1 |
| 内核 | `src/kernel/domain/Shape.ts` | 图形抽象基类与封装状态 | 202 | 100 |
| 内核 | `src/kernel/domain/ShapeContainer.ts` | 容器图形接口 | 17 | 1 |
| 内核 | `src/kernel/domain/ValueRules.ts` | 数值与 XML 名称校验规则 | 52 | 22 |
| 内核 | `src/kernel/extension/AttributeHandler.ts` | AttributeHandler 扩展点接口定义 | 30 | 1 |
| 内核 | `src/kernel/extension/AttributeHandlerRegistry.ts` | 属性处理器注册表与冲突裁决 | 102 | 32 |
| 内核 | `src/kernel/extension/CommandProvider.ts` | Command 扩展点接口定义 | 45 | 1 |
| 内核 | `src/kernel/extension/PluginContext.ts` | 插件上下文与模块导出接口 | 33 | 1 |
| 内核 | `src/kernel/extension/SessionEvent.ts` | 会话生命周期事件契约 | 15 | 1 |
| 内核 | `src/kernel/extension/ShapeProvider.ts` | ShapeProvider 扩展点接口定义 | 45 | 1 |
| 内核 | `src/kernel/extension/ShapeRegistry.ts` | 图形扩展点注册表 | 54 | 17 |
| 内核 | `src/kernel/extension/TreeDecorator.ts` | TreeDecorator 扩展点接口定义 | 24 | 1 |
| 内核 | `src/kernel/extension/TreeDecoratorRegistry.ts` | 树标签装饰器注册表 | 43 | 13 |
| 内核 | `src/kernel/extension/TreeRenderer.ts` | 支持标签装饰的结构树渲染器 | 47 | 16 |
| 内核 | `src/kernel/infrastructure/SvgCodec.ts` | 基于 ShapeRegistry 的 SVG XML 编解码器 | 112 | 45 |
| 内核 | `src/kernel/infrastructure/SvgElement.ts` | XML 解析中间节点 | 17 | 9 |
| 内核 | `src/kernel/infrastructure/SvgFileStore.ts` | UTF-8 与原子写文件存储适配器 | 53 | 16 |
| 装配处 | `src/main.ts` | CLI 进程启动入口与参数解析 | 54 | 18 |
| vscode-extension | `vscode-extension/src/SvgDocumentSymbolProvider.ts` | VSCode 扩展模块（SvgDocumentSymbolProvider） | 39 | 5 |
| vscode-extension | `vscode-extension/src/SvgFileClassifier.ts` | VSCode 扩展模块（SvgFileClassifier） | 15 | 3 |
| vscode-extension | `vscode-extension/src/SvgFileDecorationProvider.ts` | VSCode 扩展模块（SvgFileDecorationProvider） | 45 | 9 |
| vscode-extension | `vscode-extension/src/SvgOutlineParser.ts` | VSCode 扩展模块（SvgOutlineParser） | 273 | 76 |
| vscode-extension | `vscode-extension/src/extension.ts` | VSCode 扩展模块（extension） | 34 | 4 |
| vscode-extension | `vscode-extension/test/extension.test.ts` | VSCode 扩展模块（extension.test） | 111 | 9 |
