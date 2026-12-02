use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MEDIA_EXTENSIONS: &[&str] = &[
    "mp4", "mov", "m4v", "webm", "mkv", "mp3", "wav", "m4a", "aac", "ogg", "flac", "png", "jpg",
    "jpeg", "webp", "gif", "bmp", "avif", "ico", "opus",
];

pub struct MediaRegistry {
    manifest: PathBuf,
    paths: Mutex<BTreeSet<PathBuf>>,
}

fn media_path(path: &Path) -> Option<PathBuf> {
    let path = dunce::canonicalize(path).ok()?;
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    (path.is_file() && MEDIA_EXTENSIONS.contains(&extension.as_str())).then_some(path)
}

impl MediaRegistry {
    pub fn authorized_path(&self, path: &str) -> Option<PathBuf> {
        let requested = Path::new(path);
        if !requested.is_absolute() {
            return None;
        }
        let path = media_path(requested)?;
        self.paths.lock().ok()?.contains(&path).then_some(path)
    }

    pub fn load(app: &AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        let folder = app.path().app_local_data_dir()?;
        fs::create_dir_all(&folder)?;
        let manifest = folder.join("media-paths.json");
        let paths: BTreeSet<PathBuf> = match fs::read(&manifest) {
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_default(),
            Err(error) if error.kind() == io::ErrorKind::NotFound => BTreeSet::new(),
            Err(error) => return Err(error.into()),
        };
        let scope = app.asset_protocol_scope();
        for path in &paths {
            // Persist the original target, and never grant a newly substituted symlink.
            if media_path(path).as_ref() == Some(path) {
                let _ = scope.allow_file(path);
            }
        }
        Ok(Self {
            manifest,
            paths: Mutex::new(paths),
        })
    }

    pub fn grant(&self, app: &AppHandle, selected: Vec<PathBuf>) -> Vec<String> {
        let scope = app.asset_protocol_scope();
        let mut result = Vec::new();
        let Ok(mut paths) = self.paths.lock() else {
            return result;
        };
        let mut changed = false;
        for path in selected.iter().filter_map(|path| media_path(path)) {
            let Some(display) = path.to_str() else {
                continue;
            };
            if scope.allow_file(&path).is_ok() {
                result.push(display.to_owned());
                changed |= paths.insert(path);
            }
        }
        if changed {
            if let Err(error) = self.save(&paths) {
                eprintln!("Could not persist media permissions: {error}");
            }
        }
        result
    }

    fn save(&self, paths: &BTreeSet<PathBuf>) -> io::Result<()> {
        let dir = self
            .manifest
            .parent()
            .ok_or_else(|| io::Error::other("Missing media folder"))?;
        let mut temporary = tempfile::NamedTempFile::new_in(dir)?;
        serde_json::to_writer(&mut temporary, paths)?;
        temporary.as_file().sync_all()?;
        temporary.persist(&self.manifest)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analysis_checks_the_exact_granted_media_path() {
        let directory = tempfile::tempdir().unwrap();
        let allowed = directory.path().join("allowed.wav");
        let other = directory.path().join("other.wav");
        fs::write(&allowed, b"fixture").unwrap();
        fs::write(&other, b"fixture").unwrap();
        let allowed = dunce::canonicalize(allowed).unwrap();
        let registry = MediaRegistry {
            manifest: directory.path().join("media-paths.json"),
            paths: Mutex::new(BTreeSet::from([allowed.clone()])),
        };
        assert_eq!(
            registry.authorized_path(allowed.to_str().unwrap()),
            Some(allowed)
        );
        assert!(registry.authorized_path(other.to_str().unwrap()).is_none());
        assert!(registry.authorized_path("allowed.wav").is_none());
    }
}

#[tauri::command]
pub async fn open_media(app: AppHandle) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Импорт медиа")
            .add_filter("Видео, изображения и звук", MEDIA_EXTENSIONS)
            .blocking_pick_files()
            .unwrap_or_default()
            .into_iter()
            .filter_map(|path| path.into_path().ok())
            .collect();
        app.state::<MediaRegistry>().grant(&app, selected)
    })
    .await
    .map_err(|_| "Не удалось открыть окно выбора файлов".into())
}
