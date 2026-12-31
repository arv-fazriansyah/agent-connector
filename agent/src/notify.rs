use tauri_winrt_notification::{Duration, Toast};

/// AUMID fallback bila browser default tidak terdeteksi / tidak dikenali.
pub const DEFAULT_APP_ID: &str = "MSEdge";

/// Petakan Windows browser ProgId (dari registry UrlAssociations) ke AUMID
/// yang valid untuk Windows Toast Notification.
pub fn prog_id_to_aumid(prog_id: &str) -> Option<String> {
    let p = prog_id.trim();
    if p.is_empty() {
        return None;
    }
    let lower = p.to_ascii_lowercase();
    if lower.starts_with("chromehtml") || lower == "chrome" {
        return Some("Chrome".to_string());
    }
    if lower.starts_with("msedge") {
        return Some("MSEdge".to_string());
    }
    if lower.starts_with("bravehtml") || lower == "brave" {
        return Some("Brave".to_string());
    }
    if let Some(rest) = p.strip_prefix("FirefoxURL-").or_else(|| p.strip_prefix("firefoxurl-")) {
        let hash = rest.trim();
        if !hash.is_empty() {
            return Some(hash.to_string());
        }
    }
    if lower.starts_with("operagxstable") {
        return Some("OperaGXStable".to_string());
    }
    if lower.starts_with("operastable") {
        return Some("OperaStable".to_string());
    }
    if lower.starts_with("vivaldihtm") || lower == "vivaldi" {
        return Some("Vivaldi".to_string());
    }
    None
}

/// Deteksi AUMID default browser user dari registry Windows.
/// Fallback ke `DEFAULT_APP_ID` (`MSEdge`) bila gagal atau tidak dikenali.
pub fn detect_default_browser_aumid() -> String {
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
        use winreg::RegKey;

        let root = RegKey::predef(HKEY_CURRENT_USER);
        let paths = [
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoiceLatest\ProgId",
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice",
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoiceLatest\ProgId",
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice",
        ];
        for path in paths {
            if let Ok(key) = root.open_subkey_with_flags(path, KEY_READ) {
                if let Ok(prog_id) = key.get_value::<String, _>("ProgId") {
                    if let Some(aumid) = prog_id_to_aumid(&prog_id) {
                        return aumid;
                    }
                }
            }
        }
    }
    DEFAULT_APP_ID.to_string()
}

/// Tampilkan Windows toast dengan app_id kustom.
/// `app_id` kosong = auto-detect default browser user.
pub fn show_toast(title: &str, message: &str, app_id: &str) -> Result<(), String> {
    let trimmed = app_id.trim();
    let id = if trimmed.is_empty() {
        detect_default_browser_aumid()
    } else {
        trimmed.to_string()
    };
    Toast::new(&id)
        .title(title)
        .text1(message)
        .duration(Duration::Short)
        .show()
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prog_id_ke_aumid_browser_populer() {
        assert_eq!(prog_id_to_aumid("ChromeHTML").as_deref(), Some("Chrome"));
        assert_eq!(prog_id_to_aumid("ChromeHTML.ABC123").as_deref(), Some("Chrome"));
        assert_eq!(prog_id_to_aumid("MSEdgeHTM").as_deref(), Some("MSEdge"));
        assert_eq!(prog_id_to_aumid("MSEdgeDHTML").as_deref(), Some("MSEdge"));
        assert_eq!(prog_id_to_aumid("BraveHTML").as_deref(), Some("Brave"));
        assert_eq!(
            prog_id_to_aumid("FirefoxURL-308046B0AF4A39CB").as_deref(),
            Some("308046B0AF4A39CB")
        );
        assert_eq!(prog_id_to_aumid("OperaStable").as_deref(), Some("OperaStable"));
        assert_eq!(prog_id_to_aumid("OperaGXStable").as_deref(), Some("OperaGXStable"));
        assert_eq!(prog_id_to_aumid("VivaldiHTM.XYZ").as_deref(), Some("Vivaldi"));
    }

    #[test]
    fn prog_id_tidak_dikenali_mengembalikan_none() {
        assert_eq!(prog_id_to_aumid(""), None);
        assert_eq!(prog_id_to_aumid("   "), None);
        assert_eq!(prog_id_to_aumid("FirefoxURL-"), None);
        assert_eq!(prog_id_to_aumid("UnknownApp.1"), None);
    }

    #[test]
    fn detect_default_browser_selalu_mengembalikan_aumid_non_kosong() {
        let aumid = detect_default_browser_aumid();
        assert!(!aumid.trim().is_empty());
    }
}
