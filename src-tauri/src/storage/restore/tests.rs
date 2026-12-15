mod persistence;

use std::fs::{self, File};
use std::io::{Seek, Write};
use std::time::Duration;

use base64::Engine;
use serde_json::json;
use tempfile::{TempDir, tempdir};

use super::*;
use crate::storage::{
    MAX_SAFE_INTEGER, REVISION_CONFLICT, SaveRequest,
    assets::hash,
    legacy::LegacyStorage,
    publication::Backups,
    tests::{initial, save},
    valid_uuid_v4,
};

const PACKAGE: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.zip");
const BOOK: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/book.txt");
const QUIZ: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/quiz.json");

fn build() -> (TempDir, RestoreTrial) {
    let parent = tempdir().unwrap();
    let trial = RestoreTrial::build(
        parent.path(),
        Directory::open_root(parent.path()).unwrap(),
        &mut BackupReader::open(PACKAGE).unwrap(),
        None,
    )
    .unwrap();
    (parent, trial)
}

fn deliver(trial: &mut RestoreTrial) {
    let library = trial.library().unwrap();
    assert_eq!(library["revision"], 0);
    assert_eq!(library["nextMaterialId"], 6);
    assert_eq!(library["materials"][0]["id"], 3);
    assert_eq!(library["materials"][1]["id"], 1);
    assert_ne!(
        library["materials"][0]["progress"],
        library["materials"][1]["progress"]
    );
    for bytes in [BOOK, QUIZ, BOOK, QUIZ] {
        assert_eq!(trial.read_asset(&hash(bytes)).unwrap(), bytes);
    }
}

#[test]
fn standalone_trial_uses_real_disk_assets_and_never_replays_a_previous_request() {
    let (_parent, mut trial) = build();
    let path = trial.files.path().to_owned();
    assert_eq!(fs::read_dir(path.join("objects")).unwrap().count(), 2);
    assert!(trial.finish().is_err());
    deliver(&mut trial);
    let receipt = serde_json::to_value(trial.finish().unwrap()).unwrap();
    assert_eq!(receipt["sourceRevision"], 7);
    assert_eq!(receipt["revision"], 0);
    assert_ne!(receipt["sourceGeneration"], receipt["generation"]);
    assert!(receipt.get("targetRevision").is_none());
    let candidate = Storage::open(&path).unwrap();
    let library = candidate.load_library().unwrap();
    assert_eq!(library.generation, receipt["generation"]);
    assert_eq!(library.materials, trial.library.materials);
    let request: SaveRequest = serde_json::from_value(json!({
        "version":1, "expectedRevision":0, "generation":receipt["sourceGeneration"],
        "requestId":"0:8c1ff764-ab85-46b4-8405-79c6fa61be31",
        "nextMaterialId":6,"order":[],"upserts":[],"removedIds":[3,1],"assets":[]
    }))
    .unwrap();
    assert_eq!(
        candidate.save_library(&request),
        Err(REVISION_CONFLICT.into())
    );
    assert_eq!(
        candidate.load_library().unwrap().materials,
        library.materials
    );
    drop(candidate);
    trial.verify().unwrap();
    drop(trial);
    assert_eq!(fs::metadata(path.join("pageloop.db")).unwrap().len(), 0);
    assert_eq!(
        fs::metadata(path.join("objects").join(hash(BOOK)))
            .unwrap()
            .len(),
        0
    );
}

#[test]
fn migration_at_revision_zero_can_rebuild_after_the_source_is_gone() {
    let source = tempdir().unwrap();
    let legacy = LegacyStorage::open(source.path().to_owned()).unwrap();
    legacy.save_book("旧版.txt", "1.1 小节\n原始字节").unwrap();
    drop(legacy);
    let storage = Storage::open(source.path()).unwrap();
    let original = storage.load_library().unwrap();
    assert_eq!(original.revision, 0);
    let mut export = storage
        .capture(&original.generation, 0, &new_uuid_v4().unwrap())
        .unwrap();
    let mut archive = tempfile::tempfile().unwrap();
    export.write(&mut archive).unwrap();
    drop(export);
    drop(storage);
    source.close().unwrap();
    archive.rewind().unwrap();
    let mut reader = BackupReader::open(archive).unwrap();
    let mut trial = RestoreTrial::offline(&mut reader).unwrap();
    drop(reader);
    let data = trial.library().unwrap();
    assert_eq!(data["materials"][0]["quiz"], Value::Null);
    assert_eq!(data["nextMaterialId"], 2);
    assert_eq!(trial.library.materials, original.materials);
    let bytes = "1.1 小节\n原始字节".as_bytes();
    assert_eq!(trial.read_asset(&hash(bytes)).unwrap(), bytes);
    assert!(trial.finish().is_ok());
    assert!(!trial.files.path().join("files").exists());
}

