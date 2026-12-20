use super::*;
use crate::storage::legacy::LegacyStorage;

const APP: &str = "io.github.xhconceit.pageloop";
const OLD: &str = "com.tauri.dev";

#[test]
fn desktop_identifier_is_project_specific() {
    let config: Value = serde_json::from_str(include_str!("../../../../tauri.conf.json")).unwrap();
    assert_eq!(config["identifier"], APP);
    assert_eq!(crate::app_identity::IDENTIFIER, APP);
    assert_eq!(crate::app_identity::LEGACY_IDENTIFIER, OLD);
    assert_eq!(
        serde_json::to_value(Error::LocationConflict).unwrap(),
        "LOCATION_CONFLICT"
    );
    assert_eq!(
        serde_json::to_value(Error::UpgradeRequired).unwrap(),
        "UPGRADE_REQUIRED"
    );
}

#[test]
fn maintenance_first_does_not_register_a_migratable_single_book_as_damaged() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let legacy = LegacyStorage::open(old.clone()).unwrap();
    legacy.save_book("路由.txt", "1.1 路由\n正文").unwrap();
    drop(legacy);
    let before = fs::read(old.join("pageloop.db")).unwrap();
    let maintenance = Maintenance::default().status(&app);
    assert_eq!(fs::read(old.join("pageloop.db")).unwrap(), before);
    let migrated = Storage::managed(&app).unwrap().load_library().unwrap();
    assert!(matches!(maintenance, Err(Error::UpgradeRequired)));
    assert_eq!(migrated.materials.len(), 1);
    assert_eq!(migrated.materials[0].book.file_name, "路由.txt");
    assert_eq!(migrated.revision, 0);
    assert_eq!(fs::read_dir(old.join("files")).unwrap().count(), 1);
    let reopened = Storage::managed(&app).unwrap().load_library().unwrap();
    assert_eq!(reopened.generation, migrated.generation);
    assert_eq!(reopened.materials, migrated.materials);
}

#[test]
fn binding_loss_or_another_layout_invalidates_the_open_session_before_saving() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let storage = Storage::managed(&app).unwrap();
    let db = app.join("library/pageloop.db");
    let before = fs::read(&db).unwrap();
    let marker = app.join("library.location");
    let bytes = fs::read(&marker).unwrap();
    fs::write(&marker, b"incomplete").unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert_eq!(fs::read(&db).unwrap(), before);
    drop(storage);
    assert!(Storage::managed(&app).is_err());
    assert!(matches!(
        Maintenance::default().status(&app),
        Err(Error::LocationConflict)
    ));
    assert_eq!(fs::read(&marker).unwrap(), b"incomplete");
    fs::write(&marker, &bytes).unwrap();
    let storage = Storage::managed(&app).unwrap();
    let other = Storage::managed(&old).unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert_eq!(fs::read(&db).unwrap(), before);
    assert_eq!(other.load_library().unwrap().revision, 0);
}

#[test]
fn missing_bound_legacy_library_cannot_be_replaced_by_an_empty_installation() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let storage = Storage::managed(&old).unwrap();
    save(&storage, &initial()).unwrap();
    drop(storage);
    let before = Storage::managed(&app).unwrap().load_library().unwrap();
    let away = tempdir().unwrap();
    for name in [
        OLD,
        ".com.tauri.dev.pageloop",
        ".com.tauri.dev.pageloop.lock",
    ] {
        fs::rename(dir.path().join(name), away.path().join(name)).unwrap();
    }
    assert!(Storage::managed(&app).is_err());
    assert!(matches!(
        Maintenance::default().status(&app),
        Err(Error::LocationConflict)
    ));
    assert!(!app.join("library").exists());
    assert!(!app.join(".library.pageloop.lock").exists());
    for name in [
        OLD,
        ".com.tauri.dev.pageloop",
        ".com.tauri.dev.pageloop.lock",
    ] {
        fs::rename(away.path().join(name), dir.path().join(name)).unwrap();
    }
    let after = Storage::managed(&app).unwrap().load_library().unwrap();
    assert_eq!(after.generation, before.generation);
    assert_eq!(after.materials, before.materials);
}

