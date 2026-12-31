// Public scope and historical observations from the reviewed sidebar catalog.
// The desktop grant and current tree supply the identity, bindings and live status.
export type Observation = {
  state: string
  source: string
  finding: string
  follow: string
  link: string
}

export const routeLinks: Record<string, [string, string, string]> = {
  "A1": ["PlanBuoy 跨智能体任务接续", "工程接续与独立目标", "f0ac3706909665038394ea2e"],
  "A2": ["PlanBuoy 真实研发注意力管理", "个人工作首页", "32844c8a2b04d276b467b1c8"],
  "B1": ["智能体主动记录实质进展", "对话目标识别", "e2353d97f5aa9b73726555c3"],
  "B2": ["新会话自动恢复主线", "新会话目标复用", "e975e06c848b0db36c36ff78"],
  "B3": ["Codex 与 Claude Code 共享进度", "跨智能体共享进度", "6972f9ff0032be9eb199821c"],
  "B4": ["首页与 Codex 侧栏分开显示多个工作目标", "Codex 多目标侧栏", "fb294016745598dce857402e"],
  "C1": ["从已有规划生成项目路线并推荐下一步", "项目路线与下一步", "2843b2e7f407d67973504155"],
  "C2": ["关联已有知识库与文档", "知识库原文与变更提示", "a139e14f4049372a12ef80e7"],
  "C3": ["架构图与任务双向定位", "架构图与任务双向定位", "d2c033aa95fb3dd2c45aabcc"],
  "D3": ["Windows 桌面端实机验证", "", ""],
  "D4": ["Mac 内存轻量化", "", ""],
}

export const moduleLinks: Record<string, [string, string, string]> = {
  "返回": ["A2", "插单后返回", "76b00ac7a74dbb2beabe9084"],
  "首页": ["B4", "首页多目标展示", "709779db48c253875d72f053"],
  "升级": ["A1", "桌面升级与配对迁移", "97606ec979f148d0827db9a5"],
  "目标": ["A1", "工程接续增强", "8d4b34c9d6251208a9b5514d"],
  "地图": ["C1", "Codex 侧栏功能地图", "fa93eaa7daadc4cf00e11ab2"],
}

export const positions: Record<string, [string, string]> = {
  "A1": ["工作接续", "跨会话交接"],
  "A2": ["我的工作", "今日关注"],
  "B1": ["智能体接入", "对话记录"],
  "B2": ["工作接续", "跨会话交接"],
  "B3": ["智能体接入", "跨工具协作"],
  "B4": ["三个入口", "Codex 侧栏"],
  "C1": ["项目与计划", "路线与推荐"],
  "C2": ["项目与计划", "知识库与文档"],
  "C3": ["项目架构", "关联与定位"],
  "D3": ["桌面基础体验", "Windows"],
  "D4": ["桌面基础体验", "常驻与唤起"],
}

export const environments: Record<string, string> = {
  "Mac 本机": "Mac 本机",
  "Mac 原生": "Mac 原生",
  "Mac 原生工作台": "Mac 工作台",
  "Mac 原生 Codex": "Mac Codex 原生",
  "Mac 隔离工程": "Mac 隔离",
  "Mac 隔离项目": "Mac 隔离",
  "Mac 隔离联调": "Mac 隔离",
  "Mac Chrome 模拟宿主": "浏览器模拟",
  "浏览器模拟宿主": "浏览器模拟",
  "Mac Chrome 隔离前端": "浏览器隔离",
  "Node 隔离测试": "Node 隔离",
  "Mac 本机插件服务": "Mac 插件服务",
  "Windows 实机": "Windows 实机",
}

