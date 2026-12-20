mod desktop;

pub(in crate::storage) fn checkpoint(step: &str) {
    if std::env::var("PAGELOOP_TEST_INTERRUPT").as_deref() == Ok(step) {
        use std::io::Write;
        println!("REACHED {step}");
        std::io::stdout().flush().unwrap();
        loop {
            std::thread::park();
        }
    }
}

use super::*;
use crate::storage::{
    Library, REVISION_CONFLICT, SaveRequest, Storage,
    tests::{initial, save},
};
use serde_json::{Value, json};
use std::fs;
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use tempfile::{TempDir, tempdir};

const PACKAGE: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.zip");
fn setup() -> (TempDir, PathBuf) {
    let dir = tempdir().unwrap();
    fs::write(dir.path().join("source.zip"), PACKAGE).unwrap();
    let path = dir.path().join("active");
    (dir, path)
}

fn select(app: &mut Maintenance, path: &Path) -> String {
    app.choose(path, || Some(path.with_file_name("source.zip")))
        .unwrap()
        .unwrap()
}

fn review(app: &mut Maintenance, path: &Path, id: &str) -> Review {
    let preview = app.prepare(path, id).unwrap();
    let library: Library = serde_json::from_value(app.load(id).unwrap()).unwrap();
    assert_eq!(library.generation, preview.generation);
    assert_eq!(library.revision, 0);
    for digest in library.referenced_digests() {
        let bytes = BASE64_STANDARD
            .decode(app.asset(id, digest).unwrap())
            .unwrap();
        assert_eq!(crate::storage::assets::hash(&bytes), digest);
    }
    let result = app.finish(path, id, &preview.source.sha256).unwrap();
    assert_eq!(preview.generation, result.generation);
    assert_eq!(preview.target, result.target);
    result
}

fn switch(
    app: &mut Maintenance,
    path: &Path,
    id: &str,
    preview: &Review,
) -> Result<Receipt, Error> {
    app.commit(
        path,
        id,
        &preview.generation,
        &preview.source.sha256,
        preview.source.material_count == 0,
    )
}

fn acknowledge(path: &Path, receipt: &Receipt) -> Storage {
    let app = Storage::managed(path).unwrap();
    let library = app.load_library().unwrap();
    assert_eq!(app.pending_recovery().as_ref(), Some(receipt));
    assert_eq!(library.generation, receipt.generation);
    assert_eq!(library.revision, 0);
    for digest in library.referenced_digests() {
        let asset = app.read_asset(digest, &library.generation).unwrap();
        assert_eq!(
            crate::storage::assets::hash(&BASE64_STANDARD.decode(asset).unwrap()),
            digest
        );
    }
    assert!(
        app.acknowledge_recovery(&receipt.operation_id, &new_uuid_v4().unwrap())
            .is_err()
    );
    app.acknowledge_recovery(&receipt.operation_id, &receipt.generation)
        .unwrap();
    assert!(app.pending_recovery().is_none());
    app
}

#[test]
fn publication_cannot_change_the_new_library_until_recovery_is_acknowledged() {
    use crate::storage::publication::{Backups, Choice};

    fn publish(storage: &Storage, output: &Path) -> Result<(), Error> {
        let jobs = Backups::default();
        let library = storage.load_library().unwrap();
        let Some(Choice::Operation(id)) = jobs.choose(storage, || Some(output.to_owned()))? else {
            panic!("未取得导出授权")
        };
        let preview = jobs.prepare(storage, &id, &library.generation, library.revision)?;
        jobs.library(&id)?;
        for digest in library.referenced_digests() {
            jobs.asset(&id, digest)?;
        }
        assert_eq!(jobs.publish(storage, &id)?, preview);
        Ok(())
    }

    let (_dir, path) = setup();
    let output = tempdir().unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let receipt = switch(&mut app, &path, &id, &preview).unwrap();
    let pending = Storage::managed(&path).unwrap();
    assert_eq!(
        publish(&pending, output.path()),
        Err(Error::RecoveryRequired)
    );
    let count: usize = pending
        .connection()
        .unwrap()
        .query_one("SELECT COUNT(*) FROM backup_exports", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 0);
    drop(pending);
    let active = acknowledge(&path, &receipt);
    assert_eq!(publish(&active, output.path()), Ok(()));
}

