import type { Task } from '../../stores/workspace'

// The panel and the status list it opens must show the same set of tasks.
export function panelScope(tasks: Task[]) {
  const real = tasks.filter((t) => !t.demo)
  return real.length ? real : tasks
}

// Rebuild from the committed tasks, never from report events or read receipts.
export function panelTasks(tasks: Task[], focus?: string) {
  const visible = panelScope(tasks)
  const buckets = ['等我确认', '进行中', '已阻塞', '待办'].map((status) => visible.filter((t) => t.status === status))
  const [waiting, active, blocked, todo] = buckets
  const reviews = waiting.filter((t) => !t.demo)
  const rows = [...waiting, ...blocked, ...active, ...todo]
    .filter((t) => t.id !== focus)
    .slice(0, 2)
  return {
    counts: [waiting.length, active.length, blocked.length],
    reviewCount: reviews.length,
    singleReview: reviews.length === 1 ? reviews[0].id : undefined,
    rows,
  }
}
