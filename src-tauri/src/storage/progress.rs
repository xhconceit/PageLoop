use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

use super::{MAX_SAFE_INTEGER, VERSION, is_blank};

// v1 的请求指纹按 JSON 字段名字典序编码进度。结构体字段和编号映射都要保持这个顺序。
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Progress {
    #[serde(with = "serde_with::rust::maps_duplicate_key_is_error")]
    marks: BTreeMap<String, Marks>,
    notes: Vec<Note>,
    practice: Practice,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        with = "serde_with::rust::unwrap_or_skip"
    )]
    reading_position: Option<ReadingPosition>,
    pub(super) selected_section_index: i64,
    version: i64,
}

// 与前端共用滚动范围的百万分比，节首省略整个字段，保留旧请求的编码。
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct ReadingPosition {
    left: u32,
    top: u32,
}

impl ReadingPosition {
    fn valid(&self) -> bool {
        self.left <= 1_000_000 && self.top <= 1_000_000 && (self.left > 0 || self.top > 0)
    }
}

#[derive(Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Practice {
    #[serde(with = "serde_with::rust::maps_duplicate_key_is_error")]
    answers: BTreeMap<String, Answer>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        with = "serde_with::rust::unwrap_or_skip"
    )]
    independent: Option<IndependentPractice>,
    #[serde(with = "serde_with::rust::maps_duplicate_key_is_error")]
    pages: BTreeMap<String, i64>,
}

// 独立章节按首题原题号保存，同号教材行或 PDF 页的进度互不影响。
#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct IndependentPractice {
    #[serde(deserialize_with = "Option::deserialize")]
    active_group: Option<i64>,
    #[serde(with = "serde_with::rust::maps_duplicate_key_is_error")]
    pages: BTreeMap<String, i64>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(untagged)]
enum Response {
    Written(String),
    Objective(Vec<String>),
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Grade {
    Correct,
    Incorrect,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Answer {
    draft: Response,
    // 首次作答没有 history 字段，已有字段时必须为数组。其余可空字段必须显式传入。
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        with = "serde_with::rust::unwrap_or_skip"
    )]
    history: Option<Vec<Attempt>>,
    #[serde(deserialize_with = "Option::deserialize")]
    result: Option<Grade>,
    retrying: bool,
    #[serde(deserialize_with = "Option::deserialize")]
    submitted: Option<Response>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Attempt {
    #[serde(deserialize_with = "Option::deserialize")]
    result: Option<Grade>,
    round: i64,
    submitted: Response,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct Marks {
    highlight: Vec<TextRange>,
    underline: Vec<TextRange>,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Note {
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        with = "serde_with::rust::unwrap_or_skip"
    )]
    area: Option<PdfArea>,
    content: String,
    #[serde(deserialize_with = "Option::deserialize")]
    range: Option<TextRange>,
    section_index: i64,
}

// 使用旋转后页面的万分比，避免缩放和平台浮点舍入改变笔记位置及保存指纹。
#[derive(Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct PdfArea {
    bottom: u16,
    left: u16,
    right: u16,
    top: u16,
}

impl PdfArea {
    fn valid(&self) -> bool {
        self.left < self.right
            && self.right <= 10_000
            && self.top < self.bottom
            && self.bottom <= 10_000
    }
}

#[derive(Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(deny_unknown_fields)]
struct TextRange {
    end: i64,
    start: i64,
}

impl TextRange {
    fn valid(&self) -> bool {
        self.start >= 0 && self.start < self.end && self.end <= MAX_SAFE_INTEGER
    }
}

fn valid_marks(ranges: &[TextRange]) -> bool {
    let mut end = -1;
    for range in ranges {
        if !range.valid() || range.start <= end {
            return false;
        }
        end = range.end;
    }
    true
}

fn valid_key(key: &str, min: i64) -> bool {
    key.parse::<i64>()
        .is_ok_and(|n| (min..=MAX_SAFE_INTEGER).contains(&n) && n.to_string() == key)
}

fn valid_pages(pages: &BTreeMap<String, i64>) -> bool {
    pages
        .iter()
        .all(|(key, page)| valid_key(key, 1) && (1..=MAX_SAFE_INTEGER).contains(page))
}