fn draft(storage: &Storage) -> Value {
    let data = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    let mut book = data["materials"][0].clone();
    book["progress"]["practice"]["answers"]["1"] =
        json!({"draft":"未提交的草稿","submitted":null,"result":null,"retrying":false});
    let revision = data["revision"].as_i64().unwrap();
    json!({"version":1,"generation":data["generation"],"requestId":format!("{}:{}",revision,new_uuid_v4().unwrap()),
        "expectedRevision":revision,"nextMaterialId":data["nextMaterialId"],
        "order":[book["id"],data["materials"][1]["id"]],"upserts":[book],"removedIds":[],"assets":[]})
}

#[test]
fn pdf_area_and_text_notes_survive_export_edit_and_two_rollbacks() {
    use crate::storage::{
        assets,
        publication::{Backups, Choice},
    };

    const PDF: &[u8] = include_bytes!("../../../../examples/路由选择入门.pdf");
    let output = tempdir().unwrap();
    let (snapshot, archive) = {
        let source = tempdir().unwrap();
        let storage = Storage::managed(&source.path().join("active")).unwrap();
        let mut request = initial();
        let digest = assets::hash(PDF);
        request["assets"][0] = json!({"digest":digest,"base64":BASE64_STANDARD.encode(PDF)});
        for item in request["upserts"].as_array_mut().unwrap() {
            item["book"] = json!({"fileName":"路由选择入门.pdf","digest":digest});
        }
        request["upserts"][0]["progress"] = json!({
            "version":2,"selectedSectionIndex":1,
            "marks":{"1":{"highlight":[{"start":4,"end":10}],"underline":[]}},
            "notes":[
                {"sectionIndex":1,"range":null,"content":"整页笔记"},
                {"sectionIndex":1,"range":{"start":4,"end":10},"content":"最长前缀匹配"},
                {"sectionIndex":1,"range":null,"area":{"left":0,"top":100,"right":3400,"bottom":4000},"content":"图示"}
            ],
            "practice":{"pages":{},"answers":{
                "1":{"draft":"","submitted":"没有更具体的路由匹配目的地址时","result":"correct","retrying":false},
                "2":{"draft":"","submitted":"选 /16，因为它覆盖的地址更多","result":"incorrect","retrying":false}
            }}
        });
        request["upserts"][1]["progress"]["version"] = json!(4);
        request["upserts"][1]["progress"]["readingPosition"] = json!({"left":250000,"top":730000});
        request["upserts"][1]["progress"]["practice"]["answers"]["1"] =
            json!({"draft":"另一份草稿","submitted":null,"result":null,"retrying":false});
        assert_eq!(save(&storage, &request), Ok(1));
        let snapshot = storage.load_library().unwrap();
        let jobs = Backups::default();
        let Some(Choice::Operation(id)) = jobs
            .choose(&storage, || Some(output.path().to_owned()))
            .unwrap()
        else {
            panic!("未取得导出授权");
        };
        let preview = jobs
            .prepare(&storage, &id, &snapshot.generation, 1)
            .unwrap();
        assert_eq!(jobs.library(&id).unwrap(), json!(snapshot));
        for digest in snapshot.referenced_digests() {
            let bytes = BASE64_STANDARD
                .decode(jobs.asset(&id, digest).unwrap())
                .unwrap();
            assert_eq!(assets::hash(&bytes), digest);
        }
        assert_eq!(jobs.publish(&storage, &id), Ok(preview.clone()));
        let metadata = json!(preview);
        assert_eq!(metadata["objectCount"], 2);
        let archive = output.path().join(metadata["fileName"].as_str().unwrap());
        (snapshot, archive)
    };
    // 恢复只可使用库外的 ZIP。源库的目录、连接和原件此时均已释放。
    let bytes = fs::read(&archive).unwrap();
    let target = tempdir().unwrap();
    let path = target.path().join("active");
    let empty = Storage::managed(&path).unwrap().load_library().unwrap();
    let old_db = fs::read(path.join("pageloop.db")).unwrap();
    let mut app = Maintenance::default();
    let id = app
        .choose(&path, || Some(archive.clone()))
        .unwrap()
        .unwrap();
    let preview = review(&mut app, &path, &id);
    assert_eq!(preview.source.sha256, assets::hash(&bytes));
    assert_ne!(preview.generation, snapshot.generation);
    let receipt = switch(&mut app, &path, &id, &preview).unwrap();
    let restored = acknowledge(&path, &receipt);
    assert_eq!(
        restored.load_library().unwrap().materials,
        snapshot.materials
    );
    let mut edit = draft(&restored);
    edit["upserts"] = json!(snapshot.materials);
    edit["upserts"][1]["progress"]["notes"][2]["content"] = json!("编辑后的图示");
    assert_eq!(save(&restored, &edit), Ok(1));
    drop(restored);
    let edited = Storage::managed(&path).unwrap().load_library().unwrap();
    assert_eq!(edited.generation, receipt.generation);
    assert_eq!(edited.revision, 1);
    assert_eq!(json!(edited.materials), edit["upserts"]);

    // 先回到空库，再从保留的已编辑版本重建，旧代及备份都不应被修改。
    for prior in [&empty, &edited] {
        let id = app.rollback(&path, &prior.generation).unwrap();
        let review = review(&mut app, &path, &id);
        let rollback = switch(&mut app, &path, &id, &review).unwrap();
        assert_ne!(rollback.generation, prior.generation);
        drop(acknowledge(&path, &rollback));
        let reopened = Storage::managed(&path).unwrap().load_library().unwrap();
        assert_eq!(reopened.generation, rollback.generation);
        assert_eq!(reopened.revision, 0);
        assert_eq!(reopened.next_material_id, 3);
        assert_eq!(reopened.materials, prior.materials);
    }
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), old_db);
    assert_eq!(fs::read(archive).unwrap(), bytes);
}

