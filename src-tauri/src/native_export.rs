use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::http::{self, header, Method, StatusCode};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, Manager, Runtime, UriSchemeContext, UriSchemeResponder, Url};
use tempfile::{Builder, TempDir, TempPath};

const MAX_FRAME_BYTES: usize = 3840 * 2160 * 4;
const MAX_AUDIO_BYTES: usize = 4 * 1024 * 1024;
const SAMPLE_RATE: u32 = 48_000;
const ENCODER_PROBE_TIMEOUT: Duration = Duration::from_secs(6);
const CANCELLED: &str = "Экспорт отменён";
static NEXT_FRAME_STREAM_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Format {
    Mp4,
    Mov,
}

impl Format {
    fn from_str(format: &str) -> Result<Self, String> {
        match format {
            "mp4" => Ok(Self::Mp4),
            "mov" => Ok(Self::Mov),
            _ => Err("Выбери MP4 или MOV для экспорта".into()),
        }
    }

    fn extension(self) -> &'static str {
        match self {
            Self::Mp4 => "mp4",
            Self::Mov => "mov",
        }
    }
}

struct Config {
    format: Format,
    width: u32,
    height: u32,
    fps: f64,
    bitrate_kbps: u32,
    frame_bytes: usize,
}

impl Config {
    fn new(
        format: &str,
        width: u32,
        height: u32,
        fps: f64,
        bitrate_kbps: u32,
    ) -> Result<Self, String> {
        let format = Format::from_str(format)?;
        let frame_bytes = u64::from(width) * u64::from(height) * 4;
        if !(16..=3840).contains(&width)
            || !(16..=3840).contains(&height)
            || frame_bytes > MAX_FRAME_BYTES as u64
            || (format == Format::Mp4 && (width % 2 != 0 || height % 2 != 0))
        {
            return Err("Это разрешение не поддерживается для выбранного формата".into());
        }
        if !(1.0..=120.0).contains(&fps) {
            return Err("Частота кадров должна быть от 1 до 120".into());
        }
        if format == Format::Mp4 && !(1..=200_000).contains(&bitrate_kbps) {
            return Err("Битрейт MP4 должен быть от 1 до 200 000 кбит/с".into());
        }
        Ok(Self {
            format,
            width,
            height,
            fps,
            bitrate_kbps,
            frame_bytes: frame_bytes as usize,
        })
    }

    fn dimensions(&self) -> String {
        format!("{}x{}", self.width, self.height)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum H264 {
    MediaFoundation,
    VideoToolbox,
    X264,
    OpenH264,
}

impl H264 {
    fn name(self) -> &'static str {
        match self {
            Self::MediaFoundation => "h264_mf",
            Self::VideoToolbox => "h264_videotoolbox",
            Self::X264 => "libx264",
            Self::OpenH264 => "libopenh264",
        }
    }

    fn options(self, cmd: &mut Command, config: &Config) {
        cmd.args(["-c:v", self.name(), "-pix_fmt", "yuv420p", "-b:v"])
            .arg(format!("{}k", config.bitrate_kbps))
            .arg("-g")
            .arg((config.fps * 2.0).round().to_string())
            .args([
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-color_range",
                "tv",
            ]);
        match self {
            Self::MediaFoundation => {
                cmd.args(["-hw_encoding", "1"]);
            }
            Self::VideoToolbox => {
                cmd.args(["-allow_sw", "1"]);
            }
            Self::X264 => {
                cmd.args(["-preset", "veryfast"]);
            }
            Self::OpenH264 => {
                cmd.args(["-allow_skip_frames", "0"]);
            }
        }
    }

    fn works_for(self, tools: &EncoderTools, config: &Config) -> bool {
        let mut cmd = ffmpeg_command(&tools.path);
        cmd.args(["-f", "lavfi", "-i"])
            .arg(format!(
                "color=black:s={}:r={}",
                config.dimensions(),
                config.fps
            ))
            .args(["-frames:v", "1", "-an"]);
        self.options(&mut cmd, config);
        cmd.args(["-f", "null", "-"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        run_probe(cmd).is_ok_and(|result| result.success())
    }
}

struct EncoderTools {
    path: PathBuf,
    h264: Vec<H264>,
    mov: bool,
}

#[derive(Serialize)]
pub struct ExportStatus {
    mp4: bool,
    mov: bool,
}

impl EncoderTools {
    fn discover(app: &AppHandle) -> Result<Self, String> {
        let path = encoder_path(app).ok_or("Кодировщик FFmpeg недоступен")?;
        let mut info = tempfile::tempfile().map_err(export_error)?;
        let mut cmd = ffmpeg_command(&path);
        cmd.arg("-encoders")
            .stdin(Stdio::null())
            .stdout(Stdio::from(info.try_clone().map_err(export_error)?))
            .stderr(Stdio::null());
        if !run_probe(cmd).map_err(export_error)?.success() {
            return Err("FFmpeg не сообщил список поддерживаемых кодировщиков".into());
        }
        info.seek(SeekFrom::Start(0)).map_err(export_error)?;
        let mut listing = String::new();
        info.take(1024 * 1024)
            .read_to_string(&mut listing)
            .map_err(export_error)?;
        Ok(Self::from_listing(path, &listing))
    }

    fn from_listing(path: PathBuf, listing: &str) -> Self {
        let supports = |name: &str| {
            listing.lines().any(|line| {
                let mut words = line.split_ascii_whitespace();
                words
                    .next()
                    .is_some_and(|flags| flags.len() == 6 && flags.starts_with(['V', 'A']))
                    && words.next() == Some(name)
            })
        };
        let mut h264 = Vec::new();
        if supports("aac") {
            for encoder in [
                H264::MediaFoundation,
                H264::VideoToolbox,
                H264::X264,
                H264::OpenH264,
            ] {
                if supports(encoder.name()) {
                    h264.push(encoder);
                }
            }
        }
        Self {
            path,
            h264,
            mov: supports("png") && supports("pcm_s16le"),
        }
    }

    fn supports(&self, format: Format) -> bool {
        match format {
            Format::Mp4 => !self.h264.is_empty(),
            Format::Mov => self.mov,
        }
    }
}

fn encoder_path(app: &AppHandle) -> Option<PathBuf> {
    let filename = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    let dev = std::env::var_os("MIROXCUT_FFMPEG").map(PathBuf::from);
    let beside_app = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join(filename)));
    let resource_dir = app.path().resource_dir().ok();
    [
        dev,
        beside_app,
        resource_dir.as_ref().map(|dir| dir.join(filename)),
        resource_dir.map(|dir| dir.join("encoder").join(filename)),
    ]
    .into_iter()
    .flatten()
    .find(|path| path.is_absolute() && path.is_file())
}

fn ffmpeg_command(path: &Path) -> Command {
    let mut command = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command.args(["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error"]);
    command
}

fn run_probe(mut cmd: Command) -> io::Result<ExitStatus> {
    let mut child = cmd.spawn()?;
    let deadline = Instant::now() + ENCODER_PROBE_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(15)),
            result => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(result.err().unwrap_or_else(|| {
                    io::Error::new(
                        io::ErrorKind::TimedOut,
                        "Проверка кодировщика не ответила вовремя",
                    )
                }));
            }
        }
    }
}

