use std::fs;

use rusqlite::Connection;
use tempfile::tempdir;

use crate::storage::{Storage, legacy::LegacyStorage};

#[cfg(unix)]
#[test]
fn legacy_migration_rejects_a_hard_link_to_a_file_outside_the_library() {
    let dir = tempdir().unwrap();
    let base = dir.path().join("app");
    let legacy = LegacyStorage::open(base.clone()).unwrap();
    legacy.save_book("原书.txt", "第一节").unwrap();
    drop(legacy);
    let old = Connection::open(base.join("pageloop.db")).unwrap();
    let outside = dir.path().join("external");
    fs::write(&outside, b"external").unwrap();
    fs::hard_link(&outside, base.join("files/linked")).unwrap();
    old.execute("UPDATE materials SET rel_path='files/linked'", [])
        .unwrap();
    assert!(
        Storage::open(&base).is_err(),
        "迁移读取了目录外文件的硬链接"
    );
    assert_eq!(super::version(&old).unwrap(), 0);
    assert_eq!(fs::read_dir(base.join("objects")).unwrap().count(), 0);
    assert_eq!(fs::read(outside).unwrap(), b"external");
}

#[test]
fn migration_preserves_ids_previously_allocated_to_deleted_materials() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy.save_book("原书.txt", "第一节").unwrap();
    legacy.save_book("移除.txt", "第二节").unwrap();
    drop(legacy);
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch(
        "UPDATE reader_session SET book_material_id=1; DELETE FROM materials WHERE id=2;",
    )
    .unwrap();
    drop(old);
    let storage = Storage::open(dir.path()).unwrap();
    let library = storage.load_library().unwrap();
    assert_eq!(library.next_material_id, 3);
    assert_eq!(library.materials.len(), 1);
    assert_eq!(library.materials[0].id, 1);
}

#[test]
fn an_empty_legacy_catalog_does_not_reuse_deleted_ids() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy.save_book("移除.txt", "第一节").unwrap();
    drop(legacy);
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch("DELETE FROM reader_session; DELETE FROM materials;")
        .unwrap();
    drop(old);
    fs::remove_dir_all(dir.path().join("files")).unwrap();
    let storage = Storage::open(dir.path()).unwrap();
    let library = storage.load_library().unwrap();
    assert_eq!(library.next_material_id, 2);
    assert!(library.materials.is_empty());
}

#[test]
fn a_nonpositive_quiz_id_must_not_be_migrated() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy.save_book("原书.txt", "第一节").unwrap();
    drop(legacy);
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch(
        "INSERT INTO materials(id,kind,file_name,rel_path,created_at)
            VALUES(0,'quiz','题库.json','files/quiz.json',0);
         UPDATE reader_session SET quiz_material_id=0;",
    )
    .unwrap();
    fs::write(dir.path().join("files/quiz.json"), b"[]").unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(super::version(&old).unwrap(), 0);
    assert_eq!(fs::read_dir(dir.path().join("objects")).unwrap().count(), 0);
}

#[test]
fn a_user_table_starting_with_sqlite_does_not_make_an_empty_database() {
    let dir = tempdir().unwrap();
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch(
        "CREATE TABLE sqliteBooks(id INTEGER PRIMARY KEY); INSERT INTO sqliteBooks VALUES(1);",
    )
    .unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(super::version(&old).unwrap(), 0);
    let id: i64 = old
        .query_row("SELECT id FROM sqliteBooks", [], |row| row.get(0))
        .unwrap();
    assert_eq!(id, 1);
}

#[test]
fn invalid_v1_receipt_rolls_back_generation_and_export_log_together() {
    let dir = tempdir().unwrap();
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch(include_str!("library.sql")).unwrap();
    old.execute_batch(
        "PRAGMA user_version=1;
         UPDATE library_meta SET revision=1,request_id='wrong',fingerprint=lower(hex(zeroblob(32))),next_material_id=8;"
    ).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(super::version(&old).unwrap(), 1);
    let created: i64 = old.query_row(
        "SELECT COUNT(*) FROM sqlite_schema WHERE name IN ('library_identity','backup_exports')",
        [], |row| row.get(0)
    ).unwrap();
    assert_eq!(created, 0);
    old.execute(
        "UPDATE library_meta SET request_id='0:8c1ff764-ab85-46b4-8405-79c6fa61be31'",
        [],
    )
    .unwrap();
    let library = Storage::open(dir.path()).unwrap().load_library().unwrap();
    assert_eq!(library.revision, 1);
    assert_eq!(library.next_material_id, 8);
    assert_eq!(super::version(&old).unwrap(), 2);
}

#[test]
fn corrupt_v2_identity_must_not_be_reissued_on_open() {
    let dir = tempdir().unwrap();
    let storage = Storage::open(dir.path()).unwrap();
    let raw = Connection::open(dir.path().join("pageloop.db")).unwrap();
    raw.execute(
        "UPDATE library_identity SET generation=?1",
        ["0".repeat(36)],
    )
    .unwrap();
    assert!(storage.load_library().is_err());
    assert!(Storage::open(dir.path()).is_err());
    raw.execute("DELETE FROM library_identity", []).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(super::version(&raw).unwrap(), 2);
}

#[test]
fn concurrent_v1_upgrades_share_one_stable_identity() {
    let dir = tempdir().unwrap();
    let old = Connection::open(dir.path().join("pageloop.db")).unwrap();
    old.execute_batch(include_str!("library.sql")).unwrap();
    old.execute_batch("PRAGMA user_version=1; UPDATE library_meta SET next_material_id=42;")
        .unwrap();
    let barrier = std::sync::Barrier::new(2);
    let upgrade = || {
        barrier.wait();
        Storage::open(dir.path()).unwrap().load_library().unwrap()
    };
    std::thread::scope(|scope| {
        let a = scope.spawn(upgrade);
        let b = scope.spawn(upgrade);
        let first = a.join().unwrap();
        let second = b.join().unwrap();
        assert!(crate::storage::valid_uuid_v4(&first.generation));
        assert_eq!(first.generation, second.generation);
        assert_eq!(first.next_material_id, 42);
        assert_eq!(second.revision, 0);
        let reopened = Storage::open(dir.path()).unwrap().load_library().unwrap();
        assert_eq!(reopened.generation, first.generation);
    });
    assert_eq!(super::version(&old).unwrap(), 2);
}
