use super::*;
use base64::prelude::{BASE64_STANDARD, Engine};
use std::{fs, io::Cursor};
use tempfile::tempdir;

// 允许重复或非法名称，供上层测试构造坏包。固定时间为 1980-01-01。
pub(in crate::storage::backup) fn zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let mut archive = Vec::new();
    let mut central = Vec::new();
    for &(name, data) in entries {
        let start = u32::try_from(archive.len()).unwrap();
        let size = u32::try_from(data.len()).unwrap().to_le_bytes();
        let mut common = [0_u8; 26];
        common[0] = 20;
        common[8] = 33;
        common[10..14].copy_from_slice(&crc32fast::hash(data).to_le_bytes());
        common[14..18].copy_from_slice(&size);
        common[18..22].copy_from_slice(&size);
        common[22..24].copy_from_slice(&u16::try_from(name.len()).unwrap().to_le_bytes());
        archive.extend_from_slice(b"PK\x03\x04");
        archive.extend_from_slice(&common);
        archive.extend_from_slice(name.as_bytes());
        archive.extend_from_slice(data);
        central.extend_from_slice(b"PK\x01\x02\x14\x03");
        central.extend_from_slice(&common);
        central.extend_from_slice(&[0; 6]);
        central.extend_from_slice(&0x81a4_0000_u32.to_le_bytes());
        central.extend_from_slice(&start.to_le_bytes());
        central.extend_from_slice(name.as_bytes());
    }
    let offset = u32::try_from(archive.len()).unwrap();
    let count = u16::try_from(entries.len()).unwrap().to_le_bytes();
    archive.extend_from_slice(&central);
    archive.extend_from_slice(b"PK\x05\x06\0\0\0\0");
    archive.extend_from_slice(&count);
    archive.extend_from_slice(&count);
    archive.extend_from_slice(&u32::try_from(central.len()).unwrap().to_le_bytes());
    archive.extend_from_slice(&offset.to_le_bytes());
    archive.extend_from_slice(&[0; 2]);
    archive
}

#[test]
fn reads_a_stored_file_produced_by_python_zipfile() {
    // Python zipfile.ZipFile.writestr(ZipInfo("library.json"), b"123456789")
    let data = BASE64_STANDARD
        .decode(concat!(
            "UEsDBBQAAAAAAAAAIQAmOfTLCQAAAAkAAAAMAAAAbGlicmFyeS5qc29uMTIzNDU2Nzg5",
            "UEsBAhQDFAAAAAAAAAAhACY59MsJAAAACQAAAAwAAAAAAAAAAAAAAIABAAAAAGxpYnJh",
            "cnkuanNvblBLBQYAAAAAAQABADoAAAAzAAAAAAA="
        ))
        .unwrap();
    let dir = tempdir().unwrap();
    let path = dir.path().join("snapshot.zip");
    fs::write(&path, data).unwrap();
    let mut archive = Archive::open(fs::File::open(path).unwrap()).unwrap();
    assert_eq!(archive.len(), 1);
    assert_eq!(archive.size("library.json").unwrap(), 9);
    assert_eq!(archive.size("manifest.json"), Err(MissingEntry));
    let mut bytes = Vec::new();
    archive.copy("library.json", &mut bytes).unwrap();
    assert_eq!(bytes, b"123456789");
}

#[test]
fn copies_only_the_named_entry_and_detects_corrupt_payloads() {
    let name = format!("objects/{}", "f".repeat(64));
    let data = vec![5; 160_000];
    let mut bytes = zip(&[("manifest.json", b"{}"), (&name, &data)]);
    bytes[43] ^= 1;
    let mut archive = Archive::open(Cursor::new(bytes)).unwrap();
    let mut out = Vec::new();
    archive.copy(&name, &mut out).unwrap();
    assert_eq!(out, data);
    assert_eq!(
        archive.copy("manifest.json", &mut io::sink()),
        Err(Integrity)
    );
    assert_eq!(archive.copy("missing", &mut io::sink()), Err(MissingEntry));
    assert_eq!(
        archive.copy(&name, &mut [0; 8].as_mut_slice()),
        Err(BackupError::Io)
    );
    archive.copy(&name, &mut io::sink()).unwrap();
}

#[test]
fn rejects_duplicate_names_and_noncanonical_paths() {
    let repeated = zip(&[("library.json", b"a"), ("library.json", b"b")]);
    assert!(Archive::open(Cursor::new(repeated)).is_err());
    for name in [
        "",
        "manifest.JSON",
        "library.json\0",
        "../library.json",
        "C:/library.json",
        "/library.json",
        "objects/",
        "objects\\book",
        "objects/./book",
        "objects//book",
        "objects/../book",
        "未知文件",
        &format!("objects/{}", "F".repeat(64)),
    ] {
        assert!(
            Archive::open(Cursor::new(zip(&[(name, b"x")]))).is_err(),
            "{name:?}"
        );
    }
}

// 该样本的本地条目是 30 + 12 + 4 字节，中央目录是 46 + 12 字节。
const CENTRAL: usize = 46;
const END: usize = CENTRAL + 58;
fn single() -> Vec<u8> {
    zip(&[("library.json", b"book")])
}