#[test]
fn restore_edit_replay_and_rollback_always_fork_a_new_generation() {
    let (_dir, path) = setup();
    let old = Storage::managed(&path).unwrap();
    let mut request = initial();
    request["nextMaterialId"] = json!(18);
    save(&old, &request).unwrap();
    let original = old.load_library().unwrap();
    let old_request: SaveRequest = serde_json::from_value(draft(&old)).unwrap();
    drop(old);
    let bytes = fs::read(path.join("pageloop.db")).unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    assert_eq!(preview.next_material_id, 18);
    let receipt = switch(&mut app, &path, &id, &preview).unwrap();
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), bytes);
    let pending = Storage::managed(&path).unwrap();
    assert!(save(&pending, &draft(&pending)).is_err());
    drop(pending);
    let restored = acknowledge(&path, &receipt);
    assert_eq!(save(&restored, &draft(&restored)), Ok(1));
    assert_eq!(
        restored.save_library(&old_request),
        Err(REVISION_CONFLICT.into())
    );
    let edited = restored.load_library().unwrap();
    assert_eq!(edited.revision, original.revision);
    assert_eq!(edited.next_material_id, 18);
    drop(restored);
    assert_eq!(switch(&mut app, &path, &id, &preview), Ok(receipt.clone()));
    assert_eq!(
        app.commit(&path, &id, &preview.generation, "changed", false),
        Err(Error::Conflict)
    );
    let reopened = Storage::managed(&path).unwrap();
    assert!(reopened.pending_recovery().is_none());
    assert_eq!(reopened.load_library().unwrap().materials, edited.materials);
    drop(reopened);
    let status = app.status(&path).unwrap();
    assert_eq!(status.previous.len(), 1);
    assert_eq!(status.previous[0].generation, original.generation);
    let rollback = app.rollback(&path, &original.generation).unwrap();
    let back = review(&mut app, &path, &rollback);
    let second = switch(&mut app, &path, &rollback, &back).unwrap();
    assert_eq!(second.kind, Kind::Rollback);
    assert_ne!(second.generation, original.generation);
    assert_ne!(second.generation, edited.generation);
    let active = acknowledge(&path, &second);
    assert_eq!(active.load_library().unwrap().materials, original.materials);
    drop(active);
    assert_eq!(app.result(&path, &id), Ok(Some(receipt)));
    assert_eq!(
        app.status(&path).unwrap().previous[0].generation,
        edited.generation
    );
    let retained = access(&path, true).unwrap();
    let prior = retained.gate.path(Some(&edited.generation)).unwrap();
    assert_eq!(
        restore::retained(&prior, &edited.generation, 1)
            .unwrap()
            .candidate()
            .materials,
        edited.materials
    );
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), bytes);
}

