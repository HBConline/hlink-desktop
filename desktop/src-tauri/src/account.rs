//! Password-protected account vault for account+password login.
//!
//! Stores a username and a password-encrypted `ncryptsec` blob so the user can
//! sign in with a human account/password pair instead of pasting a raw `nsec`.
//! The `ncryptsec` is NIP-49 (see [`crate::key_backup`]), so the same password
//! that unlocks the account also decrypts the identity key — no separate key
//! derivation path.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Filename of the account vault inside the app data dir.
pub const ACCOUNT_FILE_NAME: &str = "account.json";

/// Minimum length for an account login password. Deliberately shorter than the
/// backup passphrase minimum (12) — this is a day-to-day unlock, not a backup.
/// The password still encrypts the identity key, so it should not be trivial.
pub const ACCOUNT_PASSWORD_MIN_LEN: usize = 8;

/// The account vault. `ncryptsec` is the password-encrypted identity key.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Account {
    pub username: String,
    pub ncryptsec: String,
    pub pubkey: String,
}

pub fn account_file_path(data_dir: &Path) -> PathBuf {
    data_dir.join(ACCOUNT_FILE_NAME)
}

/// True when an account vault exists on disk.
pub fn has_account(data_dir: &Path) -> bool {
    account_file_path(data_dir).exists()
}

/// Load the account vault, if present. A corrupt file is an error, not silence.
pub fn load_account(data_dir: &Path) -> Result<Option<Account>, String> {
    let path = account_file_path(data_dir);
    let bytes = match std::fs::read(&path) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("读取账号文件:{e}")),
    };
    let account =
        serde_json::from_slice::<Account>(&bytes).map_err(|e| format!("解析账号文件:{e}"))?;
    Ok(Some(account))
}

/// Atomically write the account vault with owner-only permissions.
pub fn save_account(data_dir: &Path, account: &Account) -> Result<(), String> {
    use atomic_write_file::AtomicWriteFile;
    use std::io::Write;

    let path = account_file_path(data_dir);
    let json = serde_json::to_vec_pretty(account).map_err(|e| format!("编码账号文件:{e}"))?;

    let mut file =
        AtomicWriteFile::open(&path).map_err(|e| format!("以原子方式打开账号文件:{e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(std::fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("设置账号文件权限:{e}"))?;
    }

    file.write_all(&json)
        .map_err(|e| format!("写入账号文件:{e}"))?;
    file.commit()
        .map_err(|e| format!("提交账号文件:{e}"))?;
    Ok(())
}

/// Delete the account vault. Missing files are already clean.
pub fn delete_account(data_dir: &Path) -> Result<(), String> {
    let path = account_file_path(data_dir);
    match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("删除账号文件:{e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("buzz-account-test-{name}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn round_trips_an_account() {
        let dir = temp_dir("roundtrip");
        assert!(!has_account(&dir));

        let account = Account {
            username: "hbc".to_string(),
            ncryptsec: "ncryptsec1deadbeef".to_string(),
            pubkey: "a2f3ccb8".to_string(),
        };
        save_account(&dir, &account).unwrap();

        assert!(has_account(&dir));
        let loaded = load_account(&dir).unwrap().unwrap();
        assert_eq!(loaded.username, "hbc");
        assert_eq!(loaded.ncryptsec, "ncryptsec1deadbeef");
        assert_eq!(loaded.pubkey, "a2f3ccb8");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn load_returns_none_when_absent() {
        let dir = temp_dir("absent");
        assert!(load_account(&dir).unwrap().is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn load_errors_on_corrupt_file() {
        let dir = temp_dir("corrupt");
        let path = account_file_path(&dir);
        std::fs::write(&path, b"{ not json").unwrap();
        assert!(load_account(&dir).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_removes_the_vault() {
        let dir = temp_dir("delete");
        let account = Account {
            username: "hbc".to_string(),
            ncryptsec: "ncryptsec1deadbeef".to_string(),
            pubkey: "a2f3ccb8".to_string(),
        };
        save_account(&dir, &account).unwrap();
        delete_account(&dir).unwrap();
        assert!(!has_account(&dir));
        // Deleting again is a no-op, not an error.
        delete_account(&dir).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
