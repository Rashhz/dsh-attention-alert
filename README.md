# DSH Attention Alert（任务提醒插件）

一款面向 DeepSeek Harness Web 的本地插件：当智能体的一轮任务结束，或智能体正在等待你处理时提醒你。

它是一个 DSH 组合包（bundle，包名 `@qqq/dsh-attention-alert`），会在每个已打开的 Harness Web 页面中添加页面内提醒，也可以选择由运行 `dsh web` 的宿主发送 macOS 系统通知。

## 功能特性

- **页面内提醒横幅**：当一轮任务结束，或审批、提问、方案审阅正在等待处理时显示。点击关闭按钮即可关闭。
- **简短的提示音**：通过 Web Audio 播放两个音调，让后台标签页也能被听见。
- **标签页标题标记**（`● 需要回答 — …`、`● 需要审批 — …` 或 `● 任务结束 — …`）：当页面处于隐藏状态时显示。
- **系统通知**：当页面处于安全上下文（如 HTTPS）且已授予通知权限时，通过浏览器的 Notification API 弹出系统通知；否则改用页面横幅、提示音和标签页标题标记。
- **可选的宿主侧 macOS 通知**：即使标签页已关闭或处于后台，仍可发送提醒。

## 事件检测方式

针对页面已知的每个会话（Session），而不仅是当前可见的那一个：

- 当某个会话的 `api-session/status` 状态从运行中变为空闲时，认为这一轮任务已经结束。页面加载时已在运行的会话会从会话列表的基线中识别出来，因此任务进行中刷新页面也不会漏掉结束提醒。
- 当 `uiSession.pendingInteractions` 中出现新的 `approval`、`question` 或 `plan-review` 类型交互时，认为有审批或提问正在等待处理。每次进入等待状态只触发一次提醒；`plan-review` 会按提问显示。
- 待处理请求通过 `uiSession` 服务公开的 `pendingInteractions` 读取，因此在 DSH 0.2.2 将 `sessionStatus` 拆分为独立子服务之前和之后都能工作。

## 兼容性与状态

- 本仓库当前版本：**0.9.1**。
- 兼容性已按 DSH **0.3.0-rc.5** Web 以及已安装的 **0.4.0-rc.1** 运行时接口检查。
- 自 0.9.1 起包含一项已知兼容性修复：客户端不再直接访问需要单独注入的 `sessionStatus` 子服务，修复了较新 DSH 版本下插件启动时访问失败、导致页面内提醒不可用的问题。
- 本插件是本地组合包，未发布到 npm。

## 安装

环境要求：DeepSeek Harness Web profile。可选的宿主侧通知使用 DSH 自带的 Node.js 运行时。

1. 把本仓库克隆到一个你长期保留的目录，例如：

   ```sh
   git clone https://github.com/Rashhz/dsh-attention-alert.git
   ```

2. 在 DSH Web profile 中把克隆下来的目录注册为本地组合包，名称为 `@qqq/dsh-attention-alert`。

   手动配置 profile 时，需要在 profile 的 `package.json` 中添加两处条目：

   ```jsonc
   {
     "dependencies": {
       "@qqq/dsh-attention-alert": "link:/absolute/path/to/dsh-attention-alert"
     },
     "dsh": {
       "profile": {
         "bundles": [
           // …你已有的组合包…
           "@qqq/dsh-attention-alert"
         ]
       }
     }
   }
   ```

   最初使用的 profile 是 `web`。请按你平时为 DSH 安装本地插件的方式来安装这个本地组合包。

3. 在浏览器中打开 Harness 页面。在安全上下文（例如 HTTPS，或 localhost / 回环地址）中，按提示允许浏览器通知。通过明文 HTTP 访问非本地地址时，浏览器会拦截 Notification API，此时的提醒只有页面横幅、提示音和标签页标题。

## 配置（仅宿主侧 macOS 通知）

页面横幅、提示音、标签页标题标记和浏览器系统通知无需配置。宿主侧通知**默认关闭**，以免在运行 `dsh web` 的机器上收到重复提醒。

如需开启，请在 profile 补丁（最初配置中为 `~/.dsh/profiles/web/cordis.patch.yml`）的 `attention-alert` 行中添加 `config` 块：

```yaml
- id: attention-alert
  config:
    hostNotifications: true
```

| 字段 | 默认值 | 说明 |
|---|---|---|
| `hostNotifications` | `false` | 同时从宿主进程发送 macOS 通知。 |
| `onTurnEnd` | `true` | 一轮任务结束时通知。 |
| `onQuestion` | `true` | 智能体向你提问时通知。 |
| `onApproval` | `true` | 请求审批且仍在等待处理时通知。 |
| `includeSubagent` | `false` | 子智能体会话也通知。 |
| `turnCooldownMs` | `1500` | 同一会话两次任务结束提醒之间的最小间隔（毫秒）。 |
| `approvalDelayMs` | `1200` | 发送审批提醒前的等待时间；在此期间作出决定会取消提醒。 |
| `sound` | `"Glass"` | macOS 通知提示音名称；空字符串表示静音。 |
| `fallbackSound` | `true` | 通知无法发送时播放本地提示音。 |
| `appName` | `"DSH"` | 通知标题。 |
| `language` | `"zh"` | 宿主侧通知文案语言，`zh` 或 `en`。 |

宿主侧通知仅以参数方式调用 `/usr/bin/osascript`（不经过 shell），因此会话标题和提问文本不会被当作代码执行。macOS 会把这些通知归属到**脚本编辑器（Script Editor）**；如有需要，请在**系统设置 → 通知**中允许脚本编辑器发送通知。

## 已知限制

- 没有打开 Harness 页面的浏览器无法收到提醒。页面内提醒渠道不具备推送能力；只有宿主侧 macOS 通知能在标签页关闭后继续提醒，并且仅适用于运行宿主的 Mac。
- 浏览器自动播放策略可能会在页面被交互之前阻止提示音；页面横幅仍会显示。
- 浏览器系统通知要求安全上下文；没有 HTTPS 时，只有页面横幅、提示音和标签页标题标记。
- 页面横幅一次只显示一条通知；多个会话同时触发时，后一条会替换前一条，而不是堆叠显示。
- 页面内的任务结束横幅约 5 秒后淡出；提问和审批横幅会保留约 30 秒，或直到手动关闭。

## 文件说明

| 路径 | 作用 |
|---|---|
| `index.js` | 宿主端：通过 `osascript` 发送可选的 macOS 通知。 |
| `client.js` | 浏览器端：事件监听、通知渠道、提醒横幅和通知权限提示。 |
| `cordis.patch.yml` | 组合包补丁，用于插入 `attention-alert` 行。 |
| `package.json` | 组合包元数据、导出项和 DSH 客户端清单。 |
| `locale/` | 插件目录中显示的标题和描述。 |
| `icon.svg` | 插件图标。 |

## 许可证

MIT。详见 [LICENSE](LICENSE)。
