# PJ1 Phase 2 项目文档：插件实践与插件式重构

> 本项目在 Phase 1（tag `final`，提交 `0c307b2`）的 TypeScript CLI SVG 编辑器基础上，在同一远程仓库持续演进至 Phase 2（tag `p2`），完整保留已有历史与 Phase 1 全部命令行为（禁用可选扩展时与 `final` 输出逐字节一致）。

---

## 第一部分：VSCode 插件实践（A.1–A.3）

源码位于 [`vscode-extension/`](../vscode-extension/)（独立 `package.json` 与 `tsconfig.json`，不混入 CLI 指标增量）。

### 1.1 功能与安装启动步骤

1. **A.1 SVG 文件标记**：在 VSCode Explorer 视图中，所有非目录 `.svg` 文件（不区分大小写，含 `.SVG`/`.Svg`）右侧显示 `[]` 标记，不修改文件名或文件内容；普通文本文件与目录（包括名为 `folder.svg` 的目录）不加标记。
2. **A.2 SVG 原生大纲**：打开 `.svg` 文本文件后，在 VSCode 原生 Outline 视图展示嵌套层级（带 `id` 显示 `标签名#id`，无 `id` 显示 `标签名`）；点击节点定位源码；编辑实时更新；XML 不完整时安全清空大纲 `[]` 不崩溃。

```bash
cd vscode-extension
npm install
npm test
code --extensionDevelopmentPath="$(pwd)" "$(pwd)/examples"
```

或在 VSCode 中打开 `vscode-extension/` 后按 `F5`（已配置 [`.vscode/launch.json`](../vscode-extension/.vscode/launch.json)）。若新版 VSCode 默认用 Image Preview 打开 `.svg`，可右键选择 `Open With... -> Text Editor` 或设置 `"workbench.editorAssociations": { "*.svg": "default" }`。

### 1.2 真实运行截图与验证结果

![SVG 文件标记的真实运行效果](images/vscode-svg-badge.png)

*图 1.1：VSCode Extension Development Host 中，Explorer 里 `example.svg` 右侧显示 `[]` 标记，`plain.txt` 与同名目录 `folder.svg/` 无标记。*

![SVG 大纲与源码定位的真实运行效果](images/vscode-svg-outline.png)

*图 1.2：以文本编辑器打开 `example.svg` 后，左下角原生 Outline 展示完整嵌套层级（`svg → g#flow → rect#start / g#nested → text, circle#dot`），无 `id` 的 `<text>` 显示为 `text`；点击 `rect#start` 定位至第 3 行（`Ln 3, Col 5`）。*

- **单元测试**（[`vscode-extension/test/extension.test.ts`](../vscode-extension/test/extension.test.ts)）：**5/5 通过**，覆盖混合大小写 `.Svg`、同名目录 `folder.svg/`、嵌套分组、无 id 元素、Unicode 名称、编辑更新、15 种非法/不完整 XML（含属性缺空白、属性值含 `<`、重复 `id`、`</ g>`、`<!bad>`）与 DOCTYPE 内部注释。
- **真实 VSCode Extension Host 集成测试**（[`vscode-extension/test/vscode-host-runner.js`](../vscode-extension/test/vscode-host-runner.js)）：实测通过 `FileDecorationProvider`、`executeDocumentSymbolProvider`、实时编辑更新与不完整 XML 清空容错。

### 1.3 VSCode 与插件职责及注册/回调过程（A.3）

- **VSCode 宿主（框架方）**：管理工作区、Explorer 树视图、原生 Outline 面板与调度防抖；暴露稳定的扩展点接口（`FileDecorationProvider`、`DocumentSymbolProvider`），按 `activationEvents: ["onStartupFinished"]` 启动扩展并在生命周期结束时自动释放 `context.subscriptions` 托管的全部 `Disposable`。
- **本扩展（插件方）**：在 [`vscode-extension/src/extension.ts`](../vscode-extension/src/extension.ts) 的 `activate(context)` 中向宿主注册 `SvgFileDecorationProvider`、`SvgDocumentSymbolProvider`（匹配 `**/*.[sS][vV][gG]`）、文件创建/删除监视器及 `onDidRenameFiles` 重命名监听，所有回调均由宿主控制反转（IoC）按需调用并响应 `CancellationToken`。

