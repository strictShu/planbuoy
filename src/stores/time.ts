import { state as s } from './workspace'
import { clock } from './view'

// The fixture's small optimistic version numbers are not Unix timestamps.
const demoStart = Date.now()
const displayDate = (n: number) => ([10, 20, 30].includes(n) ? (s.sampleStartedAt ?? demoStart) - (40 - n) * 60000 : n)
export function timeAgo(n: number) {
  const d = Math.max(0, Math.floor((clock.value - displayDate(n)) / 60000))
  return d < 1
    ? '刚刚'
    : d < 60
      ? d + ' 分钟前'
      : d < 1440
        ? Math.floor(d / 60) + ' 小时前'
        : Math.floor(d / 1440) + ' 天前'
}
export const when = (n: number) =>
  new Date(displayDate(n)).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
