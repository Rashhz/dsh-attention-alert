/**
 * Host half of the attention alert bundle: optionally also post a macOS
 * notification from the process running `dsh web`.
 *
 * The page-side half is the default reminder, because it reaches every browser
 * that opens the interface, including on the EasyTier network from another
 * machine. This Host half is the opt-in extra for the Mac that runs the server,
 * where a notification survives a closed or backgrounded tab. It is off by
 * default so the same event does not alert twice on that Mac.
 *
 * Every listener contains its own failures: a notification problem must never
 * disturb the session pipeline.
 */

import { spawn } from 'node:child_process'

/** Values used when the bundle row supplies no `config`. */
const DEFAULTS = {
  hostNotifications: false,
  onTurnEnd: true,
  onQuestion: true,
  onApproval: true,
  includeSubagent: false,
  turnCooldownMs: 1500,
  approvalDelayMs: 1200,
  sound: 'Glass',
  fallbackSound: true,
  appName: 'DSH',
  language: 'zh',
}

const OSASCRIPT = '/usr/bin/osascript'
const AFPLAY = '/usr/bin/afplay'
const FALLBACK_SOUND_FILE = '/System/Library/Sounds/Glass.aiff'
const ASK_USER_QUESTION = 'ask_user_question'
/** Notification bodies stay one readable line. */
const MAX_BODY = 140

const SCRIPT_HEAD = 'on run argv'
const SCRIPT_BODY = 'display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)'
const SCRIPT_BODY_SOUND = `${SCRIPT_BODY} sound name (item 4 of argv)`
const SCRIPT_TAIL = 'end run'

/**
 * Copy used by the notification itself. `approval` and `question` are whole
 * templates so no caller glues punctuation and labels together.
 */
const COPY = {
  zh: {
    turnCompleted: '本轮任务已完成',
    turnAborted: '本轮任务已中止',
    turnError: '本轮任务出错结束',
    turnBlocked: '本轮任务被阻塞，需要你处理',
    turnMaxTokens: '本轮任务因输出达到上限而结束',
    question: '需要你回答问题',
    questionWithText: (text) => `需要你回答问题：${text}`,
    approval: '需要你审批',
    approvalWithTool: (tool) => `需要你审批：${tool}`,
  },
  en: {
    turnCompleted: 'The turn is finished',
    turnAborted: 'The turn was aborted',
    turnError: 'The turn ended with an error',
    turnBlocked: 'The turn is blocked and needs you',
    turnMaxTokens: 'The turn hit its output limit',
    question: 'Needs your answer',
    questionWithText: (text) => `Needs your answer: ${text}`,
    approval: 'Needs your approval',
    approvalWithTool: (tool) => `Needs your approval: ${tool}`,
  },
}

/** Merge row config over defaults, ignoring unknown or mistyped values. */
function settingsOf(config) {
  const source = config !== null && typeof config === 'object' ? config : {}
  const merged = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    const value = source[key]
    if (typeof value === typeof DEFAULTS[key] && value !== null) merged[key] = value
  }
  if (!Object.hasOwn(COPY, merged.language)) merged.language = DEFAULTS.language
  return merged
}

/** Shorten one line of text for a notification body. */
function clip(text) {
  const flat = String(text).replace(/\s+/g, ' ').trim()
  return flat.length <= MAX_BODY ? flat : `${flat.slice(0, MAX_BODY - 1)}…`
}

/** Human-facing session label: durable title, then workspace directory name. */
/**
 * Summarize what the assistant did during the current turn.
 * Reads the turn's assistant messages: their text is the model's own account of
 * what it did, and the tool names show which operations ran when the text is
 * not descriptive.
 * @param events - events collected for this session since its turn started.
 * @returns a short multi-part summary, or '' when the turn left no trace.
 */
function turnSummaryOf(events) {
  const texts = []
  const tools = new Map()
  let steps = 0
  for (const event of events) {
    if (event?.type !== 'assistant/message') continue
    steps += 1
    const content = event.data?.message?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        const text = block.text.replace(/\s+/g, ' ').trim()
        if (text !== '') texts.push(text)
      } else if (block?.type === 'tool-call' && typeof block.name === 'string') {
        tools.set(block.name, (tools.get(block.name) ?? 0) + 1)
      }
    }
  }
  const parts = []
  if (texts.length > 0) {
    // 取最后一段：它通常是最接近"做完了什么"的结论。
    const tail = texts[texts.length - 1]
    parts.push(tail.length > 120 ? `${tail.slice(0, 120)}…` : tail)
  }
  if (tools.size > 0) {
    const named = [...tools.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => count > 1 ? `${name}×${count}` : name)
      .join('、')
    parts.push(steps > 0 ? `用过 ${named}（${steps} 步）` : `用过 ${named}`)
  }
  return parts.join('\n')
}