#[test]
fn repeated_catalog_reads_do_not_restart_delivery_or_extend_the_deadline() {
    let (_parent, mut trial) = build();
    trial.library().unwrap();
    trial.read_asset(&hash(BOOK)).unwrap();
    trial.library().unwrap();
    assert!(trial.read_asset(&hash(BOOK)).is_err());
    trial.delivery.as_mut().unwrap().started = Instant::now()
        .checked_sub(Duration::from_secs(121))
        .unwrap();
    assert_eq!(
        trial.read_asset(&hash(QUIZ)),
        Err(BackupError::LimitExceeded)
    );
    assert_eq!(trial.library(), Err(BackupError::LimitExceeded));
    assert!(trial.finish().is_err());
}

#[test]
fn replaced_candidate_with_identical_bytes_is_never_read_or_truncated() {
    let (parent, mut trial) = build();
    trial.library().unwrap();
    let asset = trial.files.path().join("objects").join(hash(BOOK));
    let original = parent.path().join("original");
    fs::rename(&asset, &original).unwrap();
    fs::copy(&original, &asset).unwrap();
    assert!(trial.read_asset(&hash(BOOK)).is_err());
    drop(trial);
    assert_eq!(fs::read(&asset).unwrap(), BOOK);
    assert_eq!(fs::read(&original).unwrap(), BOOK);
}

#[test]
fn replacing_the_database_after_trial_invalidates_the_seal() {
    let (parent, mut trial) = build();
    deliver(&mut trial);
    let db = trial.files.path().join("pageloop.db");
    let old = parent.path().join("old");
    fs::rename(&db, &old).unwrap();
    fs::copy(&old, &db).unwrap();
    assert_eq!(trial.verify(), Err(Error::Conflict));
    drop(trial);
    assert_eq!(fs::read(&old).unwrap(), fs::read(&db).unwrap());
    assert!(fs::metadata(db).unwrap().len() > 0);
}

fn overwrite_same_stamp(path: &Path) {
    let mut file = File::options().write(true).open(path).unwrap();
    let time = file.metadata().unwrap().modified().unwrap();
    file.write_all(b"changed").unwrap();
    file.set_modified(time).unwrap();
}

#[test]
fn same_size_and_mtime_cannot_disguise_a_database_edit_or_allow_cleanup() {
    let (_parent, mut trial) = build();
    deliver(&mut trial);
    let root = trial.files.path().to_owned();
    let db = root.join("pageloop.db");
    overwrite_same_stamp(&db);
    assert!(trial.finish().is_err());
    drop(trial);
    assert!(fs::read(db).unwrap().starts_with(b"changed"));
    assert_eq!(
        fs::read(root.join("objects").join(hash(BOOK))).unwrap(),
        BOOK
    );
}

#[test]
fn an_extra_object_or_database_sidecar_invalidates_the_entire_trial() {
    for extra in ["objects/extra", "pageloop.db-wal", "recovery/unknown"] {
        let (_parent, mut trial) = build();
        deliver(&mut trial);
        let path = trial.files.path().join(extra);
        fs::write(&path, b"foreign").unwrap();
        assert_eq!(trial.verify(), Err(Error::Conflict));
        drop(trial);
        assert_eq!(fs::read(path).unwrap(), b"foreign");
    }
}

#[test]
fn an_additional_hard_link_cannot_be_used_to_erase_an_object() {
    let (parent, mut trial) = build();
    deliver(&mut trial);
    let alias = parent.path().join("alias");
    fs::hard_link(trial.files.path().join("objects").join(hash(BOOK)), &alias).unwrap();
    assert!(trial.finish().is_err());
    drop(trial);
    assert_eq!(fs::read(alias).unwrap(), BOOK);
}

