# 代码结构与复杂度指标报告

> 由 [scripts/generate-metrics.mjs](../../scripts/generate-metrics.mjs) 严格从 Git 历史快照自动生成（基线 `final` @ `0c307b2` → 目标 `HEAD` @ `647463a`）。
> 统计范围严格排除全部测试文件（`test/`、`*/test/`、`*.test.ts`）、`node_modules/` 与 `dist/`；VSCode 扩展生产源码单独统计，不混入 CLI 重构增量。

## 1. CLI 生产代码行数与圈复杂度对比（`final` → 当前）

| 分类 | `final` 文件数 | 当前文件数 | `final` 总行数（非空） | 当前总行数（非空） | 非空行变化 | `final` 圈复杂度 | 当前圈复杂度 | 圈复杂度增量 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 内核 | 46 | 51 | 1261 (1192) | 2226 (2008) | +816 | 558 | 697 | +139 |
| 装配处 | 1 | 8 | 19 (18) | 763 (688) | +670 | 10 | 199 | +189 |
| 插件 | 0 | 33 | 0 (0) | 876 (779) | +779 | 0 | 229 | +229 |
| **CLI 合计** | **47** | **92** | **1280 (1210)** | **3865 (3475)** | **+2265** | **568** | **1125** | **+557** |

## 2. VSCode 扩展生产源码独立统计（不计入 CLI 增量）

| 模块 | 文件数 | 总行数 | 非空行数 | 圈复杂度 |
|---|---:|---:|---:|---:|
| `vscode-extension/src/` | 5 | 443 | 394 | 116 |

## 3. 文件清单与职责明细

