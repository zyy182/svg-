# PJ1 Phase 2 项目文档：插件实践与插件式重构

> 本项目在 Phase 1（tag `final`，提交 `0c307b2`）的 TypeScript CLI SVG 编辑器基础上，同一仓库持续演进至 Phase 2（tag `p2`），完整保留已有历史与所有 Phase 1 命令行为（禁用可选扩展时与 `final` 输出逐字节一致）。

---

## 第一部分：VSCode 插件实践（A.1–A.3）

源码位于 [`vscode-extension/`](../vscode-extension/)（独立 `package.json` 与 `tsconfig.json`，不混入 CLI 指标增量）。

### 1.1 功能与安装启动步骤

1. **A.1 SVG 文件标记**：在 VSCode Explorer 视图中，所有非目录的 `.svg`（不区分大小写）文件右侧显示 `[]` 标记，不修改文件名或文件内容；普通文本文件与目录（包括名为 `folder.svg` 的目录）不加标记。
2. **A.2 SVG 原生大纲**：打开任意 `.svg` 文本文件后，在 VSCode 原生 Outline（大纲）视图中展示元素的嵌套层级（根元素、容器、叶子）。带 `id` 元素显示为 `标签名#id`，无 `id` 元素显示为 `标签名`；点击大纲节点定位到对应源码行；编辑文档时实时更新；编辑过程中 XML 不完整时安全返回空大纲 `[]`，扩展不崩溃。

安装、测试与运行：

```bash
cd vscode-extension
npm install
npm test
# 在真实 VSCode 扩展开发宿主中启动并打开示例目录（包含 example.svg、plain.txt 与 folder.svg/ 目录）
code --extensionDevelopmentPath="$(pwd)" "$(pwd)/examples"
```

或在 VSCode 中打开 `vscode-extension/` 目录后按 `F5`（已提供 [`.vscode/launch.json`](../vscode-extension/.vscode/launch.json)）。

### 1.2 真实运行截图与验证结果

![SVG 文件标记的真实运行效果](images/vscode-svg-badge.png)

*图 1.1：VSCode Extension Development Host 中，Explorer 里 `example.svg` 右侧显示 `[]` 标记，而普通文本文件 `plain.txt` 与同名目录 `folder.svg/` 均未附加标记，实际文件名与内容保持不变。*

![SVG 大纲与源码定位的真实运行效果](images/vscode-svg-outline.png)

*图 1.2：以文本编辑器打开 `example.svg` 后，左下角原生 Outline 视图展示完整嵌套层级（`svg → g#flow → rect#start / g#nested → text, circle#dot`），无 `id` 的 `<text>` 显示为 `text`；点击 `rect#start` 后编辑器精确定位至第 3 行（`Ln 3, Col 5`）且面包屑同步更新。*

- **独立单元测试**（[`vscode-extension/test/extension.test.ts`](../vscode-extension/test/extension.test.ts)）：5/5 通过，覆盖大小写 `.svg`、同名目录 `folder.svg/`、非 SVG 文件、嵌套分组、无 id 元素、编辑动态更新、10 种不完整/非法 XML 容错、注释/CDATA/CRLF 处理。
- **真实 VSCode Extension Host 集成测试**（[`vscode-extension/test/vscode-host-runner.js`](../vscode-extension/test/vscode-host-runner.js)）：在本机真实 VSCode 进程中执行 `code --wait --disable-extensions --extensionDevelopmentPath=... --extensionTestsPath=... examples` 通过：
  - 验证 `SvgFileDecorationProvider.provideFileDecoration` 对 `example.svg` 返回 `badge="[]"`, `propagate=false`，对 `plain.txt` 和目录 `folder.svg/` 返回 `undefined`；
  - 验证原生命令 `vscode.executeDocumentSymbolProvider` 对 `example.svg` 返回 `svg -> g#flow -> [rect#start (line 2), g#nested -> [text, circle#dot]]`；
  - 验证实时编辑破坏 XML 时返回空数组 `[]` 不崩溃，恢复合法编辑后大纲立即刷新为 `svg -> [rect#added]`。

### 1.3 VSCode 与插件的职责及注册/回调机制（A.3）

| 角色 | 核心职责 |
|---|---|
| **VSCode 宿主（框架方）** | 管理工作区窗口、Explorer 树视图、原生 Outline 面板、文本缓冲区生命周期与防抖调度；定义稳定的扩展点契约（`vscode.FileDecorationProvider`、`vscode.DocumentSymbolProvider`）并维护注册表；按 `activationEvents`（此处为 `onStartupFinished`，确保用户尚未打开 `.svg` 时 Explorer 即可显示标记）拉起插件并管理 `Disposable` 资源回收。 |
| **本扩展（插件方）** | 在 [`vscode-extension/src/extension.ts`](../vscode-extension/src/extension.ts) 的 `activate(context)` 中实例化两个提供者，调用 `vscode.window.registerFileDecorationProvider` 与 `vscode.languages.registerDocumentSymbolProvider([{ pattern: "**/*.svg" }, { pattern: "**/*.SVG" }], ...)` 向宿主注册，并将返回的 `Disposable` 托管于 `context.subscriptions`；在回调被宿主触发时仅负责纯领域判定与解析，不直接操作 DOM 或视图渲染。 |

