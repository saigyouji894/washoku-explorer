# Washoku Explorer

面向中国大陆用户的日本料理知识与菜单解析静态网页。首版优先服务用手机查看菜单或浏览商家菜品的人。用户可把中日文菜单校正后与仓库词条对照，查看当次菜单的标价提示，也可独立查阅食材、鱼类海鲜、技法、料理、术语、旬与产地。

当前阶段、验收与版本记录见 [DEV_LOG.md](DEV_LOG.md)。本站拟用 GitHub Pages 发布，访问链接待发布后填写。核心版使用 React + TypeScript、Vite 和本机 OCR，解析记录以 IndexedDB 保存在浏览器。普通菜单可选图自动生成草稿，复杂海报保留待核对草稿。

## 文档入口

| 文件 | 用途 |
| --- | --- |
| [PROJECT_SCOPE.md](PROJECT_SCOPE.md) | 产品范围、Non-goals、技术约束和成功标准。 |
| [PLAN.md](PLAN.md) | 课程八阶段、阶段任务、自测、人工验收与退出条件。 |
| [AGENTS.md](AGENTS.md) | Codex 每轮流程、实现边界及交接规则。 |
| [DECISIONS.md](DECISIONS.md) | 已确认的决定、理由、取舍及待验证事项。 |
| [RESEARCH.md](RESEARCH.md) | 参考资料台账、知识字段、版权审核、OCR 验证计划。 |
| [DEV_LOG.md](DEV_LOG.md) | 当前进度、阶段验收、版本、截图和反馈记录。 |
| [ERROR_LOG.md](ERROR_LOG.md) | 有学习价值的真实故障、根因与复盘。 |

## 目录骨架

| 目录 | 用途 |
| --- | --- |
| [data/knowledge/](data/knowledge/) | 审核通过的结构化知识。两本用户上传的日料 PDF 和其他未获准公开的材料保留在工作区之外。 |
| [samples/menus/](samples/menus/) | 可复用且已脱敏的菜单样例及预期结果。 |
| [evidence/screenshots/](evidence/screenshots/) | 可公开的开发、验收及报告截图。 |

知识目录已有六类首批词条。真实菜单图与书籍原件留在工作区之外。

## 本机运行

```powershell
npm.cmd ci
npm.cmd run dev
```

构建静态站点使用 `npm.cmd run build`，产物在 `dist/`。GitHub Pages 只发布静态产物，识别模型和运行资源随站点提供。本机已验证项目子路径，公开链接在发布验收后填入。识别资源的许可与来源见 [第三方声明](public/licenses/NOTICE.md)。

## Phase 1 的启动记录

> 请在当前工作区读取 AGENTS.md、PROJECT_SCOPE.md、PLAN.md、DECISIONS.md 和 DEV_LOG.md，检查现有文件后，只执行 Phase 1 DISCOVER。用一份我实际遇到的菜单明确用户、问题、核心功能、最小可用版本及可推迟事项，整理 AI Self-Check 的结果和需要我亲手完成的 Human-only Gate。将证据和当前状态记入 DEV_LOG.md。只完成 DISCOVER 的当前工作包，等待我实际验收。这一阶段不写代码，未通过验收不得进入 DISCUSS。

## 课程提交

依据课程 PDF《VibeCoding第二个项目-如何管理一个AI辅助项目》最后一页（PDF 第 48 页），**12 月 4 日前**发至 `wzhang60@tju.edu.cn`。课件未注明具体时刻。

- 提供可打开的 GitHub Pages 网页链接，这是该网页项目的访问信息。
- 提交 PDF 报告，文件名采用 `Firstname Lastname_Washoku Explorer.pdf`，将 `Firstname Lastname` 替换为自己的姓名拼写。
- 报告写清项目背景与动机（含用户及核心功能）、开发历史（含版本与截图）、主要功能新增或修改（含想法来源）、遇到的问题和解决过程、收集的反馈及作出决定的讨论和理由。

报告材料来自 [DEV_LOG.md](DEV_LOG.md)、[DECISIONS.md](DECISIONS.md)、[ERROR_LOG.md](ERROR_LOG.md) 及已核准的截图。学生发布并检查访问链接、打开最终 PDF 核对后提交。