#[test]
fn force_stop_child() {
    let Some(root) = std::env::var_os("PAGELOOP_TEST_ROOT") else {
        return;
    };
    let path = PathBuf::from(root).join("active");
    assert_eq!(
        fs::read(path.with_file_name("source.zip")).unwrap(),
        PACKAGE
    );
    if matches!(
        std::env::var("PAGELOOP_TEST_INTERRUPT").as_deref(),
        Ok("before_binding" | "after_binding")
    ) {
        let desktop = path.with_file_name(crate::app_identity::IDENTIFIER);
        Storage::managed(&desktop).unwrap();
        panic!("未停在资料库位置登记点");
    }
    if std::env::var("PAGELOOP_TEST_INTERRUPT").as_deref() == Ok("legacy") {
        let idle = Storage::open(&path).unwrap();
        assert!(idle.conn.lock().unwrap().is_autocommit());
        checkpoint("legacy");
    }
    if std::env::var("PAGELOOP_TEST_INTERRUPT").as_deref() == Ok("lock") {
        let _held = Storage::managed(&path).unwrap();
        checkpoint("lock");
    }
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    switch(&mut app, &path, &id, &preview).unwrap();
    panic!("未停在指定的中断点");
}

fn stop_at(dir: &TempDir, step: &str, while_stopped: impl FnOnce()) {
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "storage::maintenance::tests::force_stop_child",
            "--nocapture",
        ])
        .env("PAGELOOP_TEST_ROOT", dir.path())
        .env("PAGELOOP_TEST_INTERRUPT", step)
        .current_dir(dir.path())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut reader = BufReader::new(child.stdout.take().unwrap());
    let reached = (&mut reader)
        .lines()
        .any(|line| line.unwrap().ends_with(&format!("REACHED {step}")));
    if reached {
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(while_stopped));
        child.kill().unwrap();
        assert!(!child.wait().unwrap().success());
        if let Err(error) = result {
            std::panic::resume_unwind(error);
        }
    } else {
        let status = child.wait().unwrap();
        panic!("子进程未到达 {step}，{status}");
    }
}

#[test]
fn killed_writer_only_changes_the_selected_library_at_control_commit() {
    for step in [
        "writing",
        "synced",
        "reopened",
        "before_commit",
        "after_commit",
    ] {
        let (dir, path) = setup();
        let original = Storage::managed(&path).unwrap();
        save(&original, &initial()).unwrap();
        let before = original.load_library().unwrap();
        drop(original);
        let bytes = fs::read(path.join("pageloop.db")).unwrap();
        stop_at(&dir, step, || assert!(Storage::managed(&path).is_err()));
        let reopened = Storage::managed(&path).unwrap();
        let library = reopened.load_library().unwrap();
        let receipt = reopened.pending_recovery();
        drop(reopened);
        assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), bytes);
        let control = access(&path, true).unwrap();
        let entries = fs::read_dir(&control.gate.libraries)
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(entries.len(), 1);
        let pending = control.interrupted().unwrap();
        drop(control);
        if step == "after_commit" {
            let receipt = receipt.unwrap();
            assert!(!pending);
            assert_eq!(receipt.generation, library.generation);
            assert_eq!(
                library.materials,
                BackupReader::open(PACKAGE).unwrap().candidate().materials
            );
            assert_eq!(
                Maintenance::default().result(&path, &receipt.operation_id),
                Ok(Some(receipt.clone()))
            );
            drop(acknowledge(&path, &receipt));
            assert_eq!(
                Storage::managed(&path)
                    .unwrap()
                    .load_library()
                    .unwrap()
                    .generation,
                receipt.generation
            );
        } else {
            assert!(pending && receipt.is_none());
            assert_eq!(library.generation, before.generation);
            assert_eq!(library.materials, before.materials);
            assert_eq!(library.revision, before.revision);
        }
    }
}

