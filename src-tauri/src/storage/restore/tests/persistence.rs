use super::*;
use crate::storage::tests as fixtures;

const GENERATION: &str = "5b27f3d9-c209-4e51-85a6-5188ca52b452";

fn persistent(parent: &Path, generation: &str) -> Result<RestoreTrial, Error> {
    RestoreTrial::persistent(
        parent,
        Directory::open_root(parent).unwrap(),
        &mut BackupReader::open(PACKAGE).unwrap(),
        generation,
        6,
    )
}

fn sealed(parent: &Path) -> Seal {
    let mut trial = persistent(parent, GENERATION).unwrap();
    assert_eq!(trial.seal(), Err(Error::Invalid));
    deliver(&mut trial);
    let seal = trial.seal().unwrap();
    drop(trial);
    let encoded = serde_json::to_string(&seal).unwrap();
    assert!(!encoded.contains(parent.to_str().unwrap()));
    let decoded = serde_json::from_str(&encoded).unwrap();
    assert_eq!(seal, decoded);
    decoded
}

#[test]
fn only_persistent_trials_can_be_sealed_and_reverified_after_close() {
    let (_scratch, mut temporary) = build();
    deliver(&mut temporary);
    assert_eq!(temporary.seal(), Err(Error::Invalid));

    let parent = tempdir().unwrap();
    let seal = sealed(parent.path());
    assert_eq!(seal.generation(), GENERATION);
    let path = parent.path().join(GENERATION);
    assert_eq!(
        seal.root_id(),
        Directory::open_root(&path).unwrap().identity().unwrap()
    );
    let db = fs::read(path.join("pageloop.db")).unwrap();
    assert!(!db.is_empty());
    seal.verify(parent.path()).unwrap();
    let storage = Storage::open(&path).unwrap();
    let library = storage.load_library().unwrap();
    assert_eq!(library.generation, GENERATION);
    assert_eq!(library.revision, 0);
    assert_eq!(library.next_material_id, 6);
    assert_eq!(library.materials, temporary.library.materials);
    assert_eq!(storage.disk.read(&hash(BOOK)).unwrap(), BOOK);
    drop(storage);
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), db);
    seal.verify(parent.path()).unwrap();
}

#[test]
fn invalid_names_and_repeated_generations_cannot_overwrite_an_unconfirmed_candidate() {
    let parent = tempdir().unwrap();
    for name in ["../invalid", "objects", &GENERATION.to_ascii_uppercase()] {
        assert_eq!(persistent(parent.path(), name).err(), Some(Error::Invalid));
    }
    assert_eq!(fs::read_dir(parent.path()).unwrap().count(), 0);
    let trial = persistent(parent.path(), GENERATION).unwrap();
    let path = parent.path().join(GENERATION);
    let db = fs::read(path.join("pageloop.db")).unwrap();
    drop(trial);
    assert_eq!(
        persistent(parent.path(), GENERATION).err(),
        Some(Error::Exists)
    );
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), db);
    assert_eq!(
        fs::read(path.join("objects").join(hash(BOOK))).unwrap(),
        BOOK
    );
}

#[test]
fn a_persisted_seal_cannot_supply_untrusted_paths_or_duplicate_objects() {
    let parent = tempdir().unwrap();
    let seal = sealed(parent.path());
    let valid = serde_json::to_value(&seal).unwrap();
    let mut invalid = valid.clone();
    invalid["generation"] = json!("../other");
    let decoded: Seal = serde_json::from_value(invalid).unwrap();
    assert_eq!(decoded.verify(parent.path()), Err(Error::Invalid));

    let mut invalid = valid.clone();
    invalid["assets"][0]["digest"] = json!("../pageloop.db");
    let decoded: Seal = serde_json::from_value(invalid).unwrap();
    assert_eq!(decoded.verify(parent.path()), Err(Error::Invalid));

    let mut invalid = valid.clone();
    invalid["assets"][1] = valid["assets"][0].clone();
    let decoded: Seal = serde_json::from_value(invalid).unwrap();
    assert_eq!(decoded.verify(parent.path()), Err(Error::Invalid));
    seal.verify(parent.path()).unwrap();
}

