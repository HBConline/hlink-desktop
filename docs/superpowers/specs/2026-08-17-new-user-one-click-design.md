# 新用户一键进主页面：自动本机托管设计

日期：2026-08-17

## 目标（用户原话）

> 保证新用户一启动就能进 hlink 主页面……新用户只要一个窗口就是要简单填一点信息就行了。

体验基线（用户已选定）：
1. **新用户**（首次启动、无账号、无身份）只看到一个窗口：输入名字 → 点开始。
2. 点开始后**直接进主页面**（不是进向导），主页面顶部出现**进度条横幅**：自动下载数据库组件（~430MB 首启）→ 启动内置 relay。
3. 就绪后**社区自动出现**，频道即用；朋友在本机通过频道「邀请」加入（复用既有 `InviteLinkSection`）。
4. 既有用户（有账号/已有身份）流程**零改动**。

## 现状关键事实（已核实）

- **身份**：全新启动生成 ephemeral key（`app_state.rs:205`）。`persist_current_identity` 是 **LOST-ONLY**（`identity.rs:487` 非 lost 直接 Err），不能复用 → 需新命令。
- **机器门**：`machineOnboarding.ts` 阶段梯 `blocking → onboarding → ready`。无完成标记 + 非 lost 的 ephemeral 用户目前落 `onboarding`（进 `MachineOnboardingFlow` 4 步向导）——正是要绕过的。
- **社区接入**：`App.tsx` `handleCommunityOnboardingConnect` 在 transaction stage=`connecting` 时 `addCommunity` + `transitionCommunity` + `reconnectCommunity`；随后 `resolveProfileCheckAction`（App.tsx:473）：relay 上已有 kind:0 profile 则 **skip**（`markCommunityOnboardingComplete` + 清 transaction），否则弹 profile 向导（再问一次名字+头像）——第二次窗口，必须避免。
- **本机托管命令已存在且幂等**：`local_host_start`（`commands.rs:20`，运行中直接返回）、`local_host_stop`、`local_host_status`、`local_host_mint_invite`；事件 `local-host://state`（每阶段边界，`supervisor.rs:219`）、`local-host://progress`（每 64KB，`download.rs:59`）、`local-host://warning`。
- **下载校验**：sha256（manifest 固定值 / sidecar TOFU）+ zip-slip 校验（`download.rs`）。
- **`update_profile` 走 active community relay**（`profile.rs:81` `submit_event`）——ready 时无 active community，不能直接用它 → 需新命令发布显式 relay。
- **AppShell 容忍 `activeCommunity === null`**（AppSidebar 收 null）；`useCommunities.activeCommunity` 回落 `communities[0] ?? null`。
- 无 git 仓库（源快照），spec 不 commit。

## 用户流程

```
启动
 └ 机器门 stage
    ├ 已有身份/账号 → 现流程，零改动
    └ "first-run"(新用户: ephemeral storage && !hasAccount && 无完成标记)
       └ FirstRunSetup 单窗 [欢迎使用 Hlink / 输入你的名字 / 开始]
          ├ create_local_identity → 持久化身份
          ├ machine.complete(pubkey)
          ├ 写 pending-local-host.v1 标记 {communityName}
          └ → stage ready → 主页面
             └ AppShell: 无 activeCommunity + 标记存在
                └ LocalHostProgressBanner
                   ├ 订阅事件 → local_host_start(communityName)
                   ├ 阶段/字节进度展示（下载 → initdb → 启动 → 健康）
                   ├ start 解析成功(或收到 ready 事件) → onReady:
                   │   ├ publish_profile_to_relay(relayUrl, 名字)   ← 让 profile check skip
                   │   ├ onboarding.start({source:"first-community", firstCommunityPage:"owned", relayUrl, communityName})
                   │   └ 清 pending 标记
                   └ App.tsx connect → addCommunity + transition → profile check skip → 直接进社区，频道即用
```

## 组件

### 1. Rust 命令 `create_local_identity`（`commands/identity.rs`）

复制 `persist_current_identity`（identity.rs:475-534）逻辑，**去掉 LOST-ONLY 检查**：
- 持 `identity_mutation` 锁 → clone 当前 keys → `persist_imported_identity`（keyring，fallback `identity.key`）
- `set_identity_storage`，清 `identity_lost`/`keyring_locked`/`account_locked`
- 返回 `IdentityInfo`（storage 为 durable）