#[cfg(unix)]
#[test]
fn symlinked_application_paths_and_replaced_binding_are_never_followed() {
    use std::os::unix::fs::symlink;
    let (dir, _) = setup();
    let external = tempdir().unwrap();
    let app = dir.path().join(APP);
    for name in [APP, OLD] {
        let alias = dir.path().join(name);
        symlink(external.path(), &alias).unwrap();
        assert!(Storage::managed(&app).is_err());
        assert!(Maintenance::default().status(&app).is_err());
        assert_eq!(fs::read_dir(external.path()).unwrap().count(), 0);
        fs::remove_file(alias).unwrap();
    }
    let storage = Storage::managed(&app).unwrap();
    let marker = app.join("library.location");
    let preserved = app.join("preserved");
    fs::rename(&marker, &preserved).unwrap();
    fs::copy(&preserved, &marker).unwrap();
    assert!(save(&storage, &initial()).is_err());
    drop(storage);
    fs::remove_file(&marker).unwrap();
    symlink(&preserved, &marker).unwrap();
    assert!(Storage::managed(&app).is_err());
    fs::remove_file(&marker).unwrap();
    fs::rename(preserved, marker).unwrap();
    assert_eq!(
        Storage::managed(&app)
            .unwrap()
            .load_library()
            .unwrap()
            .revision,
        0
    );
}

#[test]
fn new_library_does_not_claim_unrelated_webview_files_in_either_scope() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    for root in [&old, &app] {
        fs::create_dir_all(root.join("WebView2")).unwrap();
        fs::write(root.join("WebView2/Preferences"), b"keep").unwrap();
    }
    let storage = Storage::managed(&app).unwrap();
    save(&storage, &initial()).unwrap();
    let before = storage.load_library().unwrap();
    drop(storage);
    assert!(app.join("library/pageloop.db").is_file());
    assert!(app.join(".library.pageloop/control.db").is_file());
    assert!(app.join(".library.pageloop.lock").is_file());
    assert!(!dir.path().join(".com.tauri.dev.pageloop.lock").exists());
    assert!(!old.join("pageloop.db").exists());
    for root in [&old, &app] {
        assert_eq!(
            fs::read(root.join("WebView2/Preferences")).unwrap(),
            b"keep"
        );
    }
    let after = Storage::managed(&app).unwrap().load_library().unwrap();
    assert_eq!(after.generation, before.generation);
    assert_eq!(after.materials, before.materials);
}

#[test]
fn upgrade_adopts_pre_control_library_without_creating_a_second_one() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let storage = Storage::open(&old).unwrap();
    save(&storage, &initial()).unwrap();
    let before = storage.load_library().unwrap();
    drop(storage);
    let bytes = fs::read(old.join("pageloop.db")).unwrap();
    let upgraded = Storage::managed(&app).unwrap();
    let after = upgraded.load_library().unwrap();
    assert_eq!(after.generation, before.generation);
    assert_eq!(after.revision, before.revision);
    assert_eq!(after.next_material_id, before.next_material_id);
    assert_eq!(after.materials, before.materials);
    assert_eq!(fs::read(old.join("pageloop.db")).unwrap(), bytes);
    assert!(!app.join("library").exists());
    assert_eq!(save(&upgraded, &initial()), Ok(1));
    assert_eq!(save(&upgraded, &draft(&upgraded)), Ok(2));
    drop(upgraded);
    let reopened = Storage::managed(&app).unwrap().load_library().unwrap();
    assert_eq!(reopened.revision, 2);
    assert_eq!(reopened.generation, before.generation);
}

#[test]
fn upgraded_maintenance_and_normal_windows_share_the_original_lock_and_pending_recovery() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let storage = Storage::managed(&old).unwrap();
    save(&storage, &initial()).unwrap();
    let original = storage.load_library().unwrap();
    let mut session = Maintenance::default();
    assert!(matches!(session.status(&app), Err(Error::Busy)));
    drop(storage);
    let id = select(&mut session, &old);
    let plan = review(&mut session, &old, &id);
    let receipt = switch(&mut session, &old, &id, &plan).unwrap();
    let status = session.status(&app).unwrap();
    assert_eq!(status.receipt.as_ref(), Some(&receipt));
    assert_eq!(status.previous[0].generation, original.generation);
    let active = acknowledge(&app, &receipt);
    assert!(matches!(session.status(&old), Err(Error::Busy)));
    drop(active);
    let rollback = session.rollback(&app, &original.generation).unwrap();
    let plan = review(&mut session, &app, &rollback);
    let returned = switch(&mut session, &app, &rollback, &plan).unwrap();
    let back = acknowledge(&app, &returned).load_library().unwrap();
    assert_eq!(back.materials, original.materials);
    assert_ne!(back.generation, original.generation);
    assert!(!app.join("library").exists());
}