#[derive(Default)]
pub struct NativeExportState {
    tools: OnceLock<Result<EncoderTools, String>>,
    active: Mutex<Option<Arc<Job>>>,
    cancel_generation: AtomicU64,
}

struct AudioInput {
    path: PathBuf,
    writer: Mutex<Option<File>>,
}

#[derive(Default)]
struct VideoInput {
    pipe: Option<ChildStdin>,
    started: bool,
    frames: u64,
}

struct Job {
    destination: PathBuf,
    config: Config,
    output: Mutex<Option<TempPath>>,
    audio: Option<AudioInput>,
    video: Mutex<VideoInput>,
    child: Mutex<Option<Child>>,
    cancelled: AtomicBool,
    frame_stream_open: AtomicBool,
    frame_stream_id: u64,
    staging: TempDir,
}

struct CompletedOutput {
    path: TempPath,
    size: u64,
}

impl CompletedOutput {
    fn persist(self, destination: &Path) -> Result<u64, String> {
        self.path.persist(destination).map_err(export_error)?;
        Ok(self.size)
    }
}

fn guard<T>(mutex: &Mutex<T>) -> Result<MutexGuard<'_, T>, String> {
    mutex.lock().map_err(|_| "Доступ к экспорту прерван".into())
}

fn export_error(error: impl std::fmt::Display) -> String {
    format!("Не удалось сохранить видео. {error}")
}

impl NativeExportState {
    fn tools(&self, app: &AppHandle) -> Result<&EncoderTools, String> {
        self.tools
            .get_or_init(|| EncoderTools::discover(app))
            .as_ref()
            .map_err(Clone::clone)
    }

    fn job(&self) -> Result<Arc<Job>, String> {
        guard(&self.active)?
            .as_ref()
            .cloned()
            .ok_or_else(|| "Нет активного экспорта".into())
    }

    fn generation(&self) -> u64 {
        self.cancel_generation.load(Ordering::Acquire)
    }

    fn require_generation(&self, generation: u64) -> Result<(), String> {
        if self.generation() != generation {
            return Err(CANCELLED.into());
        }
        Ok(())
    }

    fn cancel(&self) -> Result<(), String> {
        let job = {
            let mut active = guard(&self.active)?;
            self.cancel_generation.fetch_add(1, Ordering::AcqRel);
            if let Some(job) = active.as_ref() {
                job.cancelled.store(true, Ordering::Release);
            }
            active.take()
        };
        if let Some(job) = job {
            job.stop_child();
        }
        Ok(())
    }

    fn finish(&self, job: &Arc<Job>) -> Result<u64, String> {
        let finished = job.prepare_output()?;
        let mut active = guard(&self.active)?;
        if !active
            .as_ref()
            .is_some_and(|current| Arc::ptr_eq(current, job))
        {
            return Err(CANCELLED.into());
        }
        let result = finished.persist(&job.destination);
        active.take();
        result
    }

    fn discard(&self, job: &Arc<Job>) {
        if let Ok(mut active) = self.active.lock() {
            if active
                .as_ref()
                .is_some_and(|current| Arc::ptr_eq(current, job))
            {
                job.cancelled.store(true, Ordering::Release);
                active.take();
            }
        }
        job.stop_child();
    }
}

