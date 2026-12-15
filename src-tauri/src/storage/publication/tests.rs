use super::*;
use crate::storage::tests::{BOOK, QUIZ, initial, save};
use serde_json::{Value, json};
use std::fs;
use tempfile::{TempDir, tempdir};

struct Session {
    backups: Backups,
    storage: Storage,
    generation: String,
    source: TempDir,
    output: TempDir,
}

fn empty() -> Session {
    let source = tempdir().unwrap();
    let storage = Storage::open(source.path()).unwrap();
    let generation = storage.load_library().unwrap().generation;
    Session {
        backups: Backups::default(),
        storage,
        generation,
        source,
        output: tempdir().unwrap(),
    }
}

fn with_draft() -> Session {
    let session = empty();
    let mut request = initial();
    request["upserts"][0]["progress"]["practice"]["answers"]["2"] = json!({
        "draft": "导出前的草稿", "submitted": null, "retrying": false, "result": null
    });
    assert_eq!(save(&session.storage, &request), Ok(1));
    session
}

impl Session {
    fn reopen(mut self) -> Self {
        drop(self.backups);
        drop(self.storage);
        self.storage = Storage::open(self.source.path()).unwrap();
        self.backups = Backups::default();
        assert_eq!(
            self.storage.load_library().unwrap().generation,
            self.generation
        );
        self
    }

    fn select(&self) -> String {
        let selected = self
            .backups
            .choose(&self.storage, || Some(self.output.path().to_owned()))
            .unwrap();
        let Some(Choice::Operation(id)) = selected else {
            panic!("未取得导出授权")
        };
        assert!(valid_uuid_v4(&id));
        id
    }

    fn prepare(&self, revision: i64) -> (String, Receipt) {
        let id = self.select();
        let preview = self
            .backups
            .prepare(&self.storage, &id, &self.generation, revision)
            .unwrap();
        assert!(preview.valid());
        assert_ne!(id, preview.backup_id);
        assert_eq!(preview.source_generation, self.generation);
        assert_eq!(preview.source_revision, revision);
        assert_eq!(self.count(), 0);
        (id, preview)
    }

    fn trial(&self, id: &str) -> Value {
        let library = self.backups.library(id).unwrap();
        for original in [BOOK, QUIZ, BOOK, QUIZ] {
            let content = self.backups.asset(id, &assets::hash(original)).unwrap();
            assert_eq!(content, BASE64_STANDARD.encode(original));
        }
        library
    }

    fn count(&self) -> usize {
        fs::read_dir(self.output.path()).unwrap().count()
    }

    fn assert_no_publication(&self) {
        let count: usize = self
            .storage
            .connection()
            .unwrap()
            .query_row("SELECT count(*) FROM backup_exports", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 0);
    }

    fn assert_state(&self, id: &str, expected: &str) {
        let state: String = self.storage.connection().unwrap().query_row(
            "SELECT state FROM backup_exports WHERE operation_id=?1 AND (SELECT count(*) FROM backup_exports)=1",
            [id], |row| row.get(0)
        ).unwrap();
        assert_eq!(state, expected);
    }

    fn bytes(&self, receipt: &Receipt) -> Vec<u8> {
        assert_eq!(self.count(), 1);
        let bytes = fs::read(self.output.path().join(&receipt.file_name)).unwrap();
        assert_eq!(assets::hash(&bytes), receipt.sha256);
        bytes
    }
}

