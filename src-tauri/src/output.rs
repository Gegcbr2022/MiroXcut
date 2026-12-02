use crate::media::MediaRegistry;
use std::collections::BTreeSet;
use std::io::{self, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const MAX_CHUNK: usize = 4 * 1024 * 1024;

#[derive(Default)]
pub struct OutputState(Mutex<OutputSession>);

#[derive(Default)]
struct OutputSession {
    pending: Option<PathBuf>,
    job: Option<OutputJob>,
    saved: BTreeSet<PathBuf>,
}

struct OutputJob {
    file: tempfile::NamedTempFile,
    destination: PathBuf,
    len: u64,
}

#[derive(serde::Serialize)]
pub struct OutputResult {
    ok: bool,
    path: Option<String>,
    size: Option<u64>,
}

fn result(path: Option<String>, size: Option<u64>) -> OutputResult {
    OutputResult {
        ok: path.is_some(),
        path,
        size,
    }
}

fn lock(state: &OutputState) -> Result<MutexGuard<'_, OutputSession>, String> {
    state.0.lock().map_err(|_| "Доступ к файлу прерван".into())
}

pub(crate) fn take_pending_export(app: &AppHandle, path: &str) -> Result<PathBuf, String> {
    let state = app.state::<OutputState>();
    let mut session = lock(&state)?;
    let destination = PathBuf::from(path);
    if session.job.is_some() {
        return Err("Дождись завершения текущего сохранения".into());
    }
    if !destination.is_absolute() || session.pending.as_ref() != Some(&destination) {
        return Err("Сначала выбери место сохранения".into());
    }
    session.pending = None;
    Ok(destination)
}

pub(crate) fn register_completed_export(app: &AppHandle, destination: &Path) {
    let state = app.state::<OutputState>();
    if let Ok(mut session) = lock(&state) {
        session.saved.insert(destination.to_path_buf());
    }
    app.state::<MediaRegistry>()
        .grant(app, vec![destination.to_path_buf()]);
}

fn file_error(error: impl std::fmt::Display) -> String {
    format!("Не удалось записать файл. {error}")
}

fn raw_bytes(request: &Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) if bytes.len() <= MAX_CHUNK => Ok(bytes.clone()),
        _ => Err("Ожидался блок файла размером до 4 МБ".into()),
    }
}

fn filename(name: &str, ext: &str) -> String {
    let name = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let name: String = name
        .chars()
        .filter(|character| !character.is_control() && !"<>:\"|?*".contains(*character))
        .take(130)
        .collect();
    let name = name.trim().trim_end_matches('.');
    let name = if name.is_empty() { "MiroXcut" } else { name };
    if Path::new(name)
        .extension()
        .is_some_and(|suffix| suffix.eq_ignore_ascii_case(ext))
    {
        name.to_owned()
    } else {
        format!("{name}.{ext}")
    }
}