### 1.4 文件装饰与经典 Decorator、Adapter 模式三维对比（A.3）

| 对比维度 | 经典 GoF Decorator | 经典 GoF Adapter | VSCode `FileDecorationProvider` 机制 |
|---|---|---|---|
| **核心意图** | 不改目标对象源码的前提下动态叠加附加行为 | 将既有不兼容接口（Adaptee）转换为调用方期望接口 | 宿主开放 UI 装饰扩展点，允许外部插件贡献文件附加徽标 |
| **对象组合与依赖** | 实现与被装饰者相同的 `Component` 接口，内部持有其引用层层包装 | 实现目标接口 `Target`，内部持有 `Adaptee` 引用 | 插件**不实现**树节点接口、**不持有** UI 节点，仅凭不可变 `Uri` 返回值对象 `FileDecoration` |
| **控制流方向** | 客户端主动同步链式调用 | 客户端主动调用 Adapter 转发给 Adaptee | **宿主控制反转（IoC）+ Push-Pull 失效通知**：插件仅 `fire(uri)` 通知脏项，宿主决定异步防抖重拉 |
| **多扩展叠加方式** | 靠手动嵌套构造包装链，耦合顺序 | 1-to-1 接口转换，不负责多方合并 | 宿主视图层统一收集并合成多个 Provider 的装饰结果，插件间完全解耦 |
| **在本扩展中的落地** | 概念对应“不修改文件本体而附加 `[]` 表现”，但实现上非同接口包装 | 显式落地于 `SvgFileDecorationProvider`（适配纯逻辑 `SvgFileClassifier`）与 `SvgDocumentSymbolProvider`（适配纯解析器 `SvgOutlineParser`），将 `vscode` 运行时剥离出测试边界 | 通过 `vscode.window.registerFileDecorationProvider` 注册并设置 `propagate = false` |

### 1.5 Phase 1 解析、模型与遍历代码复用评估（A.3）

- **Phase 1 `SvgCodec`（不可直接复用）**：① `SvgCodec` 面向 CLI 严格图形白名单，遇 `<path>`、`<defs>`、`<!DOCTYPE>` 或未知属性会拒绝整个文档，而大纲必须兼容任意标准 SVG；② `SvgCodec` 丢弃源码行列号，无法提供点击跳转所需的 `range` / `selectionRange`；③ `SvgCodec` 对无 `id` 元素会自动分配序号 ID 并发告警，与 A.2 仅显示标签名的要求冲突。
- **为何未在扩展中引入 `saxes`**：`saxes` 仅在事件回调点报告当前游标，无法直接给出开始标签的精确起止 `selectionRange`（需额外做词法回溯），且引入外部运行时依赖会增加扩展打包体积；自研零依赖 `SvgOutlineParser` 直接追踪精确行列偏移并在非法 XML 时安全返回 `[]`。
- **领域模型 `Shape`/`Document`（不适合复用）**：面向编辑、变换与 Memento 撤销，与只读、位置敏感的大纲符号树职责正交。
- **树递归遍历思路（可复用）**：深度优先递归映射结构可直接复用于 `SvgOutlineNode → vscode.DocumentSymbol` 转换。

---

## 第二部分：CLI 插件式重构

### 2.1 重构前后模块依赖对比（Phase 1 → Phase 2）

**重构前（Phase 1）**：`ShapeFactory` 与 `CommandRegistry` 硬编码名称映射，`SetCommand`/`TreeCommand` 直接绑定默认行为。
![Phase 1 架构图](architecture.svg)（源码：[architecture.puml](architecture.puml)）

**重构后（Phase 2）**：严格拆分为「**内核 `src/kernel/`**」、「**装配处 `src/host/` + `src/main.ts`**」、「**独立插件 `plugins/*`**」。通过依赖反转（DIP），所有内置六类图形与扩展插件全部指向内核公开接口，内核零具体插件依赖；方式 A（`CodeAssembly`）与方式 B（`PluginLoader`）均采用类型安全的按需懒加载，彼此模块级隔离。
![Phase 2 架构图](architecture-phase2.svg)（源码：[architecture-phase2.puml](architecture-phase2.puml)）