impl Job {
    fn new(destination: PathBuf, config: Config, has_audio: bool) -> Result<Self, String> {
        if !destination
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case(config.format.extension()))
        {
            return Err(format!(
                "Выбери имя файла с расширением .{}",
                config.format.extension()
            ));
        }
        let directory = destination
            .parent()
            .ok_or("Не удалось найти папку экспорта")?;
        let staging = Builder::new()
            .prefix(".miroxcut-export-")
            .tempdir_in(directory)
            .map_err(export_error)?;
        let output = Builder::new()
            .suffix(&format!(".{}", config.format.extension()))
            .tempfile_in(staging.path())
            .map_err(export_error)?
            .into_temp_path();
        let audio = if has_audio {
            let path = staging.path().join("audio.pcm");
            let writer = File::create(&path).map_err(export_error)?;
            Some(AudioInput {
                path,
                writer: Mutex::new(Some(writer)),
            })
        } else {
            None
        };
        Ok(Self {
            destination,
            config,
            output: Mutex::new(Some(output)),
            audio,
            video: Mutex::new(VideoInput::default()),
            child: Mutex::new(None),
            cancelled: AtomicBool::new(false),
            frame_stream_open: AtomicBool::new(false),
            frame_stream_id: NEXT_FRAME_STREAM_ID.fetch_add(1, Ordering::Relaxed),
            staging,
        })
    }

    fn ensure_active(&self) -> Result<(), String> {
        if self.cancelled.load(Ordering::Acquire) {
            return Err(CANCELLED.into());
        }
        Ok(())
    }

    fn log_path(&self) -> PathBuf {
        self.staging.path().join("ffmpeg.log")
    }

    fn error(&self, fallback: impl std::fmt::Display) -> String {
        if self.cancelled.load(Ordering::Acquire) {
            return CANCELLED.into();
        }
        if let Ok(file) = File::open(self.log_path()) {
            let mut detail = String::new();
            if file.take(4096).read_to_string(&mut detail).is_ok() {
                if let Some(last) = detail.lines().rev().find(|line| !line.trim().is_empty()) {
                    return export_error(last);
                }
            }
        }
        export_error(fallback)
    }

    fn write_audio(&self, bytes: &[u8]) -> Result<(), String> {
        self.ensure_active()?;
        let input = self
            .audio
            .as_ref()
            .ok_or("Для этого видео не выбрана звуковая дорожка")?;
        let mut file = guard(&input.writer)?;
        let writer = file
            .as_mut()
            .ok_or("Звуковая дорожка уже передана кодировщику")?;
        writer.write_all(bytes).map_err(export_error)
    }

    fn audio_path(&self) -> Result<Option<&Path>, String> {
        let Some(ref input) = self.audio else {
            return Ok(None);
        };
        let audio = guard(&input.writer)?
            .take()
            .ok_or("Экспорт видео уже запущен")?;
        if audio.metadata().map_err(export_error)?.len() == 0 {
            return Err("Не получена звуковая дорожка для экспорта".into());
        }
        drop(audio);
        Ok(Some(&input.path))
    }

    fn select_encoder(&self, tools: &EncoderTools) -> Result<Option<H264>, String> {
        match self.config.format {
            Format::Mp4 => {
                for &candidate in &tools.h264 {
                    self.ensure_active()?;
                    if candidate.works_for(tools, &self.config) {
                        return Ok(Some(candidate));
                    }
                }
                Err("FFmpeg не смог открыть H.264 для выбранных параметров".into())
            }
            Format::Mov => Ok(None),
        }
    }

    fn start(&self, tools: &EncoderTools) -> Result<(), String> {
        self.ensure_active()?;
        let mut video = guard(&self.video)?;
        if video.started {
            return Err("Экспорт видео уже запущен".into());
        }
        let encoder = self.select_encoder(tools)?;
        self.ensure_active()?;
        let audio = self.audio_path()?;
        let output = guard(&self.output)?;
        let output: &Path = output.as_ref().ok_or("Нет файла для экспорта")?.as_ref();
        let mut cmd = export_command(tools, &self.config, encoder, audio, output);
        let log = File::create(self.log_path()).map_err(export_error)?;
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::from(log))
            .spawn()
            .map_err(export_error)?;
        let Some(pipe) = child.stdin.take() else {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Не удалось открыть поток кадров для FFmpeg".into());
        };
        self.set_child(child)?;
        video.pipe = Some(pipe);
        video.started = true;
        self.frame_stream_open.store(true, Ordering::Release);
        Ok(())
    }

    fn set_child(&self, child: Child) -> Result<(), String> {
        let mut pending = Some(child);
        let result = (|| {
            let mut process = guard(&self.child)?;
            self.ensure_active()?;
            if process.is_some() {
                return Err("Кодировщик уже запущен".into());
            }
            *process = pending.take();
            Ok(())
        })();
        if let Some(mut child) = pending {
            let _ = child.kill();
            let _ = child.wait();
        }
        result
    }

    fn start_direct(
        &self,
        app: &AppHandle,
        tools: &EncoderTools,
        source: &DirectInput,
    ) -> Result<(), String> {
        let encoder = self.select_encoder(tools)?;
        self.ensure_active()?;
        let output = guard(&self.output)?;
        let output: &Path = output.as_ref().ok_or("Нет файла для экспорта")?.as_ref();
        let mut cmd = direct_command(tools, &self.config, encoder, source, output);
        let log = File::create(self.log_path()).map_err(export_error)?;
        let mut child = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::from(log))
            .spawn()
            .map_err(export_error)?;
        let progress = child.stdout.take();
        self.set_child(child)?;
        if let Some(progress) = progress {
            let app = app.clone();
            let duration = source.duration;
            thread::spawn(move || read_progress(app, progress, duration));
        }
        Ok(())
    }

    fn write_frame(&self, bytes: &[u8]) -> Result<(), String> {
        self.ensure_active()?;
        if bytes.len() != self.config.frame_bytes {
            return Err("Размер кадра не совпадает с разрешением экспорта".into());
        }
        let mut video = guard(&self.video)?;
        self.ensure_active()?;
        let pipe = video
            .pipe
            .as_mut()
            .ok_or("Поток кадров для экспорта не открыт")?;
        pipe.write_all(bytes).map_err(|error| self.error(error))?;
        video.frames += 1;
        Ok(())
    }

    fn close_input(&self) -> Result<(), String> {
        self.frame_stream_open.store(false, Ordering::Release);
        let mut video = guard(&self.video)?;
        let frames = video.frames;
        video.pipe.take();
        if frames == 0 {
            return Err("Для экспорта не получено ни одного кадра".into());
        }
        Ok(())
    }

    fn accepts_frames(&self) -> bool {
        self.frame_stream_open.load(Ordering::Acquire) && !self.cancelled.load(Ordering::Acquire)
    }

    fn wait_encoder(&self) -> Result<(), String> {
        loop {
            self.ensure_active()?;
            {
                let mut child = guard(&self.child)?;
                let process = child.as_mut().ok_or("Кодировщик не был запущен")?;
                if let Some(exit) = process.try_wait().map_err(export_error)? {
                    child.take();
                    return if exit.success() {
                        Ok(())
                    } else {
                        Err(self.error(exit))
                    };
                }
            }
            thread::sleep(Duration::from_millis(20));
        }
    }

    fn prepare_output(&self) -> Result<CompletedOutput, String> {
        self.ensure_active()?;
        let temporary = guard(&self.output)?
            .take()
            .ok_or("Нет файла для экспорта")?;
        let metadata = fs::metadata(&temporary).map_err(export_error)?;
        if metadata.len() == 0 {
            return Err("Кодировщик вернул пустой файл".into());
        }
        let output = OpenOptions::new()
            .write(true)
            .open(&temporary)
            .map_err(export_error)?;
        output.sync_all().map_err(export_error)?;
        drop(output);
        Ok(CompletedOutput {
            path: temporary,
            size: metadata.len(),
        })
    }

    fn stop_child(&self) {
        let child = self.child.lock().ok().and_then(|mut child| child.take());
        if let Some(mut child) = child {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        self.stop_child();
    }
}

