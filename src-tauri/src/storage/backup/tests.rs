use std::fs;
use std::io::Cursor;

use serde_json::{Value, json};
use tempfile::tempdir;

use super::archive::tests::zip;
use super::{BackupError::*, *};

const VALID: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.zip");
const BOOK: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/book.txt");
const QUIZ: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/quiz.json");
const LIBRARY: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.json");

fn entry(bytes: &[u8]) -> Value {
    json!({"digest":hash(bytes),"bytes":bytes.len()})
}

fn manifest(library: &[u8]) -> Value {
    json!({
        "format":"pageloop-backup", "formatVersion":1, "schemaVersion":1,
        "backupId":"3ccfd187-2d22-4622-8512-a8b51bb38cba",
        "sourceGeneration":"2b3bb053-94bc-4bb9-8c48-b079fb4219db",
        "createdAt":"2026-12-15T08:00:00Z", "appVersion":"0.1.0",
        "sourceRevision":7, "materialCount":2, "objectCount":2,
        "library":entry(library), "objects":[entry(QUIZ),entry(BOOK)],
        "totalBytes":library.len()+BOOK.len()+QUIZ.len()
    })
}

// SHA 与 ZIP CRC 都重新计算，避免无关字段的校验错误掩盖待测失败。
fn pack(meta: &[u8], library: &[u8], files: &[(&str, &[u8])]) -> Vec<u8> {
    let checksum = hash(meta);
    let mut entries = vec![
        ("manifest.json", meta),
        ("manifest.sha256", checksum.as_bytes()),
        ("library.json", library),
    ];
    entries.extend_from_slice(files);
    zip(&entries)
}

fn packet(meta: &[u8], library: &[u8]) -> Vec<u8> {
    pack(
        meta,
        library,
        &[
            (&format!("objects/{}", hash(BOOK)), BOOK),
            (&format!("objects/{}", hash(QUIZ)), QUIZ),
        ],
    )
}

fn with_library(library: &[u8]) -> Result<BackupReader, BackupError> {
    let bytes = packet(&serde_json::to_vec(&manifest(library)).unwrap(), library);
    BackupReader::open(bytes.as_slice())
}

#[test]
fn accepts_independently_written_stored_zip_with_shared_assets() {
    let mut reader = BackupReader::open(VALID).unwrap();
    let summary = serde_json::to_value(reader.summary()).unwrap();
    assert_eq!(summary["sha256"], hash(VALID));
    assert_eq!(summary["objectCount"], 2);
    assert_eq!(summary["materialCount"], 2);
    assert_eq!(
        summary["totalBytes"],
        LIBRARY.len() + BOOK.len() + QUIZ.len()
    );
    let mut expected: Value = serde_json::from_slice(LIBRARY).unwrap();
    expected["revision"] = json!(7);
    assert_eq!(serde_json::to_value(reader.library()).unwrap(), expected);
    assert_eq!(
        reader.referenced_digests().collect::<Vec<_>>(),
        [hash(BOOK), hash(QUIZ), hash(BOOK), hash(QUIZ)]
    );
    assert_eq!(reader.read_asset(&hash(BOOK)).unwrap(), BOOK);
    assert_eq!(reader.read_asset(&hash(QUIZ)).unwrap(), QUIZ);
    assert_eq!(reader.read_asset("../pageloop.db"), Err(MissingEntry));
    assert_eq!(reader.read_asset(&hash(b"unregistered")), Err(MissingEntry));
}

#[test]
fn pinned_snapshot_does_not_reopen_a_replaced_input_or_touch_the_library() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("snapshot.zip");
    let db = dir.path().join("pageloop.db");
    fs::write(&path, VALID).unwrap();
    fs::write(&db, b"unrelated").unwrap();
    let mut reader = BackupReader::open(File::open(&path).unwrap()).unwrap();
    fs::rename(&path, dir.path().join("previous")).unwrap();
    fs::write(&path, b"replacement").unwrap();
    assert_eq!(reader.read_asset(&hash(BOOK)).unwrap(), BOOK);
    drop(reader);
    assert_eq!(fs::read(&path).unwrap(), b"replacement");
    assert_eq!(fs::read(&db).unwrap(), b"unrelated");
    assert_eq!(fs::read(dir.path().join("previous")).unwrap(), VALID);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 3);
}