**控制反转（IoC）调用链路**：
1. **启动注册**：VSCode 触发 `activate(context)` → 插件向宿主注册 `SvgFileDecorationProvider`、`SvgDocumentSymbolProvider` 及文件监视器。
2. **文件装饰回调**：Explorer 渲染文件项时，VSCode 异步回调 `provideFileDecoration(uri, token)` → 插件调用 `vscode.workspace.fs.stat(uri)` 排除目录并用 `SvgFileClassifier` 判定后缀 → 返回 `FileDecoration("[]")` → VSCode 在 UI 行尾绘制徽标。
3. **大纲回调**：打开或编辑 `.svg` 文件时，VSCode 触发 `provideDocumentSymbols(document, token)` → 插件调用 `SvgOutlineParser.parse(document.getText())` 生成带精确 `range`/`selectionRange` 的 `SvgOutlineNode` 树 → 转换为 `vscode.DocumentSymbol[]` → VSCode 原生渲染 Outline 并响应点击跳转。

### 1.4 文件装饰与经典 Decorator、Adapter 模式对比（A.3）

- **与经典 Decorator（装饰器）模式的对应与差异**：
  - **相似点**：二者目标一致——在不修改被装饰对象（文件系统中的 `.svg` 文件条目/文件名）的前提下，动态为其附加额外表现行为（`[]` 徽标与 tooltip），且支持多个提供者按需叠加。
  - **关键差异**：经典 GoF Decorator 通过**同接口递归包装**（`Decorator implements Component` 且持有一个 `Component` 引用，层层嵌套转发调用）实现增强；而 VSCode 的 `FileDecorationProvider` 采用的是**外部贡献者 + 元数据合成（Contribution / Strategy-like Provider）**机制——插件**不持有** Explorer 树节点对象，也不实现树节点接口，而是通过 `Uri` 被宿主查询并返回一个不可变数据对象 `vscode.FileDecoration`，最终由 VSCode 视图层统一合并多个 Provider 的装饰结果并渲染。这避免了插件直接包装宿主内部 UI 对象所导致的强耦合与生命周期风险。
- **与经典 Adapter（适配器）模式的对应与差异**：
  - 本扩展内部显式落地了两处 Adapter：
    1. `SvgFileDecorationProvider` 将领域逻辑 `SvgFileClassifier`（纯路径+目录布尔判定，不依赖 `vscode`）适配为 `vscode.FileDecorationProvider` 接口，把 `vscode.Uri` 与 `vscode.workspace.fs.stat` 转换为内部判定输入，再把布尔结果适配为 `vscode.FileDecoration`。
    2. `SvgDocumentSymbolProvider` 将纯解析器 `SvgOutlineParser`（输出平台无关的 `SvgOutlineNode` 与 0-based `TextSpan`）适配为 `vscode.DocumentSymbolProvider` 接口，将内部树递归映射为 `vscode.DocumentSymbol`、`vscode.Range` 和 `vscode.Position`。
  - 这种分层适配使核心分类与解析逻辑完全脱离 VSCode 运行时，得以用标准 Node 测试极速覆盖全部边界。

### 1.5 Phase 1 解析、模型与遍历代码的复用评估（A.3）

| Phase 1 模块 | 复用结论 | 详细原因分析 |
|---|---|---|
| `SvgCodec`（基于 `saxes` 的 XML 解析） | **不可直接复用，可复用流式栈式解析思想** | ① Phase 1 的 `SvgCodec` 面向严格受控的 CLI 领域子集，遇到 `<path>`、`<defs>`、`<polygon>`、`<!DOCTYPE>`、`<?xml-stylesheet?>` 或未知属性会抛出 `EditorError` 拒绝整个文档，而 VSCode 大纲必须兼容任意标准 SVG 标签与属性；② `SvgCodec` 解析后丢弃了源码字符偏移与行列号，无法提供点击跳转必需的 `range` 与 `selectionRange`；③ `SvgCodec` 对无 `id` 元素会自动分配序号 ID 并发出警告，与 A.2“无 id 仅显示标签名”语义冲突。 |
| `Shape` / `Document` 领域模型 | **不适合复用** | CLI 领域模型服务于坐标编辑、仿射变换、Memento 撤销与序列化校验（10000 节点/5 MiB 限制等），与只读、容错、位置敏感的源码符号树职责正交；硬复用会迫使只读大纲引入不必要的图形构造与编辑约束。 |
| 树递归遍历逻辑（深度优先映射） | **思路可复用，数据结构需定制** | `Document` / `TreeRenderer` 的递归先序遍历结构与 `SvgDocumentSymbolProvider.toDocumentSymbol` 将 `SvgOutlineNode` 递归映射为 `vscode.DocumentSymbol` 树同构；但由于节点模型分别绑定编辑图形与源码范围，分别保留轻量级遍历代码耦合最低。 |

