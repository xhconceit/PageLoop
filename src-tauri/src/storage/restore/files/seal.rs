//! 控制库只保留相对标识和封存凭证。重启复核不得创建目录、补文件或清理候选。
use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Instant, SystemTime};

use serde::{Deserialize, Serialize};

use super::{DB, Directory, Error, Files, Layout, Pinned, Purpose, check_generation, database};
#[cfg(unix)]
use crate::storage::unix_files::identity;
use crate::storage::{
    assets::valid_digest,
    backup::{MAX_ARCHIVE_BYTES, MAX_ENTRIES, MAX_OBJECT_BYTES, check_time},
    generation, metadata,
    restore::read_only,
};
#[cfg(windows)]
use crate::windows_files::identity;

#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FileSeal {
    id: String,
    bytes: u64,
    modified: SystemTime,
    digest: String,
}

impl FileSeal {
    fn capture(pinned: &Pinned, digest: &str) -> Result<Self, Error> {
        Ok(Self {
            id: identity(&pinned.file)?,
            bytes: pinned.bytes,
            modified: pinned.modified,
            digest: digest.to_owned(),
        })
    }

    fn reopen(&self, dir: &Directory, name: &str) -> Result<Pinned, Error> {
        let pinned = Pinned::written(dir.open_file(name)?, self.bytes)?;
        if pinned.modified != self.modified || identity(&pinned.file)? != self.id {
            return Err(Error::Conflict);
        }
        Ok(pinned)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(in crate::storage) struct Seal {
    generation: String,
    parent_id: String,
    root_id: String,
    objects_id: String,
    recovery_id: String,
    database: FileSeal,
    assets: Vec<FileSeal>,
}

impl Files {
    pub(in crate::storage::restore) fn seal(&self, generation: &str) -> Result<Seal, Error> {
        if self.layout.purpose != Purpose::Persistent
            || self.layout.path.file_name().and_then(|s| s.to_str()) != Some(generation)
        {
            return Err(Error::Invalid);
        }
        let seal = Seal {
            generation: generation.to_owned(),
            parent_id: self.layout.base.identity()?,
            root_id: self.layout.root.identity()?,
            objects_id: self.layout.objects.identity()?,
            recovery_id: self.layout.recovery.identity()?,
            database: FileSeal::capture(&self.database, &self.digest)?,
            assets: self
                .assets
                .iter()
                .map(|(digest, file)| FileSeal::capture(file, digest))
                .collect::<Result<_, _>>()?,
        };
        seal.validate()?;
        Ok(seal)
    }
}

impl Seal {
    pub(in crate::storage) fn generation(&self) -> &str {
        &self.generation
    }

    pub(in crate::storage) fn root_id(&self) -> &str {
        &self.root_id
    }

    pub(in crate::storage) fn database_id(&self) -> &str {
        &self.database.id
    }

    // 任何外部字符串用作目录项前先验证。使用有序数组，避免反序列化映射时合并重复摘要。
    fn validate(&self) -> Result<(), Error> {
        check_generation(&self.generation)?;
        if !valid_digest(&self.database.digest)
            || !(1..=database::MAX_DATABASE_BYTES).contains(&self.database.bytes)
            || self.assets.len() > MAX_ENTRIES - 3
        {
            return Err(Error::Invalid);
        }
        let mut previous = "";
        let mut remaining = MAX_ARCHIVE_BYTES;
        for asset in &self.assets {
            if !valid_digest(&asset.digest)
                || asset.digest.as_str() <= previous
                || !(1..=MAX_OBJECT_BYTES).contains(&asset.bytes)
            {
                return Err(Error::Invalid);
            }
            previous = &asset.digest;
            remaining = remaining.checked_sub(asset.bytes).ok_or(Error::Limit)?;
        }
        Ok(())
    }

    // 只用于切换前或首次开放编辑前。已有正式写入后不能再要求数据库字节保持不变。
    pub(in crate::storage) fn verify(&self, parent: &Path) -> Result<(), Error> {
        let start = Instant::now();
        self.validate()?;
        let base = Directory::open_root(parent)?;
        if base.identity()? != self.parent_id {
            return Err(Error::Conflict);
        }
        let root = base.child(&self.generation)?;
        if root.identity()? != self.root_id {
            return Err(Error::Conflict);
        }
        let layout = Layout::open(
            parent.join(&self.generation),
            base,
            root,
            Purpose::Persistent,
        )?;
        if layout.objects.identity()? != self.objects_id
            || layout.recovery.identity()? != self.recovery_id
        {
            return Err(Error::Conflict);
        }
        let database = self.database.reopen(&layout.root, DB)?;
        let mut assets = BTreeMap::new();
        for asset in &self.assets {
            check_time(start)?;
            let pinned = asset.reopen(&layout.objects, &asset.digest)?;
            assets.insert(asset.digest.clone(), pinned);
        }
        let files = Files {
            layout,
            database,
            assets,
            digest: self.database.digest.clone(),
        };
        // 控制记录也可能损坏。先校验文件再读取数据库，独立核对代号、零版本、
        // 空凭据和全部原件登记，防止目录改名或清单与实际文件同时缺项。
        files.check_inventory()?;
        files.check_database(start)?;
        read_only(&files.layout.path, |tx, _| {
            if generation(tx).map_err(|_| Error::Invalid)? != self.generation
                || metadata(tx).map_err(|_| Error::Invalid)?.revision != 0
            {
                return Err(Error::Conflict);
            }
            database::check_registry(tx, self.assets.iter().map(|asset| asset.digest.as_str()))
        })?;
        files.verify(start)
    }
}