### 2.2 扩展点清单（§1 交付物）

| 扩展点 | 接口与定义位置 | 职责 | 内核调用位置（文件与方法） | 已有实现 | 禁用可选扩展的缺省行为 | 违反契约时框架报错与保护 |
|---|---|---|---|---|---|---|
| **`ShapeProvider`** | `ShapeProvider`（[`src/kernel/extension/ShapeProvider.ts`](../src/kernel/extension/ShapeProvider.ts)） | 定义图形 CLI 构造语法、`create`、SVG 匹配优先级、`fromSvg` 及默认容器声明（`isDefaultGroup`）。 | [`ShapeRegistry.ts`](../src/kernel/extension/ShapeRegistry.ts)：`validate()`、`create()`、`createDefaultGroup()`、`fromSvg()`；[`CreateCommand.ts`](../src/kernel/application/commands/CreateCommand.ts)：`apply()`；[`SvgCodec.ts`](../src/kernel/infrastructure/SvgCodec.ts)：`parse()`；[`CommandRegistry.ts`](../src/kernel/cli/CommandRegistry.ts)：`help()`。 | 内置六类（`plugins/builtin-shapes/`：`Rect`/`Circle`/`Ellipse`/`Line`/`Text`/`Group`）；扩展：`BoxShapeProvider`（`plugins/shape-box/`）。 | 仅内置六类生效；`create box` 报 `unknown shape type: box (is the plugin loaded?)`；读入 `<g data-kind="box">` 自动降级为普通 `g`。 | 缺名/含空白/缺方法/非有限优先级激活期回滚；重名或多默认容器报 `duplicate registration` / `duplicate default container provider`；SVG 同高优先级平局报 `ambiguous SVG shape providers`；运行期异常包装为 `EditorError`，不破坏文档与历史。 |
| **`Command`** | `Command` 抽象类（[`src/kernel/application/Command.ts`](../src/kernel/application/Command.ts)）+ `CommandProvider`（[`src/kernel/extension/CommandProvider.ts`](../src/kernel/extension/CommandProvider.ts)） | 定义命令名、`help` 语法、文档前置条件与 `Command` 实例构造逻辑。 | [`CommandRegistry.ts`](../src/kernel/cli/CommandRegistry.ts)：`validate()`、`build()`、`help()`；[`Cli.ts`](../src/kernel/cli/Cli.ts)：`execute()`；[`CommandHistory.ts`](../src/kernel/application/CommandHistory.ts)：`execute()`/`undo()`/`redo()`。 | 20 条内置命令（[`BuiltinCommandRegistrar.ts`](../src/kernel/cli/BuiltinCommandRegistrar.ts)）；扩展：`StatsCommandProvider`（`plugins/command-stats/`）、`DirCommandProvider`（`plugins/command-dir/`）。 | 仅内置 20 条命令生效；`help` 不含 `stats`/`dir`；调用未加载命令报 `error: unknown command: <name>`。 | 缺名/含空白/缺方法激活期回滚；重名报 `duplicate registration: commands/<name>`；清单不符整包回滚；执行抛 `EditorError` 单行报错不改状态。 |
| **`TreeDecorator`** | `TreeDecorator`（[`src/kernel/extension/TreeDecorator.ts`](../src/kernel/extension/TreeDecorator.ts)） | 为结构树根行与图形行行尾追加标签（支持 `order` 权重与 `SessionEvent` 订阅）。 | [`TreeDecoratorRegistry.ts`](../src/kernel/extension/TreeDecoratorRegistry.ts)：`validate()`、`ordered()`；[`TreeRenderer.ts`](../src/kernel/extension/TreeRenderer.ts)：`render()`；[`TreeCommand.ts`](../src/kernel/application/commands/TreeCommand.ts)：`execute()`。 | `BoxTypeDecorator`（`plugins/shape-box/`，`(box)`）；`ModifiedStarDecorator`（`plugins/tree-star/`，`*`）。 | 注册表为空，`TreeRenderer.render()` 不追加任何后缀与空格，`tree` 与 Phase 1 `final` 逐字节一致。 | 缺名/含空白/缺 `decorate`/非有限 `order` 激活期回滚；`decorate()` 抛异常统一包装为 `EditorError("tree decorator '<name>' failed: ...")` 不崩 CLI；激活失败撤销全部暂存事件监听。 |
| **`AttributeHandler`** | `AttributeHandler` + `ReadonlyShapeView`（[`src/kernel/extension/AttributeHandler.ts`](../src/kernel/extension/AttributeHandler.ts)） | 为特定图形的属性定义领域语义；`handles`/`read` 仅接触真只读视图，`apply` 运行于事务副本文档内。 | [`AttributeHandlerRegistry.ts`](../src/kernel/extension/AttributeHandlerRegistry.ts)：`validate()`、`resolveHandler()`、`applyInternal()`、`read()`、`isWriteOnlyHandled()`；[`SetCommand.ts`](../src/kernel/application/commands/SetCommand.ts)：`apply()`、`feedback()`、`undoFeedback()`。 | `BoxAttributeHandler`（`plugins/shape-box/`，`box-attributes`：处理 `box` 的 `fill` 与 `label`）。 | 无处理器命中时走 Phase 1 原白名单 `shape.set()`，未定义属性报 `error: unknown attribute: <attr>`。 | 缺方法/非有限 `priority` 激活期回滚；最高优先级平局报 `ambiguous attribute handlers`；递归委托触发 `recursive attribute delegation detected`；`handles`/`apply`/`read` 抛错均包装为 `EditorError` 且**绝不回退默认处理**，`EditCommand` 丢弃副本文档完整回滚。 |