export const reviewedCatalog: Record<string, Record<string, Record<string, Observation>>> = {
  "我的工作": {
    "今日关注": {
      "分组查看工作": {"state": "验证通过", "source": "Mac 21、23", "finding": "原生首页分段显示进行中、待决和暂缓工作", "follow": "在目标环境复核这项操作并记录验收结论", "link": "A2"},
      "展开暂缓原因": {"state": "验证通过", "source": "Mac 21、23", "finding": "工作台展开后可见两项恢复条件", "follow": "在目标环境复核这项操作并记录验收结论", "link": "A2"},
      "标出主线": {"state": "验证通过", "source": "Mac 工作台", "finding": "展开首页后主线只出现一次", "follow": "在目标环境复核这项操作并记录验收结论", "link": "A2"},
      "跨项目查看待办": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "对照两个项目检查待办归属与去重", "link": "A2"},
    },
    "待我决定": {
      "查看提问人与问题": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "遇到真实提问时核对发起人和问题", "link": "A2"},
      "决定后移出待决": {"state": "待复验", "source": "模拟 23", "finding": "仅模拟首页清零通过", "follow": "等真实决定后核对首页列表", "link": "A2"},
    },
    "随手记录": {
      "关窗后快速记录": {"state": "验证通过", "source": "Mac 0.7.3 隔离", "finding": "菜单栏输入后，收集箱能找回同一记录", "follow": "复核新版关窗后的记录与找回", "link": ""},
      "把记录转为插单": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "检查转入工作后主线是否保留", "link": "返回"},
    },
  },
  "三个入口": {
    "桌面工作台": {
      "展开多项工作": {"state": "验证通过", "source": "Mac 21、23", "finding": "首页多项标题与进展逐条可见", "follow": "在目标环境复核这项操作并记录验收结论", "link": "首页"},
      "查看当前安排": {"state": "验证通过", "source": "Mac 29", "finding": "原生首页、路线与新启动的侧栏服务显示同一步", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
    },
    "菜单栏提醒": {
      "显示待确认数量": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 两条不同汇报使数量从 1 变为 2", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "重复汇报只计一次": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 每条各报两次，未多计", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "点击跳转到任务": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 一项待确认时直达对应详情", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "多项打开待确认列表": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 两项时仅列出对应待确认工作", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "查看后保留提醒": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 查看未处理的事项后仍有提醒", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "重启后保留提醒": {"state": "验证通过", "source": "Mac 0.7.3 隔离实机", "finding": "menu073 routing · 重启后两项提醒仍在", "follow": "在目标环境复核这项操作并记录验收结论", "link": ""},
      "处理后清除提醒": {"state": "待核实", "source": "06 功能架构", "finding": "构建 23 仅模拟首页清零，缺少菜单栏实测", "follow": "真实处理后检查角标和列表同步清除", "link": ""},
    },
    "Codex 侧栏": {
      "展开多目标": {"state": "待复验", "source": "Mac Codex 21、23", "finding": "原生对话曾通过，多目标模块已有更新", "follow": "在当前原生侧栏重验多项展开", "link": "B4"},
      "进展自动刷新": {"state": "待复验", "source": "Mac Codex 21、23", "finding": "曾随汇报重排并保留展开状态", "follow": "在当前原生对话复核刷新", "link": "B4"},
      "断线后重连": {"state": "验证通过", "source": "Mac Codex 23", "finding": "原对话从离线自动恢复且保留展开状态", "follow": "在目标环境复核这项操作并记录验收结论", "link": "返回"},
      "发消息后查看返回点": {"state": "验证通过", "source": "Mac Codex 实机", "finding": "首条消息后打开侧栏，可见插单和原返回点", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B4"},
      "空白对话自动恢复": {"state": "待复验", "source": "Chrome 模拟宿主", "finding": "先打开面板再发消息，仅有限重试模拟通过", "follow": "在原生空白对话复验", "link": "B4"},
      "浏览功能与返回当前": {"state": "验证通过", "source": "浏览器模拟宿主", "finding": "旧七分支地图已核对窄宽浏览与返回", "follow": "在新版内嵌复核展开与返回", "link": "地图"},
    },
    "提醒联动": {
      "三端同步提醒和解除": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "同一项真实待决在桌面、菜单栏、侧栏逐端核对", "link": ""},
      "Windows 托盘提醒": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "先实现 Windows 托盘，再用实机核对计数与跳转", "link": "D3"},
    },
  },
  "工作接续": {
    "保存断点": {
      "保留讨论决定": {"state": "验证通过", "source": "Mac 隔离模型", "finding": "Claude Code 在原决定上补充，Codex 读回双方结论", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B3"},
      "记录开发断点": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对改动模块与下一步在重启后的读回", "link": "A1"},
      "过期验证标待复验": {"state": "验证通过", "source": "构建 17 模拟桥", "finding": "06 记录了替代桌面桥与真实存储下的版本复验", "follow": "在目标环境复核这项操作并记录验收结论", "link": "A1"},
      "区分验证与本人验收": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "确认验证通过后任务仍须本人操作", "link": "A1"},
    },
    "插单与返回": {
      "保留原主线": {"state": "验证通过", "source": "Mac 本机", "finding": "读回主线与独立目标，主线版本保持", "follow": "在目标环境复核这项操作并记录验收结论", "link": "A1"},
      "返回原步骤": {"state": "验证通过", "source": "Mac 项目实测", "finding": "从侧栏工作实际返回路线推荐", "follow": "在目标环境复核这项操作并记录验收结论", "link": "返回"},
      "两层插单逐层返回": {"state": "验证通过", "source": "Mac 23 隔离", "finding": "两次返修后按栈回到原步骤", "follow": "在目标环境复核这项操作并记录验收结论", "link": "返回"},
    },
    "跨会话交接": {
      "接续同一篇文档": {"state": "验证通过", "source": "Codex 094 实机", "finding": "两条真实对话接续同一篇文档", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B2"},
      "按近义说法找回目标": {"state": "验证通过", "source": "Mac 本机", "finding": "工程服务和命令行对多种说法建议一致", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B2"},
      "新会话自动恢复主线": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "从自然新会话核对主线、断点和出处", "link": "B2"},
    },
    "异常中断": {
      "找回最后可信记录": {"state": "仅规划", "source": "07 首版验收", "finding": "已列入首版，尚无操作级结果", "follow": "模拟两次汇报之间退出，核对最近一次可信断点", "link": ""},
      "标出未汇报的变化": {"state": "仅规划", "source": "07 首版验收", "finding": "已列入首版，尚无操作级结果", "follow": "对照退出前改动，验证待核实提示", "link": ""},
    },
  },
  "项目与计划": {
    "工程接入": {
      "新建项目": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "从空库核对新项目与主线归属", "link": ""},
      "梳理已有工程": {"state": "已实现待验", "source": "接入 097", "finding": "已有本地预览和确认入口", "follow": "实测已有项目核对来源、修正并选定主线", "link": ""},
    },
    "路线与推荐": {
      "导入已有规划": {"state": "验证通过", "source": "Mac 24", "finding": "原计划导入后可读回路线", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "查看阶段": {"state": "验证通过", "source": "Mac 24", "finding": "原计划阶段在路线中可见", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "查看优先级": {"state": "验证通过", "source": "Mac 24", "finding": "路线保留步骤优先级", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "核对前置依赖": {"state": "验证通过", "source": "Mac 24", "finding": "可查看原定前置关系", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "定位下一步": {"state": "验证通过", "source": "Mac 29", "finding": "首页与路线定位同一动作，后句条件未吞掉可执行首句", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "验收后推荐后继": {"state": "验证通过", "source": "构建 29 隔离", "finding": "已过滤仅规划及不满足前置的候选，未自动切换关注", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C1"},
      "调整计划顺序": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "调整后重开核对位置、优先级与依赖", "link": "C1"},
    },
    "知识库与文档": {
      "定位章节原行": {"state": "验证通过", "source": "Mac 29", "finding": "从全景进入原文，选中对应行与关联工作", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C2"},
      "原文移行后重新定位": {"state": "验证通过", "source": "副本模拟 29", "finding": "资料副本从第 23 行移到第 25 行后重开定位成功", "follow": "在原生环境复核移行定位", "link": "C2"},
      "只列出受影响任务": {"state": "验证通过", "source": "副本模拟 29", "finding": "变更只列出关联工作，同名分支互不干扰", "follow": "复核多处同名内容与变化提示", "link": "C2"},
      "核对单篇文档": {"state": "验证通过", "source": "Mac 0.8", "finding": "已有单篇文档核对记录", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C2"},
      "识别资料缺失": {"state": "验证通过", "source": "Mac 0.8", "finding": "文档缺失时有对应提示", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C2"},
      "登记外部链接": {"state": "已实现待验", "source": "Mac 0.8", "finding": "仅登记链接，未覆盖内容核对", "follow": "复核登记与重开读回", "link": "C2"},
    },
  },
  "项目架构": {
    "五种模板": {
      "项目架构图": {"state": "已实现待验", "source": "06 官方 Skill", "finding": "已有模板，尚缺同项目五图全链路验收", "follow": "核对组成、层级和产品边界", "link": "C3"},
      "功能架构图": {"state": "已实现待验", "source": "06 官方 Skill", "finding": "已有模板，尚缺同项目五图全链路验收", "follow": "逐项对照用户操作和实现依据", "link": "C3"},
      "技术架构图": {"state": "已实现待验", "source": "06 官方 Skill", "finding": "已有模板，尚缺同项目五图全链路验收", "follow": "人工核对组件与有向关系", "link": "C3"},
      "业务流程图": {"state": "已实现待验", "source": "06 官方 Skill", "finding": "已有模板，尚缺同项目五图全链路验收", "follow": "核对分支及处理结果", "link": "C3"},
      "开发路线图": {"state": "已实现待验", "source": "06 官方 Skill", "finding": "已有模板，尚缺同项目五图全链路验收", "follow": "在计划入口复核顺序和依赖", "link": "C3"},
    },
    "关联与定位": {
      "从任务反查节点": {"state": "验证通过", "source": "Mac 29", "finding": "任务反查聚焦对应节点及原工作", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "从节点关联任务": {"state": "已实现待验", "source": "06 构建 17", "finding": "产品全景和业务流程可按标题或编号关联", "follow": "重验双向跳转与重开定位", "link": "C3"},
      "按路径区分同名节点": {"state": "已实现待验", "source": "06 构建 29", "finding": "同名节点按完整路径区分", "follow": "在原生图复验多分支选择", "link": "C3"},
      "对照规划与实现": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "逐项核实规划、源码与测试范围", "link": "C3"},
    },
    "增量更新": {
      "预览后取消导入": {"state": "验证通过", "source": "Mac 29", "finding": "预览四条路径并取消后自动全景仍可用", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "同级改名保留关联": {"state": "验证通过", "source": "构建 29 隔离", "finding": "产品图与流程图重开后保留任务、原文及手调位置", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "跨父节点重新关联": {"state": "待核实", "source": "06 构建 29", "finding": "更换父节点仍须手工重新关联", "follow": "重绑后核对任务、原文与位置", "link": "C3"},
    },
    "图上浏览": {
      "缩放依赖图": {"state": "验证通过", "source": "Mac 0.8", "finding": "仅验证依赖图缩放", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "折叠和展开依赖图": {"state": "验证通过", "source": "Mac 0.8", "finding": "仅验证依赖图分支收放", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "跨页定位节点": {"state": "验证通过", "source": "Mac 0.8", "finding": "依赖图跨页定位通过", "follow": "在目标环境复核这项操作并记录验收结论", "link": "C3"},
      "五图统一布局": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对折叠、缩放和手调位置在各视图的保留", "link": "C3"},
    },
  },
  "智能体接入": {
    "共享接口": {
      "CLI 与 MCP 读回一致": {"state": "验证通过", "source": "Mac 本机", "finding": "工程服务和命令行读回主线与八个独立目标一致", "follow": "在目标环境复核这项操作并记录验收结论", "link": "目标"},
      "离线查看任务": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "断网后核对本机任务可读", "link": "A1"},
      "离线保存断点": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "断网写入并重启核对持久化", "link": "A1"},
    },
    "对话记录": {
      "同义目标并发去重": {"state": "验证通过", "source": "Mac 隔离项目", "finding": "两端并发交办只产生一项目标和一条记录", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B1"},
      "跳过非任务表达": {"state": "验证通过", "source": "Mac 隔离项目", "finding": "简单确认和只读咨询不会新建任务", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B1"},
      "持续主动记录": {"state": "待核实", "source": "首版跟踪", "finding": "尚缺持续自然对话的覆盖记录", "follow": "观察真实交办与实质进展能否连续记录", "link": "B1"},
      "Hooks 记录活动": {"state": "待复验", "source": "模拟宿主", "finding": "仅模拟触发，缺少真实宿主结果", "follow": "复核真实启动与活动事件", "link": "B1"},
    },
    "跨工具协作": {
      "Claude Code 接手": {"state": "验证通过", "source": "Mac 隔离模型", "finding": "一次真实模型读回并补充决定，Codex 独立读回", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B3"},
      "拒绝过期覆盖": {"state": "验证通过", "source": "Mac 隔离工程", "finding": "接手后旧版本写入被拒绝", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B3"},
      "WorkBuddy 基础接入": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对工具发现、断点读取和按授权汇报", "link": ""},
      "按需调用已有智能体": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对仅在明确交办时发起分析", "link": ""},
    },
  },
  "桌面基础体验": {
    "Mac 安装与迁移": {
      "全新安装": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "从空白用户环境复核首次启动", "link": ""},
      "原位升级保留任务": {"state": "验证通过", "source": "Mac 23、29", "finding": "升级后逐条核对工作记录", "follow": "在目标环境复核这项操作并记录验收结论", "link": "升级"},
      "升级保留配对": {"state": "验证通过", "source": "Mac 23、29", "finding": "升级后原有工程授权仍可读回", "follow": "在目标环境复核这项操作并记录验收结论", "link": "升级"},
      "卸载应用": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "在隔离副本检查数据保留与移除范围", "link": ""},
    },
    "Windows": {
      "安装与启动": {"state": "受阻", "source": "Windows 待实机", "finding": "缺少 Windows 实机", "follow": "取得实机后独立核对安装与启动", "link": "D3"},
      "原位升级": {"state": "受阻", "source": "Windows 待实机", "finding": "缺少 Windows 实机", "follow": "取得实机后独立核对原位升级", "link": "D3"},
      "卸载": {"state": "受阻", "source": "Windows 待实机", "finding": "缺少 Windows 实机", "follow": "取得实机后独立核对卸载", "link": "D3"},
      "重启后接续": {"state": "受阻", "source": "Windows 待实机", "finding": "缺少 Windows 实机", "follow": "取得实机后独立核对重启后接续", "link": "D3"},
    },
    "数据与授权": {
      "备份数据": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对已授权工作与关联资料的备份范围", "link": ""},
      "恢复备份": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "在独立库核对恢复后的任务与资料", "link": ""},
      "导入数据": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "在隔离库检查导入与冲突处理", "link": ""},
      "导出数据": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对导出内容与隐私范围", "link": ""},
      "限制未配对访问": {"state": "验证通过", "source": "Mac 插件服务", "finding": "系统根目录和未配对目录均无项目数据", "follow": "在目标环境复核这项操作并记录验收结论", "link": "B4"},
    },
    "系统适配": {
      "跟随系统主题": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "切换系统明暗后核对桌面与入口", "link": ""},
      "切换深浅色": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "核对手动切换和重启保留", "link": ""},
      "全局快捷键": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "在其他窗口核对快捷键唤起", "link": ""},
      "可选自启动": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "在隔离环境核对开启与关闭", "link": ""},
    },
    "常驻与唤起": {
      "Mac 常驻内存达标": {"state": "受阻", "source": "Mac 首版安排", "finding": "已有测量基线，专项优化后置", "follow": "首版功能齐备后按预算复测", "link": "D4"},
      "Mac 唤起速度": {"state": "待核实", "source": "07 首版范围", "finding": "缺少这项操作的独立验证记录", "follow": "按统一环境核对唤起用时", "link": ""},
      "Windows 常驻开销": {"state": "受阻", "source": "Windows 待实机", "finding": "没有实机测量结果", "follow": "实机就绪后核对常驻开销", "link": "D3"},
      "Windows 唤起速度": {"state": "受阻", "source": "Windows 待实机", "finding": "没有实机测量结果", "follow": "实机就绪后核对唤起速度", "link": "D3"},
    },
  },
}
