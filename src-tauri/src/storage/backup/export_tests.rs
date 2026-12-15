use super::*;
use crate::storage::SaveRequest;
use base64::prelude::{BASE64_STANDARD, Engine};
use serde_json::{Value, json};
use std::{fs, time::Duration};
use tempfile::{TempDir, tempdir, tempfile};

const ID: &str = "cc614b25-e6cf-430f-9c6a-20da752f483e";
const BOOK: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/book.txt");
const QUIZ: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/quiz.json");
const CATALOG: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.json");

fn upload(bytes: &[u8]) -> Value {
    json!({"digest":hash(bytes), "base64":BASE64_STANDARD.encode(bytes)})
}

fn library() -> (TempDir, Storage, String) {
    let dir = tempdir().unwrap();
    let storage = Storage::open(dir.path()).unwrap();
    let generation = storage.load_library().unwrap().generation;
    let catalog: Value = serde_json::from_slice(CATALOG).unwrap();
    let request: SaveRequest = serde_json::from_value(json!({
        "version":1, "generation": generation,
        "requestId":"0:8c1ff764-ab85-46b4-8405-79c6fa61be31",
        "expectedRevision":0, "nextMaterialId":6, "order":[3,1],
        "upserts":catalog["materials"], "removedIds":[], "assets":[upload(BOOK), upload(QUIZ)]
    }))
    .unwrap();
    assert_eq!(storage.save_library(&request), Ok(1));
    (dir, storage, generation)
}

fn receipt(storage: &Storage) -> (i64, String, String) {
    storage
        .connection()
        .unwrap()
        .query_row(
            "SELECT revision,request_id,fingerprint FROM library_meta",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap()
}

fn read(export: &mut Export) -> BackupReader {
    let mut out = tempfile().unwrap();
    let sha256 = export.write(&mut out).unwrap();
    assert_eq!(export.size(), out.metadata().unwrap().len());
    out.rewind().unwrap();
    let reader = BackupReader::open(out).unwrap();
    assert_eq!(reader.sha256(), sha256);
    export.verify(&reader).unwrap();
    reader
}

#[test]
fn standalone_export_preserves_order_and_shared_assets_without_exporting_other_files_or_receipts() {
    let (dir, storage, generation) = library();
    let before = receipt(&storage);
    let decoy = b"unrelated content";
    fs::write(dir.path().join("objects").join(hash(decoy)), decoy).unwrap();
    fs::write(dir.path().join("recovery/old"), decoy).unwrap();
    let mut export = storage.capture(&generation, 1, ID).unwrap();
    assert_eq!(receipt(&storage), before);
    drop(storage);
    dir.close().unwrap();

    // 此时来源已经不可访问，封包、重读和试读副本都不能依赖源文件。
    let mut reader = read(&mut export);
    let mut expected: Value = serde_json::from_slice(CATALOG).unwrap();
    expected["revision"] = json!(1);
    assert_eq!(serde_json::to_value(reader.library()).unwrap(), expected);
    assert_eq!(reader.manifest.schema_version, 2);
    assert_eq!(reader.manifest.source_generation, generation);
    assert_eq!(reader.manifest.backup_id, ID);
    assert_eq!(reader.manifest.material_count, 2);
    assert_eq!(reader.manifest.object_count, 2);
    assert_eq!(reader.read_asset(&hash(BOOK)).unwrap(), BOOK);
    assert_eq!(reader.read_asset(&hash(QUIZ)).unwrap(), QUIZ);
    assert_eq!(
        reader.read_asset(&hash(decoy)),
        Err(BackupError::MissingEntry)
    );

    let mut copy = tempfile().unwrap();
    assert_eq!(reader.copy_archive(&mut copy).unwrap(), export.size());
    assert!(reader.copy_archive(&mut copy).is_err());
    copy.rewind().unwrap();
    let mut bytes = Vec::new();
    copy.read_to_end(&mut bytes).unwrap();
    assert_eq!(hash(&bytes), reader.sha256());
    let text = String::from_utf8_lossy(&bytes);
    assert!(!text.contains(&before.1));
    assert!(!text.contains(&before.2));
    assert!(!text.contains("unrelated content"));
}

#[test]
fn rejects_stale_library_bindings_and_corrupt_receipts_without_mutating_the_library() {
    let (_dir, storage, generation) = library();
    let before = receipt(&storage);
    assert_eq!(storage.capture(ID, 1, ID).err(), Some(Conflict));
    assert_eq!(storage.capture(&generation, 0, ID).err(), Some(Conflict));
    assert_eq!(
        storage.capture(&generation, 1, &generation).err(),
        Some(Invalid)
    );
    assert_eq!(receipt(&storage), before);
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_meta SET fingerprint=?1", ["z".repeat(64)])
        .unwrap();
    assert_eq!(storage.capture(&generation, 1, ID).err(), Some(Invalid));
    assert_eq!(receipt(&storage).2, "z".repeat(64));
}

// 注入发生在指定原件的复制过程中，避免依赖计时或线程调度。
struct Intercept<F> {
    sink: File,
    trigger: &'static [u8],
    inject: F,
}
impl<F: FnMut() -> io::Result<()>> Write for Intercept<F> {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if bytes == self.trigger {
            (self.inject)()?;
        }
        self.sink.write(bytes)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.sink.flush()
    }
}

