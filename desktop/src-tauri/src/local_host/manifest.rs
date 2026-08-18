//! 便携数据库组件的固定下载源表（URL + license + 可选 sha256）。

/// 归档形态。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArtifactKind {
    /// .zip 压缩包，解压进组件目录。
    Zip,
    /// 单个裸可执行文件（minio.exe / mc.exe），直接落盘。
    Bare,
}

/// 一个可下载的便携数据库组件。
pub struct Artifact {
    /// 组件目录名（如 "postgres"、"redis"、"minio"）。
    pub component: &'static str,
    pub url: &'static str,
    pub filename: &'static str,
    pub kind: ArtifactKind,
    /// 已固定的 sha256（十六进制）。`None` = 首托管信任（TOFU）：首次下载计算并持久化。
    pub sha256: Option<&'static str>,
    /// 许可证标识（M5 的 About/licenses 面板展示用；AGPL 合规留档）。
    #[allow(dead_code)]
    pub license: &'static str,
}

/// 当前平台支持的组件清单；非 Windows x86_64 返回 `None`（本机托管仅支持 Windows）。
#[cfg(all(target_os = "windows", target_arch = "x86_64"))]
pub fn artifacts() -> Option<Vec<Artifact>> {
    Some(vec![
        Artifact {
            component: "postgres",
            url: "https://get.enterprisedb.com/postgresql/postgresql-17.3-1-windows-x64-binaries.zip",
            filename: "postgresql-17.3-1-windows-x64-binaries.zip",
            kind: ArtifactKind::Zip,
            sha256: None,
            license: "PostgreSQL License",
        },
        Artifact {
            component: "redis",
            url: "https://gh-proxy.com/https://github.com/tporadowski/redis/releases/download/v5.0.14.1/Redis-x64-5.0.14.1.zip",
            filename: "Redis-x64-5.0.14.1.zip",
            kind: ArtifactKind::Zip,
            sha256: None,
            license: "BSD-3-Clause",
        },
        Artifact {
            component: "minio",
            url: "https://gh-proxy.com/https://github.com/minio/minio/releases/download/RELEASE.2025-09-07T16-13-09Z/minio.windows-amd64.RELEASE.2025-09-07T16-13-09Z.exe",
            filename: "minio.exe",
            kind: ArtifactKind::Bare,
            sha256: None,
            license: "AGPL-3.0",
        },
        Artifact {
            component: "minio",
            url: "https://gh-proxy.com/https://github.com/minio/mc/releases/download/RELEASE.2025-08-13T08-35-41Z/mc.windows-amd64.RELEASE.2025-08-13T08-35-41Z.exe",
            filename: "mc.exe",
            kind: ArtifactKind::Bare,
            sha256: None,
            license: "AGPL-3.0",
        },
    ])
}

#[cfg(not(all(target_os = "windows", target_arch = "x86_64")))]
pub fn artifacts() -> Option<Vec<Artifact>> {
    None
}
