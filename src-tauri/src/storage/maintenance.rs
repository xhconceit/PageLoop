//! 独立维护进程的单次授权。每次复核重新获取独占锁，等待用户确认时不阻塞其他实例。
//! 候选永远没有清空或删除权限。失去会话只允许查询已提交回执或重新预检。
mod control;
mod layout;
mod location;
mod startup;
mod target;
#[cfg(test)]
mod tests;
#[cfg(test)]
pub(in crate::storage) use tests::checkpoint;

use base64::prelude::{BASE64_STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

use super::{
    backup::{BackupReader, Summary},
    disk::Directory,
    new_uuid_v4,
    publication::{Boundary, Error, Input},
    restore::{self, RestoreTrial, Seal},
    valid_uuid_v4,
};
use control::{Control, Plan};
use layout::Gate;
pub(super) use startup::Lease;
use startup::access;
use target::{Binding, Point, Target};

fn valid_key(id: &str) -> bool {
    valid_uuid_v4(id) && uuid::Uuid::try_parse(id).is_ok_and(|key| key.to_string() == id)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Restore,
    Rollback,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(crate) struct Receipt {
    operation_id: String,
    generation: String,
    kind: Kind,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Status {
    active: Target,
    previous: Vec<Point>,
    interrupted: bool,
    receipt: Option<Receipt>,
    available_bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Review {
    #[serde(flatten)]
    source: Summary,
    source_next_material_id: i64,
    generation: String,
    revision: i64,
    next_material_id: i64,
    target: Target,
    available_bytes: u64,
    kind: Kind,
}

enum Source {
    Archive(Input),
    Retained(Box<Binding>),
}

impl Source {
    fn read(&mut self, gate: &Gate) -> Result<(Kind, BackupReader), Error> {
        match self {
            Self::Archive(input) => Ok((Kind::Restore, input.capture(gate)?)),
            Self::Retained(binding) => {
                let point = binding.verify_retained(gate)?;
                let reader = restore::retained(
                    &gate.path(binding.key.as_deref())?,
                    &point.generation,
                    point.revision,
                )?;
                binding.verify_retained(gate)?;
                Ok((Kind::Rollback, reader))
            }
        }
    }

    fn verify(&mut self, gate: &Gate, digest: &str) -> Result<(), Error> {
        match self {
            Self::Archive(input) => input.verify(gate, digest),
            Self::Retained(binding) => binding.verify_retained(gate).map(|_| ()),
        }
    }
}

struct Candidate {
    trial: RestoreTrial,
    plan: Plan,
    summary: Summary,
    seal: Option<Seal>,
}

impl Candidate {
    fn review(&self, gate: &Gate) -> Result<Review, Error> {
        Ok(Review {
            source: self.summary.clone(),
            source_next_material_id: self.plan.source_next,
            generation: self.plan.receipt.generation.clone(),
            revision: 0,
            next_material_id: self.plan.next,
            target: self.plan.target.target(),
            available_bytes: gate.available()?,
            kind: self.plan.receipt.kind,
        })
    }

    fn check(&self, control: &Control) -> Result<(), Error> {
        if control.head() != self.plan.prior || self.plan.target != control.active()? {
            return Err(Error::Conflict);
        }
        self.trial.verify_files()?;
        control.gate.validate()
    }
}

struct Job {
    id: String,
    source: Source,
    candidate: Option<Candidate>,
}

impl Job {
    fn build(&mut self, control: &Control) -> Result<Review, Error> {
        let gate = &control.gate;
        if let Some(candidate) = &self.candidate {
            self.source.verify(gate, &candidate.plan.sha256)?;
            candidate.check(control)?;
            return candidate.review(gate);
        }
        control.exclude_legacy()?;
        gate.external(&std::env::temp_dir().canonicalize()?)?;
        let target = control.active()?;
        let (kind, mut reader) = self.source.read(gate)?;
        let summary = reader.details();
        let generation = new_uuid_v4().map_err(|_| Error::Io)?;
        let source = reader.candidate();
        let next = target.point.as_ref().map_or(source.next_material_id, |p| {
            p.next_material_id.max(source.next_material_id)
        });
        if target
            .point
            .as_ref()
            .is_some_and(|p| p.generation == generation)
        {
            return Err(Error::Conflict);
        }
        // 候选数据库上限 32 MiB，另预留控制库封存、回滚日志和提交空间。
        if gate.available()?
            < summary
                .total_bytes
                .checked_add(40 * 1024 * 1024)
                .ok_or(Error::Limit)?
        {
            return Err(Error::NoSpace);
        }
        let plan = Plan {
            receipt: Receipt {
                operation_id: self.id.clone(),
                generation,
                kind,
            },
            prior: control.head(),
            target,
            source_generation: source.generation.clone(),
            source_revision: source.revision,
            source_next: source.next_material_id,
            next,
            empty: source.materials.is_empty(),
            sha256: summary.sha256.clone(),
        };
        control.begin(&plan)?;
        let trial = RestoreTrial::persistent(
            &gate.libraries,
            Directory::open_root(&gate.libraries)?,
            &mut reader,
            &plan.receipt.generation,
            next,
        )?;
        let candidate = Candidate {
            trial,
            plan,
            summary,
            seal: None,
        };
        self.source.verify(gate, &candidate.plan.sha256)?;
        candidate.check(control)?;
        let review = candidate.review(gate)?;
        self.candidate = Some(candidate);
        Ok(review)
    }

    fn reading(&mut self) -> Result<&mut RestoreTrial, Error> {
        let candidate = self
            .candidate
            .as_mut()
            .filter(|candidate| candidate.seal.is_none())
            .ok_or(Error::Invalid)?;
        Ok(&mut candidate.trial)
    }

    fn finish(&mut self, control: &Control, digest: &str) -> Result<Review, Error> {
        let candidate = self.candidate.as_mut().ok_or(Error::Invalid)?;
        if candidate.plan.sha256 != digest {
            return Err(Error::Conflict);
        }
        self.source.verify(&control.gate, digest)?;
        let seal = candidate.trial.seal()?;
        if control.head() != candidate.plan.prior || control.active()? != candidate.plan.target {
            return Err(Error::Conflict);
        }
        control.seal(&candidate.plan, &seal)?;
        candidate.seal = Some(seal);
        candidate.review(&control.gate)
    }
}

#[derive(Default)]
pub(crate) struct Maintenance {
    job: Option<Job>,
}

impl Maintenance {
    pub(crate) fn status(&self, base: &Path) -> Result<Status, Error> {
        let control = access(base, true)?;
        let active = control.active()?;
        let mut previous = Vec::new();
        for binding in control.history()? {
            if let Ok(point) = binding.verify_retained(&control.gate) {
                previous.push(point.clone());
            }
        }
        Ok(Status {
            active: active.target(),
            previous,
            interrupted: control.interrupted()?,
            receipt: control
                .current
                .clone()
                .filter(|_| control.pending.is_some() && active.point.is_some()),
            available_bytes: control.gate.available()?,
        })
    }

    pub(crate) fn idle(&self) -> Result<(), Error> {
        if self.job.is_some() {
            return Err(Error::Busy);
        }
        Ok(())
    }

    fn select(&mut self, source: Source) -> Result<String, Error> {
        let id = new_uuid_v4().map_err(|_| Error::Io)?;
        self.job = Some(Job {
            id: id.clone(),
            source,
            candidate: None,
        });
        Ok(id)
    }

    pub(crate) fn choose(
        &mut self,
        base: &Path,
        pick: impl FnOnce() -> Option<PathBuf>,
    ) -> Result<Option<String>, Error> {
        self.idle()?;
        let Some(file) = pick() else {
            return Ok(None);
        };
        let control = access(base, true)?;
        self.select(Source::Archive(Input::open(&control.gate, &file)?))
            .map(Some)
    }

    pub(crate) fn rollback(&mut self, base: &Path, generation: &str) -> Result<String, Error> {
        self.idle()?;
        let control = access(base, true)?;
        self.select(Source::Retained(Box::new(control.retained(generation)?)))
    }

    fn with_job<T>(
        &mut self,
        id: &str,
        work: impl FnOnce(&mut Job) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let job = self
            .job
            .as_mut()
            .filter(|job| job.id == id)
            .ok_or(Error::Invalid)?;
        let result = work(job);
        if result.is_err() {
            self.job = None;
        }
        result
    }

    pub(crate) fn prepare(&mut self, base: &Path, id: &str) -> Result<Review, Error> {
        self.with_job(id, |job| job.build(&access(base, true)?))
    }

    pub(crate) fn load(&mut self, id: &str) -> Result<serde_json::Value, Error> {
        self.with_job(id, |job| Ok(job.reading()?.library()?))
    }

    pub(crate) fn asset(&mut self, id: &str, digest: &str) -> Result<String, Error> {
        self.with_job(id, |job| {
            Ok(BASE64_STANDARD.encode(job.reading()?.asset(digest)?))
        })
    }

    pub(crate) fn finish(&mut self, base: &Path, id: &str, digest: &str) -> Result<Review, Error> {
        self.with_job(id, |job| job.finish(&access(base, true)?, digest))
    }

    pub(crate) fn cancel(&mut self, base: &Path, id: &str) -> Result<(), Error> {
        if !valid_key(id) || self.job.as_ref().is_some_and(|job| job.id != id) {
            return Err(Error::Invalid);
        }
        self.job = None;
        access(base, true)?.cancel(id)
    }

    pub(crate) fn result(&self, base: &Path, id: &str) -> Result<Option<Receipt>, Error> {
        if !valid_key(id) {
            return Err(Error::Invalid);
        }
        Ok(access(base, true)?
            .result(id)?
            .map(|(plan, _)| plan.receipt))
    }

    pub(crate) fn commit(
        &mut self,
        base: &Path,
        id: &str,
        generation: &str,
        digest: &str,
        empty: bool,
    ) -> Result<Receipt, Error> {
        let mut control = access(base, true)?;
        if let Some((plan, confirmed)) = control.result(id)? {
            return if plan.receipt.generation == generation
                && plan.sha256 == digest
                && confirmed == empty
            {
                Ok(plan.receipt)
            } else {
                Err(Error::Conflict)
            };
        }
        control.exclude_legacy()?;
        let receipt = self.with_job(id, |job| {
            let candidate = job.candidate.as_ref().ok_or(Error::Invalid)?;
            let seal = candidate.seal.as_ref().ok_or(Error::Invalid)?;
            let plan = &candidate.plan;
            if plan.receipt.generation != generation || plan.sha256 != digest || plan.empty != empty
            {
                return Err(Error::Conflict);
            }
            job.source.verify(&control.gate, digest)?;
            candidate.trial.verify()?;
            control.commit(plan, seal, empty, |gate| {
                candidate.trial.recheck_handles()?;
                match &job.source {
                    Source::Archive(input) => input.validate(gate),
                    Source::Retained(binding) => binding.check_files(gate),
                }
            })
        })?;
        self.job = None;
        Ok(receipt)
    }

    pub(crate) fn leave(&self, base: &Path) -> Result<(), Error> {
        self.idle()?;
        let control = access(base, true)?;
        if control.identity.is_none() || control.active()?.point.is_none() {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }
}
