use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    // Hanya embed icon di Windows.
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }

    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let rc = manifest.join("assets").join("icon.rc");
    let ico = manifest.join("assets").join("icon.ico");
    if !rc.exists() || !ico.exists() {
        println!("cargo:warning=icon assets missing, skipping icon embed");
        return;
    }

    // Rebuild kalau icon berubah.
    println!("cargo:rerun-if-changed={}", rc.display());
    println!("cargo:rerun-if-changed={}", ico.display());

    let out = PathBuf::from(env::var("OUT_DIR").unwrap());
    let res = out.join("icon.res");

    let windres = find_windres().unwrap_or_else(|| "windres".to_string());
    let status = Command::new(&windres)
        .args(["-I"])
        .arg(manifest.join("assets"))
        .arg("-O")
        .arg("coff")
        .arg("-o")
        .arg(&res)
        .arg(&rc)
        .status();

    match status {
        Ok(s) if s.success() && res.exists() => {
            // GNU (mingw) toolchain: link COFF resource object langsung.
            println!("cargo:rustc-link-arg={}", res.display());
        }
        Ok(s) => {
            println!("cargo:warning=windres exited with {s}, icon not embedded");
        }
        Err(e) => {
            println!("cargo:warning=windres not runnable ({e}), icon not embedded");
        }
    }
}

fn find_windres() -> Option<String> {
    // 1) PATH
    if Command::new("windres").arg("--version").output().is_ok() {
        return Some("windres".to_string());
    }
    // 2) Lokasi WinLibs (winget) yang umum di mesin dev ini.
    if let Ok(home) = env::var("USERPROFILE") {
        let candidate = Path::new(&home)
            .join("AppData/Local/Microsoft/WinGet/Packages")
            .join("BrechtSanders.WinLibs.POSIX.UCRT_Microsoft.Winget.Source_8wekyb3d8bbwe")
            .join("mingw64/bin/windres.exe");
        if candidate.exists() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }
    None
}