#[test]
fn other_writer_cannot_mix_a_quiz_change_and_removal_into_a_snapshot() {
    let (dir, storage, generation) = library();
    let other = Storage::open(dir.path()).unwrap();
    other
        .connection()
        .unwrap()
        .busy_timeout(Duration::ZERO)
        .unwrap();
    let catalog: Value = serde_json::from_slice(CATALOG).unwrap();
    let mut changed = catalog["materials"][0].clone();
    let mut new_quiz = QUIZ.to_vec();
    new_quiz.extend_from_slice(b"  ");
    changed["quiz"]["digest"] = json!(hash(&new_quiz));
    let request: SaveRequest = serde_json::from_value(json!({
        "version":1,"generation":generation,
        "requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be32",
        "expectedRevision":1,"nextMaterialId":6,"order":[3],
        "upserts":[changed],"removedIds":[1],"assets":[upload(&new_quiz)]
    }))
    .unwrap();
    let mut blocked = false;
    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        trigger: BOOK,
        inject: || {
            blocked = other.save_library(&request).is_err();
            Ok(())
        },
    };
    let source = storage
        .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
        .unwrap();
    let mut export = Export {
        source,
        staged: staged.sink,
    };
    assert!(blocked);
    assert_eq!(other.save_library(&request), Ok(2));
    assert!(!dir.path().join("objects").join(hash(QUIZ)).exists());
    assert_eq!(storage.capture(&generation, 1, ID).err(), Some(Conflict));
    let mut reader = read(&mut export);
    assert_eq!(reader.manifest.source_revision, 1);
    assert_eq!(reader.manifest.material_count, 2);
    assert_eq!(reader.read_asset(&hash(QUIZ)).unwrap(), QUIZ);
    let current = storage.load_library().unwrap();
    assert_eq!(current.materials.len(), 1);
    assert_eq!(current.revision, 2);
    let later = read(&mut storage.capture(&generation, 2, ID).unwrap());
    assert_eq!(export.verify(&later), Err(Invalid));
}

#[test]
fn swapped_identical_file_during_copy_aborts_and_keeps_both_files() {
    let (dir, storage, generation) = library();
    let book = dir.path().join("objects").join(hash(BOOK));
    let moved = dir.path().join("previous");
    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        trigger: BOOK,
        inject: || {
            fs::rename(&book, &moved)?;
            fs::write(&book, BOOK)
        },
    };
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
            .err(),
        Some(Invalid)
    );
    assert_eq!(fs::read(&book).unwrap(), BOOK);
    assert_eq!(fs::read(&moved).unwrap(), BOOK);
    assert_eq!(storage.load_library().unwrap().revision, 1);
}