fn export_command(
    tools: &EncoderTools,
    config: &Config,
    encoder: Option<H264>,
    audio: Option<&Path>,
    output: &Path,
) -> Command {
    let mut cmd = ffmpeg_command(&tools.path);
    cmd.args([
        "-y",
        "-filter_threads",
        "2",
        "-thread_queue_size",
        "2",
        "-f",
        "rawvideo",
        "-pixel_format",
        "rgba",
        "-video_size",
    ])
    .arg(config.dimensions())
    .arg("-framerate")
    .arg(config.fps.to_string())
    .args(["-i", "pipe:0"]);
    if let Some(audio) = audio {
        cmd.args(["-f", "s16le", "-ar"])
            .arg(SAMPLE_RATE.to_string())
            .args(["-ac", "2", "-i"])
            .arg(audio);
    }
    cmd.args(["-map", "0:v:0"]);
    if audio.is_some() {
        // The editor mixes PCM to the submitted frame duration before streaming it.
        // Padding until a video encoder reports EOF can extend AAC past the timeline.
        cmd.args(["-map", "1:a:0"]);
    } else {
        cmd.arg("-an");
    }
    if config.format == Format::Mp4 {
        cmd.args([
            "-vf",
            "scale=in_range=pc:out_range=tv:out_color_matrix=bt709",
        ]);
    }
    output_codecs(&mut cmd, config, encoder, audio.is_some());
    cmd.arg(output);
    cmd
}

struct DirectInput {
    path: PathBuf,
    start: f64,
    duration: f64,
    has_audio: bool,
}

fn direct_command(
    tools: &EncoderTools,
    config: &Config,
    encoder: Option<H264>,
    source: &DirectInput,
    output: &Path,
) -> Command {
    let mut cmd = ffmpeg_command(&tools.path);
    cmd.args([
        "-y",
        "-filter_threads",
        "2",
        "-stats_period",
        "0.2",
        "-progress",
        "pipe:1",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,flv",
        "-ss",
    ])
    .arg(format!("{:.9}", source.start))
    .arg("-i")
    .arg(&source.path)
    .args([
        "-map",
        "0:V:0",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-t",
    ])
    .arg(format!("{:.9}", source.duration));
    if source.has_audio {
        cmd.args(["-map", "0:a:0?", "-ac", "2", "-ar"])
            .arg(SAMPLE_RATE.to_string());
    } else {
        cmd.arg("-an");
    }
    let scale_color = match config.format {
        Format::Mp4 => ":out_range=tv:out_color_matrix=bt709",
        Format::Mov => "",
    };
    cmd.arg("-vf").arg(format!(
        "fps={}:start_time=0,scale={}:{}:flags=bicubic{},setsar=1",
        config.fps, config.width, config.height, scale_color
    ));
    output_codecs(&mut cmd, config, encoder, source.has_audio);
    cmd.arg(output);
    cmd
}

#[derive(Clone, Serialize)]
struct DirectProgress {
    fraction: f64,
}

fn read_progress(app: AppHandle, progress: impl Read, duration: f64) {
    for line in BufReader::new(progress).lines().map_while(Result::ok) {
        let Some(microseconds) = line
            .strip_prefix("out_time_us=")
            .and_then(|value| value.parse::<i64>().ok())
        else {
            continue;
        };
        let fraction = (microseconds as f64 / 1_000_000.0 / duration).clamp(0.0, 1.0);
        let _ = app.emit(
            "miroxcut:native-export-progress",
            DirectProgress { fraction },
        );
    }
}

fn output_codecs(cmd: &mut Command, config: &Config, encoder: Option<H264>, has_audio: bool) {
    let threads = thread::available_parallelism()
        .map_or(2, |count| count.get().saturating_sub(2).clamp(1, 4));
    cmd.arg("-threads:v").arg(threads.to_string());
    match config.format {
        Format::Mp4 => {
            encoder
                .expect("H.264 selected for MP4")
                .options(cmd, config);
            if has_audio {
                cmd.args(["-c:a", "aac", "-b:a", "192k"]);
            }
            cmd.args(["-movflags", "+faststart", "-f", "mp4"]);
        }
        Format::Mov => {
            cmd.args([
                "-c:v",
                "png",
                "-pix_fmt",
                "rgba",
                "-compression_level",
                "2",
                "-pred",
                "sub",
            ]);
            if has_audio {
                cmd.args(["-c:a", "pcm_s16le"]);
            }
            cmd.args(["-f", "mov"]);
        }
    }
}

