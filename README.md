# 和帖 WACHŌ · Washoku Explorer

给正在手机上看菜单、浏览商家菜品或学习日本料理的中文读者。一条输入栏可以读菜单，也可以查日料。菜单按套餐、加点和单点整理，百科从主要介绍、资料表和有出处的关系继续读。

[打开 GitHub Pages 试用站](https://saigyouji894.github.io/washoku-explorer/)。当前为 MVP，课程提交暂缓。

- **读菜单**　粘贴菜单或选图。读到的菜品按原有分组列出，点开有逐道说明的菜品和对应百科。图片可按菜定位，也可框选补识。普通图片菜单先给列表，整份确认后展开导读。
- **算合计**　单点和加点按菜单的计价单位选数量。混合菜单可计入所选套餐。固定价套餐在对应组显示一次。
- **编辑与菜单库**　更名、移动、增删、改价和店名都可在本机编辑。历史记录自动保存，手动加入的菜单可按餐厅、收藏时间、日期或店名找回。原图随菜单存在本机，两处打开同一最新编辑版。
- **查日料**　可试「真鲹怎么做」「真鲹＋醋渍」「鲹」或「海胆」。词条可以沿资料表和关系出处继续查。选择「按类别浏览词条」可以打开六类目录。

## 文档入口

| 文件 | 用途 |
| --- | --- |
| [任务设计单.md](任务设计单.md) | 试用版交互、视觉与回归用例。 |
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
| 本机 evidence/、output/ | 构图、截图、测试证据和报告，保留在本机。 |

知识库覆盖六类 634 个词条和 1,905 条有出处的关系。可试「真鲹怎么做」「真鲹＋醋渍」或「鲹」。粘贴「海鲜啦面 24 元」会将已知误读整理为「海鲜拉面」，可在菜单编辑中更正。真实菜单图与书籍原件留在工作区之外。

## 本机运行

```powershell
npm.cmd ci
npm.cmd run dev
```

构建静态站点使用 `npm.cmd run build`，产物在 `dist/`。GitHub Pages 只发布静态产物，识别模型和运行资源随站点提供。GitHub Actions 发布项目子路径。识别资源的许可与来源见 [第三方声明](public/licenses/NOTICE.md)。可运行 `node scripts/check-menu-layout.mjs` 验证海报价格与日期归属、多语解析和搜索。复杂海报实测仍存在字名、标价及单品日期漏识，原图可随菜单在浏览器内查看。

## Phase 1 的启动记录

> 请在当前工作区读取 AGENTS.md、PROJECT_SCOPE.md、PLAN.md、DECISIONS.md 和 DEV_LOG.md，检查现有文件后，只执行 Phase 1 DISCOVER。用一份我实际遇到的菜单明确用户、问题、核心功能、最小可用版本及可推迟事项，整理 AI Self-Check 的结果和需要我亲手完成的 Human-only Gate。将证据和当前状态记入 DEV_LOG.md。只完成 DISCOVER 的当前工作包，等待我实际验收。这一阶段不写代码，未通过验收不得进入 DISCUSS。

## 课程提交

依据课程 PDF《VibeCoding第二个项目-如何管理一个AI辅助项目》最后一页（PDF 第 48 页），**12 月 4 日前**发至 `wzhang60@tju.edu.cn`。课件未注明具体时刻。

- 提供可打开的 GitHub Pages 网页链接，这是该网页项目的访问信息。
- 提交 PDF 报告，文件名采用 `Firstname Lastname_Washoku Explorer.pdf`，将 `Firstname Lastname` 替换为自己的姓名拼写。
- 报告写清项目背景与动机（含用户及核心功能）、开发历史（含版本与截图）、主要功能新增或修改（含想法来源）、遇到的问题和解决过程、收集的反馈及作出决定的讨论和理由。

报告材料来自 [DEV_LOG.md](DEV_LOG.md)、[DECISIONS.md](DECISIONS.md)、[ERROR_LOG.md](ERROR_LOG.md) 及已核准的截图。学生用手机打开发布页试用，并打开最终 PDF 核对后自行提交。

## MVP 知识扩充

新增词条优先收录可以追溯到日本官方食谱的用料、地区和技法。点开关系可以查看示例所依据的食谱。中文展示名兼用通行名和描述性译名，日文原名与来源同页可查。菜单原图和本机记录由使用者浏览器存储和处理。
