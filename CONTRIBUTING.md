# 贡献指南

感谢你对 Hlink 的兴趣！以下是参与贡献的方式。

## 报告问题

使用 [GitHub Issues](https://github.com/HBConline/hlink-desktop/issues) 报告 bug 或提出功能建议。

报告 bug 时请包含：
- 操作系统版本
- Hlink 版本
- 复现步骤
- 预期行为和实际行为
- 相关日志或截图

## 提交代码

### 开发环境

```bash
# 克隆仓库
git clone https://github.com/HBConline/hlink-desktop.git
cd hlink-desktop

# 安装依赖
cd desktop
pnpm install

# 启动开发模式
pnpm tauri dev
```

### 技术栈

- **前端**: React 19, TypeScript, Vite, Tailwind CSS
- **后端**: Rust, Tauri v2
- **数据库**: PostgreSQL (嵌入式)
- **包管理**: pnpm (前端), Cargo (后端)

### 代码规范

- TypeScript: 使用 Biome 格式化
- Rust: 使用 `cargo fmt` 格式化
- 提交信息: 使用中文，简洁明了

### Pull Request 流程

1. Fork 仓库
2. 创建功能分支: `git checkout -b feature/你的功能`
3. 提交更改: `git commit -m "feat: 添加xxx功能"`
4. 推送分支: `git push origin feature/你的功能`
5. 创建 Pull Request

### 提交信息格式

使用简洁的中文描述：

```
feat: 添加用户头像上传功能
fix: 修复消息发送失败的问题
docs: 更新安装说明
refactor: 重构代理管理模块
```

## 架构概览

```
desktop/
├── src/                  # React 前端
│   ├── features/         # 功能模块
│   ├── shared/           # 共享组件和工具
│   └── app/              # 应用入口
├── src-tauri/            # Rust 后端
│   ├── src/              # Rust 源码
│   └── resources/        # 运行时资源
└── public/               # 静态资源
```

## 行为准则

参与本项目即表示你同意遵守 [行为准则](CODE_OF_CONDUCT.md)。

## 许可证

贡献的代码将基于 [Apache License 2.0](LICENSE) 发布。