fn bytes(request: &Request<'_>, max: usize) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) if !bytes.is_empty() && bytes.len() <= max => Ok(bytes.clone()),
        _ => Err("Не удалось получить блок данных для экспорта".into()),
    }
}

#[tauri::command]
pub async fn native_export_status(app: AppHandle) -> Result<ExportStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<NativeExportState>();
        let tools = state.tools(&app).ok();
        ExportStatus {
            mp4: tools.is_some_and(|tools| tools.supports(Format::Mp4)),
            mov: tools.is_some_and(|tools| tools.supports(Format::Mov)),
        }
    })
    .await
    .map_err(export_error)
}

#[tauri::command]
pub async fn native_export_begin(
    app: AppHandle,
    path: String,
    width: u32,
    height: u32,
    fps: f64,
    format: String,
    bitrate_kbps: u32,
    has_audio: bool,
) -> Result<bool, String> {
    let config = Config::new(&format, width, height, fps, bitrate_kbps)?;
    let generation = app.state::<NativeExportState>().generation();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<NativeExportState>();
        if !state.tools(&app)?.supports(config.format) {
            return Err("Этот кодировщик недоступен".into());
        }
        let mut active = guard(&state.active)?;
        state.require_generation(generation)?;
        if active.is_some() {
            return Err("Другой экспорт ещё не завершён".into());
        }
        let destination = crate::output::take_pending_export(&app, &path)?;
        *active = Some(Arc::new(Job::new(destination, config, has_audio)?));
        Ok(true)
    })
    .await
    .map_err(export_error)?
}

#[tauri::command]
pub async fn native_export_audio(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let audio = bytes(&request, MAX_AUDIO_BYTES)?;
    if audio.len() % 4 != 0 {
        return Err("Повреждённый блок стереозвука".into());
    }
    let job = app.state::<NativeExportState>().job()?;
    tauri::async_runtime::spawn_blocking(move || job.write_audio(&audio).map(|()| true))
        .await
        .map_err(export_error)?
}

#[tauri::command]
pub async fn native_export_start_video(app: AppHandle) -> Result<bool, String> {
    let job = app.state::<NativeExportState>().job()?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<NativeExportState>();
        job.start(state.tools(&app)?)?;
        Ok(true)
    })
    .await
    .map_err(export_error)?
}

#[tauri::command]
pub async fn native_export_frame(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let frame = bytes(&request, MAX_FRAME_BYTES)?;
    let job = app.state::<NativeExportState>().job()?;
    tauri::async_runtime::spawn_blocking(move || job.write_frame(&frame).map(|()| true))
        .await
        .map_err(export_error)?
}

fn is_frame_origin_allowed(origin: &str, dev_url: Option<&Url>) -> bool {
    if matches!(
        origin,
        "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost"
    ) {
        return true;
    }
    if !cfg!(debug_assertions) {
        return false;
    }
    // The built-in Tauri dev server uses 1430 when no devUrl is specified.
    if dev_url.is_none()
        && matches!(
            origin,
            "http://127.0.0.1:1430" | "http://localhost:1430" | "http://[::1]:1430"
        )
    {
        return true;
    }
    dev_url.is_some_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
            && origin == url.origin().ascii_serialization()
    })
}

fn frame_id(query: Option<&str>) -> Option<u64> {
    let id = query?.strip_prefix("job=")?;
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    id.parse().ok()
}

fn respond_frame(
    responder: UriSchemeResponder,
    status: StatusCode,
    origin: Option<&str>,
    body: &str,
) {
    let mut response = http::Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store");
    if let Some(origin) = origin {
        response = response
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin)
            .header(header::VARY, "Origin");
    }
    if status == StatusCode::NO_CONTENT || status == StatusCode::METHOD_NOT_ALLOWED {
        response = response
            .header(header::ALLOW, "GET, HEAD, POST, OPTIONS")
            .header(
                header::ACCESS_CONTROL_ALLOW_METHODS,
                "GET, HEAD, POST, OPTIONS",
            )
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Content-Type");
    }
    responder.respond(
        response
            .body(body.as_bytes().to_vec())
            .expect("valid frame protocol response"),
    );
}

