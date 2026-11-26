# PJ1 SVG Editor（Phase 1 + Phase 2 插件式架构与 VSCode 扩展）

基于 TypeScript（Node.js 22+）的面向对象的插件式 CLI SVG 编辑器及配套 VSCode 扩展。

## 目录结构

- `src/kernel/`：稳定内核（`domain`、`application`、`infrastructure`、`cli`、`extension` 四个扩展点接口与注册表），不依赖任何具体插件实现。
- `src/host/` 与 `src/main.ts`：装配层组合根，支持方式 A（`CodeAssembly` 代码装配）与方式 B（`PluginLoader` + `plugins.config.json` 配置装配），共用 `PluginManager` 事务校验与回滚路径。
- `plugins/`：独立插件包：
  - `plugins/builtin-shapes/`：内置六类图形（`rect`、`circle`、`ellipse`、`line`、`text`、`g`）
  - `plugins/command-stats/`：`stats` 统计命令插件
  - `plugins/command-dir/`：`dir` 目录查看命令插件（适配器模式）
  - `plugins/shape-box/`：`box` 复合图形 + `fill`/`label` 属性处理器 + `(box)` 树标签插件
  - `plugins/tree-star/`：`modified-star` 未保存变更 `*` 树标签插件
- `vscode-extension/`：VSCode 扩展（`.svg` Explorer `[]` 文件标记与原生 Outline 大纲定位）。
- `doc/README.md`：完整设计文档、扩展点清单、ADR、重构前后 PlantUML 架构图与 AI 协作记录。
- `docs/metrics/`：由 `scripts/generate-metrics.mjs` 从 Git 历史自动生成的行数与圈复杂度增量报告。

## 快速开始

需要 Node.js 22 或更新版本：

```bash
npm ci
npm test
```

### 运行 CLI

```bash
# 方式 A：代码装配（默认）
npm run cli

# 方式 B：配置装配（使用仓库根 plugins.config.json）
npm run cli -- --config plugins.config.json

# 禁用所有可选插件（与 Phase 1 final 行为逐字节一致）
npm run cli -- --no-plugins

# 脚本模式
npm run cli -- --config plugins.config.json --script doc/transcript/cli-box.txt
```

### 运行 VSCode 扩展

```bash
cd vscode-extension
npm install
npm test
code --extensionDevelopmentPath="$(pwd)" "$(pwd)/examples"
```

### 重新生成代码指标

```bash
npm run metrics
```
