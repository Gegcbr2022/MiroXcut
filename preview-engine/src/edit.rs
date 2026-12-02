use crate::timeline::SpeedCurve;
use std::cell::RefCell;

const INVALID: i32 = -1;
const REJECTED: i32 = -2;
const MAX_RECORD_VALUES: usize = 8_000_000;
type ResultData = Result<Vec<f64>, i32>;

struct Input<'a>(&'a [f64]);

impl<'a> Input<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [f64], i32> {
        let (head, tail) = self.0.split_at_checked(n).ok_or(INVALID)?;
        self.0 = tail;
        Ok(head)
    }

    fn number(&mut self) -> Result<f64, i32> {
        Ok(self.take(1)?[0])
    }

    fn count(&mut self) -> Result<usize, i32> {
        let count = self.number()?;
        if (0.0..=MAX_RECORD_VALUES as f64).contains(&count) && count.fract() == 0.0 {
            Ok(count as usize)
        } else {
            Err(INVALID)
        }
    }

    fn records<const N: usize>(&mut self, count: usize) -> Result<&'a [[f64; N]], i32> {
        Ok(self.take(count * N)?.as_chunks::<N>().0)
    }
}

fn clamp(value: f64, low: f64, high: f64) -> f64 {
    value.min(high).max(low)
}

fn bezier(control: [f64; 4], progress: f64) -> f64 {
    fn coordinate(t: f64, a: f64, b: f64) -> f64 {
        let inv = 1.0 - t;
        3.0 * inv * inv * t * a + 3.0 * inv * t * t * b + t * t * t
    }

    let [x1, y1, x2, y2] = control;
    let (mut low, mut high) = (0.0, 1.0);
    for _ in 0..30 {
        let mid = (low + high) / 2.0;
        if coordinate(mid, x1, x2) < progress {
            low = mid;
        } else {
            high = mid;
        }
    }
    coordinate((low + high) / 2.0, y1, y2)
}

fn bounce_out(mut q: f64) -> f64 {
    let n = 7.5625;
    let d = 2.75;
    let offset = if q < 1.0 / d {
        0.0
    } else if q < 2.0 / d {
        q -= 1.5 / d;
        0.75
    } else if q < 2.5 / d {
        q -= 2.25 / d;
        0.9375
    } else {
        q -= 2.625 / d;
        0.984375
    };
    n * q * q + offset
}

fn ease_in(family: u32, q: f64) -> f64 {
    use std::f64::consts::PI;
    match family {
        0 => 1.0 - (q * PI / 2.0).cos(),
        1 => q * q,
        2 => q * q * q,
        3 => q * q * q * q,
        4 => q * q * q * q * q,
        5 if q <= 0.0 => 0.0,
        5 => 2.0_f64.powf(10.0 * q - 10.0),
        6 => 1.0 - (1.0 - q * q).max(0.0).sqrt(),
        7 => 2.70158 * q * q * q - 1.70158 * q * q,
        8 if q <= 0.0 => 0.0,
        8 if q >= 1.0 => 1.0,
        8 => -2.0_f64.powf(10.0 * q - 10.0) * ((q * 10.0 - 10.75) * 2.0 * PI / 3.0).sin(),
        _ => 1.0 - bounce_out(1.0 - q),
    }
}

#[derive(Clone, Copy)]
struct Key {
    origin: Option<usize>,
    time: f64,
    value: f64,
    easing: u32,
    phase: Option<[f64; 3]>,
    bezier: [f64; 4],
    sampled: bool,
}

impl Key {
    const INPUT_WIDTH: usize = 12;

    fn new(origin: usize, record: &[f64; Self::INPUT_WIDTH]) -> Self {
        let &[
            time,
            value,
            easing,
            phase,
            from,
            to,
            amplitude,
            x1,
            y1,
            x2,
            y2,
            sampled,
        ] = record;
        Self {
            origin: Some(origin),
            time,
            value,
            easing: easing as u32,
            phase: (phase != 0.0).then_some([from, to, amplitude]),
            bezier: [x1, y1, x2, y2],
            sampled: sampled != 0.0,
        }
    }

    fn boundary(time: f64, value: f64) -> Self {
        Self {
            origin: None,
            time,
            value,
            easing: 0,
            phase: None,
            bezier: [0.0; 4],
            sampled: true,
        }
    }

