import {
  Layers,
  Inbox,
  Network,
  GitFork,
  History,
  Route,
  House,
  Folders,
  LayoutDashboard,
  Files,
  Circle,
  LoaderCircle,
  Clock3,
  PauseCircle,
  CircleCheck,
  ListTodo,
} from 'lucide-vue-next'

export const pages = [
  '我的任务',
  '收集箱',
  '架构视图',
  '任务依赖',
  '工作记录',
  '开发路线',
  '我的工作',
  '我的项目',
  '项目概览',
  '关联资料',
]
export const icons = [Layers, Inbox, Network, GitFork, History, Route, House, Folders, LayoutDashboard, Files]
export const statusIcons = [Circle, LoaderCircle, Clock3, PauseCircle, CircleCheck]
export const projectTabs = [
  { id: 'overview', page: 8, icon: LayoutDashboard, title: '项目概览' },
  { id: 'road', page: 5, icon: Route, title: '开发路线' },
  { id: 'tasks', page: 0, icon: ListTodo, title: '任务清单' },
  { id: 'map', page: 2, icon: Network, title: '架构视图' },
  { id: 'docs', page: 9, icon: Files, title: '关联资料' },
]