### 2.3 `dir` 命令与适配器模式说明（§2.2）

| 模式角色 | 类 / 接口 | 文件位置 | 职责 |
|---|---|---|---|
| **Target** | `DirectoryReader`（及 `DirectoryEntry`） | [`plugins/command-dir/src/DirectoryReader.ts`](../plugins/command-dir/src/DirectoryReader.ts) | 定义领域无关的目录子项读取端口。 |
| **Adaptee** | Node.js `fs.readdirSync(path, { withFileTypes: true })` | Node.js 运行时（支持构造注入） | 底层操作系统目录 API。 |
| **Adapter** | `NodeFsDirectoryAdapter` | [`plugins/command-dir/src/NodeFsDirectoryAdapter.ts`](../plugins/command-dir/src/NodeFsDirectoryAdapter.ts) | 将 `fs.Dirent` 映射为 `"dir" \| "file" \| "link" \| "other"`（不跟随符号链接），过滤 `.`/`..`，异常统一封装。 |
| **Client** | `DirCommand`（由 `DirCommandProvider` 构造） | [`plugins/command-dir/src/DirCommand.ts`](../plugins/command-dir/src/DirCommand.ts) | 仅依赖 `DirectoryReader`，空目录输出 `(empty directory)`，按「目录 → 文件 → 符号链接 → 其他」及码点升序稳定排序；读取失败统一抛 `cannot read directory: <path>`。 |

- **格式与特殊项约定**：严格遵循正文规范，目录 `[DIR]`、文件 `[FILE]`、符号链接 `[LINK]`（不遍历目标）、其他特殊项 `[OTHER]` 标记后均以**两个空格**连接名称（规范正文要求两空格，示例文本 `[FILE]` 处为列对齐 1 空格，此处以正文契约为准并在测试锁定）。

### 2.4 双装配机制、配置格式与 Git Diff 判据（§6）

