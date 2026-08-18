# 新用户一键进主页面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新用户首次启动只填一个名字，直接进主页面；主页面进度条横幅自动完成 ~430MB 数据库组件下载与本机 relay 启动，就绪后社区自动出现、频道即用。

**Architecture:** 在机器门阶段梯新增 `first-run` 分支（ephemeral storage + 无账号 + 无完成标记），单窗 `FirstRunSetup` 持久化身份并写 pending 标记后直接进入主页面；`LocalHostProgressBanner` 以「订阅先于启动 + start 解析为完成事实源 + 挂载对账 + 错误回退」四重保障驱动既有 `local_host_start`；就绪后预发布 kind:0 让 `App.tsx` 的 profile check 跳过二次向导，`onboarding.start({source:"first-community"})` 自动连接社区。

**Tech Stack:** Rust + Tauri v2（`desktop/src-tauri/`）、React 19 + Vite + TanStack Query（`desktop/`）、node:test + `--experimental-strip-types` 单测、`cargo test` 单测。

**Spec:** `docs/superpowers/specs/2026-08-17-new-user-one-click-design.md`

## Global Constraints

- **无 git 仓库**（源快照）：每个任务**不执行 git 命令**，跳过 commit 步骤。
- 前端单测命令：`cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test <单个测试文件>`（跑单个新文件即可，不必跑全量）。
- Rust 单测命令：`cd desktop/src-tauri && cargo test`（或 `cargo test -p buzz-desktop`）。
- 类型检查：`cd desktop && pnpm typecheck`；lint：`pnpm biome check`（biome 只格式化通过，不许改逻辑）。
- 生产打包（最终验证用）：`cd desktop && pnpm build && pnpm tauri build`。dev 模式 origin 是 `http://localhost:1420` ≠ 生产 `tauri://`，新用户流程只能在生产包验证。
- **安全**：`start-buzz.cmd`/`run-buzz.ps1` 里的 DeepSeek API key **不得复制进任何新文件**。用户 nsec 不写入任何文件。
- 文案用简体中文，复用现有 UI 词（「本机托管」「频道成员」「邀请」）。
- 不新增任何依赖；不新增 Tauri capability（命令均为既有权限面，`local_host_start` 等已在允许列表）。

---

### Task 1: 共用本机托管进度模块 `localHostProgress.ts`

**Files:**
- Create: `desktop/src/features/communities/ui/localHostProgress.ts`
- Modify: `desktop/src/features/communities/ui/LocalHostOnboarding.tsx`
- Test: `desktop/src/features/communities/ui/localHostProgress.test.mjs`

**Interfaces:**
- Consumes: `LocalHostPhase`, `LocalHostProgress` 从 `@/features/communities/localHostApi`。
- Produces: `PHASE_LABELS: Record<LocalHostPhase, string>`、`DOWNLOAD_PHASES: Set<LocalHostPhase>`、`formatBytes(bytes: number): string`、`progressPercent(phase: LocalHostPhase, progress: LocalHostProgress | null): number | null`。Task 7 的 banner 复用。

- [ ] **Step 1: 写失败测试**

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  DOWNLOAD_PHASES,
  PHASE_LABELS,
  formatBytes,
  progressPercent,
} from "./localHostProgress.ts";

test("PHASE_LABELS covers every LocalHostPhase", () => {
  assert.equal(PHASE_LABELS["postgres-download"], "正在下载 PostgreSQL…");
  assert.equal(PHASE_LABELS["relay-start"], "正在启动 relay…");
  assert.equal(PHASE_LABELS.ready, "正在完成…");
});

test("DOWNLOAD_PHASES includes only the three download phases", () => {
  assert.ok(DOWNLOAD_PHASES.has("postgres-download"));
  assert.ok(DOWNLOAD_PHASES.has("redis-download"));
  assert.ok(DOWNLOAD_PHASES.has("minio-download"));
  assert.ok(!DOWNLOAD_PHASES.has("relay-start"));
  assert.ok(!DOWNLOAD_PHASES.has("ready"));
});

test("formatBytes renders MB with no decimals and KB floor of 1", () => {
  assert.equal(formatBytes(1024 * 1024), "1 MB");
  assert.equal(formatBytes(430 * 1024 * 1024), "430 MB");
  assert.equal(formatBytes(0), "1 KB");
  assert.equal(formatBytes(512), "1 KB");
});

test("progressPercent returns null when phase is not a download", () => {
  assert.equal(
    progressPercent("relay-start", { downloadedBytes: 100, totalBytes: 200 }),
    null,
  );
});

test("progressPercent returns null while totalBytes is unknown", () => {
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 100,
      totalBytes: null,
    }),
    null,
  );
});

test("progressPercent caps at 100 and rounds", () => {
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 50,
      totalBytes: 200,
    }),
    25,
  );
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 200,
      totalBytes: 100,
    }),
    100,
  );
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import ./test-loader.mjs --experimental-strip-types --test src/features/communities/ui/localHostProgress.test.mjs`
Expected: FAIL，`Cannot find module './localHostProgress.ts'`

- [ ] **Step 3: 写实现**（内容逐字照抄自 `LocalHostOnboarding.tsx:20-43,138-145`，仅把内联的 `progressPercent` 改为带 phase 参数的纯函数）

```ts
import type {
  LocalHostPhase,
  LocalHostProgress,
} from "@/features/communities/localHostApi";

export const PHASE_LABELS: Record<LocalHostPhase, string> = {
  "postgres-download": "正在下载 PostgreSQL…",
  "postgres-initdb": "正在初始化数据库…",
  "postgres-start": "正在启动 PostgreSQL…",
  "redis-download": "正在下载 Redis…",
  "redis-start": "正在启动 Redis…",
  "minio-download": "正在下载 MinIO…",
  "minio-start": "正在启动 MinIO…",
  "relay-start": "正在启动 relay…",
  ready: "正在完成…",
};

export const DOWNLOAD_PHASES = new Set<LocalHostPhase>([
  "postgres-download",
  "redis-download",
  "minio-download",
]);

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1
    ? `${mb.toFixed(0)} MB`
    : `${Math.max(bytes / 1024, 1).toFixed(0)} KB`;
}

