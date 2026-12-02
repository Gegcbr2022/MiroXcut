#![cfg(any(test, target_arch = "wasm32"))]

const VALUES: usize = 191;
const MAX_PASSES: usize = 64;

// Shader scalars, center, three vec4 parameter blocks, then 40 motion samples.
const DEFAULTS: [f32; 31] = [
    0.0, 1.0, 0.0, 0.0, 0.0, 0.1, 1.0, 2.0, 0.0, 0.0, 0.0, 0.1, 1.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
];

fn pass_target(index: usize, count: usize) -> u32 {
    if index + 1 == count {
        0 // The final pass paints the visible WebGL framebuffer.
    } else {
        1 + (index % 2) as u32
    }
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use std::cell::RefCell;

    thread_local! {
        static UNIFORMS: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
    }

    #[link(wasm_import_module = "miro_gpu")]
    unsafe extern "C" {
        fn begin(width: u32, height: u32, scratch_count: u32) -> u32;
        fn draw(index: u32, input: u32, target: u32, values: *const f32) -> u32;
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn gpu_uniform_width() -> usize {
        VALUES
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn gpu_max_passes() -> usize {
        MAX_PASSES
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn gpu_uniforms(count: usize) -> *mut f32 {
        if !(1..=MAX_PASSES).contains(&count) {
            return std::ptr::null_mut();
        }
        UNIFORMS.with_borrow_mut(|values| {
            values.clear();
            values.resize(count * VALUES, 0.0);
            for pass in values.as_chunks_mut::<VALUES>().0 {
                pass[..DEFAULTS.len()].copy_from_slice(&DEFAULTS);
            }
            values.as_mut_ptr()
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn gpu_render(width: u32, height: u32, count: usize) -> u32 {
        if width == 0 || height == 0 || !(1..=MAX_PASSES).contains(&count) {
            return 0;
        }
        UNIFORMS.with_borrow(|values| {
            if values.len() != count * VALUES {
                return 0;
            }
            // The browser callbacks use the current canvas and execute synchronously.
            if unsafe { begin(width, height, (count - 1).min(2) as u32) } == 0 {
                return 0;
            }
            let mut input = 0;
            for (index, uniforms) in values.as_chunks::<VALUES>().0.iter().enumerate() {
                let target = pass_target(index, count);
                if unsafe { draw(index as u32, input, target, uniforms.as_ptr()) } == 0 {
                    return 0;
                }
                input = target;
            }
            1
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_last_pass_directly_to_the_surface_and_never_reads_its_destination() {
        assert_eq!(VALUES, DEFAULTS.len() + 160);
        for count in 1..=MAX_PASSES {
            let mut input = 0;
            for index in 0..count {
                let target = pass_target(index, count);
                assert_eq!(target == 0, index + 1 == count);
                if target != 0 {
                    assert_ne!(input, target, "feedback in pass {index} of {count}");
                }
                input = target;
            }
        }
    }
}
