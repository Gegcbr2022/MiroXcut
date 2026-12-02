#[link(wasm_import_module = "miro_canvas")]
unsafe extern "C" {
    fn ctx_reset(target: u32);
    fn draw_canvas(target: u32, source: u32, x: f64, y: f64);
    fn draw_slice(target: u32, y: f64, width: f64, height: f64, offset_x: f64);
    fn fill_rect(target: u32, x: f64, y: f64, width: f64, height: f64, rgb: u32);
    fn set_alpha(target: u32, alpha: f64);
    fn set_blend(target: u32, mode: u32);
    fn set_transform(target: u32, scale: f64, x: f64, y: f64);
    fn set_filter(target: u32, kind: u32, a: f64, b: f64, c: f64, d: f64);
    fn fill_vignette(x: f64, y: f64, start: f64, end: f64, alpha: f64, width: f64, height: f64);
    fn fill_grain(index: u32, z: f64, x: f64, y: f64, width: f64, height: f64);
    fn draw_text(length: u32, x: f64, y: f64, scale: f64, size: f64, stroke: f64, glow: f64);
    fn read_transform(progress: f64, components: *mut f64);
    fn draw_transform(x: f64, y: f64, angle: f64, scale: f64, src_x: f64, src_y: f64, alpha: f64);
}

const OUTPUT: u32 = 0;
const CHANNEL: u32 = 1;
const SLICES: u32 = 2;
const INPUT: u32 = 0;
const BLEND_DIFFERENCE: u32 = 0;
const BLEND_SCREEN: u32 = 1;
const BLEND_LIGHTER: u32 = 2;
const BLEND_MULTIPLY: u32 = 3;
const BLEND_OVERLAY: u32 = 4;
const FILTER_COLOR: u32 = 0;
const FILTER_GLOW: u32 = 1;
const FILTER_BLUR: u32 = 2;

const INVERT: u32 = 0;
const FLASH: u32 = 1;
const STROBE: u32 = 2;
const VIGNETTE: u32 = 3;
const LETTERBOX: u32 = 4;
const RGB_SPLIT: u32 = 5;
const GLITCH: u32 = 6;
const COLOR: u32 = 7;
const GLOW: u32 = 8;
const GAUSSIAN_BLUR: u32 = 9;
const GRAIN: u32 = 10;

#[derive(Clone, Copy)]
struct Frame {
    width: f64,
    height: f64,
}

impl Frame {
    fn scale(self) -> f64 {
        self.width.min(self.height) / 720.0
    }

    fn fill(self, target: u32, rgb: u32) {
        unsafe { fill_rect(target, 0.0, 0.0, self.width, self.height, rgb) };
    }

    fn rgb_split(self, source: u32, dx: f64, dy: f64) {
        let zoom = 1.0 + 2.0 * (dx.abs() + dy.abs()) / self.width.min(self.height);
        unsafe { ctx_reset(OUTPUT) };
        self.fill(OUTPUT, 0);
        unsafe { set_blend(OUTPUT, BLEND_LIGHTER) };
        for (color, x, y) in [
            (0xff0000, dx, dy),
            (0x00ff00, 0.0, 0.0),
            (0x0000ff, -dx, -dy),
        ] {
            unsafe { ctx_reset(CHANNEL) };
            self.fill(CHANNEL, 0);
            unsafe {
                set_transform(
                    CHANNEL,
                    zoom,
                    self.width / 2.0 * (1.0 - zoom) + x,
                    self.height / 2.0 * (1.0 - zoom) + y,
                );
                draw_canvas(CHANNEL, source, 0.0, 0.0);
                ctx_reset(CHANNEL);
                set_blend(CHANNEL, BLEND_MULTIPLY);
            }
            self.fill(CHANNEL, color);
            unsafe {
                ctx_reset(CHANNEL);
                draw_canvas(OUTPUT, CHANNEL, 0.0, 0.0);
            }
        }
        unsafe { ctx_reset(OUTPUT) };
    }

