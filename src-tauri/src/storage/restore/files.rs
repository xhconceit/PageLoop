//! 隔离库的目录、数据库和原件初始句柄一直保留到撤销授权。
//! 不接受备份内的文件名，不复用已有文件或恢复区内容，不通过路径删除文件。
mod seal;

pub(in crate::storage) use seal::Seal;

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

use sha2::{Digest, Sha256};

use super::{BackupReader, Error, Library, database};
#[cfg(unix)]
use crate::storage::unix_files::{Directory, available_space, same_file};
use crate::storage::{backup::check_time, new_uuid_v4, valid_uuid_v4};
#[cfg(windows)]
use crate::windows_files::{Directory, available_space, same_file};

const DB: &str = "pageloop.db";

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Purpose {
    Temporary,
    Persistent,
}

fn check_generation(generation: &str) -> Result<(), Error> {
    if !valid_uuid_v4(generation) || generation.bytes().any(|byte| byte.is_ascii_uppercase()) {
        return Err(Error::Invalid);
    }
    Ok(())
}

struct Pinned {
    file: File,
    bytes: u64,
    modified: SystemTime,
}

impl Pinned {
    fn created(
        file: File,
        bytes: u64,
        dir: &Directory,
        name: &str,
        purpose: Purpose,
    ) -> Result<Self, Error> {
        if purpose == Purpose::Temporary {
            return Self::written(file, bytes);
        }
        // 先以原句柄证明身份，再关闭最后一个写句柄并取得最终时间戳。
        // 持久候选从这里起只保留读句柄，不再具备清空文件的能力。
        let current = dir.open_file(name)?;
        if !same_file(&file, &current)? {
            return Err(Error::Conflict);
        }
        drop(file);
        Self::written(current, bytes)
    }

    fn written(file: File, bytes: u64) -> Result<Self, Error> {
        let meta = file.metadata()?;
        if bytes == 0 || meta.len() != bytes {
            return Err(Error::Invalid);
        }
        Ok(Self {
            file,
            bytes,
            modified: meta.modified()?,
        })
    }

    fn open(&self, dir: &Directory, name: &str) -> Result<File, Error> {
        let current = dir.open_file(name)?;
        let meta = current.metadata()?;
        if !same_file(&self.file, &current)?
            || meta.len() != self.bytes
            || meta.modified()? != self.modified
        {
            return Err(Error::Conflict);
        }
        Ok(current)
    }

    fn copy(
        &self,
        dir: &Directory,
        name: &str,
        digest: &str,
        start: Instant,
        mut out: impl Write,
    ) -> Result<(), Error> {
        let mut file = self.open(dir, name)?.take(self.bytes);
        let mut hash = Sha256::new();
        let mut buffer = [0; 64 * 1024];
        while file.limit() != 0 {
            check_time(start)?;
            let count = file.read(&mut buffer)?;
            if count == 0 {
                return Err(Error::Invalid);
            }
            let part = &buffer[..count];
            hash.update(part);
            out.write_all(part)?;
        }
        if format!("{:x}", hash.finalize()) != digest {
            return Err(Error::Invalid);
        }
        self.open(dir, name)?;
        Ok(())
    }

    fn clear(
        &self,
        dir: &Directory,
        name: &str,
        digest: &str,
        start: Instant,
    ) -> Result<(), Error> {
        self.copy(dir, name, digest, start, io::sink())?;
        // 即使最后一次检查之后目录项再次调换，也只操作排他创建时的原句柄。
        self.file.set_len(0)?;
        self.file.sync_all()?;
        Ok(())
    }
}

struct Layout {
    purpose: Purpose,
    path: PathBuf,
    base: Directory,
    root: Directory,
    objects: Directory,
    recovery: Directory,
}

