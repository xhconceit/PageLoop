//! 只读观察目标。缺失、无法证明完整、已验证三个状态分别处理，不能用零条资料代替未知。
use std::collections::HashSet;
use std::path::Path;
use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::{
    Error, Gate,
    layout::{exists, file_id},
};
use crate::storage::{Storage, assets, disk::Directory, restore};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Point {
    pub(super) generation: String,
    pub(super) revision: i64,
    pub(super) next_material_id: i64,
    material_count: usize,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Target {
    kind: &'static str,
    generation: Option<String>,
    revision: Option<i64>,
    next_material_id: Option<i64>,
    material_count: Option<usize>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Identity {
    pub(super) root: String,
    pub(super) database: String,
    pub(super) generation: String,
}

impl Identity {
    pub(super) fn read(path: &Path, generation: String) -> Result<Self, Error> {
        Ok(Self {
            root: Directory::open_root(path)?.identity()?,
            database: file_id(&path.join("pageloop.db"))?,
            generation,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Stamp {
    id: String,
    modified: SystemTime,
    bytes: u64,
}

fn stamp(path: &Path, directory: bool) -> Result<Option<Stamp>, Error> {
    if !exists(path)? {
        return Ok(None);
    }
    let meta = path.symlink_metadata()?;
    let id = if directory {
        Directory::open_root(path)?.identity()?
    } else {
        file_id(path)?
    };
    Ok(Some(Stamp {
        id,
        modified: meta.modified()?,
        bytes: meta.len(),
    }))
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Files {
    root: Option<Stamp>,
    database: Option<Stamp>,
    objects: Option<Stamp>,
    recovery: Option<Stamp>,
    legacy: Option<Stamp>,
    journal: Option<Stamp>,
    wal: Option<Stamp>,
    shared: Option<Stamp>,
}

impl Files {
    fn read(path: &Path) -> Result<Self, Error> {
        Ok(Self {
            root: stamp(path, true)?,
            database: stamp(&path.join("pageloop.db"), false)?,
            objects: stamp(&path.join("objects"), true)?,
            recovery: stamp(&path.join("recovery"), true)?,
            legacy: stamp(&path.join("files"), true)?,
            journal: stamp(&path.join("pageloop.db-journal"), false)?,
            wal: stamp(&path.join("pageloop.db-wal"), false)?,
            shared: stamp(&path.join("pageloop.db-shm"), false)?,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Binding {
    pub(super) key: Option<String>,
    files: Files,
    pub(super) point: Option<Point>,
    content: Option<String>,
    absent: bool,
}

fn healthy(path: &Path) -> Result<(Point, String), Error> {
    let library = restore::read_only(path, |tx, disk| {
        let library = Storage::read_library(tx).map_err(|_| Error::Invalid)?;
        for digest in library.referenced_digests().collect::<HashSet<_>>() {
            if !assets::registered(tx, digest).map_err(|_| Error::Invalid)? {
                return Err(Error::Invalid);
            }
            let asset = disk.asset(digest).map_err(|_| Error::Invalid)?;
            disk.verify(&asset).map_err(|_| Error::Invalid)?;
        }
        Ok(library)
    })?;
    let mut hash = Sha256::new();
    serde_json::to_writer(&mut hash, &library).map_err(|_| Error::Invalid)?;
    Ok((
        Point {
            generation: library.generation,
            revision: library.revision,
            next_material_id: library.next_material_id,
            material_count: library.materials.len(),
        },
        format!("{:x}", hash.finalize()),
    ))
}

impl Binding {
    pub(super) fn observe(
        gate: &Gate,
        key: Option<&str>,
        expected: Option<&Identity>,
    ) -> Result<Self, Error> {
        let path = gate.path(key)?;
        let files = Files::read(&path)?;
        if let Some(root) = &files.root
            && root.id.split(':').next()
                != Directory::open_root(&gate.libraries)?
                    .identity()?
                    .split(':')
                    .next()
        {
            return Err(Error::Unsupported);
        }
        let absent = files.root.is_none() && key.is_none() && expected.is_none();
        let mut value = Self {
            key: key.map(str::to_owned),
            files,
            point: None,
            content: None,
            absent,
        };
        if value.files.database.is_some()
            && value.files.journal.is_none()
            && value.files.wal.is_none()
            && value.files.shared.is_none()
        {
            match healthy(&path) {
                Ok((point, content)) => {
                    let actual = Identity::read(&path, point.generation.clone())?;
                    if expected.is_none_or(|known| known == &actual)
                        && key.is_none_or(|id| id == point.generation)
                    {
                        value.point = Some(point);
                        value.content = Some(content);
                    }
                }
                Err(Error::Invalid | Error::Io | Error::Unsupported) => {}
                Err(e) => return Err(e),
            }
        }
        if value.files != Files::read(&path)? {
            return Err(Error::Conflict);
        }
        Ok(value)
    }

    pub(super) fn check_files(&self, gate: &Gate) -> Result<(), Error> {
        if self.files != Files::read(&gate.path(self.key.as_deref())?)? {
            return Err(Error::Conflict);
        }
        Ok(())
    }

    pub(super) fn damaged(&mut self) {
        self.point = None;
        self.content = None;
        self.absent = false;
    }

    pub(super) fn target(&self) -> Target {
        let point = self.point.as_ref();
        Target {
            kind: if self.absent {
                "missing"
            } else if point.is_some() {
                "normal"
            } else {
                "damaged"
            },
            generation: point.map(|p| p.generation.clone()),
            revision: point.map(|p| p.revision),
            next_material_id: point.map(|p| p.next_material_id),
            material_count: point.map(|p| p.material_count),
        }
    }

    pub(super) fn verify_retained(&self, gate: &Gate) -> Result<&Point, Error> {
        let point = self.point.as_ref().ok_or(Error::Invalid)?;
        if *self != Self::observe(gate, self.key.as_deref(), None)? {
            return Err(Error::Conflict);
        }
        Ok(point)
    }
}