/** 下载阶段且 totalBytes 已知时返回 0-100 百分比，否则 null。 */
export function progressPercent(
  phase: LocalHostPhase,
  progress: LocalHostProgress | null,
): number | null {
  return DOWNLOAD_PHASES.has(phase) && progress?.totalBytes
    ? Math.min(
        100,
        Math.round((progress.downloadedBytes / progress.totalBytes) * 100),
      )
    : null;
}
```

- [ ] **Step 4: 重构 `LocalHostOnboarding.tsx` 引用共用模块**

1. 删除文件内 `PHASE_LABELS`（行 20-30）、`DOWNLOAD_PHASES`（行 32-36）、`formatBytes`（行 38-43）三处定义。
2. 在现有 `@/features/communities/localHostApi` import 下方加：
```tsx
import {
  DOWNLOAD_PHASES,
  PHASE_LABELS,
  formatBytes,
  progressPercent as computeProgressPercent,
} from "@/features/communities/ui/localHostProgress";
```
3. 把 `isDownloading` / `progressPercent` 两行（行 138-145）改为：
```tsx
const isDownloading = DOWNLOAD_PHASES.has(currentPhase);
const percent = computeProgressPercent(currentPhase, progress);
```
4. 模板中所有 `progressPercent` 引用改为 `percent`（行 212 的 `progressPercent !== null`、行 219 的 `style={{ width: \`${progressPercent}%\` }}`）。`formatBytes`/`PHASE_LABELS` 引用保持不变。

- [ ] **Step 5: 跑测试确认通过**

Run: 同 Step 2 命令
Expected: PASS（6 个用例）

- [ ] **Step 6: typecheck**

Run: `pnpm typecheck`
Expected: 无错误（`LocalHostOnboarding.tsx` 重构后无未用 import、无 `progressPercent` 残留）

---

### Task 2: pending 标记模块 `pendingLocalHost.ts`

**Files:**
- Create: `desktop/src/features/communities/pendingLocalHost.ts`
- Test: `desktop/src/features/communities/pendingLocalHost.test.mjs`

**Interfaces:**
- Consumes: 无（读 `window.localStorage`）。
- Produces: `PendingLocalHost { communityName: string }`、`readPendingLocalHost(): PendingLocalHost | null`、`setPendingLocalHost(pending: PendingLocalHost): void`、`clearPendingLocalHost(): void`。存储键 `"buzz-pending-local-host.v1"`。Task 6 写、Task 7 读/清。

- [ ] **Step 1: 写失败测试**

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  clearPendingLocalHost,
  readPendingLocalHost,
  setPendingLocalHost,
} from "./pendingLocalHost.ts";

// 同 machineOnboarding.test.mjs 的注入惯例：挂内存 localStorage 到 window。
function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
    key: (index) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size;
    },
  };
}

function withFakeWindow(initial, fn) {
  const prev = globalThis.window;
  const storage = createMemoryStorage(initial);
  globalThis.window = {
    localStorage: storage,
    location: { href: "http://localhost/" },
  };
  try {
    return fn(storage);
  } finally {
    globalThis.window = prev;
  }
}

const MARKER_KEY = "buzz-pending-local-host.v1";