| 分类 | 文件路径 | 职责 | 总行数 | 非空行数 | 圈复杂度 |
|---|---|---|---:|---:|---:|
| 插件 | `plugins/builtin-shapes/src/BuiltinShapesPlugin.ts` | 内置六类图形插件入口类 | 21 | 20 | 1 |
| 插件 | `plugins/builtin-shapes/src/Circle.ts` | 圆形图形领域类 | 18 | 17 | 6 |
| 插件 | `plugins/builtin-shapes/src/CircleShapeProvider.ts` | circle 图形 ShapeProvider 实现 | 30 | 26 | 11 |
| 插件 | `plugins/builtin-shapes/src/Ellipse.ts` | 椭圆图形领域类 | 18 | 17 | 6 |
| 插件 | `plugins/builtin-shapes/src/EllipseShapeProvider.ts` | ellipse 图形 ShapeProvider 实现 | 36 | 32 | 11 |
| 插件 | `plugins/builtin-shapes/src/Group.ts` | 普通分组容器领域类 | 11 | 10 | 3 |
| 插件 | `plugins/builtin-shapes/src/GroupShapeProvider.ts` | g 分组 ShapeProvider 实现（声明默认容器） | 26 | 22 | 8 |
| 插件 | `plugins/builtin-shapes/src/Line.ts` | 直线图形领域类 | 18 | 17 | 6 |
| 插件 | `plugins/builtin-shapes/src/LineShapeProvider.ts` | line 图形 ShapeProvider 实现 | 36 | 32 | 11 |
| 插件 | `plugins/builtin-shapes/src/Rect.ts` | 矩形图形领域类 | 18 | 17 | 6 |
| 插件 | `plugins/builtin-shapes/src/RectShapeProvider.ts` | rect 图形 ShapeProvider 实现 | 36 | 32 | 11 |
| 插件 | `plugins/builtin-shapes/src/Text.ts` | 文本图形领域类 | 28 | 27 | 13 |
| 插件 | `plugins/builtin-shapes/src/TextShapeProvider.ts` | text 图形 ShapeProvider 实现 | 28 | 24 | 10 |
| 插件 | `plugins/builtin-shapes/src/index.ts` | 内置六类图形插件包默认导出入口 | 17 | 15 | 1 |
| 插件 | `plugins/command-dir/src/DirCommand.ts` | Adapter 模式 Client：dir 命令排序与格式化实现 | 54 | 47 | 11 |
| 插件 | `plugins/command-dir/src/DirCommandProvider.ts` | dir 命令 CommandProvider 实现 | 21 | 18 | 5 |
| 插件 | `plugins/command-dir/src/DirPlugin.ts` | dir 命令插件入口类 | 15 | 13 | 2 |
| 插件 | `plugins/command-dir/src/DirectoryReader.ts` | Adapter 模式 Target：目录读取抽象端口接口 | 14 | 12 | 1 |
| 插件 | `plugins/command-dir/src/NodeFsDirectoryAdapter.ts` | Adapter 模式 Adapter：适配 Node.js fs.readdirSync | 35 | 31 | 12 |
| 插件 | `plugins/command-dir/src/index.ts` | dir 插件包默认导出入口 | 9 | 7 | 1 |
| 插件 | `plugins/command-stats/src/StatsCommand.ts` | stats 命令实现：DFS 统计各类叶子与容器数量 | 39 | 35 | 8 |
| 插件 | `plugins/command-stats/src/StatsCommandProvider.ts` | stats 命令 CommandProvider 实现 | 17 | 15 | 4 |
| 插件 | `plugins/command-stats/src/StatsPlugin.ts` | stats 命令插件入口类 | 11 | 10 | 1 |
| 插件 | `plugins/command-stats/src/index.ts` | stats 插件包默认导出入口 | 7 | 5 | 1 |
| 插件 | `plugins/shape-box/src/BoxAttributeHandler.ts` | box 领域属性处理器（fill 传播与 label 文本改写） | 40 | 36 | 11 |
| 插件 | `plugins/shape-box/src/BoxPlugin.ts` | box 插件入口类（支持 options.fill 缺省填充） | 25 | 24 | 4 |
| 插件 | `plugins/shape-box/src/BoxShape.ts` | box 复合图形领域类（保护子部件与解组不变量） | 46 | 39 | 13 |
| 插件 | `plugins/shape-box/src/BoxShapeProvider.ts` | box 图形 ShapeProvider 实现（创建与 SVG 读回校验） | 72 | 63 | 14 |
| 插件 | `plugins/shape-box/src/BoxTypeDecorator.ts` | box 结构树行尾类型标签装饰器（(box)） | 14 | 12 | 4 |
| 插件 | `plugins/shape-box/src/index.ts` | box 插件包默认导出入口 | 9 | 7 | 1 |
| 插件 | `plugins/tree-star/src/ModifiedStarDecorator.ts` | modified-star 树装饰器与实例私有 dirty 状态机 | 88 | 81 | 29 |
| 插件 | `plugins/tree-star/src/TreeStarPlugin.ts` | modified-star 插件入口类（订阅 SessionEvent） | 13 | 12 | 2 |
| 插件 | `plugins/tree-star/src/index.ts` | modified-star 插件包默认导出入口 | 6 | 4 | 1 |
| 装配处 | `src/host/AppHost.ts` | 宿主组合根工厂，隔离方式 A/B 与内置装配 | 98 | 89 | 6 |
| 装配处 | `src/host/BuiltinAssembly.ts` | 内置六类图形插件独立装配器（不依赖可选插件） | 20 | 18 | 1 |
| 装配处 | `src/host/CodeAssembly.ts` | 方式 A 唯一顶层可选插件代码装配入口 | 38 | 35 | 3 |
| 装配处 | `src/host/PackageManifestReader.ts` | 统一插件 package.json 与 contributes 读取校验器 | 88 | 81 | 27 |
| 装配处 | `src/host/PluginLoader.ts` | 方式 B 配置驱动动态插件加载器与四类故障处理 | 214 | 190 | 68 |
| 装配处 | `src/host/PluginManager.ts` | 统一插件激活、契约校验、清单核对、防重与回滚管理器 | 180 | 162 | 59 |
| 装配处 | `src/host/StagedPluginContext.ts` | 事务性暂存注册上下文与提交后可退订事件句柄 | 69 | 61 | 15 |
| 内核 | `src/kernel/application/Command.ts` | Command 模式抽象基类 | 10 | 9 | 6 |
| 内核 | `src/kernel/application/CommandHistory.ts` | Undo/Redo 历史栈与 IO 屏障管理 | 29 | 28 | 13 |
| 内核 | `src/kernel/application/DocumentSession.ts` | 活动文档会话管理与生命周期事件总线 | 94 | 82 | 23 |
| 内核 | `src/kernel/application/DocumentStore.ts` | 文档持久化端口抽象类 | 7 | 6 | 2 |
| 内核 | `src/kernel/application/EditCommand.ts` | 基于文档 Memento 副本的原子编辑命令基类 | 48 | 43 | 9 |
| 内核 | `src/kernel/application/SessionCommand.ts` | 非撤销类会话/查询命令基类 | 9 | 8 | 3 |
| 内核 | `src/kernel/application/commands/AddToCommand.ts` | 内置命令实现：AddToCommand | 10 | 9 | 2 |
| 内核 | `src/kernel/application/commands/BackCommand.ts` | 内置命令实现：BackCommand | 8 | 7 | 2 |
| 内核 | `src/kernel/application/commands/CanvasCommand.ts` | 内置命令实现：CanvasCommand | 11 | 10 | 5 |
| 内核 | `src/kernel/application/commands/CreateCommand.ts` | 内置命令实现：CreateCommand | 24 | 22 | 3 |
| 内核 | `src/kernel/application/commands/DeleteCommand.ts` | 内置命令实现：DeleteCommand | 13 | 12 | 3 |
| 内核 | `src/kernel/application/commands/FrontCommand.ts` | 内置命令实现：FrontCommand | 8 | 7 | 2 |
| 内核 | `src/kernel/application/commands/GroupCommand.ts` | 内置命令实现：GroupCommand | 11 | 10 | 2 |
| 内核 | `src/kernel/application/commands/HelpCommand.ts` | 内置命令实现：HelpCommand | 7 | 6 | 2 |
| 内核 | `src/kernel/application/commands/InitCommand.ts` | 内置命令实现：InitCommand | 8 | 7 | 3 |
| 内核 | `src/kernel/application/commands/MoveCommand.ts` | 内置命令实现：MoveCommand | 11 | 10 | 3 |
| 内核 | `src/kernel/application/commands/QuitCommand.ts` | 内置命令实现：QuitCommand | 5 | 4 | 1 |
| 内核 | `src/kernel/application/commands/ReadCommand.ts` | 内置命令实现：ReadCommand | 8 | 7 | 3 |
| 内核 | `src/kernel/application/commands/RedoCommand.ts` | 内置命令实现：RedoCommand | 5 | 4 | 1 |
| 内核 | `src/kernel/application/commands/SaveCommand.ts` | 内置命令实现：SaveCommand | 8 | 7 | 3 |
| 内核 | `src/kernel/application/commands/ScaleCommand.ts` | 内置命令实现：ScaleCommand | 12 | 11 | 2 |
| 内核 | `src/kernel/application/commands/SetCommand.ts` | 内置命令实现：SetCommand | 35 | 31 | 6 |
| 内核 | `src/kernel/application/commands/ShowCommand.ts` | 内置命令实现：ShowCommand | 7 | 6 | 2 |
| 内核 | `src/kernel/application/commands/TreeCommand.ts` | 内置命令实现：TreeCommand | 17 | 15 | 2 |
| 内核 | `src/kernel/application/commands/UndoCommand.ts` | 内置命令实现：UndoCommand | 5 | 4 | 1 |
| 内核 | `src/kernel/application/commands/UngroupCommand.ts` | 内置命令实现：UngroupCommand | 12 | 11 | 2 |
| 内核 | `src/kernel/cli/Arguments.ts` | 命令位置参数与 in 尾缀解析器 | 29 | 24 | 12 |
| 内核 | `src/kernel/cli/BuiltinCommandRegistrar.ts` | Phase 1 内置 20 条命令注册装配器 | 138 | 136 | 28 |
| 内核 | `src/kernel/cli/Cli.ts` | 交互式 REPL 与脚本模式执行器 | 70 | 66 | 20 |
| 内核 | `src/kernel/cli/CommandRegistry.ts` | 纯命令扩展点注册表（可注入帮助页尾） | 89 | 80 | 23 |
| 内核 | `src/kernel/cli/Tokenizer.ts` | 支持引号、转义与整行注释的分词器 | 23 | 22 | 15 |
| 内核 | `src/kernel/domain/AffineTransform.ts` | SVG 仿射变换解析与矩阵复合 | 59 | 54 | 30 |
| 内核 | `src/kernel/domain/CompositeShape.ts` | 复合容器图形抽象基类与移除/解组不变量钩子 | 81 | 68 | 30 |
| 内核 | `src/kernel/domain/Document.ts` | SVG 文档根容器、全局唯一性校验与结构操作 | 225 | 201 | 86 |
| 内核 | `src/kernel/domain/EditorError.ts` | 单行终端领域错误类型 | 7 | 7 | 1 |
| 内核 | `src/kernel/domain/Shape.ts` | 图形领域抽象基类、封装状态与自有状态签名 | 195 | 168 | 93 |
| 内核 | `src/kernel/domain/ShapeContainer.ts` | 容器图形接口（含同容器重排与解组校验） | 17 | 16 | 1 |
| 内核 | `src/kernel/domain/ValueRules.ts` | 数值、非负约束与 Unicode XML 名称校验规则 | 52 | 46 | 22 |
| 内核 | `src/kernel/extension/AttributeHandler.ts` | AttributeHandler 扩展点接口与只读文档视图定义 | 58 | 53 | 1 |
| 内核 | `src/kernel/extension/AttributeHandlerRegistry.ts` | 属性处理器注册表、优先级裁决与重入保护 | 178 | 162 | 61 |
| 内核 | `src/kernel/extension/CommandProvider.ts` | CommandProvider 扩展点接口与命令上下文定义 | 45 | 42 | 1 |
| 内核 | `src/kernel/extension/PluginContext.ts` | 插件注册上下文与模块导出接口定义 | 33 | 30 | 1 |
| 内核 | `src/kernel/extension/SessionEvent.ts` | 会话生命周期事件契约定义 | 15 | 13 | 1 |
| 内核 | `src/kernel/extension/ShapeProvider.ts` | ShapeProvider 扩展点接口与 SVG/创建上下文定义 | 47 | 43 | 1 |
| 内核 | `src/kernel/extension/ShapeRegistry.ts` | 图形扩展点注册表、默认容器工厂与平局冲突裁决 | 130 | 119 | 56 |
| 内核 | `src/kernel/extension/TreeDecorator.ts` | TreeDecorator 扩展点接口定义 | 24 | 22 | 1 |
| 内核 | `src/kernel/extension/TreeDecoratorRegistry.ts` | 树标签装饰器注册表与稳定排序 | 56 | 49 | 19 |
| 内核 | `src/kernel/extension/TreeRenderer.ts` | 结构树渲染器与装饰器异常安全封装 | 56 | 50 | 19 |
| 内核 | `src/kernel/infrastructure/SvgCodec.ts` | 基于 ShapeRegistry 的 SVG XML 编解码器 | 107 | 97 | 44 |
| 内核 | `src/kernel/infrastructure/SvgElement.ts` | XML 解析中间节点（实现 SvgElementView） | 17 | 14 | 9 |
| 内核 | `src/kernel/infrastructure/SvgFileStore.ts` | UTF-8/BOM 读取与原子替换文件存储适配器 | 53 | 50 | 16 |
| 装配处 | `src/main.ts` | CLI 进程启动入口、互斥参数校验与流调度 | 56 | 52 | 20 |
| vscode-extension | `vscode-extension/src/SvgDocumentSymbolProvider.ts` | 实现 DocumentSymbolProvider，适配原生 Outline 视图 | 39 | 36 | 5 |
| vscode-extension | `vscode-extension/src/SvgFileClassifier.ts` | 纯逻辑 SVG 文件判定器（排除目录与非 .svg） | 15 | 15 | 3 |
| vscode-extension | `vscode-extension/src/SvgFileDecorationProvider.ts` | 实现 FileDecorationProvider，为 .svg 附加 [] 标记 | 47 | 40 | 11 |
| vscode-extension | `vscode-extension/src/SvgOutlineParser.ts` | 带精确行列定位与 XML 容错的 SVG 大纲解析器 | 300 | 266 | 91 |
| vscode-extension | `vscode-extension/src/extension.ts` | VSCode 扩展激活入口，注册文件装饰与大纲提供者 | 42 | 37 | 6 |
