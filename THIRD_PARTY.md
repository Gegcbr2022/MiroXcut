# Third-party notices

MiroXcut includes unmodified Symphonia audio demuxers and decoders under the Mozilla Public License 2.0. The [license text](licenses/Symphonia-MPL-2.0.txt) is included with the application.

The source code for the distributed Symphonia 0.6.1 is available from the [published crates](https://crates.io/crates/symphonia/0.6.1) and in the [upstream repository](https://github.com/pdeljanov/Symphonia). The exact set of linked Symphonia packages and versions is recorded in `src-tauri/Cargo.lock`. The published source archive for each of those packages is also available at `https://static.crates.io/crates/<package>/<package>-<version>.crate`.

The frontend bundles fonts from Fontsource. Their license texts are included alongside the font resources.

The Windows portable build includes FFmpeg as a separate executable. Its LGPL notice, source links and exact build information are in [FFmpeg-NOTICE.md](licenses/FFmpeg-NOTICE.md) and in the portable package.