#[tauri::command]
pub async fn choose_output(
    app: AppHandle,
    name: String,
    ext: String,
) -> Result<OutputResult, String> {
    let ext = ext.to_ascii_lowercase();
    let description = match ext.as_str() {
        "json" => "Проект MiroXcut",
        "mp4" | "mov" | "webm" | "mkv" => "Видео",
        "wav" | "mp3" | "m4a" | "aac" | "ogg" | "flac" => "Звук",
        "png" | "jpg" | "jpeg" | "webp" => "Изображение",
        _ => return Err("Формат сохранения не поддерживается".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        lock(&state)?.pending = None;
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Сохранить файл")
            .set_file_name(filename(&name, &ext))
            .add_filter(description, &[&ext]);
        let folder = match description {
            "Проект MiroXcut" => app.path().document_dir(),
            "Звук" => app.path().audio_dir(),
            "Изображение" => app.path().picture_dir(),
            _ => app.path().video_dir(),
        };
        if let Ok(folder) = folder {
            if folder.is_dir() {
                dialog = dialog.set_directory(folder);
            }
        }
        let Some(path) = dialog.blocking_save_file() else {
            return Ok(result(None, None));
        };
        let path = path.into_path().map_err(file_error)?;
        let display = path
            .to_str()
            .ok_or("Выбранный путь не поддерживается")?
            .to_owned();
        lock(&state)?.pending = Some(path);
        Ok(result(Some(display), None))
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub async fn open_output(app: AppHandle, path: String) -> Result<OutputResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        let mut session = lock(&state)?;
        if session.job.is_some() {
            return Err("Дождись завершения текущего экспорта".into());
        }
        let destination = PathBuf::from(&path);
        if session.pending.as_ref() != Some(&destination) {
            return Err("Сначала выбери место сохранения".into());
        }
        let directory = destination
            .parent()
            .ok_or("Неверная папка для сохранения")?;
        let file = tempfile::Builder::new()
            .prefix(".miroxcut-")
            .tempfile_in(directory)
            .map_err(file_error)?;
        session.pending = None;
        session.job = Some(OutputJob {
            file,
            destination,
            len: 0,
        });
        Ok(result(Some(path), None))
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub async fn write_chunk(app: AppHandle, request: Request<'_>) -> Result<u64, String> {
    let data = raw_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        let mut session = lock(&state)?;
        let job = session
            .job
            .as_mut()
            .ok_or("Файл для сохранения не открыт")?;
        job.append(&data).map_err(file_error)
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub async fn patch_chunk(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let offset: u64 = request
        .headers()
        .get("x-mxc-offset")
        .and_then(|header| header.to_str().ok())
        .and_then(|header| header.parse().ok())
        .ok_or("Неверная позиция в файле")?;
    let data = raw_bytes(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        let mut session = lock(&state)?;
        let job = session
            .job
            .as_mut()
            .ok_or("Файл для сохранения не открыт")?;
        job.patch(offset, &data).map_err(file_error)?;
        Ok(true)
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub async fn close_output(app: AppHandle) -> Result<OutputResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        let mut session = lock(&state)?;
        let Some(job) = session.job.take() else {
            return Ok(result(None, None));
        };
        let size = job.len;
        let destination = job.finish().map_err(file_error)?;
        drop(session);
        register_completed_export(&app, &destination);
        Ok(result(
            Some(destination.to_string_lossy().into_owned()),
            Some(size),
        ))
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub async fn abort_output(app: AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<OutputState>();
        let mut session = lock(&state)?;
        let job = session.job.take();
        session.pending = None;
        drop(job);
        Ok(true)
    })
    .await
    .map_err(file_error)?
}

#[tauri::command]
pub fn reveal_output(app: AppHandle, path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if !lock(&app.state::<OutputState>())?.saved.contains(&path) {
        return Err("Этот файл ещё не сохранён".into());
    }
    app.opener()
        .reveal_item_in_dir(path)
        .map_err(|_| "Не удалось открыть папку".into())
}

impl OutputJob {
    fn append(&mut self, bytes: &[u8]) -> io::Result<u64> {
        let offset = self.len;
        self.file.seek(SeekFrom::Start(offset))?;
        self.file.write_all(bytes)?;
        self.len += bytes.len() as u64;
        Ok(offset)
    }

    fn patch(&mut self, offset: u64, bytes: &[u8]) -> io::Result<()> {
        if offset
            .checked_add(bytes.len() as u64)
            .is_none_or(|end| end > self.len)
        {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Блок выходит за границы файла",
            ));
        }
        self.file.seek(SeekFrom::Start(offset))?;
        self.file.write_all(bytes)
    }

    fn finish(self) -> io::Result<PathBuf> {
        self.file.as_file().sync_all()?;
        self.file.persist(&self.destination)?;
        Ok(self.destination)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(folder: &Path) -> OutputJob {
        OutputJob {
            file: tempfile::NamedTempFile::new_in(folder).unwrap(),
            destination: folder.join("video.mov"),
            len: 0,
        }
    }

    #[test]
    fn export_patches_without_moving_the_append_offset() {
        let folder = tempfile::tempdir().unwrap();
        let mut output = job(folder.path());
        assert_eq!(output.append(b"0000").unwrap(), 0);
        assert_eq!(output.append(b"frame").unwrap(), 4);
        output.patch(2, b"42").unwrap();
        assert!(output.patch(9, b"x").is_err());
        assert_eq!(output.append(b"end").unwrap(), 9);
        assert_eq!(
            std::fs::read(output.finish().unwrap()).unwrap(),
            b"0042frameend"
        );
    }

    #[test]
    fn cancel_leaves_existing_file_unchanged() {
        let folder = tempfile::tempdir().unwrap();
        let mut output = job(folder.path());
        std::fs::write(&output.destination, b"original").unwrap();
        output.append(b"incomplete").unwrap();
        drop(output);
        assert_eq!(
            std::fs::read(folder.path().join("video.mov")).unwrap(),
            b"original"
        );
    }
}