---

## 第二部分：CLI 插件式重构

### 2.1 重构前后架构对比（Phase 1 → Phase 2）

**Phase 1（重构前）**：`ShapeFactory` 与 `CommandRegistry` 分别硬编码了 6 种图形和 20 条命令的名称映射；`SetCommand` 直接调用 `shape.set()`、`TreeCommand` 直接调用 `document.tree()`，新增图形、命令、领域属性或树标签都需要修改核心代码。

![Phase 1 架构图](architecture.svg)（源码：[architecture.puml](architecture.puml)）

**Phase 2（重构后）**：严格拆分为「**内核 `src/kernel/`**」、「**装配处 `src/host/` + `src/main.ts`**」、「**独立插件 `plugins/*`**」三层。内核定义四个扩展点接口及对应注册表，通过**依赖反转（DIP）**使所有内置图形与扩展插件全部反向依赖内核公开接口，内核对具体实现零依赖；新增插件时内核、加载器与既有插件差异为 0，完整落地开闭原则（OCP）。

![Phase 2 架构图](architecture-phase2.svg)（源码：[architecture-phase2.puml](architecture-phase2.puml)）

### 2.2 扩展点清单（§1 交付物）

| 扩展点 | 接口名与定义位置 | 核心职责 | 内核调用位置（文件名与函数名） | 已有实现 | 禁用本阶段可选扩展时的缺省行为 | 实现违反契约时框架如何报错 |
|---|---|---|---|---|---|---|
| **图形扩展点** | `ShapeProvider`（[`src/kernel/extension/ShapeProvider.ts`](../src/kernel/extension/ShapeProvider.ts)） | 定义一种图形类型的 CLI 创建语法、`create` 构造逻辑、SVG 标签匹配优先级及 `fromSvg` 反序列化逻辑。 | ① [`src/kernel/extension/ShapeRegistry.ts`](../src/kernel/extension/ShapeRegistry.ts)：`ShapeRegistry.create()`、`ShapeRegistry.fromSvg()`；<br>② [`src/kernel/application/commands/CreateCommand.ts`](../src/kernel/application/commands/CreateCommand.ts)：`CreateCommand.apply()`；<br>③ [`src/kernel/infrastructure/SvgCodec.ts`](../src/kernel/infrastructure/SvgCodec.ts)：`SvgCodec.parse()` 内 `convert()`；<br>④ [`src/kernel/cli/CommandRegistry.ts`](../src/kernel/cli/CommandRegistry.ts)：`CommandRegistry.help()`。 | 内置六类（`plugins/builtin-shapes/`：`RectShapeProvider`, `CircleShapeProvider`, `EllipseShapeProvider`, `LineShapeProvider`, `TextShapeProvider`, `GroupShapeProvider`）；<br>扩展插件：`BoxShapeProvider`（`plugins/shape-box/`）。 | 仅内置六类（`rect`/`circle`/`ellipse`/`line`/`text`/`g`）生效；执行 `create box ...` 报 `error: unknown shape type: box (is the plugin loaded?)`；读入 `<g data-kind="box">` 自动由普通 `g` 降级读回并保留 `data-kind="box"`。 | ① 缺名：`error: plugin failed to activate: <name> (invalid shapes registration name)` 或 `invalid shape provider: missing name`；<br>② 重名：`error: duplicate registration: shapes/<name>` 并回滚整包；<br>③ 清单不符：`error: plugin manifest mismatch: <name> (...)` 并回滚；<br>④ 创建/读回抛错：`EditCommand` 丢弃文档副本，原文档与历史不变。 |
| **命令扩展点** | `Command`（抽象类，[`src/kernel/application/Command.ts`](../src/kernel/application/Command.ts)）与 `CommandProvider`（接口，[`src/kernel/extension/CommandProvider.ts`](../src/kernel/extension/CommandProvider.ts)） | 定义一条可用 CLI 命令的名称、`help` 语法说明、文档前置条件及参数校验与 `Command` 实例构造逻辑。 | ① [`src/kernel/cli/CommandRegistry.ts`](../src/kernel/cli/CommandRegistry.ts)：`CommandRegistry.build()`、`CommandRegistry.help()`；<br>② [`src/kernel/cli/Cli.ts`](../src/kernel/cli/Cli.ts)：`Cli.execute()`；<br>③ [`src/kernel/application/CommandHistory.ts`](../src/kernel/application/CommandHistory.ts)：`CommandHistory.execute()` / `undo()` / `redo()`。 | 内置 20 条命令（通过 [`BuiltinCommandRegistrar`](../src/kernel/cli/BuiltinCommandRegistrar.ts) 接入）；<br>扩展插件：`StatsCommandProvider` + `StatsCommand`（`plugins/command-stats/`）、`DirCommandProvider` + `DirCommand`（`plugins/command-dir/`）。 | 仅内置 20 条 Phase 1 命令生效；`help` 不列出 `stats` 和 `dir`；执行未加载命令输出 `error: unknown command: <name>`。 | ① 缺名/非法名：激活失败回滚；<br>② 重名：`error: duplicate registration: commands/<name>` 并回滚；<br>③ 清单不符：`error: plugin manifest mismatch: <name> (...)` 并回滚；<br>④ 执行阶段抛 `EditorError`：CLI 输出单行 `error: <msg>`，文档与历史保持不变。 |
| **树标签扩展点** | `TreeDecorator`（[`src/kernel/extension/TreeDecorator.ts`](../src/kernel/extension/TreeDecorator.ts)） | 为 `tree` 命令渲染的根行或图形行行尾追加附加标签（支持可选 `order` 排序权重），可配合 `SessionEvent` 维护实例内状态。 | ① [`src/kernel/extension/TreeDecoratorRegistry.ts`](../src/kernel/extension/TreeDecoratorRegistry.ts)：`TreeDecoratorRegistry.ordered()`；<br>② [`src/kernel/extension/TreeRenderer.ts`](../src/kernel/extension/TreeRenderer.ts)：`TreeRenderer.render()` 内 `decorateLine()`；<br>③ [`src/kernel/application/commands/TreeCommand.ts`](../src/kernel/application/commands/TreeCommand.ts)：`TreeCommand.execute()`。 | `BoxTypeDecorator`（`plugins/shape-box/`，输出 `(box)`）；<br>`ModifiedStarDecorator`（`plugins/tree-star/`，输出 `*`）。 | `TreeDecoratorRegistry` 为空，`TreeRenderer.render()` 不拼接任何后缀与尾随空格，`tree` 输出与 Phase 1 `final` 基线逐字节一致。 | ① 缺名/重名/清单不符：同上事务回滚；<br>② `decorate()` 返回 `undefined` 或空白串自动忽略不产生多余空格；<br>③ 激活失败时已暂存的 `SessionEvent` 监听器全部撤销，不泄漏回调。 |
| **属性行为扩展点** | `AttributeHandler`（[`src/kernel/extension/AttributeHandler.ts`](../src/kernel/extension/AttributeHandler.ts)） | 为特定图形的特定属性定义领域语义（如复合图形将属性传播到内部子部件），可选提供 `read()` 供 `set`/`undo` 反馈。 | ① [`src/kernel/extension/AttributeHandlerRegistry.ts`](../src/kernel/extension/AttributeHandlerRegistry.ts)：`AttributeHandlerRegistry.resolveHandler()`、`apply()`、`read()`；<br>② [`src/kernel/application/commands/SetCommand.ts`](../src/kernel/application/commands/SetCommand.ts)：`SetCommand.apply()`、`SetCommand.feedback()`。 | `BoxAttributeHandler`（`plugins/shape-box/`，注册名 `box-attributes`，处理 `box` 的 `fill` 与 `label`）。 | `AttributeHandlerRegistry` 无命中处理器，自动走 Phase 1 原有白名单逻辑（`shape.set(attr, value)`）：允许属性正常修改，未定义属性报 `error: unknown attribute: <attr>`。 | ① 缺名/重名/清单不符：事务回滚；<br>② 多处理器最高优先级平局：抛出 `EditorError("ambiguous attribute handlers for <id>.<attr>: ...")` 拒绝执行；<br>③ `handles`/`apply` 抛错：包装为 `EditorError("attribute handler '<name>' failed: ...")`，**绝不回退默认处理**，`EditCommand` 丢弃副本文档，文档与 undo/redo 历史完全回滚。 |