    fn ease(self, q: f64) -> f64 {
        match self.easing {
            1 => q,
            2 => 0.0,
            3 => q * q * q,
            4 => 1.0 - (1.0 - q).powf(3.0),
            5 if q < 0.5 => 4.0 * q * q * q,
            5 => 1.0 - (-2.0 * q + 2.0).powf(3.0) / 2.0,
            6 => bezier(self.bezier, q),
            10..=39 => {
                let family = (self.easing - 10) / 3;
                match (self.easing - 10) % 3 {
                    0 => ease_in(family, q),
                    1 => 1.0 - ease_in(family, 1.0 - q),
                    _ if q < 0.5 => ease_in(family, 2.0 * q) / 2.0,
                    _ => 1.0 - ease_in(family, 2.0 - 2.0 * q) / 2.0,
                }
            }
            _ => q * q * (3.0 - 2.0 * q),
        }
    }

    fn phase_ease(self, q: f64) -> f64 {
        if q <= 0.0 {
            0.0
        } else if q >= 1.0 {
            1.0
        } else {
            self.ease(q)
        }
    }

    fn value_to(self, b: Self, q: f64) -> f64 {
        if q <= 0.0 || self.easing == 2 {
            return self.value;
        }
        if q >= 1.0 {
            return b.value;
        }
        let Some([from, to, amplitude]) = self.phase else {
            return self.value + (b.value - self.value) * self.ease(q);
        };
        let (e0, e1) = (self.phase_ease(from), self.phase_ease(to));
        let curve = self.phase_ease(from + (to - from) * q) - (e0 + (e1 - e0) * q);
        self.value + (b.value - self.value) * q + amplitude * curve
    }

    fn record(self, output: &mut Vec<f64>) {
        let [from, to, amplitude] = self.phase.unwrap_or_default();
        output.extend([
            self.origin.map_or(-1.0, |index| index as f64),
            self.time,
            self.value,
            self.phase.is_some() as u8 as f64,
            from,
            to,
            amplitude,
            self.sampled as u8 as f64,
        ]);
    }
}

fn split_keys(records: &[[f64; Key::INPUT_WIDTH]], cut: f64, output: &mut Vec<f64>) {
    if records.is_empty() {
        output.extend([0.0, 0.0]);
        return;
    }
    let index = records
        .iter()
        .position(|key| key[0] >= cut)
        .unwrap_or(records.len());
    let left_len = index + usize::from(index < records.len());
    let right_len = records.len() - index
        + usize::from(records.get(index).is_none_or(|key| key[0] > cut) && index > 0);
    output.extend([left_len as f64, right_len as f64]);

    let mut junction = None;
    for (position, key) in records[..index].iter().enumerate() {
        let mut left = Key::new(position, key);
        if position + 1 == index && index < records.len() && records[index][0] > cut {
            let b = Key::new(index, &records[index]);
            let fraction = (cut - left.time) / (b.time - left.time);
            let sample = left.value_to(b, fraction);
            let [from, to, amplitude] = left.phase.unwrap_or([0.0, 1.0, b.value - left.value]);
            let mid = from + (to - from) * fraction;
            junction = Some(Key {
                time: 0.0,
                value: sample,
                phase: Some([mid, to, amplitude]),
                sampled: true,
                ..left
            });
            left.phase = Some([from, mid, amplitude]);
        }
        left.record(output);
    }

    if index == 0 {
        Key::boundary(cut, records[0][1]).record(output);
    } else if let Some(right) = junction {
        Key::boundary(cut, right.value).record(output);
        right.record(output);
    } else if index == records.len() {
        Key::boundary(0.0, records[index - 1][1]).record(output);
    } else {
        Key::new(index, &records[index]).record(output);
    }

    for (position, key) in records.iter().enumerate().skip(index) {
        let right = Key::new(position, key);
        Key {
            time: (right.time - cut).max(0.0),
            ..right
        }
        .record(output);
    }
}

fn valid_curve(points: &[[f64; 2]]) -> bool {
    points.first().is_some_and(|point| point[0] == 0.0)
        && points.last().is_some_and(|point| point[0] == 1.0)
        && points.windows(2).all(|pair| pair[0][0] < pair[1][0])
        && points.iter().all(|point| point[1] > 0.0)
}