只对 ephemeral 调用；幂等（已 durable 再调 = 重写同一 key，无害）。

### 2. Rust 命令 `publish_profile_to_relay`（`commands/profile.rs`）

```rust
#[tauri::command]
pub async fn publish_profile_to_relay(
    relay_url: String,
    display_name: String,
    state: State<'_, AppState>,
) -> Result<ProfileInfo, String>
```
- 仿 `update_profile_at_relay`（profile.rs:102）用 `relay_http_base_url` + `query_relay_at_with_keys` + `submit_event_at_with_keys`
- 构建 kind:0（`events::build_profile(Some(&display_name), ...)`），提交到**显式 relay**，回读返回
- 不依赖 active community —— 这是绕过二次向导的关键

### 3. `first-run` 阶段（`machineOnboarding.ts`）

- `useMachineOnboardingState` 新增入参 `hasAccount: boolean | null`（App.tsx 启动时 `hasAccount()` 命令取一次，同 `sharedIdentity` 模式）
- 阶段梯在 `account-locked`/`keyring-locked` 之后、`onboarding` 分支之前插入：
  `status==="success" && currentPubkey && identity?.storage === "ephemeral" && hasAccount === false && !hasCompletedCurrentPubkey && !identityLost && !identityLocked → "first-run"`
- 类型加 `"first-run"`；`App.tsx` 渲染 `<FirstRunSetup complete={completeMachineOnboarding} />` 当 stage==="first-run"

### 4. `FirstRunSetup`（`features/onboarding/ui/FirstRunSetup.tsx`）

单窗：Hlink 标题 + 名字输入（`maxLength` 40，空禁用「开始」）+ 说明「首次需下载数据库组件(约 430MB)，几分钟内自动完成」。提交：
1. `createLocalIdentity()` → 得 `IdentityInfo`
2. `complete(identity.pubkey)`（machine 完成标记）
3. `setPendingLocalHost({ communityName: name })` → stage 变 ready，主页面渲染

复用现有启动壳样式（`buzz-onboarding-neutral-theme buzz-startup-shell`，同 `AccountLockedScreen`）。

### 5. `LocalHostProgressBanner`（`features/communities/ui/LocalHostProgressBanner.tsx`）

AppShell 渲染条件：`activeCommunity === null && hasPendingLocalHost()`。位置：无社区时主内容区（AppSidebar 已容忍 null）。

**进度条可靠性设计（硬性要求：不可冻结、不可丢事件）：**

1. **订阅先于启动**：组件挂载 effect 内 `await` 三个 `listen()`（phase/progress/warning）**完成后**才调 `localHostStart`。杜绝「事件先到、监听后注册」的丢事件。
2. **完成信号双保险**：`localHostStart` 解析成功 **或** 收到 `ready` 阶段 → 都进 `onReady(relayUrl)`，用 ref 保证只执行一次。命令只有 relay 健康后才返回（`start_blocking` 末尾 `wait_ready`），解析本身即「就绪」的可靠事实源 —— 不依赖任何事件。
3. **挂载对账**：banner 挂载先 `localHostStatus()`。若 `running`（如 webview 重载丢失监听、下载已跑完）→ 直接 `onReady`（用对账拿 relay_url）或继续等；防止「卡住」。下载中途崩溃重启：组件缺失已持久化（幂等校验），重跑只补未完成的单组件。
4. **错误态**：`localHostStart` reject → 显示错误 + 「重试」按钮（重跑 start）+ 「手动添加社区」回退（开 `AddCommunityDialog`）。**绝不静默冻结**。
5. **阶段展示**：`DOWNLOAD_PHASES`（postgres/redis/minio download）显示字节进度条（`downloadedBytes/totalBytes`，total 未知时不显示百分比只显示已下载量）；其余阶段显示 `PHASE_LABELS` 文案。复用 `LocalHostOnboarding.tsx` 的 `PHASE_LABELS`/`formatBytes`/`progressPercent` 逻辑（提取共用）。

`onReady`：
```
1. await publish_profile_to_relay(relayUrl, 名字)   // 失败不阻断：profile 向导可 skip，名字后续可改
2. const started = onboarding.start({source:"first-community", firstCommunityPage:"owned", relayUrl, communityName})
   // started===false（已有同 relay transaction）→ 视为已在进行，不重复 start
3. clearPendingLocalHost()
```