### 2.3 `dir` 命令的目录访问接口与适配器模式说明（§2.2）

`plugins/command-dir/` 完全独立于内核和内置命令表，采用经典 **对象适配器模式（Object Adapter）** 隔离文件系统依赖：

| 适配器模式角色 | 本项目对应类 / 接口 | 所在文件 | 职责说明 |
|---|---|---|---|
| **Target（目标接口）** | `DirectoryReader`（及 `DirectoryEntry`、`DirectoryEntryKind`） | [`plugins/command-dir/src/DirectoryReader.ts`](../plugins/command-dir/src/DirectoryReader.ts) | 定义领域无关的目录读取契约 `readEntries(dirPath: string): readonly DirectoryEntry[]`。 |
| **Adaptee（被适配者）** | Node.js `node:fs` 的 `fs.readdirSync(dirPath, { withFileTypes: true })` | Node.js 运行时 | 底层操作系统目录接口，返回 `fs.Dirent[]` 并抛出原生 `NodeJS.ErrnoException`。 |
| **Adapter（适配器）** | `NodeFsDirectoryAdapter` | [`plugins/command-dir/src/NodeFsDirectoryAdapter.ts`](../plugins/command-dir/src/NodeFsDirectoryAdapter.ts) | 实现 `DirectoryReader`，将 `fs.Dirent` 分类映射为 `"dir" \| "file" \| "link" \| "other"`（不遍历符号链接目标），过滤 `.` 和 `..`，将底层异常转换为统一 `EditorError("cannot read directory: <path>")`。 |
| **Client（客户端）** | `DirCommand`（由 `DirCommandProvider` 构造并注入 `DirectoryReader`） | [`plugins/command-dir/src/DirCommand.ts`](../plugins/command-dir/src/DirCommand.ts) | 仅依赖 `DirectoryReader`，完全不引入 `node:fs`；负责空目录提示 `(empty directory)`、按「目录 → 文件 → 符号链接 → 其他」及码点升序稳定排序、以及 `[DIR]  <name>` / `[FILE]  <name>` / `[LINK]  <name>` / `[OTHER]  <name>` 两空格分隔格式化。 |