impl IndependentPractice {
    fn valid(&self) -> bool {
        self.active_group
            .is_none_or(|id| (1..=MAX_SAFE_INTEGER).contains(&id))
            && valid_pages(&self.pages)
    }
}

impl Answer {
    fn valid_submission(&self, submitted: &Response, result: Option<&Grade>) -> bool {
        match (&self.draft, submitted) {
            (Response::Written(_), Response::Written(text)) => !is_blank(text),
            (Response::Objective(_), Response::Objective(parts)) => {
                result.is_some() && !parts.is_empty() && parts.iter().all(|part| !is_blank(part))
            }
            _ => false,
        }
    }

    fn valid(&self) -> bool {
        let Some(submitted) = &self.submitted else {
            return self.result.is_none() && !self.retrying && self.history.is_none();
        };
        let cleared = match &self.draft {
            Response::Written(text) => text.is_empty(),
            Response::Objective(parts) => parts.is_empty(),
        };
        (self.retrying || cleared)
            && self.valid_submission(submitted, self.result.as_ref())
            && self
                .history
                .iter()
                .flatten()
                .zip(1_i64..)
                .all(|(entry, round)| {
                    entry.round == round
                        && self.valid_submission(&entry.submitted, entry.result.as_ref())
                })
    }
}

impl Progress {
    pub(super) fn initial(index: i64) -> Self {
        Self {
            marks: BTreeMap::new(),
            notes: Vec::new(),
            practice: Practice::default(),
            reading_position: None,
            selected_section_index: index,
            version: VERSION,
        }
    }

    // 教材长度、独立章节的首题与题数、题型及各轮判分由前端按原件核对。
    pub(super) fn supported(&self) -> bool {
        let required = if self.reading_position.is_some() {
            4
        } else if self.practice.independent.is_some() {
            3
        } else if self.has_areas() {
            2
        } else {
            VERSION
        };
        self.version == required
    }

    pub(super) fn has_areas(&self) -> bool {
        self.notes.iter().any(|note| note.area.is_some())
    }