fn split_curve(points: &[[f64; 2]], cut: f64, speed: f64, output: &mut Vec<f64>) {
    let left = points.partition_point(|point| point[0] < cut);
    let right = points.partition_point(|point| point[0] <= cut);
    output.extend([(left + 1) as f64, (points.len() - right + 1) as f64]);
    for &[time, rate] in &points[..left] {
        output.extend([time / cut, rate]);
    }
    output.extend([1.0, speed, 0.0, speed]);
    for &[time, rate] in &points[right..] {
        output.extend([(time - cut) / (1.0 - cut), rate]);
    }
}

fn clip_split(mut input: Input<'_>) -> ResultData {
    let &[
        start,
        source_in,
        source_out,
        speed,
        freeze,
        freeze_duration,
        at,
        image,
        duration,
        average,
        minimum,
    ] = input.take(11)?
    else {
        return Err(INVALID);
    };
    let point_count = input.count()?;
    let points = input.records::<2>(point_count)?;
    let local = at - start;
    if minimum <= 0.0
        || local < minimum - 1e-9
        || duration - local < minimum - 1e-9
        || local <= 0.0
        || local >= duration
    {
        return Err(REJECTED);
    }

    let curve = (freeze == 0.0 && image == 0.0 && speed > 0.0 && valid_curve(points))
        .then(|| SpeedCurve(points.to_vec()));
    let flattened = point_count > 0 && curve.is_none();
    let new_speed = if flattened { speed * average } else { speed };
    let progress = local / duration;
    let source = curve.as_ref().map_or_else(
        || source_in + local * new_speed,
        |curve| source_in + new_speed * duration * curve.integral(progress),
    );
    let (left_out, right_in, right_out, left_fd, right_fd) = if freeze != 0.0 {
        (
            source_out,
            source_in,
            source_out,
            local,
            freeze_duration - local,
        )
    } else if image != 0.0 {
        // Still images normally start at zero, but imported projects can have an in point.
        (
            source_in + local,
            source_in,
            source_out - local,
            freeze_duration,
            freeze_duration,
        )
    } else {
        (source, source, source_out, freeze_duration, freeze_duration)
    };
    let mut result = vec![
        left_out,
        right_in,
        right_out,
        left_fd,
        right_fd,
        new_speed,
        flattened as u8 as f64,
    ];
    if let Some(curve) = curve {
        split_curve(points, progress, curve.rate(progress), &mut result);
    } else {
        result.extend([0.0, 0.0]);
    }
    while !input.0.is_empty() {
        let count = input.count()?;
        split_keys(
            input.records::<{ Key::INPUT_WIDTH }>(count)?,
            local,
            &mut result,
        );
    }
    Ok(result)
}

fn split_key_command(mut input: Input<'_>) -> ResultData {
    let cut = input.number()?;
    let count = input.count()?;
    let mut result = Vec::new();
    split_keys(
        input.records::<{ Key::INPUT_WIDTH }>(count)?,
        cut,
        &mut result,
    );
    Ok(result)
}

fn compact(input: &[f64]) -> ResultData {
    let mut sorted: Vec<_> = input
        .as_chunks::<2>()
        .0
        .iter()
        .copied()
        .enumerate()
        .collect();
    sorted.sort_by(|a, b| a.1[0].partial_cmp(&b.1[0]).unwrap());
    let mut result = vec![0.0; sorted.len()];
    let mut position = 0.0;
    for (index, [_, duration]) in sorted {
        result[index] = position;
        position += duration;
    }
    Ok(result)
}

fn move_items(input: &[f64]) -> ResultData {
    let [raw, snapped_start, snapped_end, group_base, group @ ..] = input else {
        return Err(INVALID);
    };
    let snapped = if (snapped_start - raw).abs() <= (snapped_end - raw).abs() {
        *snapped_start
    } else {
        *snapped_end
    };
    let start = snapped.max(0.0);
    let delta = start - group_base;
    let mut result = Vec::with_capacity(group.len() + 1);
    result.push(start);
    result.extend(group.iter().map(|position| (position + delta).max(0.0)));
    Ok(result)
}

