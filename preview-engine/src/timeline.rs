use std::cell::RefCell;

const RECORD_WIDTH: usize = 3;
const MAX_CLIPS: usize = 1_000_000;
const MAX_RULER_MARKS: usize = 16_384;
const PREROLL: f64 = 0.8;

pub(crate) struct SpeedCurve(pub(crate) Vec<[f64; 2]>);

impl SpeedCurve {
    fn between(left: [f64; 2], right: [f64; 2], time: f64) -> f64 {
        let width = right[0] - left[0];
        left[1] + (right[1] - left[1]) * (time - left[0]) / if width == 0.0 { 1.0 } else { width }
    }

    pub(crate) fn rate(&self, time: f64) -> f64 {
        if time <= self.0[0][0] {
            return self.0[0][1];
        }
        for pair in self.0.windows(2) {
            if time <= pair[1][0] {
                return Self::between(pair[0], pair[1], time);
            }
        }
        self.0.last().unwrap()[1]
    }

    pub(crate) fn integral(&self, time: f64) -> f64 {
        if time.is_nan() {
            return f64::NAN;
        }
        let mut area = 0.0;
        for pair in self.0.windows(2) {
            let [left, right] = [pair[0], pair[1]];
            if time <= left[0] {
                break;
            }
            let end = time.min(right[0]);
            area += (end - left[0]) * (left[1] + Self::between(left, right, end)) / 2.0;
        }
        area
    }
}

#[derive(Clone, Copy)]
struct Clip {
    start: f64,
    end: f64,
    index: u32,
}

struct Timeline {
    clips: Vec<Clip>,
    max_end: Vec<f64>,
    leaves: usize,
    track_order: Vec<Option<u32>>,
}

struct Query {
    time: f64,
    start_limit: usize,
    inclusive_end: bool,
}

impl Timeline {
    fn new(input: &[f64]) -> Option<Self> {
        let mut clips = Vec::with_capacity(input.len() / RECORD_WIDTH);
        let mut track_order = Vec::with_capacity(clips.capacity());
        for (index, &[start, end, track]) in input.as_chunks::<RECORD_WIDTH>().0.iter().enumerate()
        {
            if !start.is_finite()
                || !end.is_finite()
                || !(-1.0..=u32::MAX as f64).contains(&track)
                || track.fract() != 0.0
            {
                return None;
            }
            clips.push(Clip {
                start,
                end,
                index: index as u32,
            });
            track_order.push((track >= 0.0).then_some(track as u32));
        }
        clips.sort_unstable_by(|a, b| a.start.total_cmp(&b.start));

        let leaves = clips.len().next_power_of_two();
        let mut max_end = vec![f64::NEG_INFINITY; leaves * 2];
        for (slot, clip) in max_end[leaves..].iter_mut().zip(&clips) {
            *slot = clip.end;
        }
        for node in (1..leaves).rev() {
            max_end[node] = max_end[node * 2].max(max_end[node * 2 + 1]);
        }
        Some(Self {
            clips,
            max_end,
            leaves,
            track_order,
        })
    }

    fn select(&self, time: f64, mode: u32, result: &mut Vec<u32>) {
        result.clear();
        let sync = mode == 1;
        let lower_start = if sync { PREROLL } else { 0.0 };
        let start_limit = self
            .clips
            .partition_point(|clip| clip.start - lower_start <= time);
        let query = Query {
            time,
            start_limit,
            inclusive_end: mode == 2,
        };
        self.collect(1, 0, self.leaves, &query, result);
        if !sync {
            result.retain(|&index| self.track_order[index as usize].is_some());
            result.sort_unstable_by_key(|&index| (self.track_order[index as usize], index));
        } else {
            result.sort_unstable();
        }
    }

    fn collect(&self, node: usize, from: usize, to: usize, query: &Query, result: &mut Vec<u32>) {
        let end = self.max_end[node];
        if from >= query.start_limit
            || end < query.time
            || (!query.inclusive_end && end == query.time)
        {
            return;
        }
        if to - from == 1 {
            result.push(self.clips[from].index);
            return;
        }
        let mid = (from + to) / 2;
        self.collect(node * 2, from, mid, query, result);
        self.collect(node * 2 + 1, mid, to, query, result);
    }
}

#[derive(Default)]
struct State {
    staging: Vec<f64>,
    timelines: Vec<Timeline>,
    result: Vec<u32>,
    curve_staging: Vec<f64>,
    curves: Vec<SpeedCurve>,
    curve_sample: [f64; 2],
    ruler: Ruler,
}

#[derive(Default)]
struct Ruler {
    ticks: Vec<f64>,
    frames: Vec<f64>,
}

impl Ruler {
    fn candidates(spacing: f64, maximum: f64, left: f64, right: f64) -> impl Iterator<Item = u64> {
        let first = (left / spacing).floor().max(0.0) as u64;
        let last = (right / spacing).ceil().min(maximum) as u64;
        (first..=last).take(MAX_RULER_MARKS)
    }