#[cfg(unix)]
#[test]
fn swapping_a_directory_before_or_after_build_cannot_redirect_writes_or_cleanup() {
    let parent = tempdir().unwrap();
    let scratch = parent.path().join("trial");
    fs::create_dir(&scratch).unwrap();
    let base = Directory::open_root(&scratch).unwrap();
    fs::rename(&scratch, parent.path().join("previous")).unwrap();
    fs::create_dir(&scratch).unwrap();
    assert!(matches!(
        RestoreTrial::build(
            &scratch,
            base,
            &mut BackupReader::open(PACKAGE).unwrap(),
            None
        ),
        Err(Error::Conflict)
    ));
    assert_eq!(fs::read_dir(&scratch).unwrap().count(), 0);

    let (_parent, mut trial) = build();
    deliver(&mut trial);
    let root = trial.files.path().to_owned();
    let moved = root.with_file_name("moved");
    fs::rename(&root, &moved).unwrap();
    fs::create_dir(&root).unwrap();
    fs::write(root.join("pageloop.db"), b"foreign").unwrap();
    assert!(trial.finish().is_err());
    drop(trial);
    assert_eq!(fs::read(root.join("pageloop.db")).unwrap(), b"foreign");
    assert_eq!(
        fs::read(moved.join("objects").join(hash(BOOK))).unwrap(),
        BOOK
    );
}

struct Desktop {
    jobs: Backups,
    storage: Storage,
    base: TempDir,
}

impl Desktop {
    fn open() -> Self {
        let base = tempdir().unwrap();
        let storage = Storage::open(&base.path().join("active")).unwrap();
        fs::write(base.path().join("package.zip"), PACKAGE).unwrap();
        Self {
            jobs: Backups::default(),
            storage,
            base,
        }
    }

    fn path(&self) -> std::path::PathBuf {
        self.base.path().join("package.zip")
    }

    fn choose(&self) -> String {
        self.jobs
            .choose_restore(&self.storage, || Some(self.path()))
            .unwrap()
            .unwrap()
    }

    fn read(&self, id: &str) -> Value {
        let library = self.jobs.load_restore(id).unwrap();
        for source in [BOOK, QUIZ, BOOK, QUIZ] {
            let value = self.jobs.read_restore_asset(id, &hash(source)).unwrap();
            assert_eq!(value, crate::storage::BASE64_STANDARD.encode(source));
        }
        library
    }
}

#[test]
fn target_high_water_mark_is_kept_and_a_second_preflight_gets_a_fresh_generation() {
    let app = Desktop::open();
    let mut initial = initial();
    initial["nextMaterialId"] = json!(MAX_SAFE_INTEGER);
    assert_eq!(save(&app.storage, &initial), Ok(1));
    let active = app.storage.load_library().unwrap();
    let db = app.storage.disk.database();
    let before = fs::read(&db).unwrap();
    let id = app.choose();
    let summary = app.jobs.prepare_restore(&app.storage, &id).unwrap();
    assert_eq!(summary.next_material_id, MAX_SAFE_INTEGER);
    assert_eq!(summary.source_next_material_id, 6);
    assert_eq!(summary.target.as_ref().unwrap().target_revision, 1);
    assert_ne!(summary.generation, active.generation);
    assert!(valid_uuid_v4(&summary.generation));
    assert_eq!(
        app.jobs.prepare_restore(&app.storage, &id).unwrap(),
        summary
    );
    let data = app.read(&id);
    assert_eq!(data["generation"], summary.generation);
    assert_eq!(data["revision"], 0);
    assert_eq!(data["nextMaterialId"], MAX_SAFE_INTEGER);
    for _ in 0..2 {
        assert_eq!(
            app.jobs
                .finish_restore(&app.storage, &id, &hash(PACKAGE))
                .unwrap(),
            summary
        );
    }
    assert!(app.jobs.require_idle().is_err());
    app.jobs.cancel_restore(&id).unwrap();
    app.jobs.cancel_restore(&id).unwrap();
    assert!(app.jobs.require_idle().is_ok());
    let second = app.choose();
    assert_ne!(id, second);
    assert_ne!(
        app.jobs
            .prepare_restore(&app.storage, &second)
            .unwrap()
            .generation,
        summary.generation
    );
    app.jobs.cancel_restore(&second).unwrap();
    assert_eq!(fs::read(db).unwrap(), before);
    assert_eq!(fs::read(app.path()).unwrap(), PACKAGE);
    assert_eq!(
        app.storage.load_library().unwrap().materials,
        active.materials
    );
}