#[test]
fn a_closed_candidate_rejects_substitutions_even_with_identical_bytes_and_timestamps() {
    for relative in ["pageloop.db".to_owned(), format!("objects/{}", hash(BOOK))] {
        let parent = tempdir().unwrap();
        let seal = sealed(parent.path());
        let path = parent.path().join(GENERATION).join(relative);
        let moved = parent.path().join("original");
        fs::rename(&path, &moved).unwrap();
        let modified = fs::metadata(&moved).unwrap().modified().unwrap();
        fs::copy(&moved, &path).unwrap();
        File::options()
            .write(true)
            .open(&path)
            .unwrap()
            .set_modified(modified)
            .unwrap();
        assert_eq!(seal.verify(parent.path()), Err(Error::Conflict));
        assert_eq!(fs::read(&path).unwrap(), fs::read(&moved).unwrap());
        assert!(fs::metadata(path).unwrap().len() > 0);
    }
}

#[test]
fn a_closed_candidate_rejects_new_sidecars_and_same_stamp_content_changes() {
    let parent = tempdir().unwrap();
    let seal = sealed(parent.path());
    let path = parent.path().join(GENERATION);
    let sidecar = path.join("pageloop.db-journal");
    fs::write(&sidecar, b"other").unwrap();
    assert_eq!(seal.verify(parent.path()), Err(Error::Conflict));
    fs::rename(&sidecar, parent.path().join("saved")).unwrap();
    seal.verify(parent.path()).unwrap();
    let book = path.join("objects").join(hash(BOOK));
    overwrite_same_stamp(&book);
    assert_eq!(seal.verify(parent.path()), Err(Error::Invalid));
    assert!(fs::read(book).unwrap().starts_with(b"changed"));
    assert_eq!(
        fs::read(path.join("objects").join(hash(QUIZ))).unwrap(),
        QUIZ
    );
    assert_eq!(fs::read(parent.path().join("saved")).unwrap(), b"other");
}

#[test]
fn the_parent_directory_is_part_of_the_persistent_seal() {
    let parent = tempdir().unwrap();
    let other = tempdir().unwrap();
    let seal = sealed(parent.path());
    let path = parent.path().join(GENERATION);
    let moved = other.path().join(GENERATION);
    fs::rename(&path, &moved).unwrap();
    assert!(seal.verify(parent.path()).is_err());
    assert_eq!(seal.verify(other.path()), Err(Error::Conflict));
    assert_eq!(
        fs::read(moved.join("objects").join(hash(BOOK))).unwrap(),
        BOOK
    );
}

