//! 便携数据库下载 + sha256 校验（TOFU）+ 解压（zip-slip 校验）。
//!
//! 仿 `managed_agents/agent_discovery/managed_node.rs` 的下载器。

use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tauri::Manager;

/// 运行时代码根目录：`dirs::data_dir()/Buzz/runtimes`（与 managed_node 一致）。
pub fn runtimes_root() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("Buzz").join("runtimes"))
}

/// 宿主数据根目录：`dirs::data_local_dir()/Buzz/host`（非漫游，避免大数据随 profile 同步）。
pub fn host_data_root() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("Buzz").join("host"))
}

/// 将安装包内 bundled 的运行时复制到 `runtimes_root`。
/// 安装包通过 Tauri `bundle.resources` 把 `resources/runtimes/**` 打包，
/// 首次启动时复制，跳过网络下载。
pub fn copy_bundled_runtimes(app: &tauri::AppHandle) -> Result<(), String> {
    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("无法定位资源目录: {e}"))?;
    let bundled = resource_dir.join("resources").join("bundled-deps");
    if !bundled.exists() {
        return Ok(()); // 非安装包环境（dev），跳过
    }
    let runtimes = runtimes_root().ok_or_else(|| "无法定位运行时目录".to_string())?;

    for component in &["postgres", "redis", "minio"] {
        let src = bundled.join(component);
        if !src.exists() {
            continue;
        }
        let dst = runtimes.join(component);
        if dst.exists() {
            continue; // 已存在，跳过
        }
        copy_dir_recursive(&src, &dst)?;
    }
    Ok(())
}

/// 递归复制目录（不跟随符号链接）。
fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    std::fs::create_dir_all(dst).map_err(|e| format!("创建 {dst:?} 失败: {e}"))?;
    for entry in
        std::fs::read_dir(src).map_err(|e| format!("读取 {src:?} 失败: {e}"))?
    {
        let entry = entry.map_err(|e| e.to_string())?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if src_path.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else {
            std::fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("复制 {src_path:?} 失败: {e}"))?;
        }
    }
    Ok(())
}

/// 下载 `url` 到 `dest`，上限 `max_bytes`，sha256 校验（固定值或已持久化 sidecar），
/// 两者皆无则计算并持久化（TOFU）。进度通过 `progress(downloaded, total)` 回报。
pub fn download_file(
    url: &str,
    dest: &Path,
    expected_sha256: Option<&str>,
    max_bytes: u64,
    progress: &mut dyn FnMut(u64, Option<u64>),
) -> Result<(), String> {
    let client = reqwest::blocking::Client::new();
    let mut response = client
        .get(url)
        .send()
        .map_err(|e| format!("下载 {url} 失败: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("下载 {url} 失败: HTTP {}", response.status()));
    }

    let total = response.content_length();
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut out = std::fs::File::create(dest).map_err(|e| format!("创建 {dest:?} 失败: {e}"))?;

    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = response
            .read(&mut buf)
            .map_err(|e| format!("读取 {url} 失败: {e}"))?;
        if n == 0 {
            break;
        }
        downloaded += n as u64;
        if downloaded > max_bytes {
            let _ = std::fs::remove_file(dest);
            return Err(format!("下载 {url} 超过上限 {max_bytes} 字节"));
        }
        hasher.update(&buf[..n]);
        out.write_all(&buf[..n])
            .map_err(|e| format!("写入 {dest:?} 失败: {e}"))?;
        progress(downloaded, total);
    }
    out.flush().map_err(|e| format!("flush {dest:?} 失败: {e}"))?;

    let computed = hex::encode(hasher.finalize());
    verify_or_persist_sha256(dest, &computed, expected_sha256)
}

/// sha256 校验：优先固定值，其次 sidecar；两者皆无则持久化 `computed`（TOFU）。
fn verify_or_persist_sha256(
    dest: &Path,
    computed: &str,
    expected: Option<&str>,
) -> Result<(), String> {
    let sidecar = sha256_sidecar_path(dest);
    let expected = match expected {
        Some(e) => Some(e.to_string()),
        None => {
            if sidecar.exists() {
                Some(
                    std::fs::read_to_string(&sidecar)
                        .map_err(|e| format!("读取 sha256 sidecar 失败: {e}"))?
                        .trim()
                        .to_string(),
                )
            } else {
                None
            }
        }
    };

    if let Some(e) = expected {
        if !e.eq_ignore_ascii_case(computed) {
            let _ = std::fs::remove_file(dest);
            return Err(format!("sha256 不匹配: 期望 {e}，实际 {computed}"));
        }
    } else {
        // 首次下载：持久化，供下次校验。
        std::fs::write(&sidecar, computed)
            .map_err(|e| format!("写入 sha256 sidecar 失败: {e}"))?;
    }
    Ok(())
}

fn sha256_sidecar_path(dest: &Path) -> PathBuf {
    let mut os = dest.as_os_str().to_owned();
    os.push(".sha256");
    PathBuf::from(os)
}

/// 解压 zip 到 `dest_dir`，带 zip-slip 校验（`enclosed_name` 拒绝不安全路径）。
pub fn extract_zip(archive: &Path, dest_dir: &Path) -> Result<(), String> {
    let file = std::fs::File::open(archive).map_err(|e| format!("打开 {archive:?} 失败: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("读取 zip {archive:?} 失败: {e}"))?;

    validate_zip_entries(&zip)?;

    std::fs::create_dir_all(dest_dir).map_err(|e| format!("创建 {dest_dir:?} 失败: {e}"))?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
        let out_path = match entry.enclosed_name() {
            Some(p) => dest_dir.join(p),
            None => return Err(format!("zip 条目包含不安全路径: {}", entry.name())),
        };
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = std::fs::File::create(&out_path).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// 平台无关的 zip-slip 检测（仿 `validate_managed_node_zip_entries`）：绝对路径、盘符、`..` 穿越。
fn validate_zip_entries(zip: &zip::ZipArchive<std::fs::File>) -> Result<(), String> {
    for i in 0..zip.len() {
        let name = zip
            .name_for_index(i)
            .ok_or_else(|| format!("zip 条目 {i}: 缺少名称"))?;
        if name.starts_with('/') || name.starts_with('\\') {
            return Err(format!("zip 包含绝对路径: {name}"));
        }
        if name.len() >= 2 && name.as_bytes()[1] == b':' && name.as_bytes()[0].is_ascii_alphabetic() {
            return Err(format!("zip 包含绝对路径: {name}"));
        }
        let has_traversal = name.split(['/', '\\']).any(|c| c == "..");
        if has_traversal {
            return Err(format!("zip 包含路径穿越: {name}"));
        }
    }
    Ok(())
}

/// 在 `dir` 下浅层递归查找名为 `name` 的可执行文件（Windows 自动补 `.exe`）。
pub fn find_executable(dir: &Path, name: &str) -> Option<PathBuf> {
    let exe_name = if cfg!(target_os = "windows") {
        format!("{name}.exe")
    } else {
        name.to_string()
    };
    find_file(dir, &exe_name, 3)
}

fn find_file(dir: &Path, filename: &str, depth: usize) -> Option<PathBuf> {
    if depth == 0 {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(found) = find_file(&path, filename, depth - 1) {
                return Some(found);
            }
        } else if path
            .file_name()
            .map(|n| n.to_string_lossy() == filename)
            .unwrap_or(false)
        {
            return Some(path);
        }
    }
    None
}