#[test]
fn a_new_commit_in_another_connection_invalidates_the_original_target() {
    let app = Desktop::open();
    let id = app.choose();
    let preview = app.jobs.prepare_restore(&app.storage, &id).unwrap();
    assert_eq!(preview.next_material_id, 6);
    app.read(&id);
    let other = Storage::open(&app.base.path().join("active")).unwrap();
    assert_eq!(save(&other, &initial()), Ok(1));
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &id, &hash(PACKAGE)),
        Err(Error::Conflict)
    );
    assert!(app.jobs.require_idle().is_ok());
    assert_eq!(app.storage.load_library().unwrap().revision, 1);
    assert_eq!(app.storage.load_library().unwrap().materials.len(), 2);
}

#[test]
fn purpose_and_session_boundaries_revoke_stale_authorizations() {
    let app = Desktop::open();
    assert_eq!(app.jobs.choose_restore(&app.storage, || None), Ok(None));
    let id = app.choose();
    assert!(matches!(
        app.jobs.choose(&app.storage, || panic!("不应再次选目录")),
        Err(Error::Busy)
    ));
    assert_eq!(app.jobs.cancel(&id), Err(Error::Invalid));
    assert_eq!(
        app.jobs.prepare_restore(&app.storage, "wrong"),
        Err(Error::Invalid)
    );
    app.jobs.prepare_restore(&app.storage, &id).unwrap();
    assert_eq!(app.jobs.library(&id), Err(Error::Invalid));
    assert_eq!(app.jobs.publish(&app.storage, &id), Err(Error::Invalid));
    app.jobs.reset_session().unwrap();
    assert_eq!(app.jobs.load_restore(&id), Err(Error::Invalid));
    assert!(app.jobs.require_idle().is_ok());
    assert!(app.storage.load_library().unwrap().materials.is_empty());
}

#[test]
fn partial_delivery_and_a_different_archive_digest_cannot_be_sealed() {
    let app = Desktop::open();
    let id = app.choose();
    app.jobs.prepare_restore(&app.storage, &id).unwrap();
    app.jobs.load_restore(&id).unwrap();
    app.jobs.read_restore_asset(&id, &hash(BOOK)).unwrap();
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &id, &hash(PACKAGE)),
        Err(Error::Invalid)
    );
    let next = app.choose();
    app.jobs.prepare_restore(&app.storage, &next).unwrap();
    app.read(&next);
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &next, &hash(BOOK)),
        Err(Error::Conflict)
    );
    assert_eq!(app.jobs.load_restore(&next), Err(Error::Invalid));
}

#[test]
fn source_replacement_before_capture_and_same_stamp_rewrite_after_delivery_are_rejected() {
    let app = Desktop::open();
    let id = app.choose();
    let path = app.path();
    let old = app.base.path().join("old");
    fs::rename(&path, &old).unwrap();
    fs::copy(&old, &path).unwrap();
    assert_eq!(
        app.jobs.prepare_restore(&app.storage, &id),
        Err(Error::Conflict)
    );
    let next = app.choose();
    app.jobs.prepare_restore(&app.storage, &next).unwrap();
    app.read(&next);
    overwrite_same_stamp(&path);
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &next, &hash(PACKAGE)),
        Err(Error::Conflict)
    );
    assert_eq!(fs::read(old).unwrap(), PACKAGE);
    assert!(fs::read(path).unwrap().starts_with(b"changed"));
    assert_eq!(app.storage.load_library().unwrap().revision, 0);
}

#[test]
fn refusing_an_active_file_or_an_oversize_input_does_not_touch_the_library() {
    let app = Desktop::open();
    let db = app.storage.disk.database();
    let before = fs::read(&db).unwrap();
    assert_eq!(
        app.jobs.choose_restore(&app.storage, || Some(db.clone())),
        Err(Error::Permission)
    );
    let path = app.path();
    File::options()
        .write(true)
        .open(&path)
        .unwrap()
        .set_len(1024 * 1024 * 1024 + 1)
        .unwrap();
    assert_eq!(
        app.jobs.choose_restore(&app.storage, || Some(path)),
        Err(Error::Limit)
    );
    assert!(app.jobs.require_idle().is_ok());
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn a_sealed_operation_cannot_replay_a_preview_after_the_source_has_changed() {
    let app = Desktop::open();
    let id = app.choose();
    let preview = app.jobs.prepare_restore(&app.storage, &id).unwrap();
    app.read(&id);
    assert_eq!(
        app.jobs
            .finish_restore(&app.storage, &id, &hash(PACKAGE))
            .unwrap(),
        preview
    );
    overwrite_same_stamp(&app.path());
    assert_eq!(
        app.jobs.prepare_restore(&app.storage, &id),
        Err(Error::Conflict)
    );
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &id, &hash(PACKAGE)),
        Err(Error::Invalid)
    );
    assert!(app.jobs.require_idle().is_ok());
    assert!(fs::read(app.path()).unwrap().starts_with(b"changed"));
}