#[test]
fn shared_lock_is_held_across_processes_and_crash_does_not_create_empty_library() {
    let (dir, path) = setup();
    stop_at(&dir, "lock", || {
        assert!(matches!(
            Maintenance::default().status(&path),
            Err(Error::Busy)
        ));
        assert!(Storage::managed(&path).is_ok());
    });
    assert!(Maintenance::default().status(&path).is_ok());
    let (empty, missing) = setup();
    stop_at(&empty, "before_commit", || {});
    assert!(Storage::managed(&missing).is_err());
    assert!(!missing.exists());
    let status = Maintenance::default().status(&missing).unwrap();
    assert!(status.interrupted);
    assert_eq!(
        serde_json::to_value(status.active).unwrap()["kind"],
        "missing"
    );
}

#[test]
fn failed_initial_registration_is_retryable_only_with_the_same_database() {
    let (_dir, path) = setup();
    let original = Storage::open(&path).unwrap().load_library().unwrap();
    let db = path.join("pageloop.db");
    let file = std::fs::OpenOptions::new().write(true).open(&db).unwrap();
    let bytes = fs::read(&db).unwrap();
    file.set_len(0).unwrap();
    assert!(Storage::managed(&path).is_err());
    fs::rename(&db, path.join("preserved.db")).unwrap();
    fs::write(&db, &bytes).unwrap();
    assert!(Storage::managed(&path).is_err());
    fs::rename(&db, path.join("other.db")).unwrap();
    fs::rename(path.join("preserved.db"), &db).unwrap();
    fs::write(&db, &bytes).unwrap();
    assert_eq!(
        Storage::managed(&path)
            .unwrap()
            .load_library()
            .unwrap()
            .generation,
        original.generation
    );
}

#[test]
fn unexpected_sqlite_sidecars_are_preserved_as_a_damaged_target() {
    let (_dir, path) = setup();
    drop(Storage::open(&path).unwrap());
    fs::write(path.join("pageloop.db-wal"), b"retained").unwrap();
    let mut app = Maintenance::default();
    let status = app.status(&path).unwrap();
    assert_eq!(
        serde_json::to_value(status.active).unwrap()["kind"],
        "damaged"
    );
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let result = switch(&mut app, &path, &id, &preview).unwrap();
    drop(acknowledge(&path, &result));
    assert_eq!(fs::read(path.join("pageloop.db-wal")).unwrap(), b"retained");
}

#[test]
fn edits_and_replaced_inputs_invalidate_confirmation_without_touching_the_library() {
    let (dir, path) = setup();
    let old = Storage::managed(&path).unwrap();
    save(&old, &initial()).unwrap();
    drop(old);
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let opened = Storage::managed(&path).unwrap();
    assert_eq!(switch(&mut app, &path, &id, &preview), Err(Error::Busy));
    save(&opened, &draft(&opened)).unwrap();
    let updated = opened.load_library().unwrap();
    drop(opened);
    assert_eq!(switch(&mut app, &path, &id, &preview), Err(Error::Conflict));
    assert!(app.result(&path, &id).unwrap().is_none());
    app.cancel(&path, &id).unwrap();
    for input in ["archive", "candidate", "database"] {
        let id = select(&mut app, &path);
        let preview = review(&mut app, &path, &id);
        let file = match input {
            "archive" => dir.path().join("source.zip"),
            "candidate" => access(&path, true)
                .unwrap()
                .gate
                .libraries
                .join(&preview.generation)
                .join("pageloop.db"),
            _ => path.join("pageloop.db"),
        };
        let saved = file.with_extension("preserved");
        fs::rename(&file, &saved).unwrap();
        fs::copy(&saved, &file).unwrap();
        let bytes = fs::read(&file).unwrap();
        assert!(switch(&mut app, &path, &id, &preview).is_err());
        assert_eq!(fs::read(&file).unwrap(), bytes);
        assert_eq!(app.result(&path, &id), Ok(None));
        fs::rename(&file, file.with_extension("copy")).unwrap();
        fs::rename(saved, file).unwrap();
    }
    assert_eq!(
        Storage::managed(&path)
            .unwrap()
            .load_library()
            .unwrap()
            .materials,
        updated.materials
    );
}