/**
 * Read the human text of one user message event.
 * Only `source.kind === 'user'` counts: injected context and tool output are not
 * something the user asked for.
 * @param event - a `session/event` payload.
 * @returns the joined text, or '' when this is not a human message.
 */
function userTextOf(event) {
  if (event?.type !== 'user/message') return ''
  const source = event.data?.source
  if (source?.kind !== 'user') return ''
  const content = event.data?.content
  if (!Array.isArray(content)) return ''
  const text = content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text
}

function sessionLabelOf(ctx, session, settings) {
  try {
    const title = ctx.get('sessionTitle')?.get(session)?.title
    if (typeof title === 'string' && title.trim() !== '') return clip(title)
  } catch {
    // The title service is optional; fall through to the directory name.
  }
  const cwd = session?.header?.cwd
  if (typeof cwd === 'string' && cwd.trim() !== '') {
    const base = cwd.replace(/[\\/]+$/, '').split(/[\\/]/).pop()
    if (base) return clip(base)
  }
  const id = session?.id
  if (typeof id === 'string' && id !== '') return id.slice(0, 8)
  return settings.appName
}

/** One question's text from an `ask_user_question` tool call, when parseable. */
function questionTextOf(argumentsJson) {
  try {
    const parsed = JSON.parse(argumentsJson)
    const questions = parsed?.questions
    if (!Array.isArray(questions) || questions.length === 0) return undefined
    const first = questions[0]?.question
    if (typeof first !== 'string') return undefined
    const text = first.trim()
    return text === '' ? undefined : text
  } catch {
    return undefined
  }
}

/** Describe one `turn/end` reason, or `undefined` when it should stay silent. */
function turnEndCopy(reason, copy) {
  switch (reason?.kind) {
    case 'completed':
      return copy.turnCompleted
    case 'aborted':
      return copy.turnAborted
    case 'blocked':
      return copy.turnBlocked
    case 'max-tokens':
      return copy.turnMaxTokens
    case 'error': {
      const message = reason?.error?.message
      return typeof message === 'string' && message.trim() !== ''
        ? clip(`${copy.turnError}: ${message}`)
        : copy.turnError
    }
    default:
      // `forked` and `interrupted` describe bookkeeping, not user work.
      return undefined
  }
}

/** Whether this Session row belongs to a subagent instead of the user's own work. */
function isSubagentSession(session) {
  return session?.header?.origin === 'subagent'
}

/**
 * Register the notification listeners.
 * @param ctx - Host plugin context.
 * @param config - the bundle row's `config`, if any.
 */
