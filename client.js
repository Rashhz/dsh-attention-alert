/**
 * Client half of the attention alert bundle: raise an operating-system
 * notification (the `Notification` API, as YouTube does) when a turn ends or
 * the agent is waiting for an answer or an approval, in every browser that has
 * this interface open.
 *
 * A system notification needs a secure context, so this module uses it when the
 * page is served over HTTPS and the permission is granted. Otherwise it falls
 * back to an in-page banner plus a tab-title mark, so a plain-HTTP deployment
 * still reminds. The caller never has to know which path ran.
 */

window.__ModuleLoader__.load({
  id: '@qqq/dsh-attention-alert',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Locale namespace owned by this plugin. */
    const NS = 'attentionAlert'

    const zh = {
      turnDone: '本轮任务已结束',
      needsQuestion: '需要你回答问题',
      needsApproval: '需要你审批',
      dismiss: '知道了',
      close: '关闭提醒',
      enableTitle: '开启系统通知',
      enableHint: '开启后，任务结束或需要你处理时，会像其它网站一样弹出系统通知。',
      enable: '开启',
      later: '暂不',
      insecure: '当前页面不是 HTTPS，浏览器不允许系统通知，只能页面内提醒',
      approvalTool: '工具',
      turnAgain: '点此回到会话',
    }

    const en = {
      turnDone: 'The turn is finished',
      needsQuestion: 'Needs your answer',
      needsApproval: 'Needs your approval',
      dismiss: 'Dismiss',
      close: 'Dismiss reminder',
      enableTitle: 'Turn on system notifications',
      enableHint: 'Once on, a finished turn or a pending question pops a system notification, like any other site.',
      enable: 'Turn on',
      later: 'Not now',
      insecure: 'This page is not HTTPS, so the browser refuses system notifications; only in-page reminders work',
      approvalTool: 'Tool',
      turnAgain: 'Open the session',
    }

    /** Notification icon, embedded so it never depends on another served file. */
    const ICON = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8ZyB0cmFuc2Zvcm09InRyYW5zbGF0ZSgyLjIgMi4yKSBzY2FsZSgwLjg4KSI+CiAgICA8cGF0aCBkPSJNMTcuNCA2LjFDMTQuMSA2LjEgMTEuNSA4LjcgMTEuNSAxMlYxNi40QzExLjUgMTcuOCAxMSAxOC42IDEwLjIgMTkuNEM5LjggMTkuOSAxMC4xIDIwLjcgMTAuOCAyMC43SDI0QzI0LjcgMjAuNyAyNSAxOS45IDI0LjYgMTkuNEMyMy44IDE4LjYgMjMuMyAxNy44IDIzLjMgMTYuNFYxMkMyMy4zIDguNyAyMC43IDYuMSAxNy40IDYuMVoiIGZpbGw9InVybCgjYXR0ZW50aW9uLWFsZXJ0LWJlbGwpIi8+CiAgPC9nPgogIDxwYXRoIGQ9Ik0xNi40IDI1LjJDMTYuNiAyNi4zIDE3LjQgMjcuMSAxOC40IDI3LjFDMTkuNCAyNy4xIDIwLjIgMjYuMyAyMC40IDI1LjJIMTYuNFoiIGZpbGw9IiM0NTYxRUUiLz4KICA8Y2lyY2xlIGN4PSIyOCIgY3k9IjEwLjIiIHI9IjIuMyIgZmlsbD0iIzQxRTFBQyIvPgogIDxkZWZzPgogICAgPGxpbmVhckdyYWRpZW50IGlkPSJhdHRlbnRpb24tYWxlcnQtYmVsbCIgeDE9IjEyLjQiIHkxPSI4LjQiIHgyPSIyMyIgeTI9IjIxLjYiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj4KICAgICAgPHN0b3Agc3RvcC1jb2xvcj0iIzY3QzdGRSIvPgogICAgICA8c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMzRjc3RDgiLz4KICAgIDwvbGluZWFyR3JhZGllbnQ+CiAgPC9kZWZzPgo8L3N2Zz4K'

    /** Whether this page may raise a system notification at all. */
    const secure = typeof Notification !== 'undefined' && window.isSecureContext
    const permission = () => secure ? Notification.permission : 'unsupported'

    /** 页面内悬浮窗的自动收起时长（毫秒）。 */
    const AUTO_DISMISS_MS = 30000

    /** 任务结束类提醒的快速收起时长（毫秒）：只是告知，不该占屏。 */
    const TURN_DISMISS_MS = 5000

    /** 入场动画：一次性注入，卸载时随样式表一起消失。 */
    const POP_CSS = '@keyframes dshAttentionIn{from{opacity:0;transform:translateX(-50%) translateY(-10px) scale(.97)}to{opacity:1;transform:translateX(-50%) translateY(0) scale(1)}}.dsh-attention-pop{animation:dshAttentionIn 200ms cubic-bezier(0.22,1,0.36,1)}'

    /** One live in-page notice, used only when the system path cannot run. */
    function createNoticeStore() {
      let value = null
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          if (next === value) return
          value = next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    /** Short two-tone chime so a background tab is audible without a system alert. */
    function playChime() {
      try {
        const Ctx = window.AudioContext ?? window.webkitAudioContext
        if (Ctx === undefined) return
        const audio = new Ctx()
        const now = audio.currentTime
        for (const [freq, offset] of [[880, 0], [1320, 0.16]]) {
          const osc = audio.createOscillator()
          const gain = audio.createGain()
          osc.type = 'sine'
          osc.frequency.value = freq
          gain.gain.setValueAtTime(0.0001, now + offset)
          gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22)
          osc.connect(gain)
          gain.connect(audio.destination)
          osc.start(now + offset)
          osc.stop(now + offset + 0.24)
        }
        setTimeout(() => { void audio.close() }, 700)
      } catch {
        // Audio is best-effort; a blocked context must not break the reminder.
      }
    }

    /** The fallback banner, shown only when no system notification can be raised. */
    function NoticeBanner(props) {
      const { useNotice, dismiss, t } = props
      const notice = useNotice(value => value)
      const [leaving, setLeaving] = React.useState(false)

      React.useEffect(() => {
        if (notice === null) {
          setLeaving(false)
          return undefined
        }
        // 所有类型的提醒统一 30 秒后自动收起：
        // 之前的实现只让「任务结束」超时，提问/审批会一直挂在屏幕上，
        // 用户必须手动点掉，这正是本次要修掉的问题。
        // 与系统通知保持一致：询问类留住 30 秒，任务结束类快速收起。
        const stay = notice.kind === 'turn' ? TURN_DISMISS_MS : AUTO_DISMISS_MS
        const timer = setTimeout(() => { setLeaving(true) }, stay)
        return () => { clearTimeout(timer) }
      }, [notice])

      React.useEffect(() => {
        if (!leaving) return undefined
        const timer = setTimeout(() => { dismiss() }, 160)
        return () => { clearTimeout(timer) }
      }, [leaving, dismiss])

      if (notice === null) return null

      const label = notice.kind === 'question' ? t('needsQuestion')
        : notice.kind === 'approval' ? t('needsApproval')
          : t('turnDone')
      // 每种提醒一个固定色，扫一眼就知道是"要你处理"还是"只是结束了"。
      const accent = notice.kind === 'question' ? '#E8A33D'
        : notice.kind === 'approval' ? '#E06C75'
          : '#41C9A0'
      const glyph = notice.kind === 'question' ? '?' : notice.kind === 'approval' ? '!' : '✓'

      return h('div', {
        role: 'status',
        'aria-live': 'polite',
        className: 'dsh-attention-pop',
        style: {
          position: 'fixed',
          top: '16px',
          left: '50%',
          transform: `translateX(-50%) translateY(${leaving ? '-8px' : '0'}) scale(${leaving ? 0.98 : 1})`,
          zIndex: 40,
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '11px',
          width: 'min(440px, calc(100vw - 40px))',
          padding: '13px 14px 13px 15px',
          borderRadius: '14px',
          background: 'var(--dsw-alias-toast-bg)',
          color: 'var(--dsw-alias-toast-label)',
          boxShadow: 'var(--dsw-shadow-lv3), 0 0 0 0.5px rgba(255,255,255,0.10)',
          borderLeft: `3px solid ${accent}`,
          fontFamily: 'var(--dsw-font-family, inherit)',
          opacity: leaving ? 0 : 1,
          transition: 'opacity 160ms ease, transform 160ms cubic-bezier(0.22,1,0.36,1)',
          overflow: 'hidden',
        },
      }, [
        h('div', {
          key: 'glyph',
          'aria-hidden': true,
          style: {
            flex: 'none',
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            background: `${accent}22`,
            color: accent,
            border: `1px solid ${accent}55`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '14px',
            fontWeight: 700,
            lineHeight: 1,
            marginTop: '1px',
          },
        }, glyph),
        h('div', {
          key: 'body',
          style: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 },
        }, [
          h('div', {
            key: 'label',
            style: { fontWeight: 600, fontSize: '13px', letterSpacing: '0.01em' },
          }, label),
          notice.detail !== undefined && notice.detail !== ''
            ? h('div', {
              key: 'detail',
              style: {
                fontSize: '12.5px',
                lineHeight: 1.45,
                opacity: 0.92,
                overflow: 'hidden',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflowWrap: 'anywhere',
              },
            }, notice.detail)
            : null,
          notice.sessionLabel === ''
            ? null
            : h('div', {
              key: 'session',
              style: {
                fontSize: '11.5px',
                opacity: 0.55,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              },
            }, notice.sessionLabel),
        ]),
        h('button', {
          key: 'close',
          type: 'button',
          onClick: () => { setLeaving(true) },
          'aria-label': t('close'),
          title: t('dismiss'),
          style: {
            flex: 'none',
            width: '22px',
            height: '22px',
            border: 'none',
            borderRadius: '6px',
            background: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
            fontSize: '15px',
            lineHeight: '20px',
            fontFamily: 'inherit',
            opacity: 0.55,
            padding: 0,
          },
        }, '×'),
      ])
    }

    /**
     * Ask for the notification permission once, from a real click.
     * @param props - permission snapshot, requester, and copy.
     * @returns the prompt, or nothing once it is answered or unavailable.
     */
    function PermissionPrompt(props) {
      const { usePermission, requestPermission, decline, t } = props
      const state = usePermission(value => value)
      const [busy, setBusy] = React.useState(false)
      // Nothing to ask when this page cannot raise a system notification at all:
      // the in-page banner already covers it, and a permanent strip would only
      // add noise to a page the user cannot fix from here.
      if (state === 'unsupported' || !secure) return null
      if (state !== 'default' || busy) return null
      return h('div', {
        role: 'dialog',
        'aria-label': t('enableTitle'),
        style: {
          position: 'fixed',
          bottom: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 40,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          maxWidth: 'min(420px, calc(100vw - 48px))',
          padding: '14px 16px',
          borderRadius: 'var(--dsw-radius-lg, 12px)',
          background: 'var(--dsw-alias-toast-bg)',
          color: 'var(--dsw-alias-toast-label)',
          boxShadow: 'var(--dsw-shadow-lv3)',
          fontFamily: 'var(--dsw-font-family, inherit)',
          fontSize: '13px',
        },
      }, [
        h('div', { key: 'title', style: { fontWeight: 600 } }, t('enableTitle')),
        h('div', { key: 'hint', style: { fontSize: '12px', opacity: 0.8, lineHeight: 1.45 } }, t('enableHint')),
        h('div', { key: 'actions', style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, [
          h('button', {
            key: 'later',
            type: 'button',
            onClick: () => { decline() },
            style: {
              border: 'none', background: 'transparent', color: 'var(--dsw-alias-toast-label)',
              opacity: 0.75, cursor: 'pointer', fontSize: '12px', fontFamily: 'inherit', padding: '4px 8px',
            },
          }, t('later')),
          h('button', {
            key: 'enable',
            type: 'button',
            onClick: async () => {
              setBusy(true)
              try { await requestPermission() } finally { setBusy(false) }
            },
            style: {
              border: 'none', borderRadius: 'var(--dsw-radius-md, 8px)',
              background: 'var(--dsw-alias-toast-action)', color: 'var(--dsw-alias-toast-label)',
              cursor: 'pointer', fontSize: '12px', fontFamily: 'inherit', padding: '5px 12px', fontWeight: 600,
            },
          }, t('enable')),
        ]),
      ])
    }

    return {
      inject: ['remote', 'sessions', 'slots', 'locale', 'uiSession'],
      apply(ctx) {
        const notice = createNoticeStore()
        const dismiss = () => { notice.set(null) }

        const permissionStore = (() => {
          let value = permission()
          const listeners = new Set()
          return {
            getSnapshot: () => value,
            subscribe(listener) {
              listeners.add(listener)
              return () => { listeners.delete(listener) }
            },
            set(next) {
              if (next === value) return
              value = next
              for (const listener of [...listeners]) listener()
            },
          }
        })()

        const BASE_TITLE = document.title

        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'attention-alert: dictionaries')

        // apply 作用域里没有组件内的 t，必须先绑定一份给通知文案用。
        const tr = ctx.locale.bind(NS)

        // 动画样式随插件生命周期注入与移除，不写 document.body。
        ctx.effect(() => {
          const style = document.createElement('style')
          style.textContent = POP_CSS
          document.head.appendChild(style)
          return () => { style.remove() }
        }, 'attention-alert: banner animation')

        /** 正在跑（或基线显示在跑）的 Session；其后的 idle 才算一轮结束。 */
        const running = new Set()
        /** 已经为某次运行提醒过的 Session，防止列表基线把已结束的又加回来导致重复。 */
        const reminded = new Map()
        const pendingKey = new Map()
        const liveNotifications = new Map()
        let titleTimer
        let sequence = 0

        /** Focus this tab when the user clicks one of our system notifications. */
        const focusWindow = () => {
          try {
            window.focus()
            const current = window.location.href
            if (window.location.href === current) return
          } catch {
            // Focusing is best-effort.
          }
        }

        /**
         * Concrete text for a pending interaction: the tool that wants approval,
         * or the first question being asked, so a notification says what happened.
         * @param kind - interaction kind.
         * @param sessionId - Session owning the interaction.
         * @returns one short line, or '' when the payload carries nothing useful.
         */
        const detailOf = (kind, sessionId) => {
          // `sessionStatus` moved to its own service in DSH 0.2.2; pendingInteractions
          // is the public ui-session view of the same requests on both sides of that change.
          const pending = ctx.uiSession.pendingInteractions.getSnapshot().get(sessionId)
          if (pending === undefined || pending === null) return ''
          const tool = pending.toolName
          if (kind === 'approval' && typeof tool === 'string' && tool !== '') {
            return `${tr('approvalTool')}: ${tool}`
          }
          const questions = pending.questions
          if (Array.isArray(questions) && questions.length > 0) {
            const text = typeof questions[0]?.question === 'string' ? questions[0].question.trim() : ''
            if (text !== '') return text.length > 110 ? `${text.slice(0, 110)}…` : text
          }
          return ''
        }

        /** Raise the operating-system notification, or report that it could not run. */
        /**
         * Raise the operating-system notification, or report that it could not run.
         * @param kind - turn end, question, or approval.
         * @param title - notification title.
         * @param body - notification body text.
         * @returns whether the system notification was actually shown.
         */
        const systemNotify = (kind, title, body) => {
          if (!secure || Notification.permission !== 'granted') return false
          try {
            const tag = `dsh-attention-${kind}-${Date.now()}`
            // 两类提醒的停留策略不同：
            // - "需要你处理"(question/approval)：要留住，必须 requireInteraction
            //   压住 macOS 的几秒横幅，再由定时器在 30 秒主动关闭。
            // - "只是通知你结束了"(turn)：不要占屏幕，不设 requireInteraction，
            //   让系统用默认的横幅样式弹一下就收。
            const sticky = kind !== 'turn'
            const item = new Notification(title, {
              body,
              tag,
              renotify: true,
              ...sticky ? { requireInteraction: true } : {},
              icon: ICON,
              badge: ICON,
              silent: false,
            })
            item.onclick = () => {
              focusWindow()
              item.close()
            }
            // Keep a reference so a notification that fires while the tab is
            // alive is not garbage-collected before it is shown.
            liveNotifications.set(tag, item)
            if (sticky) {
              setTimeout(() => {
                liveNotifications.delete(tag)
                try { item.close() } catch { /* already gone */ }
              }, AUTO_DISMISS_MS)
            } else {
              // 短通知交给系统收起，只把引用留够时间，避免过早被回收。
              setTimeout(() => { liveNotifications.delete(tag) }, AUTO_DISMISS_MS)
            }
            return true
          } catch {
            return false
          }
        }

        /** Mark the tab title while the document is hidden. */
        const markTitle = (kind) => {
          if (document.visibilityState === 'visible') return
          if (titleTimer !== undefined) return
          const label = kind === 'question' ? '需要回答' : kind === 'approval' ? '需要审批' : '任务结束'
          const mark = () => { document.title = `● ${label} — ${BASE_TITLE}` }
          mark()
          titleTimer = setInterval(mark, 1000)
        }

        /**
         * Remind about one Session event through the best channel available.
         * @param kind - turn end, question, or approval.
         * @param sessionId - Session the event belongs to.
         * @param detail - concrete text (question or tool name) for the body.
         */
        const raise = (kind, sessionId, detail) => {
          const row = ctx.sessions.list.getSnapshot().byId[sessionId]
          const sessionLabel = typeof row?.displayTitle === 'string' ? row.displayTitle : ''
          const title = kind === 'question' ? tr('needsQuestion')
            : kind === 'approval' ? tr('needsApproval')
              : tr('turnDone')
          // 通知正文尽量给出"到底发生了什么"，而不是只重复标题。
          const lines = []
          if (typeof detail === 'string' && detail.trim() !== '') lines.push(detail.trim())
          if (sessionLabel !== '') lines.push(sessionLabel)
          const body = lines.join('\n')
          if (systemNotify(kind, title, body)) return
          // No system notification: show the in-page banner and make it audible.
          notice.set({ kind, sessionId, sessionLabel, detail: detail ?? '', sequence: ++sequence })
          playChime()
          markTitle(kind)
        }

        ctx.effect(() => {
          const onVisible = () => {
            if (document.visibilityState !== 'visible') return
            if (titleTimer !== undefined) {
              clearInterval(titleTimer)
              titleTimer = undefined
              document.title = BASE_TITLE
            }
          }
          document.addEventListener('visibilitychange', onVisible)
          return () => {
            document.removeEventListener('visibilitychange', onVisible)
            if (titleTimer !== undefined) {
              clearInterval(titleTimer)
              titleTimer = undefined
              document.title = BASE_TITLE
            }
          }
        }, 'attention-alert: title mark')

        // 一轮结束 = 该 Session 从 running 变 idle。
        //
        // 难点：`api-session/status` 只在状态**翻转**时发出，页面加载时不会补发当前值。
        // 所以"见过 true 才算跑过"这种记法会漏掉一种情况：
        // 页面在回合进行中刷新，插件先收到的就是 false，那一轮结束时不再通知。
        //
        // 改法：`sessions.list` 里每行本来就带 Host 给的 running 基线。
        // 用"上一次看到的 running"与"这次事件里的 running"比较，
        // 基线取不到时退回事件自身的先后关系，两者都不会把首次 idle 误当结束。
        ctx.effect(() => ctx.remote.$on('api-session/status', (sessionId, isRunning) => {
          if (isRunning) {
            running.add(sessionId)
            reminded.delete(sessionId)   // 新一轮开始，允许下次结束时再提醒
            return
          }
          // 事件说它停了。只有此前确知它在跑（事件或列表基线任一为真）才算结束。
          const seenRunning = running.delete(sessionId)
          if (!seenRunning) return
          raise('turn', sessionId)
          reminded.set(sessionId, true)
        }), 'attention-alert: turn end listener')

        // 列表基线：把当前 running 的 Session 记为"在跑"，
        // 这样页面刷新后若收到它们的 idle，仍能识别为"结束"。
        // 只补没见过的；已结束的 Session 不会被重新塞回去，避免重复提醒。
        const seedRunning = () => {
          const list = ctx.sessions.list.getSnapshot()
          for (const [id, row] of Object.entries(list.byId ?? {})) {
            // 已被提醒过且当前不处于 running 的，不再塞回去。
            if (row?.running === true && reminded.get(id) !== true) running.add(id)
          }
        }
        seedRunning()
        ctx.effect(() => ctx.sessions.list.subscribe(() => { seedRunning() }), 'attention-alert: running baseline')

        // A question or approval that is still waiting. This snapshot changes on
        // every Session status tick, so the work here is kept to a small map diff
        // and nothing is raised unless the waiting set actually changed.
        ctx.effect(() => {
          let lastSignature = ''
          const scan = () => {
            const active = new Map()
            for (const [sessionId, pending] of ctx.uiSession.pendingInteractions.getSnapshot()) {
              const kind = pending?.kind
              if (kind === 'question') active.set(sessionId, 'question')
              else if (kind === 'approval') active.set(sessionId, 'approval')
              else if (kind === 'plan-review') active.set(sessionId, 'question')
            }
            // Cheap identity of the waiting set; an unrelated tick leaves it equal
            // and costs one string compare instead of a raise attempt.
            const signature = [...active].map(([id, kind]) => `${id}=${kind}`).join('|')
            if (signature === lastSignature) return
            lastSignature = signature
            for (const [sessionId, kind] of active) {
              if (pendingKey.get(sessionId) === kind) continue
              pendingKey.set(sessionId, kind)
              raise(kind, sessionId, detailOf(kind, sessionId))
            }
            for (const sessionId of [...pendingKey.keys()]) {
              if (!active.has(sessionId)) pendingKey.delete(sessionId)
            }
          }
          scan()
          return ctx.uiSession.pendingInteractions.subscribe(scan)
        }, 'attention-alert: pending interaction listener')

        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({
            name: 'shell.overlay',
            id: 'attention-alert.banner',
            locale: NS,
            inject: () => ({ hooks: { notice }, dismiss }),
          }, NoticeBanner)
          yield ctx.slots.register({
            name: 'shell.overlay',
            id: 'attention-alert.permission',
            locale: NS,
            inject: () => ({
              hooks: { permission: permissionStore },
              requestPermission: async () => {
                try {
                  const result = await Notification.requestPermission()
                  permissionStore.set(result)
                } catch {
                  permissionStore.set('denied')
                }
              },
              decline: () => { permissionStore.set('dismissed') },
            }),
          }, PermissionPrompt)
        })
      },
    }
  },
})