    pub(super) fn validate(&self, has_quiz: bool) -> Result<(), String> {
        if !self.supported()
            || !(0..=MAX_SAFE_INTEGER).contains(&self.selected_section_index)
            || !self
                .reading_position
                .as_ref()
                .is_none_or(ReadingPosition::valid)
        {
            return Err("学习记录版本或阅读位置无效，请检查资料库。".into());
        }
        let Practice {
            answers,
            independent,
            pages,
        } = &self.practice;
        if !has_quiz && (!answers.is_empty() || !pages.is_empty() || independent.is_some()) {
            return Err("练习记录缺少配套题库，请恢复完整资料库。".into());
        }
        if !valid_pages(pages)
            || !independent.as_ref().is_none_or(IndependentPractice::valid)
            || answers
                .iter()
                .any(|(number, answer)| !valid_key(number, 1) || !answer.valid())
        {
            return Err("练习题序或作答记录无效，请检查资料库。".into());
        }
        for (index, marks) in &self.marks {
            if !valid_key(index, 0)
                || !valid_marks(&marks.highlight)
                || !valid_marks(&marks.underline)
            {
                return Err("标注位置无效，请检查资料库。".into());
            }
        }
        let mut positions = HashSet::new();
        for note in &self.notes {
            if !(0..=MAX_SAFE_INTEGER).contains(&note.section_index)
                || !note.range.as_ref().is_none_or(TextRange::valid)
                || match &note.area {
                    Some(area) => !area.valid() || note.range.is_some(),
                    None => is_blank(&note.content),
                }
                || !positions.insert((note.section_index, &note.range, &note.area))
            {
                return Err("笔记内容或位置无效，请检查资料库。".into());
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reading_position_requires_nonzero_bounded_coordinates_and_version_four() {
        let mut raw = json!(Progress::initial(0));
        raw["readingPosition"] = json!({"left":1000000,"top":0});
        let parse = |value: &serde_json::Value| serde_json::from_value::<Progress>(value.clone());
        assert!(parse(&raw).unwrap().validate(false).is_err());
        raw["version"] = json!(4);
        let progress = parse(&raw).unwrap();
        assert_eq!(progress.validate(false), Ok(()));
        assert_eq!(
            serde_json::to_vec(&progress).unwrap(),
            serde_json::to_vec(&raw).unwrap()
        );
        for position in [json!({"left":0,"top":0}), json!({"left":1,"top":1000001})] {
            raw["readingPosition"] = position;
            assert!(parse(&raw).unwrap().validate(false).is_err());
        }
        for position in [
            json!(null),
            json!({"left":0}),
            json!({"left":-1,"top":2}),
            json!({"left":0,"top":2,"x":0}),
        ] {
            raw["readingPosition"] = position;
            assert!(parse(&raw).is_err());
        }
    }

    #[test]
    fn mixed_answers_keep_the_v1_fingerprint_bytes() {
        let raw = json!({
            "version":1, "selectedSectionIndex":1,
            "marks":{"0":{"highlight":[{"start":0,"end":2}],"underline":[]}},
            "notes":[
                {"sectionIndex":0,"range":null,"content":"整节"},
                {"sectionIndex":0,"range":{"start":0,"end":2},"content":"摘录"}
            ],
            "practice":{"pages":{"7":2},"answers":{
                "2":{"draft":["最长匹配",""],"submitted":["最长匹配","/16"],
                    "result":"incorrect","retrying":true,
                    "history":[{"round":1,"submitted":["错误","/16"],"result":"incorrect"}]},
                "3":{"draft":"", "submitted":"待自评", "result":null, "retrying":false},
                "10":{"draft":["A"], "submitted":null, "result":null, "retrying":false}
            }}
        });
        let progress: Progress = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(progress.validate(true), Ok(()));
        assert_eq!(
            serde_json::to_vec(&progress).unwrap(),
            serde_json::to_vec(&raw).unwrap()
        );
    }

    #[test]
    fn area_notes_have_separate_positions_and_require_version_two() {
        let area = json!({"left":0,"top":20,"right":9000,"bottom":10000});
        let clip = json!({"sectionIndex":0,"range":null,"area":area,"content":""});
        let mut progress = Progress::initial(0);
        let notes = json!([clip, {"sectionIndex":0,"range":null,"content":"整页"}]);
        progress.notes = serde_json::from_value(notes.clone()).unwrap();
        assert!(progress.validate(false).is_err());
        progress.version = 2;
        assert_eq!(progress.validate(false), Ok(()));
        assert_eq!(
            serde_json::to_vec(&progress.notes).unwrap(),
            serde_json::to_vec(&notes).unwrap()
        );
        for invalid in [
            json!([clip, clip]),
            json!([{"sectionIndex":0,"range":{"start":0,"end":1},"area":area,"content":"两个位置"}]),
            json!([{"sectionIndex":0,"range":null,"area":{"left":0,"top":1,"right":0,"bottom":2},"content":""}]),
            json!([{"sectionIndex":0,"range":null,"area":{"left":0,"top":1,"right":10,"bottom":10001},"content":""}]),
        ] {
            progress.notes = serde_json::from_value(invalid).unwrap();
            assert!(progress.validate(false).is_err());
        }
        assert!(
            serde_json::from_value::<Note>(
                json!({"sectionIndex":0,"range":null,"area":null,"content":"整页"})
            )
            .is_err()
        );
    }

    #[test]
    fn independent_progress_requires_its_own_version_and_quiz() {
        let mut raw = json!({
            "version":3, "selectedSectionIndex":0, "marks":{}, "notes":[],
            "practice":{"answers":{},"pages":{"1":1},
                "independent":{"activeGroup":1,"pages":{"1":2}}}
        });
        let progress: Progress = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(progress.validate(true), Ok(()));
        assert_eq!(
            serde_json::to_vec(&progress).unwrap(),
            serde_json::to_vec(&raw).unwrap()
        );
        raw["practice"]["independent"] = json!({"activeGroup":null,"pages":{}});
        raw["practice"]["pages"] = json!({});
        let mut progress: Progress = serde_json::from_value(raw).unwrap();
        assert_eq!(progress.validate(true), Ok(()));
        assert!(progress.validate(false).is_err());
        progress.notes = serde_json::from_value(json!([{
            "sectionIndex":0,"range":null,"content":"",
            "area":{"left":10,"top":20,"right":30,"bottom":40}
        }]))
        .unwrap();
        assert_eq!(progress.validate(true), Ok(()));
        for version in [1, 2, 4] {
            progress.version = version;
            assert!(progress.validate(true).is_err());
        }
        let mut missing = Progress::initial(0);
        missing.version = 3;
        assert!(missing.validate(true).is_err());
    }

    #[test]
    fn independent_groups_reject_incomplete_or_ambiguous_positions() {
        let read = |value| {
            serde_json::from_value::<Progress>(json!({
                "version":3, "selectedSectionIndex":0, "marks":{}, "notes":[],
                "practice":{"pages":{},"answers":{},"independent":value}
            }))
        };
        for malformed in [
            json!(null),
            json!({"pages":{}}),
            json!({"activeGroup":1}),
            json!({"activeGroup":null,"pages":{},"unknown":true}),
        ] {
            assert!(read(malformed).is_err());
        }
        assert!(
            serde_json::from_str::<Practice>(
                r#"{"pages":{},"answers":{},"independent":{"activeGroup":1,"pages":{"1":1,"1":2}}}"#
            )
            .is_err()
        );
        for invalid in [
            json!({"activeGroup":0,"pages":{}}),
            json!({"activeGroup":MAX_SAFE_INTEGER + 1,"pages":{}}),
            json!({"activeGroup":null,"pages":{"0":1}}),
            json!({"activeGroup":null,"pages":{"01":1}}),
            json!({"activeGroup":null,"pages":{"1":0}}),
            json!({"activeGroup":null,"pages":{"1":MAX_SAFE_INTEGER + 1}}),
        ] {
            assert!(read(invalid).unwrap().validate(true).is_err());
        }
    }

    #[test]
    fn missing_nullable_fields_and_null_history_are_not_defaults() {
        assert!(
            serde_json::from_value::<Note>(json!({"sectionIndex":0,"content":"笔记"})).is_err()
        );
        assert!(serde_json::from_value::<Attempt>(json!({"round":1,"submitted":"原文"})).is_err());
        let draft = json!({"draft":"草稿","submitted":null,"result":null,"retrying":false});
        for key in ["result", "submitted"] {
            let mut missing = draft.clone();
            missing.as_object_mut().unwrap().remove(key);
            assert!(serde_json::from_value::<Answer>(missing).is_err(), "{key}");
        }
        let mut invalid = draft;
        invalid["history"] = json!(null);
        assert!(serde_json::from_value::<Answer>(invalid).is_err());
    }

    #[test]
    fn invalid_attempts_cannot_be_archived() {
        for history in [
            json!([{"round":2,"submitted":["A"],"result":"correct"}]),
            json!([{"round":1,"submitted":["A"],"result":null}]),
            json!([{"round":1,"submitted":[" "],"result":"incorrect"}]),
            json!([{"round":1,"submitted":"原文","result":"incorrect"}]),
        ] {
            let answer: Answer = serde_json::from_value(json!({
                "draft":[], "submitted":["A"], "result":"correct", "retrying":false, "history":history
            })).unwrap();
            assert!(!answer.valid());
        }
    }

    #[test]
    fn indexes_and_note_positions_must_be_unambiguous() {
        let mut progress = Progress::initial(0);
        let notes = json!([
            {"sectionIndex":0,"range":null,"content":"第一条"},
            {"sectionIndex":0,"range":null,"content":"第二条"}
        ]);
        progress.notes = serde_json::from_value(notes).unwrap();
        assert!(progress.validate(false).is_err());
        progress.notes.clear();
        for key in ["0", "01", "+1", "1.0", "9007199254740992"] {
            progress.practice.pages = BTreeMap::from([(key.to_owned(), 1)]);
            assert!(progress.validate(true).is_err(), "{key}");
        }
        progress.practice.pages = BTreeMap::from([("1".into(), 1)]);
        assert!(progress.validate(false).is_err());
        assert_eq!(progress.validate(true), Ok(()));
    }
}