fn trim(input: &[f64]) -> ResultData {
    let &[
        mut start,
        mut source_in,
        mut source_out,
        mut fd,
        freeze,
        image,
        left,
        delta,
        media_duration,
        duration,
        speed,
        ripple,
    ] = input
    else {
        return Err(INVALID);
    };
    if left != 0.0 {
        let original_end = start + duration;
        if freeze != 0.0 {
            fd = clamp(fd - delta, 0.1, 60.0);
            if ripple == 0.0 {
                start = original_end - fd
            }
        } else if image != 0.0 {
            source_out = clamp(source_out - delta, 0.1, 3600.0);
            if ripple == 0.0 {
                start = original_end - source_out
            }
        } else if speed > 0.0 {
            let original_in = source_in;
            source_in = clamp(source_in + delta * speed, 0.0, source_out - 0.05 * speed);
            if ripple == 0.0 {
                start += (source_in - original_in) / speed
            }
        }
    } else if freeze != 0.0 {
        fd = clamp(fd + delta, 0.1, 60.0);
    } else if image != 0.0 {
        source_out = clamp(source_out + delta, 0.1, 3600.0);
    } else {
        source_out = clamp(
            source_out + delta * speed,
            source_in + 0.05 * speed,
            media_duration,
        );
    }
    Ok(vec![start, source_in, source_out, fd])
}

fn removal_plan(input: &[f64]) -> ResultData {
    let (records, remainder) = input.as_chunks::<2>();
    if !remainder.is_empty() {
        return Err(INVALID);
    }
    Ok(records
        .iter()
        .map(|&[selected, locked]| (selected != 0.0 && locked == 0.0) as u8 as f64)
        .collect())
}

fn clipboard_plan(input: &[f64]) -> ResultData {
    let (records, remainder) = input.as_chunks::<2>();
    if !remainder.is_empty() {
        return Err(INVALID);
    }
    let mut result = vec![f64::INFINITY];
    for (index, &[start, available]) in records.iter().enumerate() {
        if available != 0.0 {
            result[0] = result[0].min(start);
            result.push(index as f64);
        }
    }
    if result.len() == 1 {
        Err(REJECTED)
    } else {
        Ok(result)
    }
}

#[derive(Clone, Copy)]
struct Occupied {
    track: f64,
    start: f64,
    duration: f64,
}

impl Occupied {
    fn on(self, track: f64) -> bool {
        self.track == track
    }

    fn end(self) -> f64 {
        self.start + self.duration
    }
}

fn has_overlap(items: &[Occupied], track: f64, start: f64, duration: f64) -> bool {
    let end = start + duration;
    items
        .iter()
        .any(|clip| clip.on(track) && clip.start < end - 1e-3 && clip.end() > start + 1e-3)
}

fn track_end(items: &[Occupied], track: f64) -> f64 {
    items
        .iter()
        .filter(|clip| clip.on(track))
        .map(|clip| clip.end())
        .fold(0.0, f64::max)
}

fn ripple_track(items: &mut [Occupied], track: f64) {
    let mut ordered: Vec<_> = items.iter_mut().filter(|clip| clip.on(track)).collect();
    ordered.sort_by(|a, b| a.start.partial_cmp(&b.start).unwrap());
    let mut start = 0.0;
    for clip in ordered {
        clip.start = start;
        start += clip.duration;
    }
}

fn paste_plan(mut input: Input<'_>) -> ResultData {
    let &[at, base, magnet, main_track] = input.take(4)? else {
        return Err(INVALID);
    };
    let track_count = input.count()?;
    let present_count = input.count()?;
    let paste_count = input.count()?;
    let layer_count = input.count()?;
    let tracks = input.records::<2>(track_count)?;
    let present = input.records::<3>(present_count)?;
    let copied = input.records::<5>(paste_count)?;
    let layers = input.records::<2>(layer_count)?;
    let mut occupied: Vec<_> = present
        .iter()
        .map(|&[track, start, duration]| Occupied {
            track,
            start,
            duration,
        })
        .collect();
    let mut mains: Vec<_> = copied
        .iter()
        .enumerate()
        .filter(|(_, clip)| clip[4] != 0.0)
        .collect();
    mains.sort_by(|(_, a), (_, b)| a[1].partial_cmp(&b[1]).unwrap());
    let compact = magnet != 0.0 && !mains.is_empty();

    let offset = |start: f64| (at + (start - base)).max(0.0);
    let mut result = vec![compact as u8 as f64, mains.len() as f64];
    for &[start, full] in layers {
        result.push(if full != 0.0 { start } else { offset(start) });
    }

    if !mains.is_empty() && main_track < 0.0 {
        return Err(INVALID);
    }
    let range_start = if compact {
        occupied
            .iter()
            .filter(|clip| clip.on(main_track) && at > clip.start + clip.duration / 2.0)
            .max_by(|a, b| a.start.partial_cmp(&b.start).unwrap())
            .map_or(0.0, |clip| clip.end())
    } else {
        0.0
    };
    for (position, &(index, &[_, original, duration, _, _])) in mains.iter().enumerate() {
        let mut start = if compact {
            range_start - 0.0005 + position as f64 * 1e-5
        } else {
            offset(original)
        };
        if !compact && has_overlap(&occupied, main_track, start, duration) {
            start = track_end(&occupied, main_track);
        }
        result.extend([index as f64, start, main_track]);
        occupied.push(Occupied {
            track: main_track,
            start,
            duration,
        });
    }
    if compact {
        ripple_track(&mut occupied, main_track);
    }

    for (index, &[track, original, duration, media_type, main]) in copied.iter().enumerate() {
        if main != 0.0 {
            continue;
        }
        let start = offset(original);
        let valid_track = track >= 0.0
            && tracks
                .get(track as usize)
                .is_some_and(|&[kind, locked]| kind == media_type && locked == 0.0);
        let target = if valid_track && !has_overlap(&occupied, track, start, duration) {
            track
        } else {
            -1.0
        };
        result.extend([index as f64, start, target]);
        if target >= 0.0 {
            occupied.push(Occupied {
                track: target,
                start,
                duration,
            });
        }
    }
    Ok(result)
}

