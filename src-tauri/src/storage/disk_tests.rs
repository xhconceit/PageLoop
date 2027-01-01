use super::*;
use std::fs;
use tempfile::tempdir;

#[test]
fn bounded_reads_check_the_limit_and_digest_of_the_original_file() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"quiz");
    disk.add(&digest, b"quiz").unwrap();
    let mut asset = disk.asset(&digest).unwrap();
    assert!(asset.read_limited(3).is_err());
    assert_eq!(asset.read_limited(4).unwrap(), b"quiz");
    assert_eq!(asset.read_limited(4).unwrap(), b"quiz");
    fs::write(dir.path().join("objects").join(&digest), b"book").unwrap();
    assert_eq!(
        disk.asset(&digest).unwrap().read_limited(4),
        Err(CORRUPT.into())
    );
}

#[test]
fn an_in_place_change_to_a_pending_upload_must_not_block_a_retry() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let pending = disk.stage(b"book").unwrap();
    let path = dir.path().join("objects").join(&pending.name);
    fs::write(&path, b"external").unwrap();
    assert!(disk.publish(pending, &digest).is_err());
    assert!(!dir.path().join("objects").join(&digest).exists());
    assert_eq!(fs::read(path).unwrap(), b"external");
    disk.add(&digest, b"book").unwrap();
    assert_eq!(disk.read(&digest).unwrap(), b"book");
}

#[test]
fn changing_bytes_after_verification_preserves_the_file() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    fs::write(&path, b"external").unwrap();
    let result = disk.delete(&checked);
    assert_eq!(
        fs::read(&path).ok().as_deref(),
        Some(b"external".as_slice())
    );
    assert!(result.is_err());
}

#[test]
fn replacing_a_verified_file_with_an_identical_copy_preserves_both() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    let original = dir.path().join("original");
    fs::rename(&path, &original).unwrap();
    fs::write(&path, b"book").unwrap();
    let result = disk.delete(&checked);
    assert!(path.exists(), "清理误删了同内容的新文件");
    assert_eq!(fs::read(&original).unwrap(), b"book");
    assert!(result.is_err());
}

#[test]
fn a_replaced_temporary_file_is_never_published_as_our_upload() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let objects = dir.path().join("objects");
    let temp = disk.stage(b"book").unwrap();
    let name = objects.join(&temp.name);
    fs::rename(&name, dir.path().join("original")).unwrap();
    fs::write(&name, b"external").unwrap();
    let target = objects.join(hash(b"book"));
    let result = disk.publish(temp, &hash(b"book"));
    assert!(result.is_err(), "发布了替换物");
    assert!(!target.exists());
    assert_eq!(fs::read(&name).unwrap(), b"external");
}

#[test]
fn replacements_at_both_names_survive_a_failed_delete() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    disk.objects
        .rename_exclusive(&digest, ".delete-test")
        .unwrap();
    let candidate = dir.path().join("objects/.delete-test");
    let moved = dir.path().join("moved");
    fs::rename(&candidate, &moved).unwrap();
    fs::write(&candidate, b"first replacement").unwrap();
    fs::write(&path, b"second replacement").unwrap();
    assert!(disk.finish_delete(&checked, ".delete-test").is_err());
    assert_eq!(fs::read(&moved).unwrap(), b"book");
    assert_eq!(fs::read(&path).unwrap(), b"second replacement");
    assert_eq!(fs::read(&candidate).unwrap(), b"first replacement");
}

#[test]
fn deleting_a_copy_leaves_an_unrelated_file_and_a_reused_digest_name_alone() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let objects = dir.path().join("objects");
    let unrelated = objects.join(".delete-other");
    fs::write(&unrelated, b"external").unwrap();
    disk.add(&digest, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    disk.objects
        .rename_exclusive(&digest, ".delete-test")
        .unwrap();
    fs::write(objects.join(&digest), b"replacement").unwrap();
    disk.finish_delete(&checked, ".delete-test").unwrap();
    drop(checked);
    assert_eq!(fs::read(unrelated).unwrap(), b"external");
    assert_eq!(fs::read(objects.join(&digest)).unwrap(), b"replacement");
    assert_eq!(fs::read_dir(objects).unwrap().count(), 2);
}

#[test]
fn a_same_content_replacement_at_the_final_delete_step_survives() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let objects = dir.path().join("objects");
    let path = objects.join(".delete-test");
    fs::write(&path, b"book").unwrap();
    let expected = disk.objects.open_file(".delete-test").unwrap();
    let original = objects.join("original");
    fs::rename(&path, &original).unwrap();
    fs::write(&path, b"book").unwrap();
    assert!(disk.objects.delete_file(".delete-test", &expected).is_err());
    assert_eq!(fs::read(original).unwrap(), b"book");
    assert_eq!(fs::read(path).unwrap(), b"book");
}

#[test]
fn changed_bytes_are_preserved_after_the_exclusive_rename() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    disk.add(&digest, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.objects
        .rename_exclusive(&digest, ".delete-test")
        .unwrap();
    fs::write(dir.path().join("objects/.delete-test"), b"changed").unwrap();
    assert!(disk.finish_delete(&checked, ".delete-test").is_err());
    assert_eq!(
        fs::read(dir.path().join("objects").join(&digest)).unwrap(),
        b"changed"
    );
}

#[test]
fn deleting_a_copy_with_an_extra_hard_link_is_refused() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    disk.add(&digest, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    let path = dir.path().join("objects").join(&digest);
    let linked = dir.path().join("other");
    fs::hard_link(&path, &linked).unwrap();
    assert!(disk.delete(&checked).is_err());
    assert_eq!(fs::read(linked).unwrap(), b"book");
    assert_eq!(fs::read(path).unwrap(), b"book");
}

#[test]
fn another_program_creating_the_destination_blocks_publication_without_overwriting_either_file() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let pending = disk.stage(b"book").unwrap();
    let temp = dir.path().join("objects").join(&pending.name);
    let target = dir.path().join("objects").join(&digest);
    fs::write(&target, b"external").unwrap();
    assert!(disk.publish(pending, &digest).is_err());
    assert_eq!(fs::read(target).unwrap(), b"external");
    assert_eq!(fs::read(temp).unwrap(), b"book");
}

#[cfg(unix)]
#[test]
fn a_symlink_substituted_after_verification_cannot_redirect_deletion() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    let outside = dir.path().join("outside");
    fs::rename(&path, &outside).unwrap();
    std::os::unix::fs::symlink(&outside, &path).unwrap();
    assert!(disk.delete(&checked).is_err());
    assert_eq!(fs::read_link(path).unwrap(), outside);
    assert_eq!(fs::read(outside).unwrap(), b"book");
}

#[cfg(unix)]
#[test]
fn replacing_the_objects_directory_after_verification_does_not_move_the_replacement() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let objects = dir.path().join("objects");
    let old = dir.path().join("old");
    fs::write(objects.join(&digest), b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    fs::rename(&objects, &old).unwrap();
    fs::create_dir(&objects).unwrap();
    fs::write(objects.join(&digest), b"book").unwrap();
    assert!(disk.delete(&checked).is_err());
    assert_eq!(fs::read(objects.join(&digest)).unwrap(), b"book");
    assert_eq!(fs::read(old.join(&digest)).unwrap(), b"book");
}