- **特殊项与格式约定**：符号链接不跟随其目标，显示为 `[LINK]  <name>`；FIFO/Socket/设备等其他特殊文件系统项显示为 `[OTHER]  <name>`；所有标记后均按规范正文使用**两个空格**连接条目名。
- **双装配一致性与可测试性**：方式 A 与方式 B 均加载同一 `DirPlugin`，构造同一个 `DirCommandProvider` 与 `NodeFsDirectoryAdapter`；在 [`plugins/command-dir/test/dir.test.ts`](../plugins/command-dir/test/dir.test.ts) 中既用 `StubDirectoryReader` 测试替身独立验证了全部逻辑分支，又用真实临时目录验证了 `NodeFsDirectoryAdapter` 与双装配逐字节一致。

### 2.4 双装配机制、配置文件格式与 Git Diff 判据证明（§6）

**统一注册与校验路径**：无论方式 A 还是方式 B，所有插件均必须经过 [`src/host/PluginManager.ts`](../src/host/PluginManager.ts) 的 `activatePlugin()`。激活时先在 [`StagedPluginContext`](../src/host/StagedPluginContext.ts) 中暂存注册项与会话事件监听，依次校验：① `activate` 无抛错；② 同类名称无内部及全局重复；③ 实际注册集合与 `package.json` 的 `contributes` 声明完全一致；全部通过后再原子提交至内核注册表，任一步骤失败则彻底丢弃暂存并输出规范 `error:` 信息，主程序继续运行。

- **方式 A（改代码装配）**：入口为唯一顶层装配文件 [`src/host/CodeAssembly.ts`](../src/host/CodeAssembly.ts)。无 `--config` 启动时（`node dist/src/main.js`）自动运行方式 A。
  - 真实提交证明（Commit `65a8783` — `feat(host): wire box plugin in code assembly (Method A)`）：
    ```text
    git diff --name-status 65a8783^ 65a8783
    M	src/host/CodeAssembly.ts
    ```
    内核、加载器与既有插件差异为 0。
- **方式 B（改配置装配）**：通过 `--config plugins.config.json` 启动，由 [`src/host/PluginLoader.ts`](../src/host/PluginLoader.ts) 读取仓库根 [`plugins.config.json`](../plugins.config.json) 并按数组顺序动态 `createRequire` 解析加载；`PluginLoader` 零静态插件导入、零硬编码名称映射或 `switch` 分支。
  - 真实提交证明（Commit `17f5a30` — `feat(plugin): add box shape plugin via config assembly (Method B)`）：
    ```text
    git diff --name-status 17f5a30^ 17f5a30
    M	plugins.config.json
    A	plugins/shape-box/package.json
    A	plugins/shape-box/src/BoxAttributeHandler.ts
    A	plugins/shape-box/src/BoxPlugin.ts
    A	plugins/shape-box/src/BoxShape.ts
    A	plugins/shape-box/src/BoxShapeProvider.ts
    A	plugins/shape-box/src/BoxTypeDecorator.ts
    A	plugins/shape-box/src/index.ts
    A	plugins/shape-box/test/box.test.ts
    ```
    既有运行代码（`src/**` 与所有既有 `plugins/*`）差异为 0！

**配置文件格式（`plugins.config.json`）**：

