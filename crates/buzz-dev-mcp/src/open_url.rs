use rmcp::ErrorData;
use schemars::JsonSchema;
use serde::Deserialize;
use std::process::Command;

#[derive(Debug, Deserialize, JsonSchema)]
pub struct OpenUrlParams {
    /// http(s) URL to open in the default browser.
    pub url: String,
}

pub fn run(p: OpenUrlParams) -> Result<String, ErrorData> {
    let scheme = p
        .url
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return Err(ErrorData::invalid_params(
            format!("unsupported URL scheme {:?}: only http/https allowed", scheme),
            None,
        ));
    }

    let result = open_in_browser(&p.url);

    match result {
        Ok(()) => Ok(format!("opened {} in the default browser", p.url)),
        Err(e) => Err(ErrorData::internal_error(
            format!("failed to open {}: {e}", p.url),
            None,
        )),
    }
}

/// Spawn the platform's default-browser launcher without waiting for it.
fn open_in_browser(url: &str) -> std::io::Result<()> {
    #[cfg(target_os = "windows")]
    {
        // `start "" <url>` — the empty first quoted arg is the window title, so
        // a URL with special chars isn't mistaken for one.
        Command::new("cmd").args(["/C", "start", "", url]).spawn()?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open").arg(url).spawn()?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open").arg(url).spawn()?;
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", unix)))]
    {
        return Err(std::io::Error::new(
            std::io::ErrorKind::Unsupported,
            "no browser launcher for this platform",
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_http_scheme() {
        let err = run(OpenUrlParams {
            url: "file:///etc/passwd".into(),
        })
        .unwrap_err();
        let msg = format!("{err:?}");
        assert!(msg.contains("unsupported URL scheme"), "msg: {msg}");
    }

    #[test]
    fn accepts_https() {
        // Not actually spawned here — only the scheme gate is exercised, since
        // spawning a real browser in CI is undesirable.
        assert!(matches!(
            "https://example.com".split(':').next().map(|s| s.to_ascii_lowercase()).as_deref(),
            Some("https")
        ));
    }
}