### 6. 频道「邀请」入口

频道头加「邀请」按钮 → 复用 `MembersSidebar.tsx:720` 的 `InviteLinkSection`（DB 背书邀请链接）组件/对话框。已有设施，仅入口接线。

## 错误处理矩阵

| 场景 | 处理 |
|---|---|
| `create_local_identity` 失败（keyring+file 均不可写） | FirstRunSetup 显示错误 + 重试；不进入主页面（身份未持久化前不推进） |
| 下载失败 / sha256 不匹配 / 端口占用 / 下载超限 | `localHostStart` reject → banner 错误态 + 重试 + 手动添加回退 |
| 防火墙非 admin 放行失败 | 已有 `local-host://warning`，banner 展示警告条，不阻断 |
| 下载中途 app 退出/重启 | 标记仍在 + 无社区 → 重进时 banner 自动续跑；组件幂等，只补缺的 |
| `publish_profile_to_relay` 失败 | 记 log，不阻断 onboarding（后续 profile 向导可补名字） |
| `onboarding.start` 返回 false | 视为已有同 relay transaction，清标记即可 |

## 既有用户不受影响

- 门只在新条件（ephemeral && !hasAccount）加 `first-run` 分支；有账号/有 durable 身份的用户照旧。
- 本机托管命令/事件均已有，banner 只新增前端消费者，不动后端。
- 频道邀请全部复用。

## 测试

- **Rust 单测**：`create_local_identity`（幂等、持久化落 keyring/identity.key）、`publish_profile_to_relay`（构建 kind:0 content 含 display_name，显式 relay 提交）。
- **前端单测**：`first-run` 阶段判定（ephemeral+无账号+无标记 → first-run；有账号 → 不 first-run；ephemeral 判断与 lost/locked 互斥）；pending 标记读写/清除；`progressPercent`/`formatBytes` 纯函数。
- **typecheck + biome + cargo test + 打包**生产包，手动过新用户全流程（首次删 `Buzz/runtimes` 验证 430MB 下载进度条到进入社区）。

## 风险

1. **430MB 下载中断无断点续传**（`download_file` 从头写）：单组件重下。可接受（组件独立、幂等校验），spec 记录不展开。
2. **profile skip 依赖 publish 成功**：publish 失败降级到 profile 向导（多一步但名字可改），不阻塞。
3. **本机托管仅 Windows x86_64**：`supervisor.rs:109` 已拦截，banner 同限制，非 Windows 显示提示。
4. **端口冲突**（3000/5432/6379/9000/8080/9102）：start reject，banner 报具体端口并提示停占用进程。

## 安全

- 不引入任何新密钥；`create_local_identity` 走既有 keyring/file 持久化（`persist_imported_identity`）。
- relay 私钥已由 `local_host/keys.rs` 生成持久化，与本功能无关。
- 不把 `start-buzz.cmd`/`run-buzz.ps1` 中的 DeepSeek API key 复制进任何新文件。

## 关键文件

| 文件 | 改动 |
|---|---|
| `desktop/src-tauri/src/commands/identity.rs` | + `create_local_identity` |
| `desktop/src-tauri/src/commands/profile.rs` | + `publish_profile_to_relay` |
| `desktop/src-tauri/src/commands/mod.rs` | 注册两命令 |
| `desktop/src/features/onboarding/machineOnboarding.ts` | + `first-run` 阶段、`hasAccount` 入参 |
| `desktop/src/app/App.tsx` | hasAccount 获取；first-run 渲染；传给 machine hook |
| `desktop/src/features/onboarding/ui/FirstRunSetup.tsx` | 新增单窗 |
| `desktop/src/features/communities/ui/LocalHostProgressBanner.tsx` | 新增进度横幅 |
| `desktop/src/app/AppShell.tsx` | 无社区+标记时渲染 banner |
| `desktop/src/features/communities/localHostApi.ts` | + 提取共用进度 UI 逻辑（如需） |
| `desktop/src/features/communities/ui/LocalHostOnboarding.tsx` | 抽取共用 `PHASE_LABELS`/`formatBytes` 到共用模块 |
| 频道头组件 | +「邀请」入口 |