#[test]
fn shared_originals_and_the_last_draft_publish_exactly_once_after_another_writer_removes_everything()
 {
    let session = with_draft();
    let (id, preview) = session.prepare(1);
    assert_eq!(preview.material_count, 2);
    assert_eq!(preview.object_count, 2);
    let snapshot = serde_json::to_value(session.storage.load_library().unwrap()).unwrap();
    let other = Storage::open(session.source.path()).unwrap();
    let remove = json!({
        "version":1,"requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be33","expectedRevision":1,
        "nextMaterialId":3,"order":[],"upserts":[],"removedIds":[1,2],"assets":[]
    });
    assert_eq!(save(&other, &remove), Ok(2));
    assert_eq!(
        fs::read_dir(session.source.path().join("objects"))
            .unwrap()
            .count(),
        0
    );

    // 原操作重试不得根据新版本再取一次快照，更不能给同一操作换版本。
    assert_eq!(
        session
            .backups
            .prepare(&session.storage, &id, &session.generation, 1)
            .unwrap(),
        preview
    );
    assert_eq!(
        session
            .backups
            .prepare(&session.storage, &id, &session.generation, 2),
        Err(Error::Conflict)
    );
    assert_eq!(session.trial(&id), snapshot);
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    assert!(session.backups.require_idle().is_ok());
    session.assert_state(&id, "published");
    let bytes = session.bytes(&preview);
    let reader = BackupReader::open(bytes.as_slice()).unwrap();
    assert_eq!(serde_json::to_value(reader.candidate()).unwrap(), snapshot);
    assert_eq!(
        snapshot["materials"][1]["progress"]["practice"]["answers"]["2"]["draft"],
        "导出前的草稿"
    );
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    assert_eq!(bytes, session.bytes(&preview));
    assert_eq!(save(&other, &remove), Ok(2));
    let current = other.load_library().unwrap();
    assert!(current.materials.is_empty());
    assert_eq!(current.next_material_id, 3);
    assert_eq!(current.revision, 2);
}

#[test]
fn empty_library_requires_a_catalog_trial_and_does_not_advance_the_source() {
    let session = empty();
    let (id, preview) = session.prepare(0);
    assert_eq!(preview.material_count, 0);
    assert_eq!(preview.object_count, 0);
    let snapshot = session.backups.library(&id).unwrap();
    assert_eq!(snapshot["materials"], json!([]));
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    let bytes = session.bytes(&preview);
    let reader = BackupReader::open(bytes.as_slice()).unwrap();
    assert_eq!(serde_json::to_value(reader.candidate()).unwrap(), snapshot);
    assert_eq!(
        serde_json::to_value(session.storage.load_library().unwrap()).unwrap(),
        snapshot
    );
    session.assert_state(&id, "published");
}

#[test]
fn missing_catalog_trial_even_for_empty_library_prevents_publication() {
    let session = empty();
    let (id, _) = session.prepare(0);
    assert_eq!(
        session.backups.publish(&session.storage, &id),
        Err(Error::Invalid)
    );
    assert_eq!(session.count(), 0);
    session.assert_no_publication();
}

#[test]
fn wrong_operation_wrong_order_and_half_read_shared_originals_cannot_pass_trial() {
    let session = with_draft();
    let (id, _) = session.prepare(1);
    let unrelated = new_id().unwrap();
    assert_eq!(session.backups.library(&unrelated), Err(Error::Invalid));
    assert_eq!(
        session.backups.publish(&session.storage, &unrelated),
        Err(Error::Invalid)
    );
    assert_eq!(
        session.backups.asset(&id, &assets::hash(BOOK)),
        Err(Error::Invalid)
    );
    session.backups.library(&id).unwrap();
    assert_eq!(
        session.backups.asset(&id, &assets::hash(QUIZ)),
        Err(Error::Invalid)
    );
    session.backups.asset(&id, &assets::hash(BOOK)).unwrap();
    session.backups.asset(&id, &assets::hash(QUIZ)).unwrap();
    assert_eq!(
        session.backups.publish(&session.storage, &id),
        Err(Error::Invalid)
    );
    assert_eq!(session.count(), 0);
    session.assert_no_publication();
}

#[test]
fn cancel_at_picker_and_preview_revokes_authority_and_never_publishes() {
    let session = with_draft();
    assert!(
        session
            .backups
            .choose(&session.storage, || None)
            .unwrap()
            .is_none()
    );
    assert!(session.backups.require_idle().is_ok());
    let id = session.select();
    assert!(matches!(
        session
            .backups
            .choose(&session.storage, || panic!("重复打开选择器")),
        Err(Error::Busy)
    ));
    session.backups.cancel(&id).unwrap();
    assert_eq!(
        session
            .backups
            .prepare(&session.storage, &id, &session.generation, 1),
        Err(Error::Invalid)
    );
    let (next, _) = session.prepare(1);
    assert_ne!(id, next);
    assert_eq!(session.backups.cancel(&id), Err(Error::Invalid));
    session.trial(&next);
    session.backups.cancel(&next).unwrap();
    assert!(session.backups.require_idle().is_ok());
    assert!(session.backups.publish(&session.storage, &next).is_err());
    assert_eq!(session.count(), 0);
    session.assert_no_publication();
    assert_eq!(session.storage.load_library().unwrap().revision, 1);
}

