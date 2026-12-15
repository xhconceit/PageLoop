use super::*;
use std::fs;
use tempfile::tempdir;

fn staged(
    test: impl FnOnce(&Storage, &Target, &target::Pending, &Receipt, &str, &std::path::Path),
) {
    let source = tempdir().unwrap();
    let output = tempdir().unwrap();
    let store = Storage::open(source.path()).unwrap();
    let generation = store.load_library().unwrap().generation;
    let target = Target::open(&store, output.path()).unwrap();
    let op = new_id().unwrap();
    let id = new_id().unwrap();
    let export = store.capture(&generation, 0, &id).unwrap();
    let mut preview = Preview::build(&store, &target, &id, export).unwrap();
    assert_eq!(
        preview.trial.library().unwrap()["materials"],
        serde_json::json!([])
    );
    let temp = preview.stage(&store, &target).unwrap();
    log::reserve(&store, &op, &target, &temp, &preview.receipt).unwrap();
    test(&store, &target, &temp, &preview.receipt, &op, output.path());
}

#[test]
fn replacing_a_verified_part_with_identical_bytes_never_publishes_the_replacement() {
    staged(|storage, target, temp, receipt, id, dir| {
        let part = fs::read_dir(dir).unwrap().next().unwrap().unwrap().path();
        let original = dir.join("old");
        fs::rename(&part, &original).unwrap();
        fs::copy(&original, &part).unwrap();
        assert!(log::move_once(storage, id, target, temp, receipt).is_err());
        assert_eq!(fs::read(part).unwrap(), fs::read(original).unwrap());
        assert!(!dir.join(&receipt.file_name).exists());
        assert_eq!(log::result(storage, id), Err(Error::Uncertain));
    });
}

#[test]
fn last_moment_collision_preserves_both_files() {
    staged(|storage, target, temp, receipt, id, dir| {
        let path = dir.join(&receipt.file_name);
        fs::write(&path, b"existing").unwrap();
        assert_eq!(
            log::move_once(storage, id, target, temp, receipt),
            Err(Error::Exists)
        );
        assert_eq!(fs::read(path).unwrap(), b"existing");
        assert_eq!(fs::read_dir(dir).unwrap().count(), 2);
    });
}

#[test]
fn cannot_confirm_another_generation_after_moving_the_file() {
    staged(|storage, target, temp, receipt, id, dir| {
        log::move_once(storage, id, target, temp, receipt).unwrap();
        let verified = target
            .confirm(storage, &temp.id, receipt, Some(&temp.file))
            .unwrap();
        let next = new_id().unwrap();
        storage
            .connection()
            .unwrap()
            .execute("UPDATE library_identity SET generation=?1", [next])
            .unwrap();
        assert_eq!(
            log::complete(storage, id, target, &verified, receipt),
            Err(Error::Pending)
        );
        assert!(dir.join(&receipt.file_name).exists());
        assert_eq!(log::result(storage, id), Err(Error::Uncertain));
    });
}

#[test]
fn changed_target_must_not_be_replayed_as_a_success() {
    staged(|storage, target, temp, receipt, id, dir| {
        log::move_once(storage, id, target, temp, receipt).unwrap();
        let path = dir.join(&receipt.file_name);
        let old = dir.join("moved");
        fs::rename(&path, &old).unwrap();
        fs::copy(&old, &path).unwrap();
        assert_eq!(
            log::reconcile(storage, target, Some(id)),
            Err(Error::Uncertain)
        );
        assert_eq!(fs::read(path).unwrap(), fs::read(old).unwrap());
        assert_eq!(log::result(storage, id), Err(Error::Uncertain));
    });
}

#[test]
fn replacement_while_waiting_for_the_receipt_transaction_prevents_success() {
    staged(|storage, target, temp, receipt, id, dir| {
        log::move_once(storage, id, target, temp, receipt).unwrap();
        let verified = target
            .confirm(storage, &temp.id, receipt, Some(&temp.file))
            .unwrap();
        let path = dir.join(&receipt.file_name);
        let old = dir.join("verified");
        fs::rename(&path, &old).unwrap();
        fs::copy(&old, &path).unwrap();
        assert_eq!(
            log::complete(storage, id, target, &verified, receipt),
            Err(Error::Pending)
        );
        assert_eq!(log::result(storage, id), Err(Error::Uncertain));
        assert_eq!(fs::read(&path).unwrap(), fs::read(&old).unwrap());
    });
}
