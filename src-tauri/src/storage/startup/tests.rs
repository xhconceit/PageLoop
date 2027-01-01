use super::*;
use crate::storage::tests::{initial, save};
use rusqlite::Connection;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use tempfile::{TempDir, tempdir};

fn setup() -> (TempDir, PathBuf) {
    let dir = tempdir().unwrap();
    let path = dir.path().join("app");
    (dir, path)
}

#[test]
fn desktop_uses_only_its_own_library() {
    let (dir, home) = setup();
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../../../tauri.conf.json")).unwrap();
    assert_eq!(config["identifier"], "io.github.xhconceit.pageloop");
    let other = dir.path().join("com.tauri.dev");
    let sibling = Storage::open(&other).unwrap();
    assert_eq!(save(&sibling, &initial()), Ok(1));
    drop(sibling);
    let db = other.join("pageloop.db");
    let untouched = fs::read(&db).unwrap();

    let current = Storage::managed(&home).unwrap();
    assert!(current.load_library().unwrap().materials.is_empty());
    assert_eq!(save(&current, &initial()), Ok(1));
    drop(current);
    assert!(home.join("library/pageloop.db").is_file());
    assert!(home.join("library/objects").is_dir());
    assert!(!home.join("library/recovery").exists());
    assert_eq!(fs::read_dir(&home).unwrap().count(), 1);
    assert_eq!(
        Storage::managed(&home)
            .unwrap()
            .load_library()
            .unwrap()
            .materials
            .len(),
        2
    );
    assert_eq!(fs::read(db).unwrap(), untouched);
}

#[test]
fn unrelated_files_cannot_block_saves_or_reopen() {
    let (_dir, home) = setup();
    let storage = Storage::managed(&home).unwrap();
    let unrelated = home.join(".library.pageloop");
    fs::create_dir_all(&unrelated).unwrap();
    fs::write(unrelated.join(".DS_Store"), "other").unwrap();
    assert_eq!(save(&storage, &initial()), Ok(1));
    drop(storage);
    assert_eq!(
        Storage::managed(&home)
            .unwrap()
            .load_library()
            .unwrap()
            .revision,
        1
    );
}

#[test]
fn sqlite_writer_child() {
    let Some(root) = std::env::var_os("PAGELOOP_TEST_ROOT") else {
        return;
    };
    let storage = Storage::managed(&PathBuf::from(root)).unwrap();
    let mut conn = storage.connection().unwrap();
    let _held = conn
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .unwrap();
    use std::io::Write;
    println!("REACHED lock");
    std::io::stdout().flush().unwrap();
    loop {
        std::thread::park();
    }
}

#[test]
fn sqlite_serializes_writers_across_processes_and_releases_on_exit() {
    let (_dir, path) = setup();
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "storage::startup::tests::sqlite_writer_child",
            "--nocapture",
        ])
        .env("PAGELOOP_TEST_ROOT", &path)
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let reached = BufReader::new(child.stdout.take().unwrap())
        .lines()
        .any(|line| line.unwrap().ends_with("REACHED lock"));
    if !reached {
        panic!("子进程未取得资料库锁，{}", child.wait().unwrap());
    }
    let concurrent = Storage::managed(&path);
    let result = concurrent.as_ref().map(|storage| {
        storage
            .connection()
            .unwrap()
            .busy_timeout(std::time::Duration::ZERO)
            .unwrap();
        save(storage, &initial())
    });
    child.kill().unwrap();
    assert!(!child.wait().unwrap().success());
    assert!(result.unwrap().unwrap_err().contains("占用"));
    let storage = concurrent.unwrap();
    assert_eq!(storage.load_library().unwrap().revision, 0);
    assert_eq!(save(&storage, &initial()), Ok(1));
}

#[test]
fn missing_database_or_objects_blocks_reopening() {
    for name in ["library/pageloop.db", "library/objects"] {
        let (_dir, home) = setup();
        let active = Storage::managed(&home).unwrap();
        assert_eq!(save(&active, &initial()), Ok(1));
        drop(active);
        let file = home.join(name);
        let moved = home.join("moved");
        fs::rename(&file, &moved).unwrap();
        assert!(Storage::managed(&home).is_err(), "{name}");
        assert!(!file.exists());
        fs::rename(&moved, &file).unwrap();
        assert_eq!(
            Storage::managed(&home)
                .unwrap()
                .load_library()
                .unwrap()
                .revision,
            1
        );
    }
}