```json
{
  "plugins": [
    { "module": "./plugins/command-stats" },
    { "module": "./plugins/command-dir" },
    { "module": "./plugins/shape-box", "options": { "fill": "#4a90d9" } },
    { "module": "./plugins/tree-star", "enabled": true }
  ]
}
```

- `module`（必填非空字符串）：相对路径以配置文件所在目录为基准解析，包名按 Node 模块解析规则解析；
- `enabled`（可选布尔，默认 `true`）：为 `false` 时完全跳过，不求值模块也不读取清单；
- `options`（可选普通对象）：作为第二个参数传入 `plugin.activate(context, options)`（例如 `box` 插件读取 `options.fill` 作为缺省填充色）；
- 插件 `package.json` 的 `contributes` 支持 `shapes`、`commands`、`decorators`、`attributes` 四类字符串数组（缺省为空数组）。

**四类失败与异常配置处理**（均写入 stderr 并继续启动，详见 [`test/plugin-framework.test.ts`](../test/plugin-framework.test.ts)）：
- 配置缺失/语法错/结构非法：`error: invalid plugin config`（回退至默认内置能力）
- 模块找不到：`error: plugin not found: <module>`
- 缺少默认导出或 `activate` 函数：`error: plugin has no default export: <module>`
- `contributes` 与实际注册不符：`error: plugin manifest mismatch: <name> (declared: …, registered: …)`
- 同类注册名重复：`error: duplicate registration: <category>/<name>`
- `activate` 抛错或模块存在但求值/子依赖失败：`error: plugin failed to activate: <name> (<reason>)`

---

### 2.5 架构决策记录（ADR）

#### ADR-1：属性扩展点契约、多处理器冲突裁决与事务回滚
- **背景**：`set <id> <attr> <value>` 既要保持 Phase 1 白名单语义，又要支持插件为复合图形定义领域属性（如 `box` 的 `fill` 与 `label`），且必须保证一次 `set` 构成单一 undo 单元并在中途抛错时彻底回滚。
- **决策**：
  1. **受控访问接口**：`AttributeHandler` 接收 `(shape, attr, value, context)` 与可选的 `read(shape, attr, context)`；`context` 仅暴露 `document`、`getShape(id)` 与 `setShapeAttribute(id, attr, value)`。处理器通过图形公开方法（如 `BoxShape.rectChildId`、`rectChild()`）定位并委托修改子部件，所有图形内部字段仍保持 `private`/`protected`。
  2. **多处理器裁决规则**：按 `priority ?? 0` 降序筛选命中处理器。若最高优先级唯一（如高优先级扩展覆盖低优先级处理器），执行该唯一胜出者；若最高优先级存在多个处理器平局，**显式拒绝并抛出 `EditorError("ambiguous attribute handlers for <id>.<attr>: ...")`**，杜绝静默覆盖。
  3. **事务与单 undo 单元**：`SetCommand` 继承 `EditCommand`，所有属性修改均在 `candidate = current.clone()` 副本文档上执行。无论一个 `AttributeHandler` 修改多少子部件，最终只生成一个 `SetCommand`（包含 `before`/`after` 完整文档 Memento），因此一次 `undo`/`redo` 原子恢复全部变更。若处理器在部分修改后抛错，`AttributeHandlerRegistry` 将非 `EditorError` 异常包装后向上抛出（**绝不回退默认属性处理**），`candidate` 被直接丢弃，原文档与 undo/redo 历史丝毫不受影响。
- **权衡**：快照克隆每次编辑带来 O(N) 拷贝开销，但在 10000 节点上限内耗时亚毫秒级，换来了对任意插件多子部件修改的绝对强事务一致性，免除了插件编写易错的逆向回滚逻辑。

#### ADR-2：`box` 子部件 ID 派生、不变量保护与读回降级策略
- **背景**：`box` 是由容器 `<g data-kind="box">` 与内部 `<id>-rect`、`<id>-label` 组成的复合图形，需要解决创建 ID 冲突、外部命令破坏内部结构以及安装/未安装插件时的 SVG 读回行为。
- **决策**：
  1. **子部件 ID 派生与整树冲突检查**：沿用 `<id>-rect` 与 `<id>-label`。内核 `Document.add()` 新增 `ensureSubtreeAvailable(shape)`，在插入前校验新增整棵子树的所有 ID 合法、子树内不重复且与文档已有 ID 不冲突；冲突则整条 `create box` 命令失败，不残留容器或任何子部件。
  2. **不变量保护钩子**：内核 `CompositeShape` 提供受保护钩子 `validateRemoval(shape)` 与 `validateUngroup()`，并将同容器重排独立为 `ShapeContainer.reorder(shape, front)`。`BoxShape` 覆写这两个钩子，直接拒绝 `ungroup n1` 以及通过 `delete`/`addto`/`group` 删除或移走 `n1-rect`、`n1-label`；而删除整个 `box`（`delete n1`）与内部绘制顺序调整（`front`/`back`）仍正常工作。内核无需知晓 `box` 存在。
  3. **读回策略区分**：
     - **未安装 `box` 插件**：`ShapeRegistry` 中仅 `GroupShapeProvider`（优先级 0）匹配 `<g>`，自动降级为普通 `Group` 并通过 `Shape.loadSvgAttributes` 保留 `data-kind="box"`，满足向后兼容。
     - **已安装 `box` 插件**：`BoxShapeProvider` 以优先级 10 优先匹配 `tag === "g" && attrs["data-kind"] === "box"`。若读入的 `box` 缺失必要直接子部件 `<id>-rect`（`rect`）或 `<id>-label`（`text`），或类型不符，选择**明确拒绝整个读入**并抛出 `EditorError`，保持当前活动文档不变，绝不生成半残 `BoxShape` 或留下虚假的 `data-kind="box"` 普通组。重复 ID 在 `SvgCodec` 预扫描阶段即直接拒绝。