#[test]
fn empty_library_preserves_next_id_and_zero_revision_can_have_books() {
    let data = br#"{"version":1,"nextMaterialId":31,"materials":[]}"#;
    let mut empty = manifest(data);
    empty["materialCount"] = json!(0);
    empty["objectCount"] = json!(0);
    empty["objects"] = json!([]);
    empty["totalBytes"] = json!(data.len());
    let bytes = pack(&serde_json::to_vec(&empty).unwrap(), data, &[]);
    let reader = BackupReader::open(&bytes[..]).unwrap();
    assert_eq!(
        serde_json::to_value(reader.library()).unwrap()["nextMaterialId"],
        31
    );
    let mut migrated = manifest(LIBRARY);
    migrated["sourceRevision"] = json!(0);
    let bytes = packet(&serde_json::to_vec(&migrated).unwrap(), LIBRARY);
    assert_eq!(
        BackupReader::open(&bytes[..])
            .unwrap()
            .referenced_digests()
            .count(),
        4
    );
}

#[test]
fn semantic_fixtures_reach_the_business_reader_with_their_exact_bytes() {
    // 这两包在 TS 试读层必须失败，不能因容器损坏而提前失败。
    for (archive, json) in [
        (
            &include_bytes!("../../../../tests/fixtures/backup-v1/invalid-question.zip")[..],
            &include_bytes!("../../../../tests/fixtures/backup-v1/invalid-question.json")[..],
        ),
        (
            &include_bytes!("../../../../tests/fixtures/backup-v1/invalid-range.zip")[..],
            &include_bytes!("../../../../tests/fixtures/backup-v1/invalid-range.json")[..],
        ),
    ] {
        let mut source = BackupReader::open(archive).unwrap();
        let mut expected: Value = serde_json::from_slice(json).unwrap();
        expected["revision"] = json!(7);
        assert_eq!(serde_json::to_value(source.library()).unwrap(), expected);
        assert_eq!(source.read_asset(&hash(BOOK)).unwrap(), BOOK);
        assert_eq!(source.read_asset(&hash(QUIZ)).unwrap(), QUIZ);
    }
}

#[test]
fn rejects_bad_checksums_even_with_correct_zip_crc() {
    let meta = serde_json::to_vec(&manifest(LIBRARY)).unwrap();
    let bad = zip(&[
        ("manifest.json", &meta),
        ("manifest.sha256", &*b"0".repeat(64)),
    ]);
    assert_eq!(BackupReader::open(bad.as_slice()).err(), Some(Integrity));
    let mut changed = LIBRARY.to_vec();
    changed[1] = b' ';
    assert_eq!(
        BackupReader::open(&packet(&meta, &changed)[..]).err(),
        Some(Integrity)
    );
    let mut swapped = BOOK.to_vec();
    swapped[0] ^= 1;
    let bytes = pack(
        &meta,
        LIBRARY,
        &[
            (&format!("objects/{}", hash(BOOK)), &swapped),
            (&format!("objects/{}", hash(QUIZ)), QUIZ),
        ],
    );
    assert_eq!(BackupReader::open(bytes.as_slice()).err(), Some(Integrity));
}

#[test]
fn manifest_versions_identity_timestamp_and_totals_are_mandatory() {
    for (key, value, expected) in [
        ("format", json!("other"), InvalidManifest),
        ("formatVersion", json!(2), UnsupportedVersion),
        ("schemaVersion", json!(3), UnsupportedVersion),
        (
            "backupId",
            json!("3ccfd187-2d22-1622-8512-a8b51bb38cba"),
            InvalidManifest,
        ),
        (
            "sourceGeneration",
            json!("3ccfd187-2d22-4622-8512-a8b51bb38cba"),
            InvalidManifest,
        ),
        ("createdAt", json!("2026-02-30T10:12:00Z"), InvalidManifest),
        (
            "createdAt",
            json!("2026-12-01T10:12:00+08:00"),
            InvalidManifest,
        ),
        (
            "sourceRevision",
            json!(9_007_199_254_740_992_i64),
            InvalidManifest,
        ),
        ("objectCount", json!(1), InvalidManifest),
        ("totalBytes", json!(1), InvalidManifest),
        ("materialCount", json!(1), InvalidLibrary),
        ("materialCount", json!(2049), LimitExceeded),
        ("unexpected", json!(true), InvalidManifest),
    ] {
        let mut value_map = manifest(LIBRARY);
        value_map[key] = value;
        let bytes = packet(&serde_json::to_vec(&value_map).unwrap(), LIBRARY);
        assert_eq!(
            BackupReader::open(bytes.as_slice()).err(),
            Some(expected),
            "{key}"
        );
    }
}