fn duplicate_plan(input: &[f64]) -> ResultData {
    let [original_start, duration, main, magnet, rest @ ..] = input else {
        return Err(INVALID);
    };
    if *main != 0.0 && *magnet != 0.0 {
        return Ok(vec![original_start + 0.0005, 1.0]);
    }
    let occupied: Vec<_> = rest
        .as_chunks::<2>()
        .0
        .iter()
        .map(|&[start, duration]| Occupied {
            track: 0.0,
            start,
            duration,
        })
        .collect();
    let at = original_start + duration;
    let overlap = has_overlap(&occupied, 0.0, at, *duration);
    let start = if *main != 0.0 && overlap {
        track_end(&occupied, 0.0)
    } else {
        at
    };
    let mode = if *main == 0.0 && overlap { 2.0 } else { 0.0 };
    Ok(vec![start, mode])
}

fn history_plan(input: &[f64]) -> ResultData {
    let &[index, count, action, limit] = input else {
        return Err(INVALID);
    };
    let keep = clamp(index + 1.0, 0.0, count);
    if action == 0.0 {
        let skip = (keep + 1.0 - limit.max(1.0)).max(0.0);
        return Ok(vec![keep - skip, keep, skip]);
    }
    let next = if action == 1.0 && index > 0.0 {
        index - 1.0
    } else if action == 2.0 && index < count - 1.0 {
        index + 1.0
    } else {
        index
    };
    Ok(vec![next, keep, 0.0])
}

fn freeze_plan(input: &[f64]) -> ResultData {
    let [
        source_index,
        start,
        duration,
        at,
        main,
        magnet,
        frame,
        others @ ..,
    ] = input
    else {
        return Err(INVALID);
    };
    if *duration <= 0.0 || *frame <= 0.0 {
        return Err(INVALID);
    }
    let local = clamp(at - start, 0.0, *duration);
    let split = local > 0.0
        && local < *duration
        && local >= frame - 1e-9
        && duration - local >= frame - 1e-9;
    let after = split || local > duration / 2.0;
    let insertion = if split {
        *at
    } else if after {
        start + duration
    } else {
        *start
    };
    let ripple = *main != 0.0 && *magnet != 0.0;
    let position = if ripple {
        insertion - 0.0002
    } else {
        insertion
    };
    let mut result = vec![
        split as u8 as f64,
        after as u8 as f64,
        position,
        local,
        insertion + 2.0,
    ];
    if !ripple {
        for &[index, clip_start] in others.as_chunks::<2>().0 {
            if !(index == *source_index && after) && clip_start >= insertion - 0.001 {
                result.extend([index, clip_start + 2.0]);
            }
        }
    }
    Ok(result)
}

fn detach_plan(mut input: Input<'_>) -> ResultData {
    let &[start, duration] = input.take(2)? else {
        return Err(INVALID);
    };
    let track_count = input.count()?;
    let clip_count = input.count()?;
    let tracks = input.records::<2>(track_count)?;
    let occupied: Vec<_> = input
        .records::<3>(clip_count)?
        .iter()
        .map(|&[track, start, duration]| Occupied {
            track,
            start,
            duration,
        })
        .collect();
    let track = tracks.iter().enumerate().find(|&(index, &[audio, lock])| {
        audio != 0.0 && lock == 0.0 && !has_overlap(&occupied, index as f64, start, duration)
    });
    Ok(vec![track.map_or(-1.0, |(index, _)| index as f64)])
}