#[test]
fn rollback_rebuilds_active_records_without_copying_receipts_or_changing_the_old_library() {
    let old = tempdir().unwrap();
    let storage = Storage::open(old.path()).unwrap();
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TABLE old_session(value TEXT);
         INSERT INTO old_session VALUES ('private');
         INSERT INTO backup_exports VALUES (
            'bc5808aa-eac1-4d99-875b-22c81eb6e190','dc2dca8e-8bbc-4749-b000-6ca96b77af86',
            'dir','file',lower(hex(zeroblob(32))),'{}','published',1);",
        )
        .unwrap();
    let saved = storage.load_library().unwrap();
    let db = storage.disk.database();
    drop(storage);
    let before = fs::read(&db).unwrap();
    fs::write(old.path().join("recovery/old"), b"private").unwrap();
    fs::write(old.path().join("objects/unlisted"), b"private").unwrap();
    assert_eq!(
        retained(old.path(), &saved.generation, 0).err(),
        Some(Error::Conflict)
    );
    assert_eq!(
        retained(old.path(), GENERATION, 1).err(),
        Some(Error::Conflict)
    );
    let mut reader = retained(old.path(), &saved.generation, 1).unwrap();
    assert_eq!(reader.candidate().materials, saved.materials);
    assert_eq!(fs::read(&db).unwrap(), before);
    assert_eq!(
        fs::read(old.path().join("recovery/old")).unwrap(),
        b"private"
    );
    assert_eq!(
        fs::read(old.path().join("objects/unlisted")).unwrap(),
        b"private"
    );

    let parent = tempdir().unwrap();
    let mut trial = RestoreTrial::persistent(
        parent.path(),
        Directory::open_root(parent.path()).unwrap(),
        &mut reader,
        GENERATION,
        16,
    )
    .unwrap();
    let library = trial.library().unwrap();
    assert_eq!(library["nextMaterialId"], 16);
    assert_eq!(library["revision"], 0);
    assert_ne!(library["generation"], saved.generation);
    for bytes in [
        fixtures::BOOK,
        fixtures::QUIZ,
        fixtures::BOOK,
        fixtures::QUIZ,
    ] {
        assert_eq!(trial.read_asset(&hash(bytes)).unwrap(), bytes);
    }
    let seal = trial.seal().unwrap();
    drop(trial);
    seal.verify(parent.path()).unwrap();
    let new = Storage::open(&parent.path().join(GENERATION)).unwrap();
    assert_eq!(new.load_library().unwrap().materials, saved.materials);
    let clean: bool = new
        .connection()
        .unwrap()
        .query_one(
            "SELECT request_id IS NULL AND fingerprint IS NULL
         AND NOT EXISTS(SELECT 1 FROM backup_exports)
         AND NOT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='old_session')
         FROM library_meta",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(clean);
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn reading_a_retained_library_cannot_trigger_migration_or_create_missing_directories() {
    let old = tempdir().unwrap();
    let storage = Storage::open(old.path()).unwrap();
    let id = storage.load_library().unwrap().generation;
    let db = storage.disk.database();
    storage
        .connection()
        .unwrap()
        .execute_batch("PRAGMA user_version=1;")
        .unwrap();
    drop(storage);
    let before = fs::read(&db).unwrap();
    assert_eq!(retained(old.path(), &id, 0).err(), Some(Error::Unsupported));
    assert_eq!(fs::read(&db).unwrap(), before);
    let recovery = old.path().join("recovery");
    fs::rename(&recovery, old.path().join("original")).unwrap();
    assert!(retained(old.path(), &id, 0).is_err());
    assert!(!recovery.exists());
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn unexpected_journals_and_wal_mode_cannot_be_opened_or_repaired_for_rollback() {
    let old = tempdir().unwrap();
    let storage = Storage::open(old.path()).unwrap();
    let id = storage.load_library().unwrap().generation;
    let db = storage.disk.database();
    drop(storage);
    let journal = old.path().join("pageloop.db-journal");
    fs::write(&journal, b"private").unwrap();
    let before = fs::read(&db).unwrap();
    assert_eq!(retained(old.path(), &id, 0).err(), Some(Error::Conflict));
    assert_eq!(fs::read(&db).unwrap(), before);
    assert_eq!(fs::read(&journal).unwrap(), b"private");
    fs::rename(&journal, old.path().join("saved")).unwrap();
    rusqlite::Connection::open(&db)
        .unwrap()
        .execute_batch("PRAGMA journal_mode=WAL;")
        .unwrap();
    let before = fs::read(&db).unwrap();
    assert_eq!(retained(old.path(), &id, 0).err(), Some(Error::Unsupported));
    assert!(!old.path().join("pageloop.db-wal").exists());
    assert!(!old.path().join("pageloop.db-shm").exists());
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn invalid_generation_or_id_bounds_are_rejected_before_writing_any_candidate() {
    let parent = tempdir().unwrap();
    let mut reader = BackupReader::open(PACKAGE).unwrap();
    let source_generation = reader.candidate().generation.clone();
    for (generation, next) in [
        (source_generation.as_str(), 6),
        (GENERATION, 5),
        (GENERATION, MAX_SAFE_INTEGER + 1),
    ] {
        assert_eq!(
            RestoreTrial::persistent(
                parent.path(),
                Directory::open_root(parent.path()).unwrap(),
                &mut reader,
                generation,
                next,
            )
            .err(),
            Some(Error::Invalid)
        );
        assert_eq!(fs::read_dir(parent.path()).unwrap().count(), 0);
    }
}

#[test]
fn renaming_the_sealed_directory_and_relabeling_the_record_cannot_change_the_database_generation() {
    let parent = tempdir().unwrap();
    let seal = sealed(parent.path());
    let other = new_uuid_v4().unwrap();
    let moved = parent.path().join(&other);
    fs::rename(parent.path().join(GENERATION), &moved).unwrap();
    let mut encoded = serde_json::to_value(seal).unwrap();
    encoded["generation"] = json!(other);
    let relabeled: Seal = serde_json::from_value(encoded).unwrap();
    assert_eq!(relabeled.verify(parent.path()), Err(Error::Conflict));
    let library = Storage::open(&moved).unwrap().load_library().unwrap();
    assert_eq!(library.generation, GENERATION);
}

#[test]
fn hiding_a_missing_asset_from_the_seal_cannot_override_database_references() {
    let parent = tempdir().unwrap();
    let seal = sealed(parent.path());
    let mut encoded = serde_json::to_value(seal).unwrap();
    let asset = encoded["assets"].as_array_mut().unwrap().remove(0);
    let name = asset["digest"].as_str().unwrap();
    let path = parent.path().join(GENERATION);
    let db = fs::read(path.join("pageloop.db")).unwrap();
    let saved = parent.path().join("saved");
    fs::rename(path.join("objects").join(name), &saved).unwrap();
    let incomplete: Seal = serde_json::from_value(encoded).unwrap();
    assert!(incomplete.verify(parent.path()).is_err());
    assert_eq!(fs::read(path.join("pageloop.db")).unwrap(), db);
    assert!(fs::metadata(saved).unwrap().len() > 0);
}

#[test]
fn inspection_uses_a_foreign_key_checked_read_only_transaction() {
    let old = tempdir().unwrap();
    drop(Storage::open(old.path()).unwrap());
    let db = old.path().join("pageloop.db");
    let before = fs::read(&db).unwrap();
    read_only(old.path(), |tx, _| {
        assert!(tx.pragma_query_one::<bool>(None, "foreign_keys")?);
        assert!(tx.pragma_query_one::<bool>(None, "query_only")?);
        assert!(
            tx.execute("UPDATE library_meta SET next_material_id=9", [])
                .is_err()
        );
        Ok(())
    })
    .unwrap();
    assert_eq!(fs::read(&db).unwrap(), before);
    assert_eq!(fs::read_dir(old.path()).unwrap().count(), 3);
}

#[cfg(unix)]
#[test]
fn replacing_the_database_during_inspection_preserves_both_files_and_aborts_the_snapshot() {
    let old = tempdir().unwrap();
    drop(Storage::open(old.path()).unwrap());
    let db = old.path().join("pageloop.db");
    let original = old.path().join("original");
    let replacement = old.path().join("replacement");
    let before = fs::read(&db).unwrap();
    fs::copy(&db, &replacement).unwrap();
    let result = read_only(old.path(), |_, _| {
        fs::rename(&db, &original)?;
        fs::rename(&replacement, &db)?;
        Ok(())
    });
    assert_eq!(result, Err(Error::Conflict));
    assert_eq!(fs::read(db).unwrap(), before);
    assert_eq!(fs::read(original).unwrap(), before);
}

#[test]
fn rollback_cannot_repair_an_unreadable_asset_from_recovery() {
    let old = tempdir().unwrap();
    let storage = Storage::open(old.path()).unwrap();
    save(&storage, &initial()).unwrap();
    let generation = storage.load_library().unwrap().generation;
    let db = storage.disk.database();
    drop(storage);
    let before = fs::read(&db).unwrap();
    let digest = hash(fixtures::BOOK);
    let path = old.path().join("objects").join(&digest);
    let saved = old.path().join("recovery").join(&digest);
    fs::copy(&path, &saved).unwrap();
    overwrite_same_stamp(&path);
    assert_eq!(
        retained(old.path(), &generation, 1).err(),
        Some(Error::Invalid)
    );
    assert!(fs::read(path).unwrap().starts_with(b"changed"));
    assert_eq!(fs::read(saved).unwrap(), fixtures::BOOK);
    assert_eq!(fs::read(db).unwrap(), before);
}