#[test]
fn conflicting_libraries_stop_both_modes_without_modifying_either() {
    let (dir, _) = setup();
    let app = dir.path().join(APP);
    let old = dir.path().join(OLD);
    let local = app.join("library");
    let mut snapshots = Vec::new();
    for root in [&old, &local] {
        let storage = Storage::managed(root).unwrap();
        save(&storage, &initial()).unwrap();
        drop(storage);
        let path = root.join("pageloop.db");
        snapshots.push((path.clone(), fs::read(path).unwrap()));
    }
    assert!(Storage::managed(&app).is_err());
    assert!(Maintenance::default().status(&app).is_err());
    for (path, bytes) in snapshots {
        assert_eq!(fs::read(path).unwrap(), bytes);
    }
}

#[test]
fn a_database_moved_to_the_application_root_cannot_be_hidden_by_a_new_library() {
    let (dir, _) = setup();
    let app = dir.path().join(APP);
    let misplaced = Storage::open(&app).unwrap();
    save(&misplaced, &initial()).unwrap();
    drop(misplaced);
    let db = app.join("pageloop.db");
    let before = fs::read(&db).unwrap();
    assert!(Storage::managed(&app).is_err());
    assert!(matches!(
        Maintenance::default().status(&app),
        Err(Error::LocationConflict)
    ));
    assert_eq!(fs::read(db).unwrap(), before);
    assert!(!app.join("library").exists());
    assert!(!app.join(".library.pageloop.lock").exists());
    assert!(!app.join("library.location").exists());
}

#[test]
fn incomplete_or_misplaced_layout_never_falls_back_to_a_new_empty_library() {
    for entry in [
        ".io.github.xhconceit.pageloop.pageloop.lock",
        ".io.github.xhconceit.pageloop.pageloop",
        "io.github.xhconceit.pageloop/objects",
        "io.github.xhconceit.pageloop/pageloop.db-wal",
        ".com.tauri.dev.pageloop.lock",
        ".com.tauri.dev.pageloop",
        "com.tauri.dev/objects",
        "com.tauri.dev/files",
        "com.tauri.dev/recovery",
        "com.tauri.dev/pageloop.db-journal",
        "com.tauri.dev/pageloop.db-wal",
        "com.tauri.dev/pageloop.db-shm",
    ] {
        let (dir, _) = setup();
        let app = dir.path().join(APP);
        let path = dir.path().join(entry);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"keep").unwrap();
        assert!(Storage::managed(&app).is_err(), "{entry}");
        assert!(Maintenance::default().status(&app).is_err(), "{entry}");
        assert_eq!(fs::read(path).unwrap(), b"keep");
        assert!(!app.join("library").exists());
        assert!(!app.join(".library.pageloop.lock").exists());
    }
}

#[test]
fn interrupted_binding_reopens_only_the_original_library() {
    for step in ["before_binding", "after_binding"] {
        let (dir, _) = setup();
        let old = dir.path().join(OLD);
        let app = dir.path().join(APP);
        let storage = Storage::managed(&old).unwrap();
        save(&storage, &initial()).unwrap();
        let before = storage.load_library().unwrap();
        drop(storage);
        let db = old.join("pageloop.db");
        let bytes = fs::read(&db).unwrap();
        stop_at(&dir, step, || {
            assert_eq!(
                app.join("library.location").exists(),
                step == "after_binding"
            );
            assert!(matches!(
                Maintenance::default().status(&app),
                Err(Error::Busy)
            ));
        });
        let after = Storage::managed(&app).unwrap().load_library().unwrap();
        assert_eq!(after.generation, before.generation);
        assert_eq!(after.revision, before.revision);
        assert_eq!(after.materials, before.materials);
        assert_eq!(fs::read(db).unwrap(), bytes);
        assert!(app.join("library.location").is_file());
        assert!(!app.join("library").exists());
    }
}

#[test]
fn binding_cannot_overwrite_a_competing_name() {
    let (dir, _) = setup();
    let old = dir.path().join(OLD);
    let app = dir.path().join(APP);
    let storage = Storage::managed(&old).unwrap();
    save(&storage, &initial()).unwrap();
    drop(storage);
    let db = old.join("pageloop.db");
    let bytes = fs::read(&db).unwrap();
    let marker = app.join("library.location");
    stop_at(&dir, "before_binding", || {
        fs::write(&marker, b"foreign").unwrap();
    });
    assert!(Storage::managed(&app).is_err());
    assert!(Maintenance::default().status(&app).is_err());
    assert_eq!(fs::read(marker).unwrap(), b"foreign");
    assert_eq!(fs::read(db).unwrap(), bytes);
    assert!(!app.join("library").exists());
}