#[test]
fn existing_target_after_preview_remains_byte_for_byte_unchanged() {
    let session = with_draft();
    let (id, preview) = session.prepare(1);
    session.trial(&id);
    let existing = session.output.path().join(&preview.file_name);
    fs::write(&existing, b"prior backup").unwrap();
    assert_eq!(
        session.backups.publish(&session.storage, &id),
        Err(Error::Exists)
    );
    assert_eq!(fs::read(existing).unwrap(), b"prior backup");
    assert_eq!(session.count(), 1);
    session.assert_no_publication();
}

#[test]
fn active_library_and_its_descendants_are_not_backup_destinations() {
    let session = with_draft();
    let source = session.source.path();
    for path in [
        source.to_owned(),
        source.join("objects"),
        source.join("recovery"),
    ] {
        assert!(matches!(
            session.backups.choose(&session.storage, || Some(path)),
            Err(Error::Permission)
        ));
        assert!(session.backups.require_idle().is_ok());
    }
    assert_eq!(session.storage.load_library().unwrap().revision, 1);
    session.assert_no_publication();
}

#[cfg(unix)]
#[test]
fn directory_link_cannot_redirect_publication_to_the_active_library() {
    use std::os::unix::fs::symlink;
    let session = with_draft();
    let link = session.output.path().join("alias");
    symlink(session.source.path(), &link).unwrap();
    assert!(
        session
            .backups
            .choose(&session.storage, || Some(link.clone()))
            .is_err()
    );
    assert!(matches!(
        session
            .backups
            .choose(&session.storage, || Some(link.join("objects"))),
        Err(Error::Permission)
    ));
    assert_eq!(session.count(), 1);
    assert_eq!(
        fs::read_dir(session.source.path().join("objects"))
            .unwrap()
            .count(),
        2
    );
    session.assert_no_publication();
}

#[test]
fn stale_confirmation_cannot_export_the_later_commit() {
    let session = with_draft();
    let id = session.select();
    assert_eq!(
        session
            .backups
            .prepare(&session.storage, &id, &session.generation, 0),
        Err(Error::Conflict)
    );
    assert!(session.backups.publish(&session.storage, &id).is_err());
    assert_eq!(session.count(), 0);
    session.assert_no_publication();
}

fn interrupt_receipt() -> (Session, String, Receipt) {
    let session = with_draft();
    let (id, preview) = session.prepare(1);
    session.trial(&id);
    session
        .storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER stop_receipt BEFORE UPDATE OF state ON backup_exports
         WHEN NEW.state='published' BEGIN SELECT RAISE(ABORT,'模拟移动后回执中断'); END;",
        )
        .unwrap();
    assert_eq!(
        session.backups.publish(&session.storage, &id),
        Err(Error::Pending)
    );
    assert_eq!(session.backups.cancel(&id), Err(Error::Pending));
    session.assert_state(&id, "pending");
    assert!(BackupReader::open(session.bytes(&preview).as_slice()).is_ok());
    (session, id, preview)
}

#[test]
fn a_lost_publication_receipt_can_be_queried_without_writing_a_second_copy() {
    let (session, id, preview) = interrupt_receipt();
    let original = session.bytes(&preview);
    session
        .storage
        .connection()
        .unwrap()
        .execute_batch("DROP TRIGGER stop_receipt;")
        .unwrap();
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    session.assert_state(&id, "published");
    assert_eq!(session.bytes(&preview), original);
    assert_eq!(session.storage.load_library().unwrap().revision, 1);
}

#[test]
fn reopening_and_selecting_the_same_directory_reconciles_a_move_with_no_receipt() {
    let (session, id, preview) = interrupt_receipt();
    let original = session.bytes(&preview);
    let session = session.reopen();
    let result = session
        .backups
        .choose(&session.storage, || Some(session.output.path().to_owned()))
        .unwrap();
    assert!(matches!(result, Some(Choice::Recovered(receipt)) if receipt == preview));
    assert!(session.backups.require_idle().is_ok());
    session.assert_state(&id, "published");
    assert_eq!(session.bytes(&preview), original);
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    assert_eq!(session.storage.load_library().unwrap().revision, 1);
}

