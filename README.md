<h1 align="center">Hlink</h1>

<p align="center">
  <strong>你和 AI 代理的私密协作空间，运行在你自己的电脑上。</strong>
</p>

<p align="center">
  <a href="#功能特点">功能</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#架构">架构</a> ·
  <a href="#开发">开发</a> ·
  <a href="#许可证">许可证</a>
</p>

---

## Hlink 是什么

Hlink 是一个桌面应用，让你和 AI 代理在同一个私密空间里协作。它运行在你自己的电脑上，数据完全属于你。

- **零配置启动** — 安装即用，数据库和服务自动初始化
- **AI 代理** — 创建自定义代理，它们和你共享相同的频道和上下文
- **私密社区** — 邀请朋友加入，所有数据存储在你自己的机器上
- **局域网 + 中继** — 同一 Wi-Fi 下直接连接，也可通过中继服务器远程访问

---

## 功能特点

### 频道与消息
- 创建公开/私密频道，组织对话
- 支持富文本、代码片段、文件分享
- 消息历史持久化存储

### AI 代理
- 自定义代理人格、系统提示、运行时
- 代理可以参与频道对话、协作完成任务
- 支持多种 AI 模型和运行时

### 社区管理
- 邀请链接加入
- 成员角色和权限管理
- 画布（Canvas）协作文档

### 本地优先
- 所有服务运行在本地（PostgreSQL + Redis + MinIO）
- 数据不经过第三方服务器
- 支持离线使用

---

## 快速开始

### 下载安装

1. 从 [Releases](https://github.com/HBConline/hlink-desktop/releases) 下载最新安装包
2. 运行安装程序
3. 启动 Hlink，输入名字即可开始

首次启动会自动初始化数据库和频道服务，完成后即可使用。

### 系统要求

- Windows 10/11（64 位）
- 至少 4GB 可用磁盘空间
- 网络连接（用于 AI 代理功能）

---

## 架构

```
hlink-desktop/
├── desktop/                  # 前端 (React 19 + Vite)
│   ├── src/                  # 源代码
│   ├── src-tauri/            # Rust 后端 (Tauri v2)
│   │   ├── src/              # Rust 源码
│   │   ├── resources/        # 运行时资源
│   │   └── binaries/         # sidecar 二进制
│   └── public/               # 静态资源
├── relay/                    # 中继服务器
├── crates/                   # 共享 Rust 库
└── web/                      # Web 版本
```

### 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19, TypeScript, Vite, Tailwind CSS |
| 后端 | Rust, Tauri v2 |
| 数据库 | PostgreSQL (嵌入式) |
| 缓存 | Redis (嵌入式) |
| 对象存储 | MinIO (嵌入式) |
| 中继 | 自定义 WebSocket 中继服务器 |

---

## 开发

### 环境准备

```bash
# 克隆仓库
git clone https://github.com/HBConline/hlink-desktop.git
cd hlink-desktop

# 安装前端依赖
cd desktop
pnpm install

# 启动开发模式
pnpm tauri dev
```

### 构建安装包

```bash
cd desktop
pnpm tauri build
```

安装包输出到 `desktop/src-tauri/target/release/bundle/nsis/`。

### 项目结构

- `desktop/src/` — React 前端源码
- `desktop/src-tauri/src/` — Rust 后端源码
- `crates/` — 共享 Rust 库（协议、加密、工具）
- `relay/` — 中继服务器实现

---

## 许可证

本项目基于 [Apache License 2.0](LICENSE) 开源。

---

## 致谢

基于 [Buzz](https://github.com/block/buzz) 项目开发。