pub(crate) fn handle_frame_request<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: http::Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let denied = || "Доступ к потоку кадров разрешён только редактору";
    if context.webview_label() != "main" {
        respond_frame(responder, StatusCode::FORBIDDEN, None, denied());
        return;
    }
    let app = context.app_handle();
    let origin = request
        .headers()
        .get(header::ORIGIN)
        .and_then(|origin| origin.to_str().ok());
    let Some(origin) = origin
        .filter(|origin| is_frame_origin_allowed(origin, app.config().build.dev_url.as_ref()))
    else {
        respond_frame(responder, StatusCode::FORBIDDEN, None, denied());
        return;
    };
    if request.uri().path() != "/frame" {
        respond_frame(
            responder,
            StatusCode::NOT_FOUND,
            Some(origin),
            "Неизвестный маршрут кадров",
        );
        return;
    }
    let method = request.method();
    let query = request.uri().query();
    if method == Method::OPTIONS {
        if query.is_none() || frame_id(query).is_some() {
            respond_frame(responder, StatusCode::NO_CONTENT, Some(origin), "");
        } else {
            respond_frame(
                responder,
                StatusCode::BAD_REQUEST,
                Some(origin),
                "Неверный номер экспорта",
            );
        }
        return;
    }
    if method != Method::GET && method != Method::HEAD && method != Method::POST {
        respond_frame(
            responder,
            StatusCode::METHOD_NOT_ALLOWED,
            Some(origin),
            "Метод запроса не поддерживается",
        );
        return;
    }
    let Some(job) = app
        .try_state::<NativeExportState>()
        .and_then(|state| state.job().ok())
        .filter(|job| job.accepts_frames())
    else {
        respond_frame(
            responder,
            StatusCode::CONFLICT,
            Some(origin),
            "Поток кадров для экспорта не открыт",
        );
        return;
    };
    if method == Method::GET || method == Method::HEAD {
        if query.is_some() {
            respond_frame(
                responder,
                StatusCode::BAD_REQUEST,
                Some(origin),
                "Неверный маршрут кадров",
            );
        } else if method == Method::GET {
            respond_frame(
                responder,
                StatusCode::OK,
                Some(origin),
                &format!("miroframes-v1:{}", job.frame_stream_id),
            );
        } else {
            respond_frame(responder, StatusCode::OK, Some(origin), "");
        }
        return;
    }
    let Some(id) = frame_id(query) else {
        respond_frame(
            responder,
            StatusCode::BAD_REQUEST,
            Some(origin),
            "Не указан номер экспорта",
        );
        return;
    };
    if id != job.frame_stream_id {
        respond_frame(
            responder,
            StatusCode::CONFLICT,
            Some(origin),
            "Поток кадров относится к предыдущему экспорту",
        );
        return;
    }
    if request.body().len() != job.config.frame_bytes {
        respond_frame(
            responder,
            StatusCode::BAD_REQUEST,
            Some(origin),
            "Размер кадра не совпадает с разрешением экспорта",
        );
        return;
    }
    let origin = origin.to_owned();
    let bytes = request.into_body();
    tauri::async_runtime::spawn_blocking(move || {
        let result = job.write_frame(&bytes);
        match result {
            Ok(()) => respond_frame(responder, StatusCode::NO_CONTENT, Some(&origin), ""),
            Err(error) => {
                let status = if job.accepts_frames() {
                    StatusCode::INTERNAL_SERVER_ERROR
                } else {
                    StatusCode::CONFLICT
                };
                respond_frame(responder, status, Some(&origin), &error);
            }
        }
    });
}

#[derive(Serialize)]
pub struct ExportResult {
    ok: bool,
    path: String,
    size: u64,
}

#[tauri::command]
pub async fn native_export_finish(app: AppHandle) -> Result<ExportResult, String> {
    let job = app.state::<NativeExportState>().job()?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<NativeExportState>();
        let result = (|| {
            job.close_input()?;
            job.wait_encoder()?;
            let size = state.finish(&job)?;
            crate::output::register_completed_export(&app, &job.destination);
            Ok(ExportResult {
                ok: true,
                path: job.destination.to_string_lossy().into_owned(),
                size,
            })
        })();
        if result.is_err() {
            state.discard(&job);
        }
        result
    })
    .await
    .map_err(export_error)?
}

#[tauri::command]
pub async fn native_export_direct(
    app: AppHandle,
    path: String,
    input_path: String,
    width: u32,
    height: u32,
    fps: f64,
    format: String,
    bitrate_kbps: u32,
    start_seconds: f64,
    duration_seconds: f64,
    has_audio: bool,
) -> Result<ExportResult, String> {
    let config = Config::new(&format, width, height, fps, bitrate_kbps)?;
    if !start_seconds.is_finite()
        || !duration_seconds.is_finite()
        || !(start_seconds + duration_seconds).is_finite()
        || start_seconds < 0.0
        || duration_seconds <= 0.0
    {
        return Err("Укажи корректный отрезок видео".into());
    }
    let generation = app.state::<NativeExportState>().generation();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<NativeExportState>();
        let tools = state.tools(&app)?;
        if !tools.supports(config.format) {
            return Err("Этот кодировщик недоступен".into());
        }
        let input = app
            .state::<crate::media::MediaRegistry>()
            .authorized_path(&input_path)
            .ok_or("Сначала импортируй исходное видео")?;
        let source = DirectInput {
            path: input,
            start: start_seconds,
            duration: duration_seconds,
            has_audio,
        };
        let job = {
            let mut active = guard(&state.active)?;
            state.require_generation(generation)?;
            if active.is_some() {
                return Err("Другой экспорт ещё не завершён".into());
            }
            let destination = crate::output::take_pending_export(&app, &path)?;
            if dunce::canonicalize(&destination).is_ok_and(|output| output == source.path) {
                return Err("Выбери имя, которое отличается от исходного файла".into());
            }
            let job = Arc::new(Job::new(destination, config, false)?);
            *active = Some(job.clone());
            job
        };
        let result = (|| {
            job.start_direct(&app, tools, &source)?;
            job.wait_encoder()?;
            let size = state.finish(&job)?;
            crate::output::register_completed_export(&app, &job.destination);
            Ok(ExportResult {
                ok: true,
                path: job.destination.to_string_lossy().into_owned(),
                size,
            })
        })();
        if result.is_err() {
            state.discard(&job);
        }
        result
    })
    .await
    .map_err(export_error)?
}

#[tauri::command]
pub async fn native_export_cancel(app: AppHandle) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<NativeExportState>().cancel().map(|()| true)
    })
    .await
    .map_err(export_error)?
}