impl Layout {
    fn create(
        parent: &Path,
        base: Directory,
        needed: u64,
        generation: &str,
        purpose: Purpose,
    ) -> Result<Self, Error> {
        check_generation(generation)?;
        let parent = parent.canonicalize()?;
        if !base.same(&Directory::open_root(&parent)?)? {
            return Err(Error::Conflict);
        }
        if available_space(&parent)? < needed {
            return Err(Error::NoSpace);
        }
        let name = match purpose {
            Purpose::Temporary => {
                format!("pageloop-trial-{}", new_uuid_v4().map_err(|_| Error::Io)?)
            }
            Purpose::Persistent => generation.to_owned(),
        };
        #[cfg(unix)]
        base.create_child(&name)?;
        #[cfg(windows)]
        base.create_private_child(&name)?;
        let root = base.child(&name)?;
        if !root.private()? {
            return Err(Error::Permission);
        }
        base.sync()?;
        root.create_child("objects")?;
        root.create_child("recovery")?;
        root.sync()?;
        Self::open(parent.join(name), base, root, purpose)
    }

    fn open(
        path: PathBuf,
        base: Directory,
        root: Directory,
        purpose: Purpose,
    ) -> Result<Self, Error> {
        let layout = Self {
            path,
            purpose,
            base,
            objects: root.child("objects")?,
            recovery: root.child("recovery")?,
            root,
        };
        layout.check_dirs()?;
        layout.check_volume()?;
        Ok(layout)
    }

    fn check_volume(&self) -> Result<(), Error> {
        // 两个平台的身份都由卷号及文件编号组成，拒绝挂载到其他卷的子目录。
        let base = self.base.identity()?;
        let (volume, _) = base.split_once(':').ok_or(Error::Conflict)?;
        for dir in [&self.root, &self.objects, &self.recovery] {
            let id = dir.identity()?;
            if id.split_once(':').map(|(device, _)| device) != Some(volume) {
                return Err(Error::Conflict);
            }
        }
        Ok(())
    }

    fn check_dirs(&self) -> Result<(), Error> {
        let parent = self.path.parent().ok_or(Error::Conflict)?;
        if !self.base.same(&Directory::open_root(parent)?)?
            || !self.root.same(&Directory::open_root(&self.path)?)?
            || !self.objects.same(&self.root.child("objects")?)?
            || !self.recovery.same(&self.root.child("recovery")?)?
        {
            return Err(Error::Conflict);
        }
        if !self.root.private()? {
            return Err(Error::Permission);
        }
        #[cfg(unix)]
        if !self.objects.private()? || !self.recovery.private()? {
            return Err(Error::Permission);
        }
        Ok(())
    }
}

pub(super) struct Files {
    layout: Layout,
    assets: BTreeMap<String, Pinned>,
    database: Pinned,
    digest: String,
}

impl Files {
    pub(super) fn rebuild(
        parent: &Path,
        base: Directory,
        reader: &mut BackupReader,
        generation: &str,
        next_id: i64,
        purpose: Purpose,
    ) -> Result<(Self, Library), Error> {
        let start = Instant::now();
        database::check_plan(reader.candidate(), generation, next_id)?;
        let needed = reader
            .details()
            .total_bytes
            .checked_add(database::MAX_DATABASE_BYTES)
            .ok_or(Error::Limit)?;
        let layout = Layout::create(parent, base, needed, generation, purpose)?;
        Self::populate(layout, reader, generation, next_id, start).inspect_err(|_| {
            log::warn!("隔离重建中断，暂存目录可能保留未完成的文件");
        })
    }