#[test]
fn a_complete_copy_reopens_and_preserves_the_library_and_receipt() {
    let (_dir, home) = setup();
    let source = Storage::managed(&home).unwrap();
    assert_eq!(save(&source, &initial()), Ok(1));
    let snapshot = serde_json::json!(source.load_library().unwrap());
    drop(source);
    let original = home.join("original");
    let library = home.join("library");
    fs::rename(&library, &original).unwrap();
    fs::create_dir_all(library.join("objects")).unwrap();
    fs::copy(original.join("pageloop.db"), library.join("pageloop.db")).unwrap();
    for entry in fs::read_dir(original.join("objects")).unwrap() {
        let entry = entry.unwrap();
        fs::copy(
            entry.path(),
            library.join("objects").join(entry.file_name()),
        )
        .unwrap();
    }
    let copy = Storage::managed(&home).unwrap();
    assert_eq!(serde_json::json!(copy.load_library().unwrap()), snapshot);
    assert_eq!(save(&copy, &initial()), Ok(1));
    assert_eq!(save(&copy, &crate::storage::tests::remove()), Ok(2));
    drop(copy);
    assert_eq!(
        Storage::managed(&home)
            .unwrap()
            .load_library()
            .unwrap()
            .revision,
        2
    );
    assert_eq!(
        Storage::existing(&original)
            .unwrap()
            .load_library()
            .unwrap()
            .revision,
        1
    );
}

#[test]
fn unsupported_database_versions_block_all_access() {
    for sql in [
        "PRAGMA user_version=1",
        "PRAGMA user_version=2",
        "PRAGMA user_version=3",
        "PRAGMA user_version=4",
    ] {
        let (_dir, home) = setup();
        let current = Storage::managed(&home).unwrap();
        let file = home.join("library/pageloop.db");
        Connection::open(&file).unwrap().execute_batch(sql).unwrap();
        assert!(current.load_library().is_err());
        assert!(save(&current, &initial()).is_err());
        drop(current);
        let before = fs::read(&file).unwrap();
        assert!(Storage::managed(&home).is_err());
        assert_eq!(fs::read(&file).unwrap(), before);
    }
}

#[test]
fn generation_substitution_blocks_the_current_session() {
    let (_dir, home) = setup();
    let storage = Storage::managed(&home).unwrap();
    Connection::open(home.join("library/pageloop.db"))
        .unwrap()
        .execute(
            "UPDATE library_meta SET generation=?1",
            [new_uuid_v4().unwrap()],
        )
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(save(&storage, &initial()).is_err());
}

#[test]
fn misplaced_database_prevents_creating_an_empty_library() {
    let (_dir, home) = setup();
    let storage = Storage::open(&home).unwrap();
    assert_eq!(save(&storage, &initial()), Ok(1));
    drop(storage);
    let db = home.join("pageloop.db");
    let before = fs::read(&db).unwrap();
    assert!(Storage::managed(&home).is_err());
    assert!(!home.join("library").exists());
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn incomplete_library_is_never_initialized_in_place() {
    let (_dir, home) = setup();
    let path = home.join("library");
    fs::create_dir_all(&path).unwrap();
    assert!(Storage::managed(&home).is_err());
    assert_eq!(fs::read_dir(path).unwrap().count(), 0);
}

#[test]
fn interrupted_creation_can_retry_without_adopting_an_unpublished_database() {
    let (_dir, home) = setup();
    let pending = home.join(format!(".library-{}.tmp", new_uuid_v4().unwrap()));
    let unpublished = Storage::open(&pending).unwrap().load_library().unwrap();
    let before = fs::read(pending.join("pageloop.db")).unwrap();
    let published = Storage::managed(&home).unwrap().load_library().unwrap();
    assert_ne!(published.generation, unpublished.generation);
    assert_eq!(fs::read(pending.join("pageloop.db")).unwrap(), before);
    assert_eq!(
        Storage::managed(&home)
            .unwrap()
            .load_library()
            .unwrap()
            .generation,
        published.generation
    );
}

#[test]
fn published_database_is_sufficient_to_reopen_after_interruption() {
    let (_dir, home) = setup();
    let database = Storage::open(&home.join("library")).unwrap();
    assert_eq!(save(&database, &initial()), Ok(1));
    let before = database.load_library().unwrap();
    drop(database);
    let after = Storage::managed(&home).unwrap().load_library().unwrap();
    assert_eq!(serde_json::json!(after), serde_json::json!(before));
    assert_eq!(fs::read_dir(home).unwrap().count(), 1);
}

#[test]
fn concurrent_initialization_uses_the_same_database() {
    let (_dir, home) = setup();
    let start = std::sync::Barrier::new(2);
    let load = || {
        start.wait();
        Storage::managed(&home)
            .unwrap()
            .load_library()
            .unwrap()
            .generation
    };
    std::thread::scope(|scope| {
        let peer = scope.spawn(load);
        let local = load();
        assert_eq!(peer.join().unwrap(), local);
        assert_eq!(
            Storage::managed(&home)
                .unwrap()
                .load_library()
                .unwrap()
                .generation,
            local
        );
    });
}

#[cfg(unix)]
#[test]
fn symlinked_application_paths_are_never_followed() {
    let (dir, home) = setup();
    let target = dir.path().join("target");
    fs::create_dir(&target).unwrap();
    std::os::unix::fs::symlink(&target, &home).unwrap();
    assert!(Storage::managed(&home).is_err());
    assert_eq!(fs::read_dir(target).unwrap().count(), 0);
}