- **统一路径**：方式 A（[`CodeAssembly.ts`](../src/host/CodeAssembly.ts)）与方式 B（[`PluginLoader.ts`](../src/host/PluginLoader.ts)）共用 [`PackageManifestReader.ts`](../src/host/PackageManifestReader.ts) 与 [`PluginManager.ts`](../src/host/PluginManager.ts) 的同一暂存、契约校验、清单核对、防重与回滚通道；`AppHost.ts` 通过 `BuiltinAssembly` 仅预装内置六类图形，并按启动模式对称懒加载方式 A 或方式 B，确保 `--config` / `--no-plugins` 与 `CodeAssembly` 及未启用可选插件完全模块级隔离（`--config` 与 `--no-plugins` 互斥报错）。
- **配置文件格式**（仓库根 [`plugins.config.json`](../plugins.config.json) 默认按序启用四个可选插件，不附加额外 `options` 以与方式 A 保持逐字节一致；配置条目同时支持可选 `enabled` 与 `options`）：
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
- **Git Diff 判据真实提交**：
  - 方式 B（Commit `17f5a30`）：`git diff --name-status 17f5a30^ 17f5a30` 仅含 `M plugins.config.json` 与 `A plugins/shape-box/**`，既有运行代码差异为 0；
  - 方式 A（Commit `65a8783`）：`git diff --name-status 65a8783^ 65a8783` 仅含 `M src/host/CodeAssembly.ts`，内核、加载器与既有插件差异为 0。

---

### 2.5 架构决策记录（ADR）

#### ADR-1：属性扩展点真只读视图、优先级裁决与快照事务回滚
- **Context**：`set <id> <attr> <value>` 需支持复合图形的领域属性，保证一次 `set` 构成单 undo 单元、失败彻底回滚且查询阶段不得污染活动文档或历史快照。
- **Decision**：① 拆分 `ReadonlyShapeView`/`ReadonlyDocumentView` 给 `handles()`/`read()`，仅在 `EditCommand` 副本文档事务内向 `apply()` 暴露可变 `Shape` 与带重入保护的 `setShapeAttribute()`，`EditCommand.undo()` 向 `undoFeedback()` 传入克隆活动文档而非原始 `before` Memento；② 多处理器命中按 `priority` 降序选唯一胜出者，最高优先级平局显式报错拒绝；③ `handles`/`apply`/`read` 抛错统一包装为 `EditorError` 且绝不回退默认处理。
- **Alternatives Considered**：① 要求插件手写 `undo()` 补偿补丁（跨多子部件修改极易产生局部回滚失真）；② 按注册顺序覆盖或降级回退 `shape.set()`（造成静默覆盖与半残状态）；③ 在 `handles()`/`read()` 中直接传可变 `Shape`（评审中发现可绕过事务直接污染 `EditCommand.before` Memento，已淘汰）。
- **Trade-offs**：整树快照带来 $O(N)$ 编辑克隆开销，在 10000 节点上限内耗时亚毫秒，换来对任意多子部件插件修改的强原子性；平局拒绝要求多插件并存时显式协商 `priority`。

#### ADR-2：`box` 复合不变量保护、能力依赖与读回语义
- **Context**：`box` 包含 `<id>-rect` 与 `<id>-label` 必要子部件，需处理 ID 冲突、外部命令破坏结构、以及装/未装插件时的 SVG 读回。
- **Decision**：① `Document.ensureSubtreeAvailable()` 校验整棵新增子树 ID 唯一性；② 内核 `CompositeShape` 提供 `validateRemoval()`/`validateUngroup()` 钩子并将同容器重排独立为 `ShapeContainer.reorder()`，`BoxShape` 覆写钩子拒绝 `ungroup` 与移走/删除必要子部件；③ 未装插件时按优先级 0 由普通 `g` 降级读回并保留 `data-kind="box"`，已装插件时以优先级 10 严格校验直接子部件，缺失或类型不符则拒绝整个读入并保留原文档。
- **Alternatives Considered**：① 黑盒单节点 `Shape` 不挂子元素（无法在 `tree` 中展示子部件或被 `stats` 统计内部叶子）；② 已装插件时对畸形 `box` 告警降级为普通 `g`（再次保存会写出含虚假 `data-kind="box"` 的损坏文件，造成语义污染）。
- **Trade-offs**：`BoxShapeProvider.create` 虽源码零依赖 `builtin-shapes`，但运行期通过 `context.createShape("rect"/"text", ...)` 存在对内置基础图形的能力耦合；`set n1 fill` 下沉内部矩形而 `set n1 stroke` 交由外层 `<g>` 继承，两类外观属性落点不同且已通过测试明确边界。