#[test]
fn rejects_inconsistent_headers_and_unsupported_record_fields() {
    let complete = single();
    let central_fields = [0, 5, 30, 32, 34, 37, 42].map(|offset| CENTRAL + offset);
    // 逐字节修改本地头和名称、中央目录独有字段、目录结束记录。
    for offset in (0..42).chain(central_fields).chain(END..complete.len()) {
        let mut bytes = complete.clone();
        bytes[offset] ^= 1;
        assert!(
            Archive::open(Cursor::new(bytes)).is_err(),
            "offset {offset}"
        );
    }
    for size in 0..complete.len() {
        assert!(
            Archive::open(Cursor::new(&complete[..size])).is_err(),
            "size {size}"
        );
    }
    let mut trailing = complete;
    trailing.push(0);
    assert!(Archive::open(Cursor::new(trailing)).is_err());
}

#[test]
fn rejects_encryption_compression_zip64_and_special_files_even_if_headers_agree() {
    for (offset, value) in [(4, 45_u16), (6, 1), (6, 8), (6, 64), (6, 0x2000), (8, 8)] {
        let mut bytes = single();
        for start in [offset, CENTRAL + offset + 2] {
            bytes[start..start + 2].copy_from_slice(&value.to_le_bytes());
        }
        assert!(
            Archive::open(Cursor::new(bytes)).is_err(),
            "field {offset}, value {value}"
        );
    }
    for attributes in [
        0xa000_0000_u32,
        0x4000_0000,
        0x2000_0000,
        0x1000_0000,
        0x10,
        0x40,
        0x400,
    ] {
        let mut bytes = single();
        bytes[CENTRAL + 38..CENTRAL + 42].copy_from_slice(&attributes.to_le_bytes());
        assert!(
            Archive::open(Cursor::new(bytes)).is_err(),
            "attributes {attributes:x}"
        );
    }
}

#[test]
fn rejects_gaps_and_overlap_between_otherwise_consistent_entries() {
    let bytes = zip(&[("library.json", b"book"), ("manifest.json", b"x")]);
    let directory = CENTRAL + 30 + 13 + 1;
    for length in [3_u32, 5] {
        let mut changed = bytes.clone();
        for start in [18, 22, directory + 20, directory + 24] {
            changed[start..start + 4].copy_from_slice(&length.to_le_bytes());
        }
        assert!(
            Archive::open(Cursor::new(changed)).is_err(),
            "length {length}"
        );
    }
}

#[test]
fn rejects_oversized_archives_and_counts_before_allocating() {
    let file = tempfile::tempfile().unwrap();
    file.set_len(MAX_ARCHIVE_BYTES).unwrap();
    assert!(matches!(Archive::open(&file), Err(InvalidArchive)));
    file.set_len(MAX_ARCHIVE_BYTES + 1).unwrap();
    assert!(matches!(
        Archive::open(file),
        Err(BackupError::LimitExceeded)
    ));
    let names: Vec<_> = (0..=MAX_ENTRIES)
        .map(|id| format!("objects/{id:064x}"))
        .collect();
    let entries: Vec<_> = names
        .iter()
        .map(|name| (name.as_str(), b"x".as_slice()))
        .collect();
    let max = Archive::open(Cursor::new(zip(&entries[..MAX_ENTRIES]))).unwrap();
    assert_eq!(max.len(), MAX_ENTRIES);
    let bytes = zip(&entries);
    assert!(matches!(
        Archive::open(Cursor::new(bytes)),
        Err(BackupError::LimitExceeded)
    ));
}

// 在稀疏文件中只写两端记录。索引阶段不读取原件内容。
fn sparse_object(name: &str, size: u32) -> fs::File {
    let mut bytes = zip(&[(name, b"a")]);
    let start = 30 + name.len();
    let directory = start + 1;
    let end = directory + 46 + name.len();
    for at in [18, 22, directory + 20, directory + 24] {
        bytes[at..at + 4].copy_from_slice(&size.to_le_bytes());
    }
    let offset = u32::try_from(start).unwrap() + size;
    bytes[end + 16..end + 20].copy_from_slice(&offset.to_le_bytes());
    let mut file = tempfile::tempfile().unwrap();
    file.write_all(&bytes[..start]).unwrap();
    file.seek(SeekFrom::Start(u64::from(offset))).unwrap();
    file.write_all(&bytes[directory..]).unwrap();
    file
}

#[test]
fn limits_each_object_before_reading_its_bytes() {
    let name = format!("objects/{}", "a".repeat(64));
    let max = u32::try_from(MAX_OBJECT_BYTES).unwrap();
    let archive = Archive::open(sparse_object(&name, max)).unwrap();
    assert_eq!(archive.size(&name), Ok(MAX_OBJECT_BYTES));
    assert!(matches!(
        Archive::open(sparse_object(&name, max + 1)),
        Err(LimitExceeded)
    ));
    assert!(Archive::open(Cursor::new(zip(&[(&name, b"")]))).is_err());
}
