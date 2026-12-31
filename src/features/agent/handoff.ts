import { type Task, state as s } from '../../stores/workspace'
import { planned } from '../roadmap/selection'
import { context } from '../roadmap/roadmap'
import { evidenceText } from '../evidence/evidence'
import { blocked, task } from '../../stores/tasks'
import { native, desktop, copy } from '../../services/desktop'
import { roleFor } from '../continuity/actions'
import { message } from '../../stores/transactions'

function summary(t: Task) {
  const pos = planned(t)
  const text = [
    pos
      ? context(
          pos.plan,
          pos.phase,
          s.tasks.map((item) => (item.id === t.id ? t : item)),
        )
      : '',
    pos ? '交接任务　' + pos.step.code + ' · ' + pos.step.priority : '',
    pos ? '' : t.project,
    t.title,
    '状态　' + t.status,
    '最近进展　' + (t.note || '未记录'),
    evidenceText(t.evidence),
    t.intent && '意图　' + t.intent,
    t.question && '待定问题　' + t.question,
    t.reference && '资料　' + t.reference,
    '下一步　' + (t.next || '待确认'),
    t.modules.length ? '相关模块　' + t.modules.join('、') : '',
    blocked(t).length
      ? '尚需完成　' +
        blocked(t)
          .map((x) => task(x)?.title)
          .join('、')
      : '',
    t.demo ? '（PlanBuoy 示例任务）' : '',
  ]
    .filter(Boolean)
    .join('\n')
  return text
}
export async function handoff(t: Task) {
  try {
    const text = native
      ? await desktop.handoff(t.id, t.date)
      : [
          t.id + ' · 版本 ' + t.date + ' · ' + roleFor(t),
          summary(t),
          t.document && [t.document.location, t.document.section, t.document.state].join(' · '),
        ]
          .filter(Boolean)
          .join('\n')
    await copy(text)
    message('已复制交接摘要，可以粘贴到新会话')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}
export async function cliGuide() {
  try {
    const path: string = await desktop.cliPath()
    const quoted = "'" + path.replaceAll("'", "'\\''") + "'"
    await copy(
      [
        '只处理已明确授权的工程。使用接入端提供的稳定工程键，不推断授权，不记录对话原文。没有工程键时先停止。',
        quoted + ' resume --key KEY',
        '仅在确认新工程或另开独立任务时，用稳定会话键创建。原会话恢复用 resume --key KEY --session SESSION，临时插单另加 --interrupt SIDE，返回原讨论时去掉插单参数。',
        quoted + ' start --key KEY --project PROJECT --session SESSION --title TITLE --agent Codex',
        '使用上次读取的 task 与 version，保留相同的定位参数。由接入端处理编号、版本和 shell 引用，冲突时先读回核对。',
        quoted +
          ' report --key KEY --session SESSION --task TASK --version VERSION --agent Codex --status 进行中 --note 摘要 --next 下一步',
        '改动代码请加 --module "模块" --revision "代码版本"。验证通过后再加 --environment "模拟或实机等环境" --proof "通过依据"。复验使用相同的模块与环境。失败写在 note，保留待复验状态。',
        '状态可选进行中、等我确认、已阻塞。汇报成功后保留返回的新 version。如果被拒绝，先核查差异，不要直接覆盖。不要在记录中写入密钥、令牌或个人隐私。',
      ].join('\n'),
    )
    message('已复制接入说明，粘贴给智能体即可')
  } catch {
    message('复制失败，请核对任务版本和剪贴板')
  }
}
