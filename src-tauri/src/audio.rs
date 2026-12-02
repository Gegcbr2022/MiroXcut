use crate::iso_audio::{read_edit, IsoAudioEdit};
use crate::media::MediaRegistry;
use std::fs::File;
use std::ops::Range;
use std::path::Path;
use symphonia::core::audio::{Audio, GenericAudioBufferRef};
use symphonia::core::formats::{probe::Hint, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::units::TimeBase;
use tauri::{ipc::Response, AppHandle, Manager};

const WINDOWS_PER_SECOND: u32 = 100;
const BASS_CUTOFF_HZ: f64 = 160.0;
const SILENCE_THRESHOLD: f32 = 0.001;

struct Analysis {
    peaks: Vec<f32>,
    flux: Vec<f32>,
    max_peak: f32,
}

impl Analysis {
    fn to_ipc(&self) -> Result<Vec<u8>, String> {
        let count = u32::try_from(self.peaks.len())
            .map_err(|_| "Звуковая дорожка слишком длинная для анализа")?;
        let size = self
            .peaks
            .len()
            .checked_mul(8)
            .and_then(|size| size.checked_add(16))
            .ok_or("Звуковая дорожка слишком длинная для анализа")?;
        let mut bytes = Vec::new();
        bytes
            .try_reserve_exact(size)
            .map_err(|_| "Не хватает памяти для формы волны")?;
        bytes.extend_from_slice(b"MXA1");
        bytes.extend_from_slice(&1u32.to_le_bytes());
        bytes.extend_from_slice(&count.to_le_bytes());
        bytes.extend_from_slice(&self.max_peak.to_le_bytes());
        for sample in self.peaks.iter().chain(&self.flux) {
            bytes.extend_from_slice(&sample.to_le_bytes());
        }
        Ok(bytes)
    }
}

struct Analyzer {
    sample_rate: u32,
    window_phase: u64,
    window_samples: u32,
    peak: f32,
    low_pass: f64,
    low_pass_alpha: f64,
    bass_energy: f64,
    full_energy: f64,
    previous_bass: [f32; 2],
    previous_full: [f32; 2],
    result: Analysis,
}

impl Analyzer {
    fn new(sample_rate: u32) -> Result<Self, String> {
        if sample_rate < WINDOWS_PER_SECOND {
            return Err("Частота дискретизации дорожки не поддерживается".into());
        }
        Ok(Self {
            sample_rate,
            window_phase: 0,
            window_samples: 0,
            peak: 0.0,
            low_pass: 0.0,
            low_pass_alpha: 1.0
                - (-std::f64::consts::TAU * BASS_CUTOFF_HZ / f64::from(sample_rate)).exp(),
            bass_energy: 0.0,
            full_energy: 0.0,
            previous_bass: [0.0; 2],
            previous_full: [0.0; 2],
            result: Analysis {
                peaks: Vec::new(),
                flux: Vec::new(),
                max_peak: 0.0,
            },
        })
    }

    #[inline]
    fn push_sample(&mut self, sample: f64) {
        self.peak = self.peak.max(sample.abs() as f32);
        self.low_pass += self.low_pass_alpha * (sample - self.low_pass);
        self.bass_energy += self.low_pass * self.low_pass;
        self.full_energy += sample * sample;
        self.window_samples += 1;
        self.window_phase += u64::from(WINDOWS_PER_SECOND);
        if self.window_phase >= u64::from(self.sample_rate) {
            self.window_phase -= u64::from(self.sample_rate);
            self.complete_window();
        }
    }

    fn complete_window(&mut self) {
        let samples = f64::from(self.window_samples);
        let bass = (self.bass_energy / samples).sqrt() as f32;
        let full = (self.full_energy / samples).sqrt() as f32;
        let flux = if self.result.peaks.len() < 2 {
            0.0
        } else {
            let bass_rise = (bass - self.previous_bass[0].max(self.previous_bass[1])).max(0.0);
            let full_rise = (full - self.previous_full[0].max(self.previous_full[1])).max(0.0);
            bass_rise + 0.4 * full_rise
        };
        self.previous_bass = [self.previous_bass[1], bass];
        self.previous_full = [self.previous_full[1], full];
        self.result.peaks.push(self.peak);
        self.result.flux.push(flux);
        self.result.max_peak = self.result.max_peak.max(self.peak);
        self.window_samples = 0;
        self.peak = 0.0;
        self.bass_energy = 0.0;
        self.full_energy = 0.0;
    }

    fn push_packet(
        &mut self,
        audio: GenericAudioBufferRef<'_>,
        frames: Range<usize>,
        scratch: &mut Vec<f32>,
    ) -> Result<(), String> {
        if audio.spec().rate() != self.sample_rate {
            return Err("Частота дискретизации изменилась во время чтения звука".into());
        }
        let channels = audio.num_planes();
        if channels == 0 || audio.is_empty() {
            return Ok(());
        }
        // AAC, MP3 and Vorbis already expose float planes. Avoid copying their samples.
        match (&audio, channels) {
            (GenericAudioBufferRef::F32(buffer), 1) => {
                let samples = buffer.plane(0).ok_or("Звуковой канал отсутствует")?;
                for &sample in &samples[frames] {
                    self.push_checked(f64::from(sample))?;
                }
            }
            (GenericAudioBufferRef::F32(buffer), channels) if channels >= 2 => {
                let left = buffer.plane(0).ok_or("Левый звуковой канал отсутствует")?;
                let right = buffer.plane(1).ok_or("Правый звуковой канал отсутствует")?;
                for (&left, &right) in left[frames.clone()].iter().zip(&right[frames]) {
                    self.push_checked((f64::from(left) + f64::from(right)) * 0.5)?;
                }
            }
            _ => {
                // Reuse one packet-sized buffer for integer samples or multichannel audio.
                audio.slice(frames).copy_to_vec_interleaved(scratch);
                self.push_interleaved(scratch, channels)?;
            }
        }
        Ok(())
    }

    fn push_interleaved(&mut self, samples: &[f32], channels: usize) -> Result<(), String> {
        for frame in samples.chunks_exact(channels) {
            // Match the existing editor for surround files by analysing the first two channels.
            let left = f64::from(frame[0]);
            let mono = frame
                .get(1)
                .map_or(left, |&right| (left + f64::from(right)) * 0.5);
            self.push_checked(mono)?;
        }
        Ok(())
    }

    #[inline]
    fn push_checked(&mut self, sample: f64) -> Result<(), String> {
        if !sample.is_finite() {
            return Err("Дорожка содержит повреждённые аудиоданные".into());
        }
        self.push_sample(sample);
        Ok(())
    }

    fn finish(self) -> Option<Analysis> {
        // The editor only consumes complete 10 ms windows.
        (self.result.max_peak > SILENCE_THRESHOLD).then_some(self.result)
    }
}

fn decode_error(error: impl std::fmt::Display) -> String {
    format!("Нативный анализ звука недоступен. {error}")
}

fn to_samples(ticks: u64, time_base: TimeBase, sample_rate: u32) -> Result<u64, String> {
    let numerator = u128::from(ticks) * u128::from(time_base.numer.get()) * u128::from(sample_rate);
    let denominator = u128::from(time_base.denom.get());
    u64::try_from((numerator + denominator / 2) / denominator)
        .map_err(|_| "Длительность звуковой дорожки превышает допустимую".into())
}

fn edit_sample_range(
    edit: &IsoAudioEdit,
    time_base: TimeBase,
    sample_rate: u32,
) -> Result<Range<u64>, String> {
    let movie_time_base =
        TimeBase::try_from_recip(edit.movie_timescale).ok_or("Неверная шкала времени MP4")?;
    let start = to_samples(edit.media_start, time_base, sample_rate)?;
    let len = to_samples(edit.segment_duration, movie_time_base, sample_rate)?;
    let end = start
        .checked_add(len)
        .ok_or("Длительность звуковой дорожки превышает допустимую")?;
    Ok(start..end)
}

fn packet_sample_range(packet: Range<u64>, edit: Option<&Range<u64>>) -> Range<usize> {
    if let Some(edit) = edit {
        let from = edit.start.max(packet.start);
        let to = edit.end.min(packet.end);
        if from < to {
            return (from - packet.start) as usize..(to - packet.start) as usize;
        }
        return 0..0;
    }
    0..(packet.end - packet.start) as usize
}

fn analyze_file(path: &Path) -> Result<Option<Analysis>, String> {
    let file = File::open(path).map_err(decode_error)?;
    let stream = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|ext| ext.to_str()) {
        hint.with_extension(&ext.to_ascii_lowercase());
    }
    let mut format = symphonia::default::get_probe()
        .probe(&hint, stream, Default::default(), Default::default())
        .map_err(decode_error)?;
    let Some(track) = format
        .default_track(TrackType::Audio)
        .or_else(|| format.first_track(TrackType::Audio))
    else {
        // Unclassified tracks can be unsupported audio rather than an absent soundtrack.
        return if !format.tracks().is_empty()
            && format
                .tracks()
                .iter()
                .all(|track| track.track_type().is_some())
        {
            Ok(None)
        } else {
            Err("Не удалось определить тип дорожки".into())
        };
    };
    let track_id = track.id;
    let time_base = track.time_base;
    // Symphonia 0.6 parses MP4 edit lists but does not apply them to the packets.
    // Read the edit and trim decoded samples so AAC priming does not shift markers.
    let iso_edit = if format.format_info().short_name == "isomp4" {
        read_edit(path, track_id)?
    } else {
        None
    };
    let wav_frames = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("wav"))
        .then_some(track.num_frames)
        .flatten();
    let parameters = track
        .codec_params
        .as_ref()
        .and_then(|params| params.audio())
        .ok_or("Не удалось определить аудиокодек")?;
    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(parameters, &Default::default())
        .map_err(decode_error)?;
    let mut analyzer = None;
    let mut scratch = Vec::new();
    let mut decoded_frames = 0u64;
    let mut edit_range = None;
    while let Some(packet) = format.next_packet().map_err(decode_error)? {
        if packet.track_id != track_id {
            continue;
        }
        let audio = decoder.decode(&packet).map_err(decode_error)?;
        if audio.is_empty() {
            continue;
        }
        let analyzer = match &mut analyzer {
            Some(analyzer) => analyzer,
            empty => {
                let sample_rate = audio.spec().rate();
                if let Some(edit) = &iso_edit {
                    let time_base =
                        time_base.ok_or("Шкала времени звуковой дорожки отсутствует")?;
                    edit_range = Some(edit_sample_range(edit, time_base, sample_rate)?);
                }
                empty.insert(Analyzer::new(sample_rate)?)
            }
        };
        let packet_start = decoded_frames;
        decoded_frames += audio.frames() as u64;
        let frames = packet_sample_range(packet_start..decoded_frames, edit_range.as_ref());
        if !frames.is_empty() {
            analyzer.push_packet(audio, frames, &mut scratch)?;
        }
        if edit_range
            .as_ref()
            .is_some_and(|range| range.end <= decoded_frames)
        {
            break;
        }
    }
    if decoded_frames == 0 || wav_frames.is_some_and(|expected| expected != decoded_frames) {
        return Err("Звуковая дорожка неполная или повреждена".into());
    }
    if let (Some(range), Some(analyzer)) = (&edit_range, &analyzer) {
        // Movie timescales can round the end by one tick. Accept a sub-window difference.
        if range.start >= decoded_frames
            || range.end.saturating_sub(decoded_frames)
                > u64::from(analyzer.sample_rate / WINDOWS_PER_SECOND)
        {
            return Err("Звуковая дорожка MP4 закончилась раньше указанного интервала".into());
        }
    }
    Ok(analyzer.and_then(Analyzer::finish))
}