pub(crate) fn cancel_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<NativeExportState>() {
        let _ = state.cancel();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn binary_frame_endpoint_restricts_origins_and_job_queries() {
        assert!(is_frame_origin_allowed("http://tauri.localhost", None));
        assert!(is_frame_origin_allowed("tauri://localhost", None));
        assert!(!is_frame_origin_allowed(
            "http://tauri.localhost.evil.example",
            None
        ));
        assert!(!is_frame_origin_allowed("null", None));
        let dev = Url::parse("http://127.0.0.1:1470/editor/").unwrap();
        assert_eq!(
            is_frame_origin_allowed("http://127.0.0.1:1470", Some(&dev)),
            cfg!(debug_assertions)
        );
        assert!(!is_frame_origin_allowed(
            "http://127.0.0.1:1471",
            Some(&dev)
        ));
        let external = Url::parse("https://example.org/dev/").unwrap();
        assert!(!is_frame_origin_allowed(
            "https://example.org",
            Some(&external)
        ));
        assert_eq!(frame_id(Some("job=42")), Some(42));
        assert_eq!(frame_id(Some("job=42&job=43")), None);
        assert_eq!(frame_id(Some("job=%34%32")), None);
        assert_eq!(frame_id(None), None);
    }

    #[test]
    fn new_jobs_cannot_accept_a_previous_jobs_frame_stream_id() {
        let folder = tempfile::tempdir().unwrap();
        let job = |name| {
            Job::new(
                folder.path().join(name),
                Config::new("mov", 128, 128, 24.0, 0).unwrap(),
                false,
            )
            .unwrap()
        };
        let first = job("first.mov");
        let second = job("second.mov");
        assert_ne!(first.frame_stream_id, second.frame_stream_id);
        assert!(!first.accepts_frames());
        assert!(!second.accepts_frames());
    }

    #[test]
    fn checks_the_exact_rgba_size_and_the_selected_pixel_format() {
        assert_eq!(
            Config::new("mp4", 2160, 3840, 24.0, 14_000)
                .unwrap()
                .frame_bytes,
            MAX_FRAME_BYTES
        );
        assert!(Config::new("mov", 3840, 3840, 24.0, 0).is_err());
        assert!(Config::new("mp4", 481, 720, 24.0, 14_000).is_err());
        assert!(Config::new("mov", 481, 720, 24.0, 0).is_ok());
        assert!(Config::new("mov", 100, 100, f64::NAN, 0).is_err());
    }

    #[test]
    fn advertises_formats_only_if_both_encoders_are_available() {
        let listing = " V....D libopenh264      H.264\n A..... aac             AAC\n V....D png             PNG\n V....D png2            unrelated\n";
        let tools = EncoderTools::from_listing(PathBuf::from("ffmpeg"), listing);
        assert!(tools.supports(Format::Mp4));
        assert!(!tools.supports(Format::Mov));
        assert!(EncoderTools::from_listing(
            PathBuf::from("ffmpeg"),
            &format!("{listing}\n A....D pcm_s16le       PCM")
        )
        .supports(Format::Mov));
    }

    #[test]
    fn cancelled_job_cleans_up_without_touching_a_previous_destination() {
        let directory = tempfile::tempdir().unwrap();
        let destination = directory.path().join("export.mov");
        fs::write(&destination, b"previous").unwrap();
        let config = Config::new("mov", 640, 480, 30.0, 0).unwrap();
        let job = Job::new(destination.clone(), config, true).unwrap();
        let staging = job.staging.path().to_owned();
        job.write_audio(&[0; 8]).unwrap();
        let state = NativeExportState::default();
        let generation = state.generation();
        *state.active.lock().unwrap() = Some(Arc::new(job));
        state.cancel().unwrap();
        assert_eq!(state.require_generation(generation).unwrap_err(), CANCELLED);
        assert_eq!(fs::read(destination).unwrap(), b"previous");
        assert!(!staging.exists());
    }

    #[test]
    fn close_atomically_replaces_the_chosen_file_after_encoding() {
        let directory = tempfile::tempdir().unwrap();
        let destination = directory.path().join("export.mov");
        fs::write(&destination, b"previous").unwrap();
        let config = Config::new("mov", 640, 480, 30.0, 0).unwrap();
        let job = Job::new(destination.clone(), config, false).unwrap();
        {
            let state = job.output.lock().unwrap();
            let path: &Path = state.as_ref().unwrap().as_ref();
            fs::write(path, b"replacement").unwrap();
        }
        assert_eq!(
            job.prepare_output().unwrap().persist(&destination).unwrap(),
            11
        );
        assert_eq!(fs::read(destination).unwrap(), b"replacement");
    }

    #[test]
    #[ignore = "requires MIROXCUT_FFMPEG and ffprobe for an actual encoder smoke test"]
    fn bundled_ffmpeg_writes_decodable_video_and_sound_in_both_formats() {
        let ffmpeg =
            PathBuf::from(std::env::var_os("MIROXCUT_FFMPEG").expect("set MIROXCUT_FFMPEG"));
        let ffprobe_name = if cfg!(windows) {
            "ffprobe.exe"
        } else {
            "ffprobe"
        };
        let sibling = ffmpeg.with_file_name(ffprobe_name);
        let ffprobe = std::env::var_os("MIROXCUT_FFPROBE")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                if sibling.is_file() {
                    sibling
                } else {
                    PathBuf::from(ffprobe_name)
                }
            });
        let listing = ffmpeg_command(&ffmpeg).arg("-encoders").output().unwrap();
        assert!(listing.status.success());
        let tools = EncoderTools::from_listing(ffmpeg, &String::from_utf8(listing.stdout).unwrap());
        let directory = tempfile::tempdir().unwrap();
        let frame: Vec<u8> = (0..128 * 128)
            .flat_map(|index| {
                [
                    (index % 256) as u8,
                    (index / 128) as u8,
                    150,
                    (index % 223 + 32) as u8,
                ]
            })
            .collect();
        let waveform: Vec<u8> = (0..SAMPLE_RATE)
            .flat_map(|index| {
                let sample = ((index as f32 * 440.0 * std::f32::consts::TAU / SAMPLE_RATE as f32)
                    .sin()
                    * 12_000.0) as i16;
                let [low, high] = sample.to_le_bytes();
                [low, high, low, high]
            })
            .collect();
        for (extension, video, audio) in [("mov", "png", "pcm_s16le"), ("mp4", "h264", "aac")] {
            let destination = directory.path().join(format!("fixture.{extension}"));
            let config = Config::new(extension, 128, 128, 24.0, 3_000).unwrap();
            let job = Job::new(destination.clone(), config, true).unwrap();
            job.write_audio(&waveform).unwrap();
            job.start(&tools).unwrap();
            for _ in 0..24 {
                job.write_frame(&frame).unwrap();
            }
            job.close_input().unwrap();
            job.wait_encoder().unwrap();
            assert!(job.prepare_output().unwrap().persist(&destination).unwrap() > 1000);
            let metadata = Command::new(&ffprobe)
                .args([
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_name,color_space,width,height:format=duration",
                    "-of",
                    "json",
                ])
                .arg(&destination)
                .output()
                .unwrap();
            assert!(metadata.status.success());
            let probe: serde_json::Value = serde_json::from_slice(&metadata.stdout).unwrap();
            assert_eq!(probe["streams"][0]["codec_name"], video);
            assert_eq!(probe["streams"][0]["width"], 128);
            assert_eq!(probe["streams"][0]["height"], 128);
            assert_eq!(probe["streams"][1]["codec_name"], audio);
            let duration = probe["format"]["duration"]
                .as_str()
                .unwrap()
                .parse::<f32>()
                .unwrap();
            assert!((duration - 1.0).abs() < 0.050, "{extension}: {duration}");
            if extension == "mp4" {
                assert_eq!(probe["streams"][0]["color_space"], "bt709");
            } else {
                let decoded_frame = ffmpeg_command(&tools.path)
                    .arg("-i")
                    .arg(&destination)
                    .args([
                        "-map",
                        "0:v:0",
                        "-frames:v",
                        "1",
                        "-f",
                        "rawvideo",
                        "-pix_fmt",
                        "rgba",
                        "-",
                    ])
                    .output()
                    .unwrap();
                assert!(decoded_frame.status.success());
                assert_eq!(decoded_frame.stdout, frame);
            }
            let decoded_audio = ffmpeg_command(&tools.path)
                .arg("-i")
                .arg(&destination)
                .args(["-map", "0:a:0", "-f", "s16le", "-"])
                .output()
                .unwrap();
            assert!(decoded_audio.status.success());
            assert!(decoded_audio
                .stdout
                .chunks_exact(2)
                .any(|bytes| i16::from_le_bytes([bytes[0], bytes[1]]).unsigned_abs() > 500));
        }

        let source = DirectInput {
            path: directory.path().join("fixture.mov"),
            start: 0.25,
            duration: 0.5,
            has_audio: true,
        };
        let destination = directory.path().join("direct.mp4");
        let config = Config::new("mp4", 96, 64, 30.0, 2000).unwrap();
        let job = Job::new(destination.clone(), config, false).unwrap();
        let encoder = job.select_encoder(&tools).unwrap();
        {
            let output = guard(&job.output).unwrap();
            let output: &Path = output.as_ref().unwrap().as_ref();
            let child = direct_command(&tools, &job.config, encoder, &source, output)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::from(File::create(job.log_path()).unwrap()))
                .spawn()
                .unwrap();
            job.set_child(child).unwrap();
        }
        job.wait_encoder().unwrap();
        assert!(job.prepare_output().unwrap().persist(&destination).unwrap() > 1000);
        let metadata = Command::new(&ffprobe)
            .args([
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name,width,height:format=duration",
                "-of",
                "json",
            ])
            .arg(destination)
            .output()
            .unwrap();
        assert!(metadata.status.success());
        let probe: serde_json::Value = serde_json::from_slice(&metadata.stdout).unwrap();
        assert_eq!(probe["streams"][0]["codec_name"], "h264");
        assert_eq!(probe["streams"][0]["width"], 96);
        assert_eq!(probe["streams"][0]["height"], 64);
        assert_eq!(probe["streams"][1]["codec_name"], "aac");
        let duration = probe["format"]["duration"]
            .as_str()
            .unwrap()
            .parse::<f32>()
            .unwrap();
        assert!((duration - 0.5).abs() < 0.035, "{duration}");

        let cancelled = directory.path().join("cancelled.mov");
        fs::write(&cancelled, b"previous file").unwrap();
        let config = Config::new("mov", 640, 480, 30.0, 0).unwrap();
        let job = Arc::new(Job::new(cancelled.clone(), config, false).unwrap());
        let staging = job.staging.path().to_owned();
        job.start(&tools).unwrap();
        let state = NativeExportState::default();
        *state.active.lock().unwrap() = Some(job.clone());
        let writing = thread::spawn(move || {
            let pixels = vec![192; job.config.frame_bytes];
            loop {
                if let Err(error) = job.write_frame(&pixels) {
                    return error;
                }
            }
        });
        thread::sleep(Duration::from_millis(40));
        state.cancel().unwrap();
        assert_eq!(writing.join().unwrap(), CANCELLED);
        assert_eq!(fs::read(cancelled).unwrap(), b"previous file");
        assert!(!staging.exists());
    }
}