#### ADR-3：`modified-star` 内容对比基线、局部父容器标星与多标签协同
- **Context**：`modified-star` 需与 `(box)` 互不感知并存，封装实例私有状态并满足 `undo` 回保存点后 `*` 消失。
- **Decision**：① 状态全部封装于实例私有字段；基于 `Shape.ownAttributes()` 与容器直接子 ID 序列在插件侧计算节点指纹（不污染核心 `Shape` 类），`init`/`read`/`save` 刷新基线；② 根行 `svg` 反映整文档变化，图形行反映自身属性变化、新建或容器直接子序列变更（`front`/`back`/`delete`），单纯子图形属性改动不向祖先传播；③ 通过 `order` 权重（`(box)`=10、`*`=100）稳定输出 `(box) *`。
- **Alternatives Considered**：① 仅记录编辑过的 ID 集合（`undo` 回到保存点后无法准确消除 `*`）；② 脏标记沿祖先链向上全路径传播（单叶子修改导致整条祖先链满屏 `*`）；③ 在核心 `Shape` 基类塞入 `ownSignature()`（为单个扩展污染核心领域类，已在第 2 轮迁回插件侧）。
- **Trade-offs**：每次编辑线性重算指纹带来 $O(N)$ 计算量；插件间无感知排序依赖约定的 `order` 权重范围。

#### ADR-4：双装配统一事务通道、清单核对与两阶段加载错误分类
- **Context**：配置加载面临非法 JSON、未知配置键、模块缺失、内部依赖失败、无默认导出、清单造假、方法缺漏与激活崩溃。
- **Decision**：① `StagedPluginContext` 暂存全部注册与事件监听（且绑定提交后仍有效的退订句柄），经内核静态 `validate()` 契约检查、防重检查与 `contributes` 全等核对后原子提交；② `PluginLoader` 两阶段区分：仅顶层 `resolve` 失败报 `plugin not found`，模块存在但求值/子依赖失败归为 `plugin failed to activate`。
- **Alternatives Considered**：① 方式 A 跳过校验直写注册表（双轨语义漂移）；② 先写注册表失败后逐项反注册（易泄漏事件监听器）；③ 单层捕获 `MODULE_NOT_FOUND`（会把插件内部缺失子依赖误报为顶层模块不存在）。
- **Trade-offs**：强制要求每个插件包维护准确的 `package.json` `contributes`；当前 CommonJS 同步加载不支持异步 `async activate()`；清单校验防范配置误用但不构成恶意代码安全沙箱。

---

### 2.6 与 AI 协作的检查与修正记录