- **权衡**：已装插件时选择“严格拒绝畸形 box”而非“告警降级”，避免了保存后再次写回畸形 `data-kind="box"` 造成语义污染，且与 `SvgCodec` 的整体原子读入原则一致。

#### ADR-3：`modified-star` 的 dirty 语义、祖先传播与多标签拼接顺序
- **背景**：结构树需要同时展示 `(box)` 类型标注与 `*` 未保存修改标记，且两个标签插件必须互不感知、可独立启停。
- **决策**：
  1. **Dirty 判定语义（基于保存点内容对比）**：`ModifiedStarDecorator` 将保存点（`init` / `read` / `save`）的整文档 SVG 与各节点 `ownSignature()` 保存在实例私有字段中（严禁模块级变量）。新建节点因不在基线签名表中会**立即标 `*`**；保存后基线刷新，`*` 清空；再编辑后差异节点标 `*`；**`undo` 回到保存点后，当前内容与基线一致，`*` 自动消失**，`redo` 后重新出现。
  2. **祖先传播策略（根行标 `*` + 节点自身标 `*`，不向中间祖先容器传播）**：文档整体相对基线有任意变化时，根行 `svg (WxH)` 标 `*` 提示存在未保存更改；图形行仅在其自身状态变化（通过 `Shape.ownSignature()`，容器覆写 `ownContentSignature()` 为空以排除子节点变动）时标 `*`。这样修改 `n1-rect` 时不会把整条祖先链 `g#flowchart`、`g#n1` 都染成 `*`，精准定位变更点。
  3. **多标签拼接顺序**：`TreeDecorator` 提供可选 `order` 权重（默认 `0`），`TreeDecoratorRegistry` 按 `(order 升序, 注册先后)` 稳定排序。类型标注 `BoxTypeDecorator` 设 `order = 10`，状态标记 `ModifiedStarDecorator` 设 `order = 100`，因此无论插件加载顺序如何，同一行多标签始终稳定输出 `g#n1 (box) *`，两插件完全互不感知。

#### ADR-4：插件清单校验时机、事务暂存回滚与模块加载失败分类
- **背景**：配置驱动加载面临模块缺失、内部依赖缺失、缺少默认导出、`contributes` 造假、重复注册及 `activate` 中途崩溃等故障，不能污染已加载插件或导致主程序退出。
- **决策**：
  1. **暂存后原子提交**：`PluginManager` 在 `activate` 执行前不向任何内核注册表写入，所有注册和 `SessionEvent` 订阅先进入 `StagedPluginContext`，待 `activate` 返回、防重校验通过且 `contributes` 与实际注册集合完全一致后，才一次性提交；任一检查失败即整包丢弃。
  2. **区分“顶层模块找不到”与“模块存在但求值/子依赖失败”**：`PluginLoader` 先调用 `localRequire.resolve(request)` 判断顶层模块是否存在，仅当此步失败时报告 `error: plugin not found: <module>`；一旦模块文件解析成功，后续 `localRequire(resolvedEntry)` 阶段抛出的任何错误（含子依赖 `MODULE_NOT_FOUND` 或语法错）均归类为 `error: plugin failed to activate: <name> (<reason>)`，避免误导排障。

---

### 2.6 与 AI 协作的检查与修正记录

以下记录本次 Phase 2 开发过程中对初始实现与 AI 方案的实际检查、发现的问题及具体修正：