#[test]
fn rejects_missing_extra_duplicate_and_unsorted_assets() {
    let original = manifest(LIBRARY);
    let meta = serde_json::to_vec(&original).unwrap();
    let path = format!("objects/{}", hash(BOOK));
    let quiz = format!("objects/{}", hash(QUIZ));
    let missing = pack(&meta, LIBRARY, &[(&path, BOOK)]);
    assert_eq!(BackupReader::open(&missing[..]).err(), Some(MissingEntry));
    let extra = pack(
        &meta,
        LIBRARY,
        &[
            (&path, BOOK),
            (&quiz, QUIZ),
            (&format!("objects/{}", hash(b"surprise")), b"surprise"),
        ],
    );
    assert_eq!(BackupReader::open(&extra[..]).err(), Some(InvalidManifest));
    for objects in [
        json!([entry(BOOK), entry(QUIZ)]),
        json!([entry(BOOK), entry(BOOK)]),
    ] {
        let mut bad = original.clone();
        bad["objects"] = objects;
        let bytes = packet(&serde_json::to_vec(&bad).unwrap(), LIBRARY);
        assert_eq!(BackupReader::open(&bytes[..]).err(), Some(InvalidManifest));
    }
}

#[test]
fn rejects_invalid_ids_progress_versions_names_and_dangling_references() {
    for (pointer, value, expected) in [
        ("/version", json!(2), UnsupportedVersion),
        ("/nextMaterialId", json!(3), InvalidLibrary),
        ("/materials/1/id", json!(3), InvalidLibrary),
        (
            "/materials/1/quiz/digest",
            json!(hash(b"missing")),
            InvalidLibrary,
        ),
        (
            "/materials/1/book/fileName",
            json!("../book.txt"),
            InvalidLibrary,
        ),
        (
            "/materials/1/progress/version",
            json!(2),
            UnsupportedVersion,
        ),
        (
            "/materials/1/progress/selectedSectionIndex",
            json!(-1),
            InvalidLibrary,
        ),
        (
            "/materials/1/progress/notes/0/range",
            json!([3, 1]),
            InvalidLibrary,
        ),
        (
            "/materials/1/progress/notes/0/range",
            json!([3, 5]),
            InvalidLibrary,
        ),
    ] {
        let mut value_map: Value = serde_json::from_slice(LIBRARY).unwrap();
        *value_map.pointer_mut(pointer).unwrap() = value;
        assert_eq!(
            with_library(&serde_json::to_vec(&value_map).unwrap()).err(),
            Some(expected),
            "{pointer}"
        );
    }
}

