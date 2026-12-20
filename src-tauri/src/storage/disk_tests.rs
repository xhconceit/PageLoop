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
    let path = dir.path().join("recovery").join(&pending.name);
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
    let result = disk.retire(&checked);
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
    let result = disk.retire(&checked);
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
    let name = dir.path().join("recovery").join(&temp.name);
    fs::rename(&name, dir.path().join("original")).unwrap();
    fs::write(&name, b"external").unwrap();
    let target = objects.join(hash(b"book"));
    let result = disk.publish(temp, &hash(b"book"));
    assert!(result.is_err(), "发布了替换物");
    assert!(!target.exists());
    assert_eq!(fs::read(&name).unwrap(), b"external");
}

#[test]
fn replacing_the_recovery_entry_and_reoccupying_the_original_name_preserves_all_files() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    disk.objects
        .move_exclusive(&digest, &disk.recovery, &digest)
        .unwrap();
    let recovery = dir.path().join("recovery").join(&digest);
    let moved = dir.path().join("moved");
    fs::rename(&recovery, &moved).unwrap();
    fs::write(&recovery, b"first replacement").unwrap();
    fs::write(&path, b"second replacement").unwrap();
    assert!(disk.finish_retirement(&checked, &digest).is_err());
    assert_eq!(fs::read(&moved).unwrap(), b"book");
    assert_eq!(fs::read(&path).unwrap(), b"second replacement");
    assert_eq!(fs::read(&recovery).unwrap(), b"first replacement");
}

#[test]
fn retirement_never_overwrites_an_existing_recovery_entry() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let recovery = dir.path().join("recovery");
    let unrelated = recovery.join(&digest);
    fs::write(&unrelated, b"external").unwrap();
    disk.add(&digest, b"book").unwrap();
    let checked = disk.asset(&digest).unwrap();
    disk.verify(&checked).unwrap();
    disk.retire(&checked).unwrap();
    assert_eq!(fs::read(&unrelated).unwrap(), b"external");
    let entries = fs::read_dir(recovery)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect::<Vec<_>>();
    assert_eq!(entries.len(), 2);
    let moved = entries
        .into_iter()
        .find(|entry| *entry != unrelated)
        .unwrap();
    assert_eq!(fs::read(moved).unwrap(), b"book");
    assert!(disk.read(&digest).is_err());
}

#[test]
fn another_program_creating_the_destination_blocks_publication_without_overwriting_either_file() {
    let dir = tempdir().unwrap();
    let disk = Disk::open(dir.path()).unwrap();
    let digest = hash(b"book");
    let pending = disk.stage(b"book").unwrap();
    let temp = dir.path().join("recovery").join(&pending.name);
    let target = dir.path().join("objects").join(&digest);
    fs::write(&target, b"external").unwrap();
    assert!(disk.publish(pending, &digest).is_err());
    assert_eq!(fs::read(target).unwrap(), b"external");
    assert_eq!(fs::read(temp).unwrap(), b"book");
}

#[cfg(unix)]
#[test]
fn a_symlink_substituted_after_verification_cannot_redirect_retirement() {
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
    assert!(disk.retire(&checked).is_err());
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
    assert!(disk.retire(&checked).is_err());
    assert_eq!(fs::read(objects.join(&digest)).unwrap(), b"book");
    assert_eq!(fs::read(old.join(&digest)).unwrap(), b"book");
}
