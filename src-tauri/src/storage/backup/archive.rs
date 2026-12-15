//! 只读 ZIP32 STORE 容器。索引只记录已核对的字节范围，不把包内文件名作为磁盘路径。
use std::collections::BTreeMap;
use std::io::{self, Read, Seek, SeekFrom, Write};

use super::super::assets::valid_digest;
use super::{BackupError, MAX_ARCHIVE_BYTES, MAX_ENTRIES, MAX_OBJECT_BYTES};
use BackupError::{Integrity, InvalidArchive, LimitExceeded, MissingEntry};

#[cfg(test)]
#[path = "archive_tests.rs"]
pub(super) mod tests;

pub(super) struct Archive<R> {
    reader: R,
    entries: BTreeMap<String, Entry>,
}

struct Entry {
    offset: u64,
    size: u64,
    crc: u32,
}

// 下标都是 ZIP 固定头内的字段位置，先读满固定头，再解析字段。
fn word(header: &[u8], i: usize) -> u16 {
    u16::from_le_bytes([header[i], header[i + 1]])
}

fn dword(header: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([header[i], header[i + 1], header[i + 2], header[i + 3]])
}

fn read_at<const N: usize>(reader: &mut (impl Read + Seek), start: u64) -> io::Result<[u8; N]> {
    let mut bytes = [0; N];
    reader.seek(SeekFrom::Start(start))?;
    reader.read_exact(&mut bytes)?;
    Ok(bytes)
}

fn advance(start: u64, size: u64, limit: u64) -> Result<u64, BackupError> {
    start
        .checked_add(size)
        .filter(|&end| end <= limit)
        .ok_or(InvalidArchive)
}

fn check_header(header: &[u8; 46]) -> Result<(), BackupError> {
    // 仅接受 DOS/Unix 普通文件。兼容未设置文件类型位的 Python ZipInfo。
    let unix_type = word(header, 40) >> 12;
    let dos_attributes = word(header, 38);
    if header[..4] != *b"PK\x01\x02"
        || !matches!(header[5], 0 | 3)
        || !matches!(unix_type, 0 | 8)
        || dos_attributes & !0x27 != 0
        || word(header, 36) > 1
        || !matches!(word(header, 6), 10 | 20)
        || !matches!(word(header, 8), 0 | 0x0800) // 仅允许 UTF-8 标志
        || word(header, 10) != 0
        || dword(header, 20) != dword(header, 24)
        // 禁止扩展字段、注释和分卷
        || header[30..36] != [0; 6]
    {
        return Err(InvalidArchive);
    }
    Ok(())
}

fn read_name(reader: &mut impl Read, len: u16) -> Result<String, BackupError> {
    // 最长的名称是 objects/ 加 64 字节小写摘要。
    if len > 72 {
        return Err(InvalidArchive);
    }
    let mut bytes = vec![0; usize::from(len)];
    reader.read_exact(&mut bytes)?;
    let name = String::from_utf8(bytes).map_err(|_| InvalidArchive)?;
    if !matches!(
        name.as_str(),
        "manifest.json" | "manifest.sha256" | "library.json"
    ) && !name.strip_prefix("objects/").is_some_and(valid_digest)
    {
        return Err(InvalidArchive);
    }
    Ok(name)
}

impl<R: Read + Seek> Archive<R> {
    pub(super) fn open(mut reader: R) -> Result<Self, BackupError> {
        let len = reader.seek(SeekFrom::End(0))?;
        if len > MAX_ARCHIVE_BYTES {
            return Err(LimitExceeded);
        }
        let end = len.checked_sub(22).ok_or(InvalidArchive)?;
        let footer = read_at::<22>(&mut reader, end)?;
        let count = usize::from(word(&footer, 10));
        let directory = u64::from(dword(&footer, 16));
        if footer[..8] != *b"PK\x05\x06\0\0\0\0"
            || word(&footer, 8) != word(&footer, 10)
            || word(&footer, 20) != 0
            || directory.checked_add(u64::from(dword(&footer, 12))) != Some(end)
        {
            return Err(InvalidArchive);
        }
        if count > MAX_ENTRIES {
            return Err(LimitExceeded);
        }
        let mut cursor = directory;
        let mut entries = BTreeMap::new();
        let mut spans = Vec::with_capacity(count);
        for _ in 0..count {
            let header = read_at::<46>(&mut reader, cursor)?;
            check_header(&header)?;
            let name_len = word(&header, 28);
            cursor = advance(cursor, 46 + u64::from(name_len), end)?;
            let name = read_name(&mut reader, name_len)?;
            let start = u64::from(dword(&header, 42));
            let offset = advance(start, 30 + u64::from(name_len), directory)?;
            let size = u64::from(dword(&header, 24));
            if size > MAX_OBJECT_BYTES {
                return Err(LimitExceeded);
            }
            if size == 0 {
                return Err(InvalidArchive);
            }
            spans.push((start, advance(offset, size, directory)?));
            let local = read_at::<30>(&mut reader, start)?;
            // 两处从版本到扩展长度的 26 字节、后续的名称都必须逐字节相同。
            if local[..4] != *b"PK\x03\x04"
                || local[4..] != header[6..32]
                || read_name(&mut reader, name_len)? != name
            {
                return Err(InvalidArchive);
            }
            let entry = Entry {
                offset,
                size,
                crc: dword(&header, 16),
            };
            if entries.insert(name, entry).is_some() {
                return Err(InvalidArchive);
            }
        }
        // 目录顺序可以与物理顺序不同，但所有本地记录必须连续且恰好覆盖目录前的字节。
        spans.sort_unstable();
        let mut next = 0;
        for (start, stop) in spans {
            if start != next {
                return Err(InvalidArchive);
            }
            next = stop;
        }
        if cursor != end || next != directory {
            return Err(InvalidArchive);
        }
        Ok(Self { reader, entries })
    }

    pub(super) fn len(&self) -> usize {
        self.entries.len()
    }

    pub(super) fn reader_mut(&mut self) -> &mut R {
        &mut self.reader
    }

    pub(super) fn size(&self, name: &str) -> Result<u64, BackupError> {
        self.entries
            .get(name)
            .map(|entry| entry.size)
            .ok_or(MissingEntry)
    }

    /// 校验完成前只写暂存目标。调用方只能在返回成功后使用内容。
    pub(super) fn copy(&mut self, name: &str, out: &mut impl Write) -> Result<(), BackupError> {
        let entry = self.entries.get(name).ok_or(MissingEntry)?;
        self.reader.seek(SeekFrom::Start(entry.offset))?;
        let mut remaining = usize::try_from(entry.size).map_err(|_| LimitExceeded)?;
        let mut buffer = [0; 32 * 1024];
        let mut crc = crc32fast::Hasher::new();
        while remaining > 0 {
            let len = remaining.min(buffer.len());
            let chunk = &mut buffer[..len];
            self.reader.read_exact(chunk)?;
            crc.update(chunk);
            out.write_all(chunk)?;
            remaining -= len;
        }
        if crc.finalize() != entry.crc {
            return Err(Integrity);
        }
        Ok(())
    }
}