test("readPendingLocalHost returns null when no marker", () => {
  withFakeWindow({}, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});

test("setPendingLocalHost then read round-trips", () => {
  withFakeWindow({}, () => {
    setPendingLocalHost({ communityName: "我的社区" });
    assert.deepEqual(readPendingLocalHost(), { communityName: "我的社区" });
  });
});

test("clearPendingLocalHost removes the marker", () => {
  withFakeWindow({}, () => {
    setPendingLocalHost({ communityName: "我的社区" });
    clearPendingLocalHost();
    assert.equal(readPendingLocalHost(), null);
  });
});

test("readPendingLocalHost ignores malformed marker", () => {
  withFakeWindow({ [MARKER_KEY]: "not-json{{" }, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});

test("readPendingLocalHost ignores marker missing communityName", () => {
  withFakeWindow({ [MARKER_KEY]: "{}" }, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import ./test-loader.mjs --experimental-strip-types --test src/features/communities/pendingLocalHost.test.mjs`
Expected: FAIL，`Cannot find module './pendingLocalHost.ts'`

- [ ] **Step 3: 写实现**

```ts
export type PendingLocalHost = {
  communityName: string;
};

const PENDING_LOCAL_HOST_KEY = "buzz-pending-local-host.v1";

/** 无标记或标记损坏时返回 null（损坏不抛错，视为无 pending）。 */
export function readPendingLocalHost(): PendingLocalHost | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PENDING_LOCAL_HOST_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as PendingLocalHost).communityName === "string"
    ) {
      return { communityName: (parsed as PendingLocalHost).communityName };
    }
    return null;
  } catch {
    return null;
  }
}

export function setPendingLocalHost(pending: PendingLocalHost): void {
  window.localStorage.setItem(
    PENDING_LOCAL_HOST_KEY,
    JSON.stringify(pending),
  );
}

export function clearPendingLocalHost(): void {
  window.localStorage.removeItem(PENDING_LOCAL_HOST_KEY);
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2 命令
Expected: PASS（5 个用例）

---

### Task 3: Rust 命令 `create_local_identity`

**Files:**
- Modify: `desktop/src-tauri/src/app_state.rs`（在 `persist_imported_identity_impl` 行 951 之后加 `commit_local_identity_impl`）
- Modify: `desktop/src-tauri/src/commands/identity.rs`（在 `persist_current_identity` 行 534 之后加命令）
- Modify: `desktop/src-tauri/src/lib.rs`（在行 650 `persist_current_identity,` 之后注册）
- Test: `desktop/src-tauri/src/app_state_tests.rs`

**Interfaces:**
- Consumes: `persist_imported_identity_impl(store: &impl IdentityKeyStore, keys: &Keys, legacy_path: &Path, data_dir: &Path) -> Result<IdentityStorage, String>`（app_state.rs:951，私有，同模块可调）、`AppState::set_identity_storage`、原子标记 `identity_lost`/`keyring_locked`/`account_locked`、`truncated_display_name`。
- Produces: `commit_local_identity_impl(state: &AppState, data_dir: &Path, store: &impl IdentityKeyStore) -> Result<(nostr::PublicKey, IdentityStorage), String>`（`pub(crate)`，app_state.rs）、`create_local_identity`（Tauri 命令，`commands/identity.rs`）。Task 6 前端通过 `create_local_identity` 调用。

- [ ] **Step 1: 写失败测试**（追加到 `app_state_tests.rs` 末尾；复用既有 `FakeIdentityStore::store_failing`、`build_app_state`、`load_key_file`、`assert_key_eq`）

```rust
#[test]
fn commit_local_identity_persists_key_and_marks_durable() {
    let dir = tempfile::tempdir().expect("tempdir");
    let keys = nostr::Keys::generate();
    let state = build_app_state();
    {
        let mut active = state.keys.lock().expect("keys lock");
        *active = keys.clone();
    }

    // store_failing → keyring 写失败 → identity.key 回退，正好断言落盘文件。
    let store = FakeIdentityStore::store_failing();
    let (pubkey, storage) =
        crate::app_state::commit_local_identity_impl(&state, dir.path(), &store)
            .expect("commit succeeds");
    assert_eq!(pubkey, keys.public_key());
    assert_eq!(storage, crate::app_state::IdentityStorage::LocalFile);
    assert!(!state.identity_lost.load(std::sync::atomic::Ordering::Acquire));
    assert!(!state.keyring_locked.load(std::sync::atomic::Ordering::Acquire));
    assert!(!state.account_locked.load(std::sync::atomic::Ordering::Acquire));

    let legacy_path = dir.path().join("identity.key");
    assert!(legacy_path.exists(), "identity.key should be written");
    let recovered = load_key_file(&legacy_path).expect("load key file");
    assert_key_eq(&recovered, &keys);
}

#[test]
fn commit_local_identity_is_idempotent() {
    let dir = tempfile::tempdir().expect("tempdir");
    let state = build_app_state();
    let store = FakeIdentityStore::store_failing();

    crate::app_state::commit_local_identity_impl(&state, dir.path(), &store)
        .expect("first commit");
    let (pubkey2, _) = crate::app_state::commit_local_identity_impl(
        &state,
        dir.path(),
        &store,
    )
    .expect("second commit");

    assert_eq!(pubkey2, state.signing_keys().expect("signing keys").public_key());
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cargo test -p buzz-desktop commit_local_identity`
Expected: 编译错误，`cannot find function 'commit_local_identity_impl'`

- [ ] **Step 3: 写实现 `commit_local_identity_impl`**（app_state.rs，放在 `persist_imported_identity` 之后；语义照抄 `persist_current_identity`（identity.rs:475-534）去掉 LOST-ONLY 检查）

```rust
/// Make the current ephemeral identity durable without requiring lost state.
///
/// Same persistence contract as `persist_current_identity` (keyring first,
/// `identity.key` fallback) but deliberately skips the LOST-ONLY guard: a
/// brand-new user's ephemeral key has no prior identity to protect, so there
/// is nothing to lose by adopting it. Idempotent — persisting an
/// already-durable key rewrites the same key file / keyring entry.
///
/// Caller must hold `state.identity_mutation` when invoked from a command.
pub(crate) fn commit_local_identity_impl(
    state: &AppState,
    data_dir: &std::path::Path,
    store: &impl IdentityKeyStore,
) -> Result<(nostr::PublicKey, IdentityStorage), String> {
    // Clone current keys without holding the mutex across keyring I/O.
    let keys = state.keys.lock().map_err(|e| e.to_string())?.clone();
    let key_path = data_dir.join("identity.key");

    // persist FIRST; on Err nothing has changed and the previous identity stays
    // live in memory (mirrors commit_imported_identity's ordering contract).
    let storage = persist_imported_identity_impl(store, &keys, &key_path, data_dir)?;

    // Keys are already the live identity. Record where the durable write
    // landed before clearing recovery flags.
    state.set_identity_storage(storage);
    state
        .identity_lost
        .store(false, std::sync::atomic::Ordering::Release);
    state
        .keyring_locked
        .store(false, std::sync::atomic::Ordering::Release);
    state
        .account_locked
        .store(false, std::sync::atomic::Ordering::Release);

    Ok((keys.public_key(), storage))
}
```

- [ ] **Step 4: 写命令 `create_local_identity`**（identity.rs，`persist_current_identity` 之后，注册见 Step 5）

```rust
/// Make the current ephemeral identity durable for the first-run path. Unlike
/// `persist_current_identity` this does NOT require the identity to be in a
/// lost state — a brand-new user's ephemeral key is simply persisted to the
/// OS keyring (or the `identity.key` fallback). Idempotent for already-durable
/// identities.
#[tauri::command]
pub async fn create_local_identity(
    app_handle: tauri::AppHandle,
) -> Result<IdentityInfo, String> {
    tokio::task::spawn_blocking(move || {
        let state = app_handle.state::<AppState>();

        // Serialize against import_identity/persist_current_identity so a
        // concurrent flow cannot interleave key writes.
        let _mutation_guard = state.identity_mutation.lock().map_err(|e| e.to_string())?;

        let data_dir = app_handle
            .path()
            .app_data_dir()
            .map_err(|e| format!("app data dir: {e}"))?;
        std::fs::create_dir_all(&data_dir).map_err(|e| format!("create app data dir: {e}"))?;

        let store = crate::secret_store::SecretStore::shared(crate::app_state::keyring_service());
        let (pubkey, storage) =
            crate::app_state::commit_local_identity_impl(&state, &data_dir, &store)?;

        let pubkey_hex = pubkey.to_hex();
        let display_name = truncated_display_name(&pubkey)?;

        Ok(IdentityInfo {
            pubkey: pubkey_hex,
            display_name,
            storage: storage.as_str().to_string(),
            lost: false,
            locked: false,
            account_locked: false,
            reset_failed: false,
        })
    })
    .await
    .map_err(|e| format!("spawn_blocking failed: {e}"))?
}
```

- [ ] **Step 5: 注册命令**（lib.rs，行 650 `persist_current_identity,` 之后加一行）

```rust
            create_local_identity,
```

- [ ] **Step 6: 跑测试确认通过**

Run: `cargo test -p buzz-desktop commit_local_identity`
Expected: PASS（2 个用例）

- [ ] **Step 7: 全量 Rust 测试无回归**

Run: `cargo test -p buzz-desktop`
Expected: 全部 PASS（新增命令不影响既有测试）

---

### Task 4: Rust 命令 `publish_profile_to_relay`

**Files:**
- Modify: `desktop/src-tauri/src/commands/profile.rs`（在 `update_profile_at_relay` 之后加命令 + `build_initial_profile_event` + `#[cfg(test)]` 模块）
- Modify: `desktop/src-tauri/src/lib.rs`（在行 653 `update_profile_at_relay,` 之后注册）
- Modify: `desktop/src/shared/api/tauriProfiles.ts`

**Interfaces:**
- Consumes: `state.signing_keys()`、`relay_http_base_url(&relay_url)`、`submit_event_at_with_keys(builder, &state, &api_base_url, &signer)`、`query_relay_at_with_keys(&state, &api_base_url, &[filter], &signer, None)`、`events::build_profile(Some(&display_name), None, None, None, None)`、`nostr_convert::profile_info_from_event`、`empty_profile_info`（全部已在 profile.rs 顶部 import）。
- Produces: `publish_profile_to_relay(relay_url: String, display_name: String, state: State<'_, AppState>) -> Result<ProfileInfo, String>`、`build_initial_profile_event(display_name: &str) -> Result<nostr::EventBuilder, String>`（私有纯函数）、前端 `publishProfileToRelay(relayUrl: string, displayName: string): Promise<Profile>`（tauriProfiles.ts）。Task 7 banner 调用前端 wrapper。

- [ ] **Step 1: 写失败测试**（profile.rs 末尾 `#[cfg(test)]` 模块；纯函数 seam，不触网络）

```rust
#[cfg(test)]
mod tests {
    use super::build_initial_profile_event;

    #[test]
    fn build_initial_profile_event_sets_display_name() {
        let builder = build_initial_profile_event("小明").expect("builder");
        let event = builder
            .to_event(&nostr::Keys::generate())
            .expect("sign");
        let content: serde_json::Value =
            serde_json::from_str(&event.content).expect("kind 0 content is json");
        assert_eq!(content["display_name"], "小明");
    }
}
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cargo test -p buzz-desktop build_initial_profile_event`
Expected: 编译错误，`cannot find function 'build_initial_profile_event'`

- [ ] **Step 3: 写实现**（profile.rs，`update_profile_at_relay` 之后）

```rust
/// Build a minimal kind:0 profile event carrying only the user's display name.
/// Used by `publish_profile_to_relay` to pre-publish a profile on the local
/// relay so the post-connect profile check can skip the name-again wizard.
fn build_initial_profile_event(display_name: &str) -> Result<nostr::EventBuilder, String> {
    events::build_profile(Some(display_name), None, None, None, None)
}

/// Publish the user's display-name profile to an EXPLICIT relay (no active
/// community required). Runs before community connect so App.tsx's
/// profile-check skip mechanism (App.tsx:473) bypasses the second wizard.
#[tauri::command]
pub async fn publish_profile_to_relay(
    relay_url: String,
    display_name: String,
    state: State<'_, AppState>,
) -> Result<ProfileInfo, String> {
    let signer = state.signing_keys()?;
    let api_base_url = relay_http_base_url(&relay_url);

    let builder = build_initial_profile_event(&display_name)?;
    submit_event_at_with_keys(builder, &state, &api_base_url, &signer).await?;

    let filter = serde_json::json!({
        "kinds": [0],
        "authors": [signer.public_key().to_hex()],
        "limit": 1
    });
    let events = query_relay_at_with_keys(&state, &api_base_url, &[filter], &signer, None).await?;
    Ok(events
        .first()
        .map(nostr_convert::profile_info_from_event)
        .transpose()?
        .unwrap_or_else(|| empty_profile_info(&signer.public_key().to_hex())))
}
```

- [ ] **Step 4: 注册命令**（lib.rs，行 653 `update_profile_at_relay,` 之后加一行）

```rust
            publish_profile_to_relay,
```

- [ ] **Step 5: 跑测试确认通过**

Run: `cargo test -p buzz-desktop build_initial_profile_event`
Expected: PASS（1 个用例）

- [ ] **Step 6: 前端 wrapper**（tauriProfiles.ts，`updateProfileAtRelay` 之后；`Profile`/`RawProfile`/`fromRawProfile`/`invokeTauri` 均已在文件内）

```ts
export async function publishProfileToRelay(
  relayUrl: string,
  displayName: string,
): Promise<Profile> {
  const profile = await invokeTauri<RawProfile>("publish_profile_to_relay", {
    relayUrl,
    displayName,
  });
  return fromRawProfile(profile);
}
```

- [ ] **Step 7: typecheck**

Run: `pnpm typecheck`
Expected: 无错误

---

### Task 5: `first-run` 阶段检测 + hasAccount 注入

**Files:**
- Modify: `desktop/src/features/onboarding/machineOnboarding.ts`
- Modify: `desktop/src/app/App.tsx`
- Test: `desktop/src/features/onboarding/machineOnboarding.test.mjs`

**Interfaces:**
- Consumes: `IdentityStorage`（已 import 于 machineOnboarding.ts:5）。
- Produces: `FirstRunUserCheck` 类型 + `isFirstRunUser(check: FirstRunUserCheck): boolean`（`export`，标注 `@internal Exported for unit testing only`）、`useMachineOnboardingState` 新增入参 `hasAccount: boolean | null`、`MachineOnboardingStage` 加 `"first-run"`。Task 6 渲染 `FirstRunSetup` 依据 `machine.stage === "first-run"`。

- [ ] **Step 1: 写失败测试**（machineOnboarding.test.mjs 末尾追加；`isFirstRunUser` 是纯函数，不需要 fake window）

```js
import {
  isFirstRunUser,
} from "./machineOnboarding.ts";

const FIRST_RUN_BASE = {
  currentPubkey: PUBKEY_A,
  storage: "ephemeral",
  hasAccount: false,
  hasCompleted: false,
  isIdentityLost: false,
  isIdentityLocked: false,
};

test("first_run_brand_new_user_is_first_run", () => {
  assert.equal(isFirstRunUser(FIRST_RUN_BASE), true);
});

test("first_run_existing_account_is_not_first_run", () => {
  assert.equal(
    isFirstRunUser({ ...FIRST_RUN_BASE, hasAccount: true }),
    false,
  );
});

test("first_run_durable_storage_is_not_first_run", () => {
  assert.equal(isFirstRunUser({ ...FIRST_RUN_BASE, storage: "keyring" }), false);
  assert.equal(isFirstRunUser({ ...FIRST_RUN_BASE, storage: "file" }), false);
});

test("first_run_completed_marker_is_not_first_run", () => {
  assert.equal(isFirstRunUser({ ...FIRST_RUN_BASE, hasCompleted: true }), false);
});

test("first_run_lost_or_locked_identity_is_not_first_run", () => {
  assert.equal(isFirstRunUser({ ...FIRST_RUN_BASE, isIdentityLost: true }), false);
  assert.equal(
    isFirstRunUser({ ...FIRST_RUN_BASE, isIdentityLocked: true }),
    false,
  );
});

test("first_run_has_account_still_loading_is_not_first_run", () => {
  assert.equal(isFirstRunUser({ ...FIRST_RUN_BASE, hasAccount: null }), false);
});

test("first_run_missing_current_pubkey_is_not_first_run", () => {
  assert.equal(
    isFirstRunUser({ ...FIRST_RUN_BASE, currentPubkey: null }),
    false,
  );
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node --import ./test-loader.mjs --experimental-strip-types --test src/features/onboarding/machineOnboarding.test.mjs`
Expected: FAIL，`isFirstRunUser is not a function`

- [ ] **Step 3: 类型 + 纯函数 + hook 分支**（machineOnboarding.ts）

3a. `MachineOnboardingStage` union（行 11-18）加 `"first-run"`：
```ts
type MachineOnboardingStage =
  | "account-locked"
  | "blocking"
  | "first-run"
  | "keyring-locked"
  | "onboarding"
  | "ready"
  | "relaunch-required"
  | "reset-failed";
```

3b. 在 `identitySettled`（行 110）之前加纯函数：
```ts
export type FirstRunUserCheck = {
  currentPubkey: string | null;
  storage: IdentityStorage | undefined;
  hasAccount: boolean | null;
  hasCompleted: boolean;
  isIdentityLost: boolean;
  isIdentityLocked: boolean;
};

/** @internal Exported for unit testing only. */
export function isFirstRunUser(check: FirstRunUserCheck): boolean {
  return (
    !!check.currentPubkey &&
    check.storage === "ephemeral" &&
    check.hasAccount === false &&
    !check.hasCompleted &&
    !check.isIdentityLost &&
    !check.isIdentityLocked
  );
}
```

3c. hook 签名（行 114-120）加 `hasAccount`：
```ts
export function useMachineOnboardingState({
  activeCommunityPubkey,
  isSharedIdentity,
  hasAccount,
}: {
  activeCommunityPubkey: string | null | undefined;
  isSharedIdentity: boolean;
  hasAccount: boolean | null;
}) {
```

3d. 阶段梯：在 `relaunchRequired` 分支（行 238-239）之后、`identityLost` 分支（行 240）**之前**插入：
```ts
  } else if (
    isFirstRunUser({
      currentPubkey,
      storage: identity?.storage,
      hasAccount,
      hasCompleted: hasCompletedCurrentPubkey,
      isIdentityLost: identityLost,
      isIdentityLocked: identityLocked,
    })
  ) {
    stage = "first-run";
  } else if (identityLost && identityQuery.status === "success") {
```

- [ ] **Step 4: App.tsx 注入 hasAccount**（`App()`，行 722-744）

4a. 加 state + 并行取回：
```tsx
export function App() {
  useReloadShortcut();
  useInitialRenderReady();
  const [sharedIdentity, setSharedIdentity] = useState<boolean | null>(null);
  const [hasAccount, setHasAccount] = useState<boolean | null>(null);
  const [queryClient] = useState(createBuzzQueryClient);

  useEffect(() => {
    Promise.all([isSharedIdentityCmd(), hasAccount()])
      .then(([shared, account]) => {
        setSharedIdentity(shared);
        setHasAccount(account);
      })
      .catch((err) => {
        // 取回失败一律 fail-closed：不让既有用户掉进 first-run。
        console.warn("identity bootstrap commands failed:", err);
        setSharedIdentity(false);
        setHasAccount(true);
      });
  }, []);

  if (sharedIdentity === null || hasAccount === null) return <AppLoadingGate />;

  return (
    <QueryClientProvider client={queryClient}>
      <MachineBootstrap sharedIdentity={sharedIdentity} hasAccount={hasAccount} />
    </QueryClientProvider>
  );
}
```
（`hasAccount` 需从 `@/shared/api/tauriIdentity` import。`isSharedIdentityCmd` 已在 App.tsx 顶部 import。）

4b. `MachineBootstrap` 签名（行 605）与 hook 调用（行 608-613）：
```tsx
function MachineBootstrap({
  sharedIdentity,
  hasAccount,
}: {
  sharedIdentity: boolean;
  hasAccount: boolean | null;
}) {
  const machine = useMachineOnboardingState({
    activeCommunityPubkey: activeCommunity
      ? (activeCommunity.pubkey ?? null)
      : undefined,
    isSharedIdentity: sharedIdentity,
    hasAccount,
  });
```

- [ ] **Step 5: 跑测试确认通过**

Run: 同 Step 2 命令
Expected: PASS（原有用例 + 7 个新用例）

- [ ] **Step 6: typecheck**

Run: `pnpm typecheck`
Expected: 无错误

---

### Task 6: `FirstRunSetup` 单窗 + `createLocalIdentity` wrapper

**Files:**
- Modify: `desktop/src/shared/api/tauriIdentity.ts`
- Create: `desktop/src/features/onboarding/ui/FirstRunSetup.tsx`
- Modify: `desktop/src/app/App.tsx`

**Interfaces:**
- Consumes: `createLocalIdentity(): Promise<Identity>`（本任务 Step 1）、`setPendingLocalHost`（Task 2）、`complete: (pubkey: string) => void`（来自 App.tsx 的 `completeMachineOnboarding`，行 624）。
- Produces: `<FirstRunSetup complete={completeMachineOnboarding} />` 渲染（App.tsx stage==="first-run"）。

- [ ] **Step 1: `createLocalIdentity` wrapper**（tauriIdentity.ts，`persistCurrentIdentity` 之后）

```ts
export async function createLocalIdentity(): Promise<Identity> {
  return fromRawIdentity(
    await invokeTauri<RawIdentity>("create_local_identity"),
  );
}
```

- [ ] **Step 2: 写组件**（FirstRunSetup.tsx；壳类样式照抄 `AccountLockedScreen.tsx:48`）

```tsx
import * as React from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";

import { setPendingLocalHost } from "@/features/communities/pendingLocalHost";
import { createLocalIdentity } from "@/shared/api/tauriIdentity";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type FirstRunSetupProps = {
  complete: (pubkey: string) => void;
};

/** 新用户唯一窗口：填名字 → 持久化身份 → 进主页面（进度条横幅接管）。 */
export function FirstRunSetup({ complete }: FirstRunSetupProps) {
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const identity = await createLocalIdentity();
      // 先写标记再 complete：标记必须在 stage 变 ready、主页面渲染前落盘，
      // 否则 AppShell 读不到标记、进度条横幅不会出现。
      setPendingLocalHost({ communityName: trimmed });
      complete(identity.pubkey);
    } catch (cause) {
      // 身份未持久化前不推进；显示错误让用户重试。
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  };

  return (
    <div className="buzz-onboarding-neutral-theme buzz-startup-shell flex items-center justify-center bg-background px-4 py-8 text-foreground">
      <div className="flex w-full max-w-[420px] flex-col items-center text-center">
        <h1 className="text-2xl font-semibold">欢迎使用 Hlink</h1>
        <p className="mt-3 text-sm leading-6 text-foreground/80">
          输入你的名字即可开始。首次启动需下载数据库组件（约 430MB），
          几分钟内自动完成，随后你的社区就绪、频道即可使用。
        </p>
        <form className="mt-10 w-full" onSubmit={handleSubmit}>
          <Input
            aria-label="你的名字"
            autoComplete="off"
            className="h-11 w-full rounded-full border border-foreground/15 bg-background/35 px-6 text-center text-sm shadow-none placeholder:text-foreground/30"
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="你的名字"
            spellCheck={false}
            value={name}
          />
          {error ? (
            <p
              className="mt-4 text-sm font-medium text-destructive"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <Button
            className="mt-6"
            disabled={!name.trim() || busy}
            type="submit"
          >
            {busy ? (
              <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="mr-2 h-4 w-4" />
            )}
            {busy ? "正在创建身份…" : "开始"}
          </Button>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: App.tsx 渲染 first-run 单窗**（stage gate，行 682 `if (machine.stage === "reset-failed")` 之前加）

```tsx
  if (machine.stage === "first-run") return <FirstRunSetup complete={completeMachineOnboarding} />;
  if (machine.stage === "reset-failed") return <ResetFailedScreen />;
```
并在 App.tsx 顶部加 `import { FirstRunSetup } from "@/features/onboarding/ui/FirstRunSetup";`。

- [ ] **Step 4: typecheck**

Run: `pnpm typecheck`
Expected: 无错误

- [ ] **Step 5: lint**

Run: `pnpm biome check`
Expected: 通过（若仅格式报错，跑 `pnpm biome check --write` 格式化后复查逻辑未变）

---

### Task 7: `LocalHostProgressBanner`（进度条可靠性）

**Files:**
- Create: `desktop/src/features/communities/ui/LocalHostProgressBanner.tsx`
- Modify: `desktop/src/app/AppShell.tsx`

**Interfaces:**
- Consumes: `localHostStart`/`localHostStatus`/`onLocalHostPhase`/`onLocalHostProgress`/`onLocalHostWarning`（localHostApi.ts）、`readPendingLocalHost`/`clearPendingLocalHost`（Task 2）、`PHASE_LABELS`/`DOWNLOAD_PHASES`/`formatBytes`/`progressPercent`（Task 1）、`useCommunityOnboarding`（provider 在 main.tsx:85，app 根）、`publishProfileToRelay`（Task 4）、`addCommunityDialog.openDialog`（AppShell 现有 `useAddCommunityDialogState`，行 123）。
- Produces: `<LocalHostProgressBanner displayName={string} onManualAdd={() => void} />`。

**可靠性设计（硬性要求：不冻结、不丢事件）：**
1. **订阅先于启动**：挂载 effect `await Promise.all(三个 listen())` **完成后**才调 `start()`。
2. **完成事实源 = start 解析**：`local_host_start` 只有 relay 健康（`start_blocking` 末尾 `wait_ready`）才返回，不依赖事件送达；`doneRef` 保证 onReady 只执行一次。
3. **挂载对账**：start 前先 `localHostStatus()`，若 running（webview 重载丢监听/下载已完）→ 直接用对账的 relayUrl 完成。
4. **失败不静默**：start reject → 错误态 + 「重试」（重置 `startedRef` 重跑）+「手动添加社区」回退。

- [ ] **Step 1: 写组件**

```tsx
import * as React from "react";
import { AlertCircle, LoaderCircle, RefreshCw, UserPlus } from "lucide-react";

import {
  localHostStart,
  localHostStatus,
  onLocalHostPhase,
  onLocalHostProgress,
  onLocalHostWarning,
  type LocalHostPhase,
  type LocalHostProgress,
} from "@/features/communities/localHostApi";
import { clearPendingLocalHost } from "@/features/communities/pendingLocalHost";
import {
  DOWNLOAD_PHASES,
  PHASE_LABELS,
  formatBytes,
  progressPercent,
} from "@/features/communities/ui/localHostProgress";
import { useCommunityOnboarding } from "@/features/onboarding/communityOnboarding";
import { publishProfileToRelay } from "@/shared/api/tauriProfiles";
import { Button } from "@/shared/ui/button";

type LocalHostProgressBannerProps = {
  displayName: string;
  onManualAdd: () => void;
};

/**
 * 无社区时的首启进度横幅：本机托管下载/启动进度。
 *
 * 可靠性契约（spec 硬性要求，不可冻结、不可丢事件）：
 * 1. 订阅先于启动 —— 三个 listen() 全部注册成功后才 invoke local_host_start，
 *    杜绝「事件先到、监听后注册」的丢事件。
 * 2. 完成事实源是 local_host_start 的 Promise 解析（只有 relay 健康才返回），
 *    不依赖事件送达；doneRef 防重入。
 * 3. 挂载时 localHostStatus() 对账兜底：webview 重载丢失监听、下载已完成等
 *    场景直接进入完成态，绝不卡住。
 * 4. 失败绝不静默：错误 + 重试 + 手动添加社区回退。
 */
export function LocalHostProgressBanner({
  displayName,
  onManualAdd,
}: LocalHostProgressBannerProps) {
  const onboarding = useCommunityOnboarding();
  const [phase, setPhase] = React.useState<LocalHostPhase | null>(null);
  const [progress, setProgress] = React.useState<LocalHostProgress | null>(null);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"starting" | "done" | "failed">(
    "starting",
  );
  const startedRef = React.useRef(false);
  const doneRef = React.useRef(false);

  const completeReady = React.useCallback(
    (relayUrl: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setStatus("done");
      setError(null);

      void (async () => {
        // 1. 预发布 kind:0 → App.tsx 的 profile check 直接跳过二次向导。
        //    失败不阻断：降级到 profile 向导（名字后续可改）。
        try {
          await publishProfileToRelay(relayUrl, displayName);
        } catch (cause) {
          console.error(
            "publish_profile_to_relay failed (non-blocking):",
            cause,
          );
        }
        // 2. 让 App.tsx 连接社区（connect → addCommunity → profile check skip）。
        onboarding.start({
          source: "first-community",
          firstCommunityPage: "owned",
          relayUrl,
          communityName: displayName.trim() || "我的社区",
        });
        // 3. 无论 start 返回与否都清标记：返回 false 说明已有同 relay 的
        //    transaction 在进行，同样会走连接流程。
        clearPendingLocalHost();
      })();
    },
    [displayName, onboarding],
  );

  const start = React.useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setStatus("starting");
    setError(null);
    setWarning(null);
    setProgress(null);
    try {
      // 对账：本机托管已 running（webview 重载丢失监听）→ 直接完成。
      const current = await localHostStatus();
      if (current.running && current.relayUrl) {
        completeReady(current.relayUrl);
        return;
      }
      // local_host_start 幂等（运行中直接返回）；只有 relay 健康才解析。
      const result = await localHostStart(displayName);
      completeReady(result.relayUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus("failed");
      startedRef.current = false; // 允许「重试」重新启动
    }
  }, [completeReady, displayName]);

  // 订阅先于启动：三个监听全部注册成功后才调用 start()。
  React.useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    void Promise.all([
      onLocalHostPhase((nextPhase) => {
        if (disposed) return;
        setPhase(nextPhase);
      }),
      onLocalHostProgress((next) => {
        if (disposed) return;
        setProgress(next);
      }),
      onLocalHostWarning((message) => {
        if (disposed) return;
        setWarning(message);
      }),
    ])
      .then((unsubs) => {
        if (disposed) {
          unsubs.forEach((unsub) => unsub());
          return;
        }
        unlisteners.push(...unsubs);
        void start();
      })
      .catch((cause) => {
        if (disposed) return;
        console.error("local-host listener registration failed:", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
        setStatus("failed");
      });
    return () => {
      disposed = true;
      for (const unlisten of unlisteners) unlisten();
    };
  }, [start]);

  const label = phase ? PHASE_LABELS[phase] : "正在准备本机服务…";
  const percent = phase ? progressPercent(phase, progress) : null;
  const isDownloading = phase ? DOWNLOAD_PHASES.has(phase) : false;

  const retry = () => {
    setStatus("starting");
    void start();
  };

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
      <div
        className="w-full max-w-md rounded-2xl border border-border/60 bg-background/95 p-6 shadow-xl backdrop-blur"
        role="status"
      >
        {status === "failed" ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <AlertCircle className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-destructive">{error}</p>
            <div className="flex items-center gap-2">
              <Button onClick={retry} type="button">
                <RefreshCw className="mr-2 h-4 w-4" />
                重试
              </Button>
              <Button onClick={onManualAdd} type="button" variant="outline">
                <UserPlus className="mr-2 h-4 w-4" />
                手动添加社区
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <LoaderCircle className="h-5 w-5 animate-spin text-foreground/60" />
              <p className="text-sm font-medium">{label}</p>
            </div>
            {isDownloading ? (
              <div className="mt-4">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-foreground/70 transition-[width] duration-150"
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-foreground/55">
                  {formatBytes(progress?.downloadedBytes ?? 0)}
                  {progress?.totalBytes
                    ? ` / ${formatBytes(progress.totalBytes)}`
                    : ""}
                  {percent !== null ? `（${percent}%）` : ""}
                </p>
              </div>
            ) : null}
            {warning ? (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-700">
                {warning}
              </p>
            ) : null}
            <p className="mt-4 text-xs leading-5 text-foreground/50">
              首次启动需下载数据库组件（约 430MB），几分钟内自动完成。完成后
              频道即可使用，朋友可在频道里通过「邀请」加入。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: AppShell 集成**（渲染条件：无 activeCommunity + pending 标记存在）

2a. import：
```tsx
import { readPendingLocalHost } from "@/features/communities/pendingLocalHost";
import { LocalHostProgressBanner } from "@/features/communities/ui/LocalHostProgressBanner";
```

2b. 在 `hasCommunityRail`（行 122）附近加派生：
```tsx
  const pendingLocalHost = React.useMemo(() => readPendingLocalHost(), []);
  const showLocalHostBanner =
    !communitiesHook.activeCommunity && pendingLocalHost !== null;
```

2c. 在主内容区 `div`（行 794 `className="relative flex min-h-0 flex-1 overflow-visible"`）开标签之后、`{!isHuddleRoom ?` 之前插入：
```tsx
                  {showLocalHostBanner ? (
                    <LocalHostProgressBanner
                      displayName={pendingLocalHost.communityName}
                      onManualAdd={addCommunityDialog.openDialog}
                    />
                  ) : null}
```

- [ ] **Step 3: typecheck**

Run: `pnpm typecheck`
Expected: 无错误

- [ ] **Step 4: lint**

Run: `pnpm biome check`
Expected: 通过

---

### Task 8: 频道「邀请」入口

**Files:**
- Modify: `desktop/src/features/channels/ui/ChannelMembersBar.tsx`

**Interfaces:**
- Consumes: 已有 `onToggleMembers: () => void` prop（打开「频道成员」Dialog，内含 `InviteLinkSection`，`MembersSidebar.tsx:720`）。**不新增 prop** —— 邀请与成员按钮打开同一个对话框。
- Produces: 内联变体「邀请」按钮（`data-testid="channel-invite-trigger"`）+ 紧凑变体菜单项。

- [ ] **Step 1: import 图标**（行 1 `lucide-react` import 加 `UserPlus`）

```tsx
import { EllipsisVertical, Settings2, UserPlus, Users } from "lucide-react";
```

- [ ] **Step 2: 内联变体加「邀请」按钮**（在行 219 `<div className="flex items-center gap-[6px]">` 内、成员按钮之前）

```tsx
        <Tooltip disableHoverableContent>
          <TooltipTrigger asChild>
            <Button
              aria-label="邀请成员"
              className="h-8 px-2.5"
              data-testid="channel-invite-trigger"
              onClick={onToggleMembers}
              type="button"
              variant="outline"
            >
              <UserPlus />
              <span className="text-sm font-medium">邀请</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>邀请成员</TooltipContent>
        </Tooltip>
```

- [ ] **Step 3: 紧凑变体加菜单项**（行 197 `<DropdownMenuContent>` 内、`channel-members-trigger` 项之前）

```tsx
          <DropdownMenuItem
            data-testid="channel-invite-trigger"
            onSelect={onToggleMembers}
          >
            <UserPlus />
            <span>邀请</span>
          </DropdownMenuItem>
```

- [ ] **Step 4: typecheck + lint**

Run: `pnpm typecheck && pnpm biome check`
Expected: 通过。无单测（纯 UI 接线，由 Task 9 打包 + 手动流程验证，符合本仓库「纯逻辑单测」惯例）。

---

### Task 9: 验证

**Files:**
- 无新增；只跑检查。

- [ ] **Step 1: 全量前端单测**

Run: `cd desktop && pnpm test`
Expected: 全 PASS（新增的 localHostProgress / pendingLocalHost / machineOnboarding first-run 用例在内）

- [ ] **Step 2: 全量 Rust 单测**

Run: `cd desktop/src-tauri && cargo test`
Expected: 全 PASS

- [ ] **Step 3: typecheck + biome**

Run: `cd desktop && pnpm typecheck && pnpm biome check`
Expected: 无错误

- [ ] **Step 4: 生产打包**

Run: `cd desktop && pnpm build && pnpm tauri build`
Expected: 打包成功（dev origin 无法测新用户流程，必须生产包验证）

- [ ] **Step 5: 手动新用户全流程**（生产安装包）

1. 首次启动（可先删 `%APPDATA%/Buzz/runtimes` 强制重新下载）→ 应直接见 FirstRunSetup 单窗，无 4 步向导。
2. 填名字点「开始」→ 直接进主页面，顶部进度条横幅显示下载阶段 + 字节进度（每 64KB 推进，不冻结）。
3. 等 relay 就绪 → 社区自动出现，进主频道；无「再填名字」的 profile 向导。
4. 打开频道 → 见「邀请」按钮 → 打开成员对话框，生成邀请链接。
5. 杀进程重开 → 主页面直接进（完成标记在），不再要求名字。
6. 中断下载后重开 → 横幅自动续跑，只补缺的组件。
7. 停掉 3000 端口进程再启动 → 横幅错误态 + 「重试」/「手动添加社区」可用。

---

## 自审记录（写作后检查）

**Spec 覆盖**：用户流程每一环都有任务 —— 单窗名字（T6）、身份持久化（T3）、主页面直达（T5 stage gate + T6 pending 标记）、进度条可靠性四保障（T7）、就绪后社区自动出现（T7 onReady → onboarding.start → App.tsx 既有 connect + profile check skip）、频道邀请（T8）、既有用户零改动（T5 `isFirstRunUser` 严格条件）。错误矩阵：身份失败→T6 重试；下载失败→T7 重试/手动添加；webview 重载→T7 对账；publish 失败→T7 非阻断；start 返回 false→T7 清标记。测试（spec §测试）→T1/T2/T3/T4/T5 单测 + T9 手动。

**占位符扫描**：无 TBD/TODO/「类似 Task N」；每步含完整代码。

**类型一致性**：`commit_local_identity_impl`、`create_local_identity`、`publish_profile_to_relay`、`publishProfileToRelay`、`createLocalIdentity`、`isFirstRunUser`、`readPendingLocalHost`/`setPendingLocalHost`/`clearPendingLocalHost`、`progressPercent` 在各任务间签名一致。