#[test]
fn bad_original_or_short_staging_source_can_never_be_confirmed() {
    let (dir, storage, generation) = library();
    let mut export = storage.capture(&generation, 1, ID).unwrap();
    let path = dir.path().join("objects").join(hash(BOOK));
    fs::write(&path, vec![b'x'; BOOK.len()]).unwrap();
    assert_eq!(storage.capture(&generation, 1, ID).err(), Some(Invalid));
    assert_eq!(fs::read(&path).unwrap(), vec![b'x'; BOOK.len()]);
    export.staged.set_len(7).unwrap();
    assert_eq!(export.write(&mut tempfile().unwrap()), Err(Invalid));
}

#[test]
fn space_preflight_and_exhaustion_mid_copy_retain_the_last_commit() {
    let (dir, storage, generation) = library();
    let before = receipt(&storage);
    let mut dest = Vec::new();
    assert_eq!(
        storage.capture_into(&generation, 1, ID, 1, &mut dest).err(),
        Some(NoSpace)
    );
    assert!(dest.is_empty());
    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        trigger: BOOK,
        inject: || Err(io::ErrorKind::StorageFull.into()),
    };
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
            .err(),
        Some(NoSpace)
    );
    assert!(staged.sink.metadata().unwrap().len() > 0);
    drop(storage);
    let reopened = Storage::open(dir.path()).unwrap();
    assert_eq!(receipt(&reopened), before);
    read(&mut reopened.capture(&generation, 1, ID).unwrap());
}

#[test]
fn empty_library_keeps_the_high_water_mark_after_the_last_removal() {
    let (_dir, storage, generation) = library();
    let request: SaveRequest = serde_json::from_value(json!({
        "version":1,"generation":generation,
        "requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be32",
        "expectedRevision":1,"nextMaterialId":6,"order":[],
        "upserts":[],"removedIds":[1,3],"assets":[]
    }))
    .unwrap();
    assert_eq!(storage.save_library(&request), Ok(2));
    let reader = read(&mut storage.capture(&generation, 2, ID).unwrap());
    assert_eq!(reader.manifest.object_count, 0);
    assert_eq!(reader.manifest.material_count, 0);
    assert_eq!(reader.candidate().next_material_id, 6);
    assert_eq!(reader.candidate().revision, 2);
}

#[test]
fn excessive_material_count_and_object_size_fail_before_any_output() {
    let (dir, storage, generation) = library();
    let path = dir.path().join("objects").join(hash(BOOK));
    let original = fs::OpenOptions::new().write(true).open(&path).unwrap();
    original.set_len(MAX_OBJECT_BYTES + 1).unwrap();
    let mut out = Vec::new();
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut out)
            .err(),
        Some(Limit)
    );
    assert!(out.is_empty());
    original
        .set_len(u64::try_from(BOOK.len()).unwrap())
        .unwrap();
    storage.connection().unwrap().execute_batch(
        "WITH RECURSIVE ids(i) AS (SELECT 4 UNION ALL SELECT i+1 FROM ids WHERE i < 2050)
         INSERT INTO library_entries(id,material_name,book_name,book_digest,quiz_name,quiz_digest,progress)
         SELECT i,material_name,book_name,book_digest,quiz_name,quiz_digest,progress
         FROM ids CROSS JOIN library_entries WHERE id=3;
         INSERT INTO library_order(position,material_id) SELECT id-2,id FROM library_entries WHERE id>=4;
         UPDATE library_meta SET next_material_id=2051;"
    ).unwrap();
    assert_eq!(storage.load_library().unwrap().materials.len(), 2049);
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut out)
            .err(),
        Some(Limit)
    );
    assert!(out.is_empty());
}