    fn generate(&mut self, duration: f64, pps: f64, fps: f64, left: f64, right: f64) {
        self.ticks.clear();
        self.frames.clear();
        if ![duration, pps, fps, left, right]
            .into_iter()
            .all(f64::is_finite)
            || duration < 0.0
            || pps <= 0.0
            || fps <= 0.0
            || left > right
            || right < 0.0
        {
            return;
        }

        let step = [
            1.0 / fps,
            2.0 / fps,
            5.0 / fps,
            10.0 / fps,
            0.5,
            1.0,
            2.0,
            5.0,
            10.0,
            30.0,
            60.0,
        ]
        .into_iter()
        .find(|step| step * pps >= 42.0)
        .unwrap_or(60.0);
        let within = |time: f64| (left..=right).contains(&(time * pps));
        let end = duration + 9.0;
        for index in Self::candidates(step * pps, (end / step).ceil(), left, right) {
            let time = index as f64 * step;
            if within(time) {
                let major = (time - time.round()).abs() < 1e-6;
                self.ticks.extend([time, major as u8 as f64]);
            }
        }

        if pps / fps >= 7.0 && step > 1.0 / fps {
            for index in Self::candidates(pps / fps, (end * fps).ceil(), left, right) {
                let time = index as f64 / fps;
                let position = time / step;
                if within(time) && (position - position.round()).abs() >= 1e-6 {
                    self.frames.push(time);
                }
            }
        }
    }
}

thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_input(count: usize) -> usize {
    if count > MAX_CLIPS {
        return 0;
    }
    STATE.with_borrow_mut(|state| {
        state.staging.resize(count * RECORD_WIDTH, 0.0);
        state.staging.as_mut_ptr() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_commit() -> usize {
    STATE.with_borrow_mut(|state| {
        let Some(timeline) = Timeline::new(&state.staging) else {
            return 0;
        };
        state.timelines.push(timeline);
        state.timelines.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_query(handle: usize, time: f64, mode: u32) -> i32 {
    if handle == 0 || !time.is_finite() || mode > 2 {
        return -1;
    }
    STATE.with_borrow_mut(|state| {
        let Some(timeline) = state.timelines.get(handle - 1) else {
            return -1;
        };
        timeline.select(time, mode, &mut state.result);
        state.result.len() as i32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_output() -> usize {
    STATE.with_borrow(|state| state.result.as_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_reset() {
    STATE.with_borrow_mut(|state| {
        state.timelines.clear();
        state.curves.clear();
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_curve_input(count: usize) -> usize {
    if !(2..=MAX_CLIPS).contains(&count) {
        return 0;
    }
    STATE.with_borrow_mut(|state| {
        state.curve_staging.resize(count * 2, 0.0);
        state.curve_staging.as_mut_ptr() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_curve_commit(replace: usize) -> usize {
    STATE.with_borrow_mut(|state| {
        if state.curve_staging.len() < 4
            || !state.curve_staging.iter().all(|value| value.is_finite())
        {
            return 0;
        }
        let curve = SpeedCurve(state.curve_staging.as_chunks::<2>().0.to_vec());
        if replace > 0 && replace <= state.curves.len() {
            state.curves[replace - 1] = curve;
            return replace;
        }
        state.curves.push(curve);
        state.curves.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_curve_integral(handle: usize, time: f64) -> f64 {
    STATE.with_borrow(|state| {
        state
            .curves
            .get(handle.wrapping_sub(1))
            .map_or(f64::NAN, |curve| curve.integral(time))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_curve_rate(handle: usize, time: f64) -> f64 {
    STATE.with_borrow(|state| {
        state
            .curves
            .get(handle.wrapping_sub(1))
            .map_or(f64::NAN, |curve| curve.rate(time))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_ramp(
    handle: usize,
    source_in: f64,
    speed: f64,
    duration: f64,
    local_time: f64,
) -> usize {
    STATE.with_borrow_mut(|state| {
        let Some(curve) = state.curves.get(handle.wrapping_sub(1)) else {
            return 0;
        };
        let progress = (local_time / duration).clamp(0.0, 1.0);
        state.curve_sample = [
            source_in + speed * duration * curve.integral(progress),
            speed * curve.rate(progress),
        ];
        state.curve_sample.as_ptr() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_envelope(kind: u32, u: f64) -> f64 {
    if u < 0.0 || u > 1.0 {
        return 0.0;
    }
    match kind {
        1 => 1.0 - u * u,
        2 if u < 0.04 => 1.0,
        2 => (1.0 - (u - 0.04) / 0.96).powi(2),
        3 => 1.0_f64.min(u / 0.25).min((1.0 - u) / 0.25),
        4 => u * u,
        _ => 1.0,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_frame(time: f64, fps: f64) -> f64 {
    (time * fps + 1e-6).floor()
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_last_frame(duration: f64, fps: f64) -> f64 {
    ((duration * fps - 1e-6).ceil() - 1.0).max(0.0) / fps
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_ruler(
    duration: f64,
    pps: f64,
    fps: f64,
    left: f64,
    right: f64,
) -> usize {
    STATE.with_borrow_mut(|state| {
        state.ruler.generate(duration, pps, fps, left, right);
        state.ruler.ticks.len() / 2
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_ruler_ticks() -> usize {
    STATE.with_borrow(|state| state.ruler.ticks.as_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_ruler_frame_count() -> usize {
    STATE.with_borrow(|state| state.ruler.frames.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn timeline_ruler_frames() -> usize {
    STATE.with_borrow(|state| state.ruler.frames.as_ptr() as usize)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_in_render_order_at_exclusive_cuts_and_includes_audio_for_sync() {
        let timeline = Timeline::new(&[
            0.0, 2.0, 1.0, 0.0, 1.0, 0.0, 1.0, 2.0, 0.0, 1.0, 3.0, -1.0, 0.0, 3.0, 1.0,
        ])
        .unwrap();
        let mut result = Vec::new();
        timeline.select(1.0 - 1e-7, 0, &mut result);
        assert_eq!(result, [1, 0, 4]);
        timeline.select(1.0, 0, &mut result);
        assert_eq!(result, [2, 0, 4]);
        timeline.select(1.0, 2, &mut result);
        assert_eq!(result, [1, 2, 0, 4]);
        timeline.select(1.0 - PREROLL, 1, &mut result);
        assert_eq!(result, [0, 1, 2, 3, 4]);
        timeline.select(1.0 - PREROLL - 1e-7, 1, &mut result);
        assert_eq!(result, [0, 1, 4]);
    }

    #[test]
    fn indexed_selection_matches_linear_scan_with_long_overlap_and_seeks() {
        let mut records = vec![0.0, 250.0, 0.0];
        for id in 0..1500 {
            let start = (id * 877 % 500) as f64 / 3.0;
            records.extend([
                start,
                start + (id % 77 + 1) as f64 / 10.0,
                (id % 8) as f64 - 1.0,
            ]);
        }
        let timeline = Timeline::new(&records).unwrap();
        let mut result = Vec::new();
        for step in 0..480 {
            let time = (step * 179 % 480) as f64 / 2.0;
            for visual in [true, false] {
                let mut expected = Vec::new();
                for (index, &[start, end, rank]) in
                    records.as_chunks::<RECORD_WIDTH>().0.iter().enumerate()
                {
                    if time < end
                        && if visual {
                            start <= time && rank >= 0.0
                        } else {
                            start - PREROLL <= time
                        }
                    {
                        expected.push((if visual { rank as u32 } else { 0 }, index as u32));
                    }
                }
                expected.sort_unstable();
                timeline.select(time, if visual { 0 } else { 1 }, &mut result);
                assert!(
                    result
                        .iter()
                        .copied()
                        .eq(expected.iter().map(|entry| entry.1))
                );
            }
        }
    }

    #[test]
    fn keeps_effect_envelope_and_frame_boundaries() {
        assert_eq!(timeline_envelope(0, 1.0), 1.0);
        assert_eq!(timeline_envelope(0, 1.0 + 1e-9), 0.0);
        assert_eq!(timeline_envelope(1, 0.5), 0.75);
        assert_eq!(timeline_envelope(2, 0.04), 1.0);
        assert_eq!(timeline_envelope(3, 0.125), 0.5);
        assert_eq!(timeline_envelope(4, 0.5), 0.25);
        for fps in [24.0, 25.0, 30.0, 50.0, 60.0] {
            assert_eq!(timeline_frame(1.0, fps), fps);
            assert_eq!(timeline_last_frame(1.0, fps), (fps - 1.0) / fps);
            assert_eq!(timeline_last_frame(1.001, fps), 1.0);
        }
    }

    #[test]
    fn speed_ramp_integrates_linear_segments_and_samples_their_rate() {
        let curve = SpeedCurve(vec![[0.0, 1.0], [0.25, 3.0], [0.75, 1.0], [1.0, 1.0]]);
        assert_eq!(curve.rate(0.125), 2.0);
        assert_eq!(curve.rate(0.5), 2.0);
        assert_eq!(curve.integral(0.125), 0.1875);
        assert_eq!(curve.integral(0.5), 1.125);
        assert_eq!(curve.integral(1.0), 1.75);
    }

    #[test]
    fn ruler_includes_viewport_edges_and_excludes_duplicate_subdivisions() {
        let mut ruler = Ruler::default();
        ruler.generate(200.0, 300.0, 30.0, 300.0, 350.0);
        assert_eq!(ruler.ticks, [1.0, 1.0, 7.0 * (5.0 / 30.0), 0.0]);
        assert_eq!(
            ruler.frames,
            [31.0 / 30.0, 32.0 / 30.0, 33.0 / 30.0, 34.0 / 30.0]
        );
        ruler.generate(500_000.0, 240.0, 30.0, 0.0, f64::MAX);
        assert!(ruler.ticks.len() <= 2 * MAX_RULER_MARKS);
        assert!(ruler.frames.len() <= MAX_RULER_MARKS);
    }
}
