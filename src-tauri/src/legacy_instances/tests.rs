use std::fs;
use std::io::{self, BufRead, BufReader, Read};
use std::process::{Command, Stdio};

use rusqlite::{Connection, OpenFlags};
use tempfile::tempdir;

use super::ensure_absent;

const CHILD: &str = "PAGELOOP_TEST_IDLE_CONNECTION";
const DB: &str = "pageloop.db";

fn hold_database() -> Result<(), Box<dyn std::error::Error>> {
    let connection = Connection::open_with_flags(DB, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    connection.pragma_update(None, "foreign_keys", true)?;
    let version: u32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    assert_eq!(version, 2);
    assert!(connection.is_autocommit());
    // 通知父进程连接已空闲。父进程关闭标准输入才释放句柄。
    println!("idle");
    let mut byte = [0];
    assert_eq!(io::stdin().read(&mut byte)?, 0);
    connection.close().map_err(|(_, error)| error)?;
    Ok(())
}

#[test]
fn idle_connection_blocks_only_its_own_database() {
    if std::env::var_os(CHILD).is_some() {
        return hold_database().unwrap();
    }
    let dir = tempdir().unwrap();
    let db = dir.path().join(DB);
    let old = dir.path().join("old.db");
    let connection = Connection::open(&db).unwrap();
    connection
        .pragma_update(None, "foreign_keys", true)
        .unwrap();
    connection.pragma_update(None, "user_version", 2).unwrap();
    connection.close().unwrap();
    fs::copy(&db, &old).unwrap();
    let before = fs::read(&db).unwrap();
    let mut child = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "legacy_instances::tests::idle_connection_blocks_only_its_own_database",
            "--nocapture",
        ])
        .current_dir(dir.path())
        .env(CHILD, "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut output = BufReader::new(child.stdout.take().unwrap());
    let ready = (&mut output)
        .lines()
        .any(|line| line.unwrap().ends_with("idle"));
    let other = ensure_absent(std::slice::from_ref(&old), dir.path());
    let occupied = ensure_absent(&[old, db.clone()], dir.path());
    let other_host = super::platform::check(&[], Some(&std::env::current_exe().unwrap()), false);
    let status = child.wait().unwrap();
    assert!(ready && status.success());
    other.unwrap();
    assert_eq!(occupied.unwrap_err().kind(), io::ErrorKind::WouldBlock);
    assert_eq!(other_host.unwrap_err().kind(), io::ErrorKind::WouldBlock);
    ensure_absent(std::slice::from_ref(&db), dir.path()).unwrap();
    assert_eq!(fs::read(db).unwrap(), before);
}

#[test]
fn disappeared_database_is_not_recreated_and_aliases_are_rejected() {
    let dir = tempdir().unwrap();
    let db = dir.path().join(DB);
    let paths = std::slice::from_ref(&db);
    assert_eq!(
        ensure_absent(paths, dir.path()).unwrap_err().kind(),
        io::ErrorKind::NotFound
    );
    assert!(!db.try_exists().unwrap());
    fs::write(&db, b"damaged").unwrap();
    let alias = dir.path().join("alias");
    fs::hard_link(&db, &alias).unwrap();
    assert!(ensure_absent(paths, dir.path()).is_err());
    assert_eq!(fs::read(alias).unwrap(), b"damaged");
}