#[test]
fn identical_replacement_after_measurement_must_not_be_accepted() {
    let (dir, storage, generation) = library();
    let book = dir.path().join("objects").join(hash(BOOK));
    let moved = dir.path().join("previous");
    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        // 题库摘要排在教材之前，教材已预估空间但尚未开始复制。
        trigger: QUIZ,
        inject: || {
            fs::rename(&book, &moved)?;
            fs::write(&book, BOOK)
        },
    };
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
            .err(),
        Some(Invalid)
    );
    assert_eq!(fs::read(&book).unwrap(), BOOK);
    assert_eq!(fs::read(&moved).unwrap(), BOOK);
}

#[test]
fn same_length_overwrite_with_restored_timestamp_must_not_be_accepted() {
    let (dir, storage, generation) = library();
    let book = dir.path().join("objects").join(hash(BOOK));
    let mut external = fs::OpenOptions::new().write(true).open(&book).unwrap();
    let stamp = std::time::UNIX_EPOCH + Duration::from_secs(1_000_000_000);
    external.set_modified(stamp).unwrap();
    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        trigger: BOOK,
        inject: || {
            external.write_all(&vec![b'x'; BOOK.len()])?;
            external.set_modified(stamp)
        },
    };
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
            .err(),
        Some(Invalid)
    );
    assert_eq!(fs::read(&book).unwrap(), vec![b'x'; BOOK.len()]);
}

#[test]
fn zip_overhead_counts_towards_the_total_limit() {
    let mut items = (1..=8)
        .map(|i| Member::new(format!("objects/{i:064x}"), MAX_OBJECT_BYTES, 0).unwrap())
        .collect::<Vec<_>>();
    // 8 个 72 字节的文件名在两个头中出现。另有 8 对固定头和一个目录尾。
    items[0].size -= 1_782;
    assert_eq!(archive_size(&items), Ok(MAX_ARCHIVE_BYTES));
    items[0].size += 1;
    assert_eq!(archive_size(&items), Err(Limit));
}

#[test]
fn delayed_user_confirmation_keeps_the_checked_package_available_for_copy() {
    let (_dir, storage, generation) = library();
    let mut export = storage.capture(&generation, 1, ID).unwrap();
    let mut reader = read(&mut export);
    let expired = Instant::now()
        .checked_sub(super::super::TIME_LIMIT)
        .unwrap();
    reader.archive.reader_mut().start = expired;
    assert_eq!(reader.read_asset(&hash(BOOK)).unwrap(), BOOK);
    reader.archive.reader_mut().start = expired;
    assert_eq!(
        reader.copy_archive(&mut tempfile().unwrap()).unwrap(),
        export.size()
    );
}

#[test]
fn a_changed_private_snapshot_length_must_not_reach_the_destination() {
    let (_dir, storage, generation) = library();
    let mut export = storage.capture(&generation, 1, ID).unwrap();
    let mut reader = read(&mut export);
    reader
        .archive
        .reader_mut()
        .file
        .set_len(export.size() + 1)
        .unwrap();
    let mut output = tempfile().unwrap();
    assert!(reader.copy_archive(&mut output).is_err());
    assert_eq!(output.metadata().unwrap().len(), 0);
}

#[test]
fn locked_database_and_unwritable_stage_report_different_failures() {
    let (dir, storage, generation) = library();
    let other = Storage::open(dir.path()).unwrap();
    let mut other_conn = other.connection().unwrap();
    storage
        .connection()
        .unwrap()
        .busy_timeout(Duration::ZERO)
        .unwrap();
    let guard = other_conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .unwrap();
    assert_eq!(storage.capture(&generation, 1, ID).err(), Some(Busy));
    guard.rollback().unwrap();

    let mut staged = Intercept {
        sink: tempfile().unwrap(),
        trigger: BOOK,
        inject: || Err(io::ErrorKind::PermissionDenied.into()),
    };
    assert_eq!(
        storage
            .capture_into(&generation, 1, ID, u64::MAX, &mut staged)
            .err(),
        Some(Permission)
    );
    assert_eq!(storage.load_library().unwrap().revision, 1);
}