    fn populate(
        layout: Layout,
        reader: &mut BackupReader,
        generation: &str,
        next_id: i64,
        start: Instant,
    ) -> Result<(Self, Library), Error> {
        let mut pending = BTreeMap::new();
        reader.rebuild_objects(start, |digest, bytes| {
            let file = layout.objects.create_file(digest)?;
            let writer = file.try_clone()?;
            pending.insert(digest.to_owned(), (file, bytes));
            Ok(writer)
        })?;
        layout.objects.sync()?;
        layout.check_dirs()?;
        let mut assets = BTreeMap::new();
        for (digest, (file, bytes)) in pending {
            let pinned = Pinned::created(file, bytes, &layout.objects, &digest, layout.purpose)?;
            pinned.copy(&layout.objects, &digest, &digest, start, io::sink())?;
            assets.insert(digest, pinned);
        }
        check_time(start)?;
        let mut file = layout.root.create_file(DB)?;
        let digest = database::create(&mut file, reader.candidate(), generation, next_id)?;
        layout.root.sync()?;
        #[cfg(test)]
        crate::storage::maintenance::checkpoint("synced");
        let bytes = file.metadata()?.len();
        let database = Pinned::created(file, bytes, &layout.root, DB, layout.purpose)?;
        let files = Self {
            layout,
            assets,
            database,
            digest,
        };
        files.check_inventory()?;
        files.check_database(start)?;
        // SQLite 重开期间不通过别的文件描述符读取或关闭该数据库。
        let library = database::reopen(
            &files.layout.path.join(DB),
            reader.candidate(),
            generation,
            next_id,
        )?;
        #[cfg(test)]
        crate::storage::maintenance::checkpoint("reopened");
        files.verify(start)?;
        Ok((files, library))
    }

    fn check_inventory(&self) -> Result<(), Error> {
        let layout = &self.layout;
        layout.check_dirs()?;
        if !layout
            .root
            .matches_entries([DB, "objects", "recovery"].into())?
            || !layout
                .objects
                .matches_entries(self.assets.keys().map(String::as_str).collect())?
            || layout.recovery.has_entries()?
        {
            return Err(Error::Conflict);
        }
        Ok(())
    }

    fn check_database(&self, start: Instant) -> Result<(), Error> {
        self.database
            .copy(&self.layout.root, DB, &self.digest, start, io::sink())
    }

    pub(super) fn verify(&self, start: Instant) -> Result<(), Error> {
        self.check_inventory()?;
        for (digest, asset) in &self.assets {
            asset.copy(&self.layout.objects, digest, digest, start, io::sink())?;
        }
        self.check_database(start)?;
        self.recheck_handles()?;
        check_time(start)?;
        Ok(())
    }

    pub(super) fn recheck_handles(&self) -> Result<(), Error> {
        self.check_inventory()?;
        // 在长时间核对其他文件期间，较早读过的原件也可能被换走。
        for (digest, asset) in &self.assets {
            asset.open(&self.layout.objects, digest)?;
        }
        self.database.open(&self.layout.root, DB)?;
        self.layout.check_dirs()?;
        Ok(())
    }

    pub(super) fn read(&self, digest: &str, start: Instant) -> Result<Vec<u8>, Error> {
        let asset = self.assets.get(digest).ok_or(Error::Invalid)?;
        let len = usize::try_from(asset.bytes).map_err(|_| Error::Limit)?;
        let mut bytes = Vec::new();
        bytes.try_reserve_exact(len).map_err(|_| Error::Limit)?;
        self.layout.check_dirs()?;
        asset.copy(&self.layout.objects, digest, digest, start, &mut bytes)?;
        self.layout.check_dirs()?;
        Ok(bytes)
    }

    #[cfg(test)]
    pub(super) fn path(&self) -> &Path {
        &self.layout.path
    }

    fn clear(&self) -> Result<(), Error> {
        let start = Instant::now();
        self.verify(start)?;
        for (digest, asset) in &self.assets {
            self.layout.check_dirs()?;
            asset.clear(&self.layout.objects, digest, digest, start)?;
        }
        self.layout.check_dirs()?;
        self.database
            .clear(&self.layout.root, DB, &self.digest, start)
    }
}

impl Drop for Files {
    fn drop(&mut self) {
        if self.layout.purpose == Purpose::Temporary && self.clear().is_err() {
            log::warn!("预检暂存清理未完成，已保留未核实的文件");
        }
    }
}