export function apply(ctx, config) {
  const settings = settingsOf(config)
  const nativeAllowed = settings.hostNotifications && process.platform === 'darwin'
  if (!nativeAllowed) {
    ctx.logger.info('attention-alert: macOS notifications off; the page-side reminder is active')
    return
  }

  const copy = COPY[settings.language]
  const children = new Set()
  const lastTurnNotice = new Map()
  /** 每个 Session 最近一次人类请求的摘要，用于让"任务结束"能说清是哪个任务。 */
  const lastRequest = new Map()
  /** 每个 Session 本轮已发生的助手消息与结束标记，用于在 turn/end 时汇总"做了什么"。 */
  const turnTrace = new Map()
  /** Approval asks awaiting their decision; a fast decision means nobody is waiting. */
  const pendingApprovals = new Map()

  ctx.effect(() => () => {
    for (const timer of pendingApprovals.values()) clearTimeout(timer)
    pendingApprovals.clear()
    for (const child of children) {
      try {
        child.kill()
      } catch {
        // A child that already exited needs no cleanup.
      }
    }
    children.clear()
  }, 'attention-alert: pending timers and child processes')

  /** Spawn one notifier without a shell, so notification text is never parsed as code. */
  const run = (args, onFailure) => {
    let child
    try {
      child = spawn(args[0], args.slice(1), { stdio: 'ignore' })
    } catch (error) {
      onFailure(error)
      return
    }
    children.add(child)
    child.on('error', (error) => {
      children.delete(child)
      onFailure(error)
    })
    child.on('exit', (code) => {
      children.delete(child)
      if (code !== 0) onFailure(new Error(`notifier exited with ${String(code)}`))
    })
  }

  const post = (subtitle, body, sessionId) => {
    if (!nativeAllowed) return
    const sound = typeof settings.sound === 'string' ? settings.sound.trim() : ''
    const args = [
      '-e', SCRIPT_HEAD,
      '-e', sound === '' ? SCRIPT_BODY : SCRIPT_BODY_SOUND,
      '-e', SCRIPT_TAIL,
      '--', clip(body), settings.appName, clip(subtitle),
    ]
    if (sound !== '') args.push(sound)
    run([OSASCRIPT, ...args], (error) => {
      ctx.logger.warn(`attention-alert: notification failed (${error.message})`)
      if (!settings.fallbackSound) return
      run([AFPLAY, FALLBACK_SOUND_FILE], (soundError) => {
        ctx.logger.warn(`attention-alert: fallback sound failed (${soundError.message})`)
      })
    })
    ctx.logger.info(`attention-alert: notified "${clip(body)}" for session ${sessionId}`)
  }


  ctx.effect(() => ctx.on('session/event', (session, event) => {
    try {
      if (event.type === 'approval/decided') {
        const id = event.data?.id
        if (id === undefined) return
        const timer = pendingApprovals.get(id)
        if (timer === undefined) return
        // The decision arrived before the delay elapsed: nobody was ever waiting.
        clearTimeout(timer)
        pendingApprovals.delete(id)
        ctx.logger.info(`attention-alert: approval ${String(id)} decided without waiting; no reminder`)
        return
      }
      // 先记下人类请求，即使后面分支不触发，也能为下次"任务结束"提供上下文。
      const asked = userTextOf(event)
      if (asked !== '') {
        lastRequest.set(session.id, asked)
        // 新的请求意味着新一轮开始，清掉上一轮的轨迹。
        turnTrace.delete(session.id)
      }
      // 累积本轮助手产出，供 turn/end 汇总。
      if (event.type === 'assistant/message') {
        const trace = turnTrace.get(session.id) ?? []
        trace.push(event)
        turnTrace.set(session.id, trace)
      }
      if (!settings.includeSubagent && isSubagentSession(session)) return
      if (event.type === 'turn/end' && settings.onTurnEnd) {
        const body = turnEndCopy(event.data?.reason, copy)
        if (body !== undefined) {
          const label = sessionLabelOf(ctx, session, settings)
          // 让提醒说清"哪个任务"以及"做了什么"：
          // 第一段是人类的请求，第二段是本轮的产出摘要，最后是会话名。
          const asked = lastRequest.get(session.id)
          const task = typeof asked === 'string' && asked !== ''
            ? `${asked.slice(0, 100)}${asked.length > 100 ? '…' : ''}`
            : ''
          const summary = turnSummaryOf(turnTrace.get(session.id) ?? [])
          const lines = []
          if (task !== '') lines.push(`任务：${task}`)
          if (summary !== '') lines.push(summary)
          if (lines.length === 0) lines.push(label)
          const detail = label === '' || task !== '' ? lines.join('\n') : `${lines.join('\n')}（${label}）`
          turnTrace.delete(session.id)
          const now = Date.now()
          const prev = lastTurnNotice.get(session.id) ?? 0
          if (now - prev >= settings.turnCooldownMs) {
            lastTurnNotice.set(session.id, now)
            post(label, detail, session.id)
          } else {
            ctx.logger.info(`attention-alert: turn notice for ${session.id} throttled`)
          }
        }
        return
      }
      if (event.type === 'approval/asked' && settings.onApproval) {
        const id = event.data?.id
        const tool = event.data?.toolName
        const body = typeof tool === 'string' && tool !== '' ? copy.approvalWithTool(clip(tool)) : copy.approval
        const notify = () => {
          if (id !== undefined) pendingApprovals.delete(id)
          const label = sessionLabelOf(ctx, session, settings)
          post(label, body, session.id)
        }
        // A deployment whose policy rejects approvals outright answers within
        // milliseconds; that is not a question for the user.
        if (id === undefined) {
          notify()
          return
        }
        const timer = setTimeout(notify, settings.approvalDelayMs)
        pendingApprovals.set(id, timer)
        return
      }
      if (event.type === 'tool/call' && settings.onQuestion && event.data?.name === ASK_USER_QUESTION) {
        const question = questionTextOf(event.data?.arguments)
        const body = question === undefined ? copy.question : copy.questionWithText(clip(question))
        const label = sessionLabelOf(ctx, session, settings)
        post(label, body, session.id)
      }
    } catch (error) {
      ctx.logger.warn(`attention-alert: session event handling failed (${String(error)})`)
    }
  }), 'attention-alert: session reminder listeners')

  ctx.logger.info(`attention-alert: reminders on (turn end, question, approval; language ${settings.language})`)
}
