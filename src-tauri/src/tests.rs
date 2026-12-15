use std::sync::Barrier;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

use once_cell::sync::OnceCell;
use tempfile::tempdir;

use super::{
    lifecycle::{CloseGuard, require_main},
    open_storage,
};

#[test]
fn only_a_loaded_main_window_can_enable_editing_and_close_protection() {
    let guard = CloseGuard::default();
    assert!(require_main("aux").is_err());
    assert!(require_main("main").is_ok());
    assert!(guard.ready().is_err());
    assert!(guard.allows_close());
    guard.loaded().unwrap();
    assert!(guard.require_editing().is_err());
    guard.ready().unwrap();
    guard.loaded().unwrap();
    assert!(guard.require_editing().is_ok());
    assert!(!guard.allows_close());
    assert!(!guard.allows_navigation());
}

#[test]
fn reload_does_not_drop_close_protection_before_navigation_starts() {
    let guard = CloseGuard::default();
    guard.loaded().unwrap();
    guard.ready().unwrap();
    assert!(guard.reload(|| Err(tauri::Error::WindowNotFound)).is_err());
    assert!(!guard.allows_navigation());
    assert!(!guard.allows_close());
    guard.reload(|| Ok(())).unwrap();
    assert!(guard.allows_navigation());
    assert!(!guard.allows_close());
    assert!(guard.require_editing().is_err());
    guard.reset().unwrap();
    assert!(guard.allows_close());
    assert!(guard.ready().is_err());
}

#[test]
fn missing_exit_protection_blocks_storage_before_accessing_the_data_directory() {
    let result = open_storage(None, || panic!("退出保护未就绪时禁止访问数据目录"));
    assert!(
        matches!(result, Err(message) if message.contains("退出保护") && message.contains("重启"))
    );
}

#[test]
fn concurrent_first_reads_share_one_successful_open() {
    let dir = tempdir().unwrap();
    let slot = OnceCell::new();
    let start = Barrier::new(2);
    let opens = AtomicUsize::new(0);
    let load = || {
        start.wait();
        let storage = open_storage(Some(&slot), || {
            opens.fetch_add(1, Ordering::Relaxed);
            Ok(dir.path().join("library"))
        })
        .unwrap();
        storage.load_library().unwrap()
    };
    thread::scope(|scope| {
        let first = scope.spawn(load);
        let second = scope.spawn(load);
        let left = serde_json::to_value(first.join().unwrap()).unwrap();
        let right = serde_json::to_value(second.join().unwrap()).unwrap();
        assert_eq!(left, right);
        let generation = left["generation"].as_str().unwrap();
        assert!(super::storage::valid_uuid_v4(generation));
        assert_eq!(
            left,
            serde_json::json!({"version":1,"generation":generation,"revision":0,"nextMaterialId":1,"materials":[]})
        );
    });
    assert_eq!(opens.load(Ordering::Relaxed), 1);
}

#[test]
fn failed_open_can_retry_in_the_same_session() {
    let dir = tempdir().unwrap();
    let slot = OnceCell::new();
    let path = dir.path().join("library");
    std::fs::write(&path, "占用目录位置").unwrap();
    assert!(open_storage(Some(&slot), || Ok(path.clone())).is_err());
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "占用目录位置");

    std::fs::remove_file(&path).unwrap();
    let storage = open_storage(Some(&slot), || Ok(path.clone())).unwrap();
    assert!(storage.load_library().is_ok());
    assert!(path.join("pageloop.db").is_file());
}

#[test]
fn maintenance_blocks_other_operations_navigation_and_close_during_commit() {
    let guard = CloseGuard::default();
    let operation = guard.maintain().unwrap();
    assert!(guard.maintain().is_err());
    assert!(guard.ready().is_err());
    assert!(!guard.allows_close());
    assert!(!guard.allows_navigation());
    guard.reset().unwrap();
    assert!(!guard.allows_close());
    drop(operation);
    assert!(guard.allows_close());
    assert!(guard.allows_navigation());
}
