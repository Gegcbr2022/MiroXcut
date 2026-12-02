# FFmpeg for Windows x64

MiroXcut invokes FFmpeg as a separate command-line program for video export. It distributes the unmodified FFmpeg 8.1 LGPL shared build listed below. Copyright (c) 2000–2026 the FFmpeg developers. This build uses GNU LGPL version 3 or later. The portable EXE extracts the FFmpeg executable and its shared DLLs into its runtime folder. FFmpeg's license and exact configure flags are included alongside this notice as `FFmpeg-LGPLv3.txt`, `FFmpeg-GPLv3.txt` and `FFmpeg-build.txt`. The source of MiroXcut is MIT-licensed.

## Binary and corresponding sources

- [Original Windows x64 shared FFmpeg binary](https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1.zip), SHA-256 `ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e`.
- [FFmpeg source at the exact binary revision](https://github.com/FFmpeg/FFmpeg/tree/945159fc5ba05803b630b64bfe62ace6d50b85ad).
- [FFmpeg-Builds recipe for the exact build revision](https://github.com/FFmpeg-Builds/FFmpeg-Builds/tree/c749f2e6531ef8ff4b83c5babe7af739d5243aa6). The `scripts.d` recipes identify the source and pinned version of each built dependency and include the patches applied by the builder. The project documents its build tooling and supported variants. Use the `win64 lgpl-shared 8.1` variant.
- [Build run for the distributed binary](https://github.com/FFmpeg-Builds/FFmpeg-Builds/actions/runs/46415929005).
- [OpenH264 source at the exact revision used by that recipe](https://github.com/cisco/openh264/tree/1bca62311e447fd9c39fc93de2c4b96cd5ce971c). Its notice is included as `OpenH264-BSD-2-Clause.txt`.
- The corresponding FFmpeg source and the exact build recipe are available as `MiroXcut-FFmpeg-Windows-x64-Source.zip` on the same [MiroXcut Releases page](https://github.com/Gegcbr2022/MiroXcut/releases) as the portable application.