#[test]
fn duplicate_json_keys_are_rejected_before_normalization() {
    let meta = serde_json::to_string(&manifest(LIBRARY)).unwrap();
    let duplicate = meta.replacen('{', r#"{"formatVersion":1,"#, 1);
    assert_eq!(
        BackupReader::open(&packet(duplicate.as_bytes(), LIBRARY)[..]).err(),
        Some(InvalidManifest)
    );
    let library = std::str::from_utf8(LIBRARY).unwrap();
    for bad in [
        library.replacen('{',r#"{"version":1,"#,1),
        library.replacen(r#""id": 1"#,r#""id":1,"id":1"#,1),
        library.replacen(r#""answers": {}"#,r#""answers":{"1":{"draft":"","retrying":false,"submitted":null,"result":null},"1":{"draft":"","retrying":false,"submitted":null,"result":null}}"#,1),
    ] {
        assert_ne!(bad, library);
        assert_eq!(with_library(bad.as_bytes()).err(),Some(InvalidLibrary));
    }
}

#[test]
fn snapshot_bounds_and_short_reads_fail_closed() {
    let mut input = Cursor::new(VALID);
    assert!(
        Snapshot::capture(
            &mut input,
            Instant::now(),
            u64::try_from(VALID.len()).unwrap()
        )
        .is_ok()
    );
    input.rewind().unwrap();
    assert!(matches!(
        Snapshot::capture(&mut input, Instant::now(), 10),
        Err(LimitExceeded)
    ));
    let expired = Instant::now().checked_sub(TIME_LIMIT).unwrap();
    assert!(matches!(
        Snapshot::capture(VALID, expired, MAX_ARCHIVE_BYTES),
        Err(LimitExceeded)
    ));
    assert_eq!(
        BackupReader::open(&VALID[..VALID.len() - 1]).err(),
        Some(InvalidArchive)
    );
}

#[test]
fn manifest_and_library_size_limits_apply_to_the_original_bytes() {
    let mut data: Value = serde_json::from_slice(LIBRARY).unwrap();
    let draft = "/materials/1/progress/practice/answers/1/draft";
    *data.pointer_mut(draft).unwrap() = json!("");
    let size = serde_json::to_vec(&data).unwrap().len();
    *data.pointer_mut(draft).unwrap() = json!("x".repeat(8 * 1024 * 1024 - size));
    let mut library = serde_json::to_vec(&data).unwrap();
    assert_eq!(library.len(), 8 * 1024 * 1024);
    let mut meta = manifest(&library);
    meta["sourceRevision"] = json!(9_007_199_254_740_991_i64);
    let mut padded = serde_json::to_vec(&meta).unwrap();
    padded.resize(512 * 1024, b' ');
    let reader = BackupReader::open(packet(&padded, &library).as_slice()).unwrap();
    // 试读协议增加了 revision，最大版本会多占 28 字节，包内限制保持不变。
    assert_eq!(
        serde_json::to_vec(&reader.library()).unwrap().len(),
        library.len() + 28
    );
    padded.push(b' ');
    assert_eq!(
        BackupReader::open(packet(&padded, &library).as_slice()).err(),
        Some(LimitExceeded)
    );
    library.push(b' ');
    assert_eq!(with_library(&library).err(), Some(LimitExceeded));
}

#[test]
fn repeated_references_count_against_the_read_budget() {
    let mut data: Value = serde_json::from_slice(LIBRARY).unwrap();
    let mut book = data["materials"][0].clone();
    book["quiz"] = Value::Null;
    let mut records = Vec::new();
    for id in 1..=9 {
        book["id"] = json!(id);
        records.push(book.clone());
        if id < 8 {
            continue;
        }
        data["materials"] = json!(records);
        data["nextMaterialId"] = json!(id + 1);
        let lib = serde_json::to_vec(&data).unwrap();
        let mut meta = manifest(&lib);
        meta["objects"] = json!([{"bytes": MAX_OBJECT_BYTES, "digest": hash(BOOK)}]);
        meta["objectCount"] = json!(1);
        meta["materialCount"] = json!(id);
        meta["totalBytes"] = json!(MAX_OBJECT_BYTES + u64::try_from(lib.len()).unwrap());
        let parsed = Manifest::parse(&serde_json::to_vec(&meta).unwrap()).unwrap();
        assert_eq!(
            parsed.catalog(&lib).err(),
            if id == 8 { None } else { Some(LimitExceeded) }
        );
    }
}

fn with_quiz(quiz: &[u8]) -> Result<BackupReader, BackupError> {
    let library = std::str::from_utf8(LIBRARY)
        .unwrap()
        .replace(&hash(QUIZ), &hash(quiz));
    let mut meta = manifest(library.as_bytes());
    let mut objects = [entry(BOOK), entry(quiz)];
    objects.sort_by(|a, b| a["digest"].as_str().cmp(&b["digest"].as_str()));
    meta["objects"] = json!(objects);
    meta["totalBytes"] = json!(library.len() + BOOK.len() + quiz.len());
    let packet = pack(
        &serde_json::to_vec(&meta).unwrap(),
        library.as_bytes(),
        &[
            (&format!("objects/{}", hash(BOOK)), BOOK),
            (&format!("objects/{}", hash(quiz)), quiz),
        ],
    );
    BackupReader::open(packet.as_slice())
}

#[test]
fn quiz_contract_rejects_the_same_invalid_source_as_import_and_storage() {
    for case in crate::storage::tests::quiz_contract().invalid {
        assert_eq!(
            with_quiz(case.source.as_bytes()).err(),
            Some(InvalidLibrary),
            "{}",
            case.name
        );
    }
}

#[test]
fn rejects_ambiguous_quiz_json_before_the_web_parser_combines_keys() {
    for quiz in [
        r#"{"questions":[],"questions":[{"section":"x","prompt":"y","referenceAnswer":"a"}]}"#,
        r#"{"questions":[{"section":"x","prompt":"y","\u0070rompt":"z","referenceAnswer":"a"}]}"#,
        r#"{"questions":[{"section":"x","prompt":"y","type":"single_choice","options":{"A":"a","A":"b","B":"c"},"answer":"A"}]}"#,
    ] {
        assert_eq!(with_quiz(quiz.as_bytes()).err(), Some(InvalidLibrary));
    }
    let deeply_nested = format!(r#"{{"questions":{}0{}}}"#, "[".repeat(32), "]".repeat(32));
    assert_eq!(
        with_quiz(deeply_nested.as_bytes()).err(),
        Some(LimitExceeded)
    );
    assert!(
        with_quiz(include_bytes!(
            "../../../../examples/路由选择入门-混合题库.json"
        ))
        .is_ok()
    );
}