#[cfg(unix)]
#[test]
fn expanded_permissions_prevent_reading_and_cleaning_a_candidate() {
    use std::os::unix::fs::PermissionsExt;

    let (_parent, mut trial) = build();
    let objects = trial.files.path().join("objects");
    assert_eq!(
        fs::metadata(&objects).unwrap().permissions().mode() & 0o777,
        0o700
    );
    trial.library().unwrap();
    fs::set_permissions(&objects, fs::Permissions::from_mode(0o750)).unwrap();
    assert_eq!(trial.read_asset(&hash(BOOK)), Err(BackupError::Permission));
    drop(trial);
    assert_eq!(fs::read(objects.join(hash(BOOK))).unwrap(), BOOK);
}

#[cfg(unix)]
#[test]
fn selecting_a_source_link_never_follows_it_or_grants_read_access() {
    let app = Desktop::open();
    let link = app.base.path().join("shortcut.zip");
    std::os::unix::fs::symlink(app.path(), &link).unwrap();
    assert!(
        app.jobs
            .choose_restore(&app.storage, || Some(link))
            .is_err()
    );
    assert!(app.jobs.require_idle().is_ok());
    assert_eq!(fs::read(app.path()).unwrap(), PACKAGE);
}

#[test]
fn a_corrupt_archive_cannot_borrow_identical_active_assets() {
    let app = Desktop::open();
    let mut request = initial();
    for item in request["upserts"].as_array_mut().unwrap() {
        item["book"]["digest"] = json!(hash(BOOK));
        item["quiz"]["digest"] = json!(hash(QUIZ));
    }
    for (index, bytes) in [BOOK, QUIZ].into_iter().enumerate() {
        request["assets"][index] =
            json!({"digest":hash(bytes),"base64":crate::storage::BASE64_STANDARD.encode(bytes)});
    }
    save(&app.storage, &request).unwrap();
    let before = fs::read(app.storage.disk.database()).unwrap();
    let mut corrupted = PACKAGE.to_vec();
    let start = corrupted
        .windows(BOOK.len())
        .position(|bytes| bytes == BOOK)
        .unwrap();
    corrupted[start] ^= 1;
    fs::write(app.path(), &corrupted).unwrap();
    let id = app.choose();
    assert_eq!(
        app.jobs.prepare_restore(&app.storage, &id),
        Err(Error::Invalid)
    );
    assert_eq!(app.jobs.load_restore(&id), Err(Error::Invalid));
    assert_eq!(fs::read(app.path()).unwrap(), corrupted);
    assert_eq!(fs::read(app.storage.disk.database()).unwrap(), before);
    assert_eq!(app.storage.disk.read(&hash(BOOK)).unwrap(), BOOK);
}

#[cfg(unix)]
#[test]
fn changing_an_ancestor_alias_invalidates_the_selected_file_even_if_the_old_copy_survives() {
    use std::os::unix::fs::symlink;
    let app = Desktop::open();
    let root = app.base.path();
    for name in ["before", "after"] {
        let folder = root.join(name).join("archives");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("input.zip"), PACKAGE).unwrap();
    }
    let alias = root.join("selected");
    symlink(root.join("before"), &alias).unwrap();
    let id = app
        .jobs
        .choose_restore(&app.storage, || Some(alias.join("archives/input.zip")))
        .unwrap()
        .unwrap();
    app.jobs.prepare_restore(&app.storage, &id).unwrap();
    app.read(&id);
    fs::rename(&alias, root.join("previous")).unwrap();
    symlink(root.join("after"), &alias).unwrap();
    assert_eq!(
        app.jobs.finish_restore(&app.storage, &id, &hash(PACKAGE)),
        Err(Error::Conflict)
    );
    assert_eq!(
        fs::read(root.join("before/archives/input.zip")).unwrap(),
        PACKAGE
    );
    assert_eq!(fs::read(alias.join("archives/input.zip")).unwrap(), PACKAGE);
    assert!(app.jobs.require_idle().is_ok());
}