#[test]
fn published_but_undelivered_receipt_survives_reopen_until_acknowledged() {
    let session = with_draft();
    let (id, preview) = session.prepare(1);
    session.trial(&id);
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    session.assert_state(&id, "published");
    let original = session.bytes(&preview);

    // 已经写入 published，前端收到回执前进程中断。相同目标只能找回原操作。
    let session = session.reopen();
    assert!(
        session
            .backups
            .acknowledge(&session.storage, &new_id().unwrap(), &preview.sha256)
            .is_err()
    );
    assert!(
        session
            .backups
            .acknowledge(
                &session.storage,
                &preview.backup_id,
                &assets::hash(b"other")
            )
            .is_err()
    );
    let result = session
        .backups
        .choose(&session.storage, || Some(session.output.path().to_owned()))
        .unwrap();
    assert!(matches!(result, Some(Choice::Recovered(receipt)) if receipt == preview));
    session
        .backups
        .acknowledge(&session.storage, &preview.backup_id, &preview.sha256)
        .unwrap();

    // 确认回执本身也可能丢失，重启后允许重复确认，再次选择目录才开始新操作。
    let session = session.reopen();
    session
        .backups
        .acknowledge(&session.storage, &preview.backup_id, &preview.sha256)
        .unwrap();
    let next = session.select();
    assert_ne!(next, id);
    session.backups.cancel(&next).unwrap();
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    session.assert_state(&id, "published");
    assert_eq!(session.bytes(&preview), original);
}

#[test]
fn a_late_picker_after_session_reset_cannot_steal_the_next_authorization() {
    use std::sync::mpsc::sync_channel;
    let session = empty();
    let storage = &session.storage;
    let backups = &session.backups;
    let abandoned = tempdir().unwrap();
    let old_target = abandoned.path().to_owned();
    std::thread::scope(|scope| {
        let (started, wait_for_old) = sync_channel(0);
        let (release, held) = sync_channel(0);
        let old = scope.spawn(move || {
            backups.choose(storage, || {
                started.send(()).unwrap();
                held.recv().unwrap();
                Some(old_target)
            })
        });
        wait_for_old.recv().unwrap();
        assert!(backups.require_idle().is_err());
        backups.reset_session().unwrap();
        let selected = backups
            .choose(storage, || {
                release.send(()).unwrap();
                assert!(matches!(old.join().unwrap(), Err(Error::Conflict)));
                Some(session.output.path().to_owned())
            })
            .unwrap();
        let Some(Choice::Operation(id)) = selected else {
            panic!("新会话未获得授权")
        };
        let preview = backups
            .prepare(storage, &id, &session.generation, 0)
            .unwrap();
        backups.library(&id).unwrap();
        assert_eq!(backups.publish(storage, &id).unwrap(), preview);
        assert_eq!(session.count(), 1);
        assert_eq!(fs::read_dir(abandoned.path()).unwrap().count(), 0);
    });
}

#[test]
fn simultaneous_publication_attempts_can_only_create_one_file_and_one_record() {
    let session = with_draft();
    let (id, preview) = session.prepare(1);
    session.trial(&id);
    let start = std::sync::Barrier::new(2);
    let publish = || {
        start.wait();
        session.backups.publish(&session.storage, &id)
    };
    std::thread::scope(|scope| {
        let a = scope.spawn(publish);
        let b = scope.spawn(publish);
        let first = a.join().unwrap();
        let second = b.join().unwrap();
        assert!(first.is_ok() || second.is_ok());
        for result in [first, second] {
            match result {
                Ok(receipt) => assert_eq!(receipt, preview),
                Err(error) => assert_eq!(error, Error::Busy),
            }
        }
    });
    session.assert_state(&id, "published");
    let original = session.bytes(&preview);
    assert_eq!(
        session.backups.publish(&session.storage, &id).unwrap(),
        preview
    );
    assert_eq!(session.bytes(&preview), original);
}