    fn glitch(
        self,
        time: f64,
        mix: f64,
        seed: f64,
        amount: f64,
        slices: f64,
        rate: f64,
        shift: f64,
    ) {
        let step = (time * rate).floor();
        let offset = amount * self.scale() * mix * 3.0;
        copy_input(SLICES);
        for slice in 0..slices.round() as u32 {
            let phase = seed + f64::from(slice) * 7.0;
            if rand(step, phase) > 0.75 {
                continue;
            }
            let y = (rand(step, phase + 1.0) * self.height).floor();
            let height = (self.height - y)
                .min(((0.01 + rand(step, phase + 2.0) * 0.1) * self.height).ceil());
            if height >= 1.0 {
                unsafe {
                    draw_slice(
                        SLICES,
                        y,
                        self.width,
                        height,
                        (rand(step, phase + 3.0) * 2.0 - 1.0) * offset,
                    );
                }
            }
        }
        let rgb = shift * self.scale() * mix;
        self.rgb_split(
            SLICES,
            (rand(step, seed + 99.0) * 2.0 - 1.0) * rgb,
            (rand(step, seed + 98.0) * 2.0 - 1.0) * rgb * 0.3,
        );
    }
}

fn copy_input(target: u32) {
    unsafe {
        ctx_reset(target);
        draw_canvas(target, INPUT, 0.0, 0.0);
    }
}

fn rand(index: f64, seed: f64) -> f64 {
    let value = (index * 127.1 + seed * 311.7).sin() * 43758.5453;
    value - value.floor()
}

fn noise(value: f64, seed: f64) -> f64 {
    (value + seed * 12.9).sin() * 0.5
        + (value * 2.13 + seed * 7.7).sin() * 0.3
        + (value * 4.37 + seed * 3.1).sin() * 0.2
}

#[unsafe(no_mangle)]
pub extern "C" fn render_canvas(
    effect: u32,
    width: f64,
    height: f64,
    time: f64,
    mix: f64,
    seed: f64,
    p0: f64,
    p1: f64,
    p2: f64,
    p3: f64,
) -> i32 {
    let frame = Frame { width, height };
    match effect {
        INVERT | FLASH | STROBE => {
            copy_input(OUTPUT);
            if effect == STROBE && (time * p2).floor() % 2.0 != 0.0 {
                return 1;
            }
            let alpha = (p0 / 100.0 * mix).min(1.0);
            let rgb = if effect == INVERT {
                0xffffff
            } else {
                p1 as u32
            };
            unsafe {
                if effect == INVERT {
                    set_blend(OUTPUT, BLEND_DIFFERENCE);
                }
                set_alpha(OUTPUT, alpha);
            }
            frame.fill(OUTPUT, rgb);
            unsafe { ctx_reset(OUTPUT) };
        }
        VIGNETTE => {
            copy_input(OUTPUT);
            let radius = width.hypot(height) / 2.0;
            unsafe {
                fill_vignette(
                    width / 2.0,
                    height / 2.0,
                    radius * p1 / 100.0 * 0.8,
                    radius,
                    (p0 / 100.0 * mix).min(1.0),
                    width,
                    height,
                );
            }
        }
        LETTERBOX => {
            copy_input(OUTPUT);
            let bar = (p0 / 100.0 * mix).min(1.0) * height * 0.22;
            unsafe {
                fill_rect(OUTPUT, 0.0, 0.0, width, bar, 0);
                fill_rect(OUTPUT, 0.0, height - bar, width, bar, 0);
            }
        }
        RGB_SPLIT => {
            let angle = p1 * std::f64::consts::PI / 180.0;
            let offset = p0 * frame.scale() * mix;
            frame.rgb_split(INPUT, angle.cos() * offset, angle.sin() * offset);
        }
        GLITCH => frame.glitch(time, mix, seed, p0, p1, p2, p3),
        COLOR => unsafe {
            ctx_reset(OUTPUT);
            set_filter(
                OUTPUT,
                FILTER_COLOR,
                (1.0 + p0 / 100.0 * mix).max(0.0),
                (1.0 + p1 / 100.0 * mix).max(0.0),
                (1.0 + p2 / 100.0 * mix).max(0.0),
                p3 * mix,
            );
            draw_canvas(OUTPUT, INPUT, 0.0, 0.0);
            ctx_reset(OUTPUT);
        },
        GLOW => {
            copy_input(OUTPUT);
            unsafe {
                set_blend(OUTPUT, BLEND_SCREEN);
                set_alpha(OUTPUT, (p1 / 100.0 * mix).min(1.0));
                set_filter(
                    OUTPUT,
                    FILTER_GLOW,
                    1.0 + p2 / 40.0,
                    p3 / 100.0,
                    p0 * frame.scale(),
                    0.0,
                );
                draw_canvas(OUTPUT, INPUT, 0.0, 0.0);
                ctx_reset(OUTPUT);
            }
        }
        GAUSSIAN_BLUR => {
            let radius = p0 * frame.scale() * mix;
            // At negligible blur, the original path may use the GPU transform.
            if radius <= 0.1 {
                return 0;
            }
            unsafe { ctx_reset(OUTPUT) };
            frame.fill(OUTPUT, 0);
            unsafe {
                set_filter(OUTPUT, FILTER_BLUR, radius, 0.0, 0.0, 0.0);
                set_transform(
                    OUTPUT,
                    1.0 + radius * 3.0 / width.min(height),
                    width / 2.0,
                    height / 2.0,
                );
                draw_canvas(OUTPUT, INPUT, -width / 2.0, -height / 2.0);
                ctx_reset(OUTPUT);
            }
        }
        GRAIN => {
            copy_input(OUTPUT);
            let frame_number = (time * 24.0).floor();
            unsafe {
                set_blend(OUTPUT, BLEND_OVERLAY);
                set_alpha(OUTPUT, (p0 / 100.0 * mix).min(1.0));
                fill_grain(
                    (frame_number % 3.0) as u32,
                    p1 * frame.scale(),
                    rand(frame_number, 1.0) * 256.0,
                    rand(frame_number, 2.0) * 256.0,
                    width,
                    height,
                );
                ctx_reset(OUTPUT);
            }
        }
        _ => return 0,
    }
    1
}