| 阶段 | 批判性审查发现的问题 | 修正措施与验证结果 |
|---|---|---|
| **假只读沙箱与历史快照污染** | 首轮 `AttributeContext` 虽命名 `ReadonlyDocumentView` 却返回可变 `Shape`，且 `EditCommand.undo()` 直接将内部 `this.before` Memento 传给 `undoFeedback()`，插件 `read()` 若误改图形会永久破坏撤销快照。 | 拆分真只读 `ReadonlyShapeView` 给 `handles()`/`read()`，改由 `EditCommand.undo()` 传递克隆后的 `restored` 文档，并加 `setShapeAttribute` 重入保护。 |
| **拒绝为迎合粗糙静态正则而扭曲业务代码** | 早期 `architecture.test.ts` 用正则 `/\b\w+\.type\b/` 误伤 `SessionEvent.type`，迫使 `ModifiedStarDecorator` 堆砌 7 个 `Extract` 强转，且漏检了 `require()`/`import()` 与插件导入内置命令的盲区。 | 升级 `architecture.test.ts` 使用 TypeScript `TypeChecker` 仅针对 `Shape` 体系禁 `.type` 分支，补齐 `require()`/动态 `import()` 递归扫描与插件顶层可变变量禁令，恢复 `ModifiedStarDecorator` 清晰 `switch`。 |
| **消除核心领域污染与静默覆盖** | 审查发现 `Shape.ts` 为单插件塞入了 `ownSignature()`，`ShapeRegistry.createDefaultGroup` 对多 `isDefaultGroup` 静默取第一个，且方式 B 启动时仍因 `AppHost` 静态引用 `CodeAssembly` 导致可选插件提前加载。 | 将指纹逻辑迁回 `ModifiedStarDecorator`；`ShapeRegistry` 对多默认容器与 SVG 平局统一报错；拆出 `BuiltinAssembly` 并对方式 A/B 对称懒加载（通过 `require.cache` 实测零泄漏）。 |
| **VSCode 解析边界与宿主验证** | 复审发现混合大小写 `.Svg` 大纲失效、`onDidRenameFiles` 未监听、`Disposable` 泄漏，以及手写解析器放行 `</ g>`、属性缺空白和属性值含 `<`。 | 统一 `**/*.[sS][vV][gG]` 与完整 `Disposable` 托管，加固 `SvgOutlineParser` 并补充 15 类非法 XML 单测与真实 Extension Host 集成验证。 |
| **指标脚本统计口径修正** | 复审发现 `generate-metrics.mjs` 分类顺序把 `vscode-extension/test/extension.test.ts` 误计入 `vscode-extension/src/`，且直接读工作区磁盘而非 Git 提交快照。 | 优先排除全部测试文件，改为严格从 `git ls-tree` / `git show` 读取 `final^{commit}` 与目标 commit 快照，同步展示非空行数与圈复杂度。 |

---

### 2.7 自动化指标、内核增量归因与全量验收摘要

- **代码指标**（由 [`scripts/generate-metrics.mjs`](../scripts/generate-metrics.mjs) 从 Git 历史自动生成，见 [`docs/metrics/report.md`](../docs/metrics/report.md) 与 [`docs/metrics/metrics.json`](../docs/metrics/metrics.json)，基线 `final@0c307b2` → 最新代码提交 `647463a`）：
  - **内核**：46 文件（1261 行 / 1192 非空 / CC 558）→ **51 文件（2226 行 / 2008 非空 / CC 697，CC +139）**
  - **装配处**：1 文件（19 行 / 18 非空 / CC 10）→ **8 文件（763 行 / 688 非空 / CC 199，CC +189）**
  - **插件**：0 → **33 文件（876 行 / 779 非空 / CC 229）**
  - **VSCode 扩展（独立统计，不计入 CLI 增量）**：**5 文件（443 行 / 394 非空 / CC 116）**
- **内核增量归因**：原有 6 种具体图形已全部迁出至 `plugins/builtin-shapes/`；内核净增代码与 +139 CC 全部来自**通用扩展基础设施**（四个扩展点契约接口、四张带契约校验/冲突裁决/重入保护/真只读视图隔离的注册表、`TreeRenderer`、`CompositeShape` 抽象基类及 `SessionEvent` 事件总线），不含任何具体业务插件逻辑；同时第 2 轮消除重复校验后装配处圈复杂度由 233 降至 199（-34）。
- **双装配一致性与兼容性验证**：
  - 固定会话与独立预期输出位于 [`doc/transcript/`](transcript/)（`cli-1.txt`、`cli-box.txt`、`cli-commands.txt`、`other.svg`、`plugins.empty.json` 及各 `*.expected.stdout/stderr.txt`）。
  - [`test/dual-assembly.test.ts`](../test/dual-assembly.test.ts) 验证方式 A、方式 B（含带 `options` 场景）与预期输出三方逐字节一致，且禁用可选插件后与从只读 `final` 标签编译运行的输出逐字节一致。
- **自动化测试汇总**：
  - CLI + 插件 + 加载器 + TypeChecker 架构守卫 + 双装配 + `final` 兼容性：`npm test` — **73/73 全部通过**（0 失败，0 跳过）；
  - VSCode 扩展：`cd vscode-extension && npm test` — **5/5 全部通过** + 真实 Extension Host 集成验证通过。
