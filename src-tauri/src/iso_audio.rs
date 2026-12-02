use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;

pub(crate) struct IsoAudioEdit {
    pub(crate) media_start: u64,
    pub(crate) segment_duration: u64,
    pub(crate) movie_timescale: u32,
}

#[derive(Clone, Copy)]
struct Atom {
    kind: [u8; 4],
    data: u64,
    end: u64,
}

fn invalid(message: &'static str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

fn field<const N: usize>(file: &mut File, atom: Atom, offset: u64) -> io::Result<[u8; N]> {
    let start = atom
        .data
        .checked_add(offset)
        .ok_or_else(|| invalid("Invalid MP4 offset"))?;
    if start > atom.end || (N as u64) > atom.end - start {
        return Err(invalid("Truncated MP4 metadata"));
    }
    let mut bytes = [0; N];
    file.seek(SeekFrom::Start(start))?;
    file.read_exact(&mut bytes)?;
    Ok(bytes)
}

fn next_atom(file: &mut File, start: u64, end: u64) -> io::Result<Option<Atom>> {
    if start == end {
        return Ok(None);
    }
    let boundary = Atom {
        kind: *b"none",
        data: start,
        end,
    };
    let header = field::<8>(file, boundary, 0)?;
    let kind = header[4..].try_into().unwrap();
    let short_size = u32::from_be_bytes(header[..4].try_into().unwrap());
    let (size, header_size) = match short_size {
        0 => (end - start, 8),
        1 => (u64::from_be_bytes(field::<8>(file, boundary, 8)?), 16),
        size => (u64::from(size), 8),
    };
    if size < header_size || size > end - start {
        return Err(invalid("Invalid MP4 atom size"));
    }
    Ok(Some(Atom {
        kind,
        data: start + header_size,
        end: start + size,
    }))
}

fn find(file: &mut File, parent: Atom, kind: [u8; 4]) -> io::Result<Option<Atom>> {
    let mut cursor = parent.data;
    while let Some(atom) = next_atom(file, cursor, parent.end)? {
        if atom.kind == kind {
            return Ok(Some(atom));
        }
        cursor = atom.end;
    }
    Ok(None)
}

fn header_field(file: &mut File, atom: Atom) -> io::Result<u32> {
    let offset = match field::<1>(file, atom, 0)?[0] {
        0 => 12,
        1 => 20,
        _ => return Err(invalid("Unsupported MP4 header version")),
    };
    Ok(u32::from_be_bytes(field(file, atom, offset)?))
}

fn edit(file: &mut File, list: Atom, movie_timescale: u32) -> io::Result<Option<IsoAudioEdit>> {
    match u32::from_be_bytes(field(file, list, 4)?) {
        0 => return Ok(None),
        1 => {}
        _ => return Err(invalid("Multiple MP4 audio edits need the WebView decoder")),
    }
    let (segment_duration, media_start, rate_offset) = match field::<1>(file, list, 0)?[0] {
        0 => (
            u64::from(u32::from_be_bytes(field(file, list, 8)?)),
            i64::from(i32::from_be_bytes(field(file, list, 12)?)),
            16,
        ),
        1 => (
            u64::from_be_bytes(field(file, list, 8)?),
            i64::from_be_bytes(field(file, list, 16)?),
            24,
        ),
        _ => return Err(invalid("Unsupported MP4 edit list version")),
    };
    if movie_timescale == 0
        || segment_duration == 0
        || media_start < 0
        || field::<4>(file, list, rate_offset)? != [0, 1, 0, 0]
    {
        return Err(invalid("Unsupported MP4 audio edit"));
    }
    Ok(Some(IsoAudioEdit {
        media_start: media_start as u64,
        segment_duration,
        movie_timescale,
    }))
}

fn find_edit(path: &Path, track_id: u32) -> io::Result<Option<IsoAudioEdit>> {
    let mut file = File::open(path)?;
    let root = Atom {
        kind: *b"root",
        data: 0,
        end: file.metadata()?.len(),
    };
    let movie =
        find(&mut file, root, *b"moov")?.ok_or_else(|| invalid("Missing MP4 movie metadata"))?;
    let mut cursor = movie.data;
    while let Some(track) = next_atom(&mut file, cursor, movie.end)? {
        cursor = track.end;
        if track.kind != *b"trak" {
            continue;
        }
        let header =
            find(&mut file, track, *b"tkhd")?.ok_or_else(|| invalid("Missing MP4 track header"))?;
        if header_field(&mut file, header)? != track_id {
            continue;
        }
        let Some(edits) = find(&mut file, track, *b"edts")? else {
            return Ok(None);
        };
        let list =
            find(&mut file, edits, *b"elst")?.ok_or_else(|| invalid("Missing MP4 edit list"))?;
        let movie_header =
            find(&mut file, movie, *b"mvhd")?.ok_or_else(|| invalid("Missing MP4 movie header"))?;
        let timescale = header_field(&mut file, movie_header)?;
        return edit(&mut file, list, timescale);
    }
    Err(invalid("MP4 audio track metadata was not found"))
}

pub(crate) fn read_edit(path: &Path, track_id: u32) -> Result<Option<IsoAudioEdit>, String> {
    find_edit(path, track_id)
        .map_err(|error| format!("Не удалось учесть задержку аудио MP4. {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn atom(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut boxed = ((data.len() + 8) as u32).to_be_bytes().to_vec();
        boxed.extend_from_slice(kind);
        boxed.extend_from_slice(data);
        boxed
    }

    fn header(kind: &[u8; 4], value: u32, long: bool) -> Vec<u8> {
        let index = if long { 20 } else { 12 };
        let mut data = vec![0; index + 4];
        data[0] = u8::from(long);
        data[index..].copy_from_slice(&value.to_be_bytes());
        atom(kind, &data)
    }

    fn fixture(list: Option<Vec<u8>>) -> tempfile::NamedTempFile {
        let mut audio = header(b"tkhd", 2, true);
        if let Some(list) = list {
            audio.extend_from_slice(&atom(b"edts", &atom(b"elst", &list)));
        }
        let mut movie = header(b"mvhd", 1000, false);
        movie.extend_from_slice(&atom(b"trak", &header(b"tkhd", 1, false)));
        movie.extend_from_slice(&atom(b"trak", &audio));
        let mut file = tempfile::NamedTempFile::new().unwrap();
        file.write_all(&atom(b"mdat", &[0; 48])).unwrap();
        file.write_all(&atom(b"moov", &movie)).unwrap();
        file
    }

    fn list(long: bool, count: u32) -> Vec<u8> {
        let mut data = vec![u8::from(long), 0, 0, 0];
        data.extend_from_slice(&count.to_be_bytes());
        if long {
            data.extend_from_slice(&8000u64.to_be_bytes());
            data.extend_from_slice(&1024i64.to_be_bytes());
        } else {
            data.extend_from_slice(&8000u32.to_be_bytes());
            data.extend_from_slice(&1024i32.to_be_bytes());
        }
        data.extend_from_slice(&[0, 1, 0, 0]);
        data
    }

    #[test]
    fn reads_both_mp4_edit_versions_from_the_requested_track() {
        for long in [false, true] {
            let file = fixture(Some(list(long, 1)));
            let trim = read_edit(file.path(), 2).unwrap().unwrap();
            assert_eq!(
                (
                    trim.media_start,
                    trim.segment_duration,
                    trim.movie_timescale
                ),
                (1024, 8000, 1000)
            );
            assert!(read_edit(file.path(), 1).unwrap().is_none());
        }
    }

    #[test]
    fn ignores_an_absent_edit_and_rejects_complex_or_truncated_edits() {
        assert!(read_edit(fixture(None).path(), 2).unwrap().is_none());
        assert!(read_edit(fixture(Some(list(false, 2))).path(), 2).is_err());
        assert!(read_edit(fixture(Some(list(true, 1)[..14].to_vec())).path(), 2).is_err());
    }
}