#[unsafe(no_mangle)]
pub extern "C" fn render_canvas_text(
    width: f64,
    height: f64,
    time: f64,
    mix: f64,
    seed: f64,
    start: f64,
    duration: f64,
    animation: u32,
    length: u32,
    x: f64,
    y: f64,
    size: f64,
    stroke: f64,
    glow: f64,
) -> i32 {
    copy_input(OUTPUT);
    let frame = Frame { width, height };
    let z = frame.scale();
    let elapsed = time - start;
    let mut shown = length;
    let mut scale = 1.0;
    let mut dx = 0.0;
    let mut dy = 0.0;
    match animation {
        1 => {
            let progress = (elapsed / 0.3).min(1.0);
            if progress < 1.0 {
                scale = 0.4 + progress * 0.6 + (progress * std::f64::consts::PI).sin() * 0.25;
            }
        }
        2 => {
            let progress = (elapsed / 0.5).min(1.0);
            scale = 1.0 + (1.0 - progress) * (1.0 - progress) * 1.2;
        }
        3 => {
            dx = noise(time * 32.0, seed) * 12.0 * z;
            dy = noise(time * 32.0, seed + 3.0) * 12.0 * z;
        }
        4 => {
            let end = (f64::from(length) * (elapsed / (duration * 0.5).max(0.2)).min(1.0)).ceil();
            // String.slice interprets a negative endpoint relative to the string's length.
            shown = if end < 0.0 {
                (f64::from(length) + end).max(0.0)
            } else {
                end
            } as u32;
        }
        _ => {}
    }
    if shown == 0 {
        return 1;
    }
    unsafe {
        set_alpha(OUTPUT, mix.min(1.0));
        draw_text(
            shown,
            width * x / 100.0 + dx,
            height * y / 100.0 + dy,
            scale,
            size * z,
            stroke * z * 2.0,
            glow * z,
        );
        ctx_reset(OUTPUT);
    }
    1
}

#[unsafe(no_mangle)]
pub extern "C" fn render_canvas_transform(width: f64, height: f64, count: u32, cover: f64) -> i32 {
    let frame = Frame { width, height };
    let center_x = width / 2.0;
    let center_y = height / 2.0;
    let mut sample = [0.0; 4];
    unsafe { ctx_reset(OUTPUT) };
    frame.fill(OUTPUT, 0);
    for index in 0..count {
        let progress = if count > 1 {
            f64::from(index) / f64::from(count - 1)
        } else {
            0.0
        };
        unsafe {
            read_transform(progress, sample.as_mut_ptr());
            let [offset_x, offset_y, angle, scale] = sample;
            draw_transform(
                center_x + offset_x,
                center_y + offset_y,
                angle,
                scale * cover,
                -center_x,
                -center_y,
                1.0 / (f64::from(index) + 1.0),
            );
        }
    }
    unsafe { ctx_reset(OUTPUT) };
    1
}