fn compound_plan(mut input: Input<'_>) -> ResultData {
    let clip_count = input.count()?;
    let selected_count = input.count()?;
    let layer_count = input.count()?;
    let clips = input.records::<3>(clip_count)?;
    let selected = input.records::<2>(selected_count)?;
    let layers = input.records::<3>(layer_count)?;
    let mut selected_clips = Vec::new();
    let mut included = vec![false; clip_count];
    let mut start = f64::INFINITY;
    let mut end = f64::NEG_INFINITY;
    let mut on_main = false;
    for &[index, locked] in selected {
        if locked != 0.0 {
            continue;
        }
        if index < 0.0 || index.fract() != 0.0 {
            return Err(INVALID);
        }
        let index = index as usize;
        let &[clip_start, duration, main] = clips.get(index).ok_or(INVALID)?;
        included[index] = true;
        selected_clips.push(index);
        start = start.min(clip_start);
        end = end.max(clip_start + duration);
        on_main |= main != 0.0;
    }
    if selected_clips.is_empty() {
        return Err(REJECTED);
    }
    let mut selected_layers = Vec::new();
    for (index, &[layer_start, duration, full]) in layers.iter().enumerate() {
        if full == 0.0 {
            selected_layers.push(index);
            start = start.min(layer_start);
            end = end.max(layer_start + duration);
        }
    }
    if on_main {
        for (index, &[clip_start, duration, main]) in clips.iter().enumerate() {
            if main != 0.0
                && !included[index]
                && clip_start >= start - 1e-3
                && clip_start + duration <= end + 1e-3
            {
                selected_clips.push(index);
            }
        }
    }

    let mut result = vec![start, end, selected_clips.len() as f64];
    for index in selected_clips {
        result.extend([index as f64, clips[index][0] - start]);
    }
    for index in selected_layers {
        result.extend([index as f64, layers[index][0] - start]);
    }
    Ok(result)
}

fn expand_compound_plan(mut input: Input<'_>) -> ResultData {
    let &[start, source_in, duration] = input.take(3)? else {
        return Err(INVALID);
    };
    let clip_count = input.count()?;
    let layer_count = input.count()?;
    let clips = input.records::<2>(clip_count)?;
    let layers = input.take(layer_count)?;
    let shift = start - source_in;
    let end = start + duration;
    let mut result = vec![0.0];
    for (index, &[local_start, duration]) in clips.iter().enumerate() {
        let time = local_start + shift;
        if time + duration > start + 1e-3 && time < end - 1e-3 {
            result[0] += 1.0;
            result.extend([index as f64, time]);
        }
    }
    result.extend(layers.iter().map(|local_start| local_start + shift));
    Ok(result)
}

#[derive(Default)]
struct State {
    input: Vec<f64>,
    output: Vec<f64>,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_input(length: usize) -> usize {
    if length > MAX_RECORD_VALUES {
        return 0;
    }
    STATE.with_borrow_mut(|state| {
        state.input.resize(length, 0.0);
        state.input.as_mut_ptr() as usize
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_run(command: u32) -> i32 {
    STATE.with_borrow_mut(|state| {
        let data = &state.input;
        if !data.iter().all(|value| value.is_finite()) {
            return INVALID;
        }
        let result = match command {
            0 => clip_split(Input(data)),
            1 => compact(data),
            2 => trim(data),
            3 => move_items(data),
            4 => split_key_command(Input(data)),
            5 => removal_plan(data),
            6 => clipboard_plan(data),
            7 => paste_plan(Input(data)),
            8 => duplicate_plan(data),
            9 => history_plan(data),
            10 => freeze_plan(data),
            11 => detach_plan(Input(data)),
            12 => compound_plan(Input(data)),
            13 => expand_compound_plan(Input(data)),
            _ => Err(INVALID),
        };
        match result {
            Ok(output) => {
                state.output = output;
                state.output.len() as i32
            }
            Err(status) => status,
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn edit_output() -> usize {
    STATE.with_borrow(|state| state.output.as_ptr() as usize)
}