#[test]
fn missing_target_appearing_after_review_is_a_conflict_and_orphan_objects_are_never_initialized() {
    let (_dir, path) = setup();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    fs::create_dir_all(path.join("objects")).unwrap();
    fs::write(path.join("objects/old"), b"keep").unwrap();
    assert_eq!(switch(&mut app, &path, &id, &preview), Err(Error::Conflict));
    assert!(Storage::managed(&path).is_err());
    assert!(!path.join("pageloop.db").exists());
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let target = serde_json::to_value(&preview.target).unwrap();
    assert_eq!(
        target,
        json!({"kind":"damaged","materialCount":null,"revision":null,"generation":null,"nextMaterialId":null})
    );
    let receipt = switch(&mut app, &path, &id, &preview).unwrap();
    drop(acknowledge(&path, &receipt));
    assert_eq!(fs::read(path.join("objects/old")).unwrap(), b"keep");
    assert!(!path.join("pageloop.db").exists());
}

#[test]
fn damaged_unacknowledged_library_requires_explicit_rollback_and_empty_confirmation() {
    let (_dir, path) = setup();
    let old = Storage::managed(&path).unwrap().load_library().unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    switch(&mut app, &path, &id, &preview).unwrap();
    let db = access(&path, true)
        .unwrap()
        .path()
        .unwrap()
        .join("pageloop.db");
    fs::write(&db, b"damaged after commit").unwrap();
    assert!(Storage::managed(&path).is_err());
    let status = app.status(&path).unwrap();
    assert_eq!(
        serde_json::to_value(status.active).unwrap()["kind"],
        "damaged"
    );
    assert_eq!(status.previous[0].generation, old.generation);
    assert!(status.receipt.is_none());
    assert!(app.leave(&path).is_err());
    let first = app.rollback(&path, &old.generation).unwrap();
    let preview = review(&mut app, &path, &first);
    assert_eq!(
        app.commit(
            &path,
            &first,
            &preview.generation,
            &preview.source.sha256,
            false
        ),
        Err(Error::Conflict)
    );
    assert!(Storage::managed(&path).is_err());
    let second = app.rollback(&path, &old.generation).unwrap();
    let preview = review(&mut app, &path, &second);
    let receipt = switch(&mut app, &path, &second, &preview).unwrap();
    assert_ne!(receipt.generation, old.generation);
    assert!(
        acknowledge(&path, &receipt)
            .load_library()
            .unwrap()
            .materials
            .is_empty()
    );
    assert_eq!(fs::read(&db).unwrap(), b"damaged after commit");
}

#[test]
fn no_guessing_when_control_lock_or_committed_selection_is_lost() {
    for broken in ["lock", "missing", "copy", "head", "generation"] {
        let (_dir, path) = setup();
        let mut app = Maintenance::default();
        let id = select(&mut app, &path);
        let preview = review(&mut app, &path, &id);
        switch(&mut app, &path, &id, &preview).unwrap();
        let control = access(&path, true).unwrap();
        let selected = control.path().unwrap();
        let database = control.gate.database.clone();
        drop(control);
        let displaced = database.with_extension("retained");
        match broken {
            "lock" => fs::rename(
                path.with_file_name(".active.pageloop.lock"),
                path.with_file_name("old-lock"),
            )
            .unwrap(),
            "missing" => fs::rename(&database, &displaced).unwrap(),
            "copy" => {
                fs::rename(&database, &displaced).unwrap();
                fs::copy(displaced, &database).unwrap();
            }
            "head" => {
                rusqlite::Connection::open(&database)
                    .unwrap()
                    .execute("UPDATE selection SET head=NULL", [])
                    .unwrap();
            }
            _ => {
                rusqlite::Connection::open(selected.join("pageloop.db"))
                    .unwrap()
                    .execute(
                        "UPDATE library_identity SET generation=?1",
                        [new_uuid_v4().unwrap()],
                    )
                    .unwrap();
            }
        }
        assert!(Storage::managed(&path).is_err(), "{broken}");
        assert!(!path.exists());
        assert!(selected.join("pageloop.db").is_file());
    }
}

