use crate::shell::SharedState;
use rmcp::ErrorData;
use schemars::JsonSchema;
use serde::Deserialize;
use std::path::PathBuf;

const MAX_CONTENT_BYTES: usize = 10 * 1024 * 1024;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct WriteFileParams {
    /// File path (absolute or relative to workdir). The parent directory must
    /// exist; the file itself is created (or overwritten) if missing.
    pub path: String,
    /// Full UTF-8 content to write.
    pub content: String,
    /// Workspace root for relative path resolution. Defaults to server cwd.
    #[serde(default)]
    pub workdir: Option<String>,
}

pub fn run(state: &SharedState, p: WriteFileParams) -> Result<String, ErrorData> {
    if p.content.len() > MAX_CONTENT_BYTES {
        return Err(ErrorData::invalid_params(
            format!(
                "content exceeds {} byte limit (got {} bytes)",
                MAX_CONTENT_BYTES,
                p.content.len()
            ),
            None,
        ));
    }

    let workspace_root: PathBuf = match p.workdir {
        Some(w) => PathBuf::from(w),
        None => state.cwd.clone(),
    };
    let target = match crate::paths::resolve_parent_dir(&workspace_root, &p.path) {
        Ok(t) => t,
        Err(e) => return Err(ErrorData::invalid_params(e, None)),
    };

    match std::fs::write(&target, p.content.as_bytes()) {
        Ok(()) => Ok(format!(
            "wrote {} bytes to {}",
            p.content.len(),
            target.display()
        )),
        Err(e) => Err(ErrorData::internal_error(
            format!("cannot write {}: {e}", target.display()),
            None,
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn make_state(cwd: &std::path::Path) -> SharedState {
        let shim = crate::shim::Shim::install().expect("shim install");
        SharedState::new(cwd.to_path_buf(), shim).expect("state new")
    }

    #[test]
    fn write_new_file_relative() {
        let dir = tempdir().expect("tempdir");
        let state = make_state(dir.path());
        let p = WriteFileParams {
            path: "new.txt".into(),
            content: "hello\nworld\n".into(),
            workdir: Some(dir.path().display().to_string()),
        };
        let out = run(&state, p).expect("ok");
        assert!(out.contains("12 bytes"), "out: {out}");
        let written = fs::read_to_string(dir.path().join("new.txt")).expect("read back");
        assert_eq!(written, "hello\nworld\n");
    }

    #[test]
    fn overwrite_existing_file() {
        let dir = tempdir().expect("tempdir");
        fs::write(dir.path().join("a.txt"), "old").expect("seed");
        let state = make_state(dir.path());
        let p = WriteFileParams {
            path: "a.txt".into(),
            content: "new".into(),
            workdir: Some(dir.path().display().to_string()),
        };
        run(&state, p).expect("ok");
        assert_eq!(fs::read_to_string(dir.path().join("a.txt")).unwrap(), "new");
    }

    #[test]
    fn write_into_missing_parent_fails_cleanly() {
        let dir = tempdir().expect("tempdir");
        let state = make_state(dir.path());
        let p = WriteFileParams {
            path: "no/such/dir/file.txt".into(),
            content: "x".into(),
            workdir: Some(dir.path().display().to_string()),
        };
        let err = run(&state, p).unwrap_err();
        let msg = format!("{err:?}");
        assert!(msg.contains("parent dir not accessible"), "msg: {msg}");
    }
}