| 阶段 | 发现的问题 / 检查项 | 具体修正与验证结果 |
|---|---|---|
| **架构设计** | Phase 1 的 `Document.group()` 直接 `new Group(id)`，若 `Group` 迁入插件会导致内核反向依赖 `plugins/builtin-shapes`。 | 在内核提取 `CompositeShape` 抽象容器基类，`Document` 通过注入 `GroupFactory` 回调创建分组；静态测试 [`test/architecture.test.ts`](../test/architecture.test.ts) 验证 `src/kernel/**` 对 `plugins/**` 与 `src/host/**` 零 import。 |
| **`box` 不变量与重排** | `Document.reorder()` 原来通过 `parent.remove(shape); parent.insert(shape, ...)` 实现；当 `BoxShape` 在 `validateRemoval` 中保护必要子部件后，`front n1-rect` / `back n1-rect` 会被误判为移走子部件而报错。 | 在 `ShapeContainer` 增加 `reorder(shape, front)` 方法，区分“同容器绘制顺序调整”与“跨容器/删除移除”；`front n1-rect` 正常通过，而 `delete`/`addto`/`group` 仍严格拒绝破坏 `box`。 |
| **静态架构检查（1）** | `BoxShapeProvider.fromSvg` 初版使用 `rect.type !== "rect"` 校验子部件类型，运行 `npm test` 时被 `architecture.test.ts` 的“禁止按 `shape.type` 分支”静态规则捕获并报错。 | 改为在 `fromSvg` 转换子节点时用 `Map<id, xmlTagName>` 记录源 XML 元素标签名并直接校验 `childTags.get(...)`，既消除了对领域对象 `.type` 的分支判断，又保持了不变量严格校验。 |
| **静态架构检查（2）** | `ModifiedStarDecorator.handleEvent` 初版使用 `if (event.type === ...)` 判断事件类型，触发了沿用自 Phase 1 的 AST 正则 `/\b\w+\.type\b/`。 | 重构为无分支的 `Record<SessionEvent["type"], () => void>` 事件分派表，既保持了架构测试规则的零放宽，又降低了方法圈复杂度。 |
| **加载器错误分类** | 若把 `require.resolve` 与 `require` 放在同一个 `try/catch` 中，插件内部 `require("./missing-helper")` 抛出的 `MODULE_NOT_FOUND` 会被误报为顶层 `plugin not found`。 | 在 `PluginLoader.loadSingleEntry` 中拆分两阶段捕获：仅顶层 `localRequire.resolve` 失败报 `plugin not found`，模块求值阶段任何异常均报 `plugin failed to activate`，并补齐专项单测验证。 |
| **VSCode 扩展激活与验证** | 若仅用 `onLanguage:xml` 激活扩展，用户在未打开任何 `.svg` 文件时 Explorer 中不会出现 `[]` 标记；另外非交互式终端无 macOS 截屏权限，不能靠猜测假设扩展在 VSCode 中正常。 | 改用 `activationEvents: ["onStartupFinished"]` 确保打开工作区即生效，并编写 [`vscode-host-runner.js`](../vscode-extension/test/vscode-host-runner.js) 直接在真实 VSCode Extension Host 中自动化验证了 `FileDecorationProvider`、`executeDocumentSymbolProvider`、实时编辑更新与不完整 XML 容错。 |

---

### 2.7 自动化指标与全量验收摘要

- **代码指标报告**（由 [`scripts/generate-metrics.mjs`](../scripts/generate-metrics.mjs) 自动从 Git 历史生成，严禁手填）：详见 [`docs/metrics/report.md`](../docs/metrics/report.md) 与 [`docs/metrics/metrics.json`](../docs/metrics/metrics.json)。
  - CLI 从 `final` 到 Phase 2：内核从 46 文件（1261 行 / CC 558）演进为 51 文件（2014 行 / CC 629，CC 仅增 +71）；装配处 6 文件（617 行 / CC 144）；5 个独立插件包共 33 文件（832 行 / CC 217），所有新增业务能力完全沉淀在插件层。
  - VSCode 扩展独立统计：6 文件、517 行、CC 106，未混入 CLI 增量。
- **双装配一致性与兼容性验证**：
  - 固定会话文件位于 [`doc/transcript/`](transcript/)：`cli-1.txt`、`cli-box.txt`、`cli-commands.txt`、`plugins.empty.json`。
  - [`test/dual-assembly.test.ts`](../test/dual-assembly.test.ts) 在真实子进程中验证：
    1. 方式 A（`node dist/src/main.js`）与方式 B（`node dist/src/main.js --config plugins.config.json`）在全部 3 份会话及固定临时工作目录上的 `stdout`、`stderr`、`exitCode` 逐字节一致；
    2. 禁用可选插件（`--config doc/transcript/plugins.empty.json`）运行 `cli-1.txt` 与从只读 tag `final` 导出编译运行的真实子进程输出逐字节一致。
- **全量自动化测试**：
  - CLI + 插件 + 架构 + 双装配测试：`npm test` — **71/71 全部通过**（0 失败，0 跳过）；
  - VSCode 扩展单元测试：`cd vscode-extension && npm test` — **5/5 全部通过**；
  - 真实 VSCode Extension Host 集成测试：**PASS**。