#[test]
fn cancelled_candidates_stay_isolated_and_repeating_the_package_requires_another_review() {
    let (_dir, path) = setup();
    let app_before = Storage::managed(&path).unwrap().load_library().unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let candidate = access(&path, true)
        .unwrap()
        .gate
        .libraries
        .join(&preview.generation);
    let file = candidate.join("pageloop.db");
    let bytes = fs::read(&file).unwrap();
    app.cancel(&path, &id).unwrap();
    app.cancel(&path, &id).unwrap();
    assert!(switch(&mut app, &path, &id, &preview).is_err());
    assert_eq!(fs::read(file).unwrap(), bytes);
    assert_eq!(
        Storage::managed(&path)
            .unwrap()
            .load_library()
            .unwrap()
            .generation,
        app_before.generation
    );
    let first = select(&mut app, &path);
    let trial = review(&mut app, &path, &first);
    let first_result = switch(&mut app, &path, &first, &trial).unwrap();
    let reopened = acknowledge(&path, &first_result);
    save(&reopened, &draft(&reopened)).unwrap();
    drop(reopened);
    let second = select(&mut app, &path);
    let trial2 = review(&mut app, &path, &second);
    assert_eq!(trial.source.sha256, trial2.source.sha256);
    assert_ne!(trial.generation, trial2.generation);
    let next = switch(&mut app, &path, &second, &trial2).unwrap();
    assert_ne!(next.generation, first_result.generation);
    assert_eq!(app.status(&path).unwrap().previous[0].revision, 1);
}

#[test]
fn an_untracked_candidate_or_changed_control_record_blocks_normal_writes() {
    let (_dir, path) = setup();
    let active = Storage::managed(&path).unwrap();
    let lease = access(&path, false).unwrap();
    let root = lease.gate.libraries.clone();
    let db = lease.gate.database.clone();
    let generation = active.load_library().unwrap().generation;
    let conn = rusqlite::Connection::open(&db).unwrap();
    conn.execute("UPDATE selection SET anchor='replaced'", [])
        .unwrap();
    assert!(save(&active, &initial()).is_err());
    conn.execute("UPDATE selection SET anchor=?1", [&lease.gate.anchor])
        .unwrap();
    drop(conn);
    drop(active);
    assert_eq!(
        Storage::managed(&path)
            .unwrap()
            .load_library()
            .unwrap()
            .revision,
        0
    );
    fs::create_dir(root.join(new_uuid_v4().unwrap())).unwrap();
    assert!(Storage::managed(&path).is_err());
    let untouched = Storage::open(&path).unwrap().load_library().unwrap();
    assert_eq!(untouched.generation, generation);
    assert!(untouched.materials.is_empty());
}

#[test]
fn a_late_failure_in_the_control_transaction_rolls_back_both_head_and_receipt() {
    let (_dir, path) = setup();
    let before = Storage::managed(&path).unwrap().load_library().unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    let job = app.job.as_ref().unwrap();
    let candidate = job.candidate.as_ref().unwrap();
    let mut control = access(&path, true).unwrap();
    let result = control.commit(
        &candidate.plan,
        candidate.seal.as_ref().unwrap(),
        false,
        |_| Err(Error::NoSpace),
    );
    assert_eq!(result, Err(Error::NoSpace));
    drop(control);
    assert_eq!(app.result(&path, &id), Ok(None));
    let reopened = Storage::managed(&path).unwrap();
    assert_eq!(
        reopened.load_library().unwrap().generation,
        before.generation
    );
    assert!(reopened.pending_recovery().is_none());
    drop(reopened);
    app.cancel(&path, &id).unwrap();
    assert!(switch(&mut app, &path, &id, &preview).is_err());
}

#[test]
fn an_idle_pre_lock_version_prevents_commit_even_without_a_sqlite_transaction() {
    let (dir, path) = setup();
    let before = Storage::managed(&path).unwrap().load_library().unwrap();
    let mut app = Maintenance::default();
    let id = select(&mut app, &path);
    let preview = review(&mut app, &path, &id);
    stop_at(&dir, "legacy", || {
        assert_eq!(switch(&mut app, &path, &id, &preview), Err(Error::Busy));
    });
    assert_eq!(app.result(&path, &id), Ok(None));
    assert_eq!(
        Storage::managed(&path)
            .unwrap()
            .load_library()
            .unwrap()
            .generation,
        before.generation
    );
}