#[tauri::command]
pub async fn analyze_audio(app: AppHandle, path: String) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app
            .state::<MediaRegistry>()
            .authorized_path(&path)
            .ok_or("Файл не был выбран в редакторе")?;
        let bytes = match analyze_file(&path)? {
            Some(analysis) => analysis.to_ipc()?,
            None => b"MXA1\0\0\0\0\0\0\0\0\0\0\0\0".to_vec(),
        };
        Ok(Response::new(bytes))
    })
    .await
    .map_err(decode_error)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn write_wave(path: &Path, frames: usize, signal: bool) {
        let sample_rate = 8_000u32;
        let channels = 2u16;
        let block_align = channels * 2;
        let payload_len = frames as u32 * u32::from(block_align);
        let mut file = File::create(path).unwrap();
        file.write_all(b"RIFF").unwrap();
        file.write_all(&(36 + payload_len).to_le_bytes()).unwrap();
        file.write_all(b"WAVEfmt ").unwrap();
        file.write_all(&16u32.to_le_bytes()).unwrap();
        file.write_all(&1u16.to_le_bytes()).unwrap();
        file.write_all(&channels.to_le_bytes()).unwrap();
        file.write_all(&sample_rate.to_le_bytes()).unwrap();
        file.write_all(&(sample_rate * u32::from(block_align)).to_le_bytes())
            .unwrap();
        file.write_all(&block_align.to_le_bytes()).unwrap();
        file.write_all(&16u16.to_le_bytes()).unwrap();
        file.write_all(b"data").unwrap();
        file.write_all(&payload_len.to_le_bytes()).unwrap();
        for index in 0..frames {
            let sample = if signal && (160..240).contains(&index) {
                16_384i16
            } else {
                0i16
            };
            file.write_all(&sample.to_le_bytes()).unwrap();
            file.write_all(&0i16.to_le_bytes()).unwrap();
        }
    }

    #[test]
    fn sample_rates_that_are_not_divisible_by_100_do_not_drift() {
        let mut analyzer = Analyzer::new(11_025).unwrap();
        for _ in 0..11_025 {
            analyzer.push_sample(0.4);
        }
        let result = analyzer.finish().unwrap();
        assert_eq!(result.peaks.len(), 100);
        assert_eq!(result.flux.len(), 100);
        assert_eq!(result.max_peak, 0.4);
    }

    #[test]
    fn windows_survive_variable_packet_boundaries() {
        let mut analyzer = Analyzer::new(8_000).unwrap();
        for (size, sample) in [(70, 0.0), (90, 0.0), (9, 0.75), (71, 0.75), (61, 0.0)] {
            for _ in 0..size {
                analyzer.push_sample(sample);
            }
        }
        let result = analyzer.finish().unwrap();
        assert_eq!(result.peaks, [0.0, 0.0, 0.75]);
        assert_eq!(&result.flux[..2], &[0.0, 0.0]);
        assert!(result.flux[2] > 0.8);
    }

    #[test]
    fn uses_the_front_pair_in_multichannel_packets() {
        let mut analyzer = Analyzer::new(8_000).unwrap();
        analyzer
            .push_interleaved(&[0.5, 0.0, 1.0, 1.0, 1.0, 1.0].repeat(80), 6)
            .unwrap();
        let result = analyzer.finish().unwrap();
        assert_eq!(result.peaks, [0.25]);
    }

    #[test]
    fn trims_aac_priming_and_trailing_padding_using_the_two_timescales() {
        let edit = IsoAudioEdit {
            media_start: 1_024,
            segment_duration: 8_000,
            movie_timescale: 1_000,
        };
        let range =
            edit_sample_range(&edit, TimeBase::try_from_recip(48_000).unwrap(), 48_000).unwrap();
        assert_eq!(range, 1_024..385_024);
        assert_eq!(packet_sample_range(0..1_024, Some(&range)), 0..0);
        assert_eq!(packet_sample_range(512..1_536, Some(&range)), 512..1_024);
        assert_eq!(packet_sample_range(1_024..2_048, Some(&range)), 0..1_024);
        assert_eq!(
            packet_sample_range(384_000..385_024, Some(&range)),
            0..1_024
        );
        assert_eq!(packet_sample_range(384_512..385_536, Some(&range)), 0..512);
        assert_eq!(packet_sample_range(385_024..386_048, Some(&range)), 0..0);
        assert_eq!(packet_sample_range(1_024..2_048, None), 0..1_024);
    }

    #[test]
    fn decodes_stereo_wave_to_mono_and_packs_le_features() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("stereo.wav");
        write_wave(&path, 600, true);
        let result = analyze_file(&path).unwrap().unwrap();
        assert_eq!(result.peaks.len(), 7);
        assert_eq!(result.peaks[2], 0.25);
        assert_eq!(result.max_peak, 0.25);
        let bytes = result.to_ipc().unwrap();
        assert_eq!(&bytes[..4], b"MXA1");
        assert_eq!(u32::from_le_bytes(bytes[4..8].try_into().unwrap()), 1);
        assert_eq!(u32::from_le_bytes(bytes[8..12].try_into().unwrap()), 7);
        assert_eq!(f32::from_le_bytes(bytes[12..16].try_into().unwrap()), 0.25);
        assert_eq!(f32::from_le_bytes(bytes[24..28].try_into().unwrap()), 0.25);
        assert!(f32::from_le_bytes(bytes[52..56].try_into().unwrap()) > 0.25);
        assert_eq!(bytes.len(), 16 + 8 * 7);
    }

    #[test]
    fn silence_and_malformed_files_are_distinct() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("silent.wav");
        write_wave(&path, 800, false);
        assert!(analyze_file(&path).unwrap().is_none());
        let same = File::options().write(true).open(&path).unwrap();
        same.set_len(500).unwrap();
        drop(same);
        assert!(analyze_file(&path).is_err());
        std::fs::write(&path, b"a mislabeled file").unwrap();
        assert!(analyze_file(&path).is_err());
    }
}
