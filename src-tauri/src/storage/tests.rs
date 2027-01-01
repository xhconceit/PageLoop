use super::*;
use serde_json::{Value, json};
use std::sync::{Arc, Barrier};
use std::thread;
use tempfile::{TempDir, tempdir};

const BOOK: &[u8] = include_bytes!("../../../examples/路由选择入门.txt");
const QUIZ: &[u8] = include_bytes!("../../../examples/路由选择入门.json");
const OTHER: &[u8] = include_bytes!("../../../examples/路由选择入门-混合题库.json");

fn open(dir: &TempDir) -> Storage {
    Storage::open(dir.path()).unwrap()
}

pub(super) fn save(storage: &Storage, request: &Value) -> Result<i64, String> {
    let mut payload = request.clone();
    payload["generation"] = json!(current_generation(storage));
    storage.save_library(&SaveRequest::deserialize(&payload).unwrap())
}

fn current_generation(storage: &Storage) -> String {
    generation(&storage.conn.lock().unwrap()).unwrap()
}

fn read(storage: &Storage, digest: &str) -> Result<Vec<u8>, String> {
    storage.read_asset(digest, &current_generation(storage))
}

fn source(file_name: &str, data: &[u8]) -> Value {
    json!({"fileName":file_name, "digest": assets::hash(data)})
}

fn upload(bytes: &[u8]) -> Value {
    json!({"digest":assets::hash(bytes), "base64":BASE64_STANDARD.encode(bytes)})
}

fn material(id: i64) -> Value {
    json!({
        "id":id, "materialName":"路由",
        "book":source("路由.txt", BOOK), "quiz":source("路由.json", QUIZ),
        "info":{"title":"路由选择入门","author":"","format":"TXT","sectionCount":2,
                "sectionTitle":"1.1 默认路由","questionCount":2,"questionTypes":"简答",
                "independentCount":0,"currentQuestion":1},
        "progress":{
            "selectedSectionIndex":0, "marks":{}, "notes":[],
            "practice": {"pages":{}, "answers":{}}
        }
    })
}

pub(super) fn initial() -> Value {
    json!({
        "version":1, "requestId":"0:8c1ff764-ab85-46b4-8405-79c6fa61be31", "expectedRevision":0, "nextMaterialId":3,
        "order":[2,1], "upserts":[material(1),material(2)], "removedIds":[],
        "assets":[upload(BOOK), upload(QUIZ)]
    })
}

fn edit() -> Value {
    let mut book = material(1);
    book["progress"]["selectedSectionIndex"] = json!(1);
    book["info"]["sectionTitle"] = json!("1.2 最长前缀匹配");
    book["info"]["currentQuestion"] = json!(2);
    book["progress"]["practice"]["answers"]["2"] = json!({
        "draft":"", "submitted":"选 /16", "result":"incorrect", "retrying":false
    });
    book["progress"]["notes"] = json!([{"sectionIndex":1,"range":null,"content":"最长前缀"}]);
    json!({
        "version":1,"requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be32","expectedRevision":1,"nextMaterialId":3,
        "order":[1,2],"upserts":[book],"removedIds":[],"assets":[]
    })
}

pub(super) fn remove() -> Value {
    json!({
        "version":1,"requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be33","expectedRevision":1,"nextMaterialId":3,
        "order":[1],"upserts":[],"removedIds":[2],"assets":[]
    })
}

fn file_count(dir: &TempDir) -> usize {
    fs::read_dir(dir.path().join("objects")).unwrap().count()
}

#[derive(Deserialize)]
struct QuizExample {
    name: String,
    source: String,
}

#[derive(Deserialize)]
struct QuizContract {
    valid: Vec<QuizExample>,
    invalid: Vec<QuizExample>,
}

fn quiz_contract() -> QuizContract {
    serde_json::from_str(include_str!("../../../tests/fixtures/quiz-contract.json")).unwrap()
}

fn with_shared_quiz(bytes: &[u8]) -> Value {
    let mut request = initial();
    request["assets"][1] = upload(bytes);
    request["upserts"][0]["quiz"] = source("甲.json", bytes);
    request["upserts"][1]["quiz"] = source("乙.json", bytes);
    request
}

#[test]
fn quiz_contract_rejects_invalid_uploads_without_committing_a_partial_snapshot() {
    let dir = tempdir().unwrap();
    for case in quiz_contract().invalid {
        let db = open(&dir);
        let result = save(&db, &with_shared_quiz(case.source.as_bytes()));
        assert!(result.unwrap_err().contains("题库"), "{}", case.name);
        drop(db);
        let reopened = open(&dir).load_library().unwrap();
        assert_eq!(reopened.revision, 0);
        assert!(reopened.materials.is_empty());
        assert_eq!(file_count(&dir), 0);
    }
}

#[test]
fn quiz_contract_rejects_invalid_utf8_inside_a_string() {
    let dir = tempdir().unwrap();
    let db = open(&dir);
    let invalid =
        b"{\"questions\":[{\"section\":\"a\",\"prompt\":\"\xff\",\"referenceAnswer\":\"b\"}]}";
    assert!(save(&db, &with_shared_quiz(invalid)).is_err());
    assert_eq!(db.load_library().unwrap().revision, 0);
}

#[test]
fn quiz_contract_checks_new_references_even_when_an_asset_is_already_registered() {
    let dir = tempdir().unwrap();
    let db = open(&dir);
    assert_eq!(save(&db, &initial()), Ok(1));
    let mut reuse = edit();
    reuse["upserts"][0]["quiz"] = source("复用.json", BOOK);
    assert!(save(&db, &reuse).unwrap_err().contains("题库"));
    let mut bad_name = edit();
    bad_name["upserts"][0]["quiz"]["fileName"] = json!("路径:题库.json");
    assert!(save(&db, &bad_name).is_err());
    drop(db);
    let db = open(&dir);
    assert_eq!(db.load_library().unwrap().revision, 1);
    assert_eq!(save(&db, &edit()), Ok(2));
    assert_eq!(read(&db, &assets::hash(QUIZ)).unwrap(), QUIZ);
}

#[test]
fn quiz_contract_preserves_original_bytes_across_restart() {
    for case in quiz_contract().valid {
        let dir = tempdir().unwrap();
        let db = open(&dir);
        let generation = current_generation(&db);
        let request = with_shared_quiz(case.source.as_bytes());
        assert_eq!(save(&db, &request), Ok(1), "{}", case.name);
        drop(db);
        let db = open(&dir);
        assert_eq!(save(&db, &request), Ok(1));
        assert_eq!(db.load_library().unwrap().materials.len(), 2);
        assert_eq!(current_generation(&db), generation);
        assert_eq!(
            read(&db, &assets::hash(case.source.as_bytes())).unwrap(),
            case.source.as_bytes()
        );
    }
}

#[test]
fn binary_book_returns_the_original_bytes_after_restart() {
    let dir = tempdir().unwrap();
    let bytes = b"%PDF-1.7\n%\xFF\xD8\0\x80\n";
    let mut request = initial();
    request["assets"][0] = upload(bytes);
    request["upserts"][0]["book"] = source("教材.pdf", bytes);
    request["upserts"][1]["book"] = source("副本.pdf", bytes);
    assert_eq!(save(&open(&dir), &request), Ok(1));
    let reopened = open(&dir);
    let received = read(&reopened, &assets::hash(bytes)).unwrap();
    assert_eq!(received, bytes);
}

#[test]
fn restart_keeps_order_and_separate_progress_for_shared_sources() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let id = current_generation(&storage);
    assert!(valid_uuid_v4(&id));
    assert_eq!(
        serde_json::to_value(storage.load_library().unwrap()).unwrap(),
        json!({"version":1,"generation":id,"revision":0,"nextMaterialId":1,"materials":[]})
    );
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(save(&storage, &edit()), Ok(2));
    drop(storage);

    let reopened = open(&dir);
    assert_eq!(
        serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
        json!({"version":1,"generation":id,"revision":2,"nextMaterialId":3,"materials":[edit()["upserts"][0], material(2)]})
    );
    assert_eq!(file_count(&dir), 2);
    assert_eq!(reopened.read_asset(&assets::hash(BOOK), &id).unwrap(), BOOK);
    assert_eq!(reopened.read_asset(&assets::hash(QUIZ), &id).unwrap(), QUIZ);
}

#[test]
fn reading_position_survives_reopen_and_participates_in_request_replay() {
    let dir = tempdir().unwrap();
    let mut request = initial();
    let progress = &mut request["upserts"][0]["progress"];
    progress["readingPosition"] = json!({"left":0,"top":621300});
    assert_eq!(save(&open(&dir), &request), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &request), Ok(1));
    let restored = reopened.load_library().unwrap();
    assert_eq!(json!(restored.materials[1]), request["upserts"][0]);
    assert_eq!(json!(restored.materials[0]), material(2));
    request["upserts"][0]["progress"]["readingPosition"]["top"] = json!(50);
    assert_eq!(save(&reopened, &request), Err(REVISION_CONFLICT.into()));
}

#[test]
fn independent_positions_survive_reopen_and_participate_in_request_replay() {
    let dir = tempdir().unwrap();
    let mut quiz: Value = serde_json::from_slice(QUIZ).unwrap();
    let extra = json!({"section":"课后复习","prompt":"如何选择？","referenceAnswer":"最长匹配"});
    quiz["questions"]
        .as_array_mut()
        .unwrap()
        .extend([extra.clone(), extra]);
    let bytes = serde_json::to_vec(&quiz).unwrap();
    let mut request = initial();
    request["assets"]
        .as_array_mut()
        .unwrap()
        .push(upload(&bytes));
    let item = &mut request["upserts"][1];
    item["quiz"] = source("混合章节.json", &bytes);
    item["progress"]["practice"] = json!({
        "answers":{"4":{"draft":"草稿","submitted":null,"result":null,"retrying":false}},
        "pages":{"3":1},
        "independent":{"activeGroup":3,"pages":{"3":2}}
    });
    assert_eq!(save(&open(&dir), &request), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &request), Ok(1));
    let mut other = request.clone();
    other["upserts"][1]["progress"]["practice"]["independent"]["activeGroup"] = json!(null);
    assert_eq!(save(&reopened, &other), Err(REVISION_CONFLICT.into()));
    let restored = reopened.load_library().unwrap();
    assert_eq!(restored.revision, 1);
    assert_eq!(json!(restored.materials[0]), request["upserts"][1]);
    assert_eq!(json!(restored.materials[1]), request["upserts"][0]);
}

#[test]
fn retry_after_lost_reply_is_idempotent_and_old_requests_cannot_resurrect_removed_data() {
    let dir = tempdir().unwrap();
    assert_eq!(save(&open(&dir), &initial()), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
    let mut changed = initial();
    changed["order"] = json!([1, 2]);
    assert_eq!(save(&reopened, &changed), Err("CONFLICT".into()));
    assert_eq!(save(&reopened, &remove()), Ok(2));
    assert_eq!(file_count(&dir), 2);
    assert_eq!(save(&reopened, &initial()), Err("CONFLICT".into()));
    let mut reuse = initial();
    reuse["expectedRevision"] = json!(2);
    reuse["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be34");
    assert!(save(&reopened, &reuse).is_err());
    let mut last = remove();
    last["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be35");
    last["expectedRevision"] = json!(2);
    last["order"] = json!([]);
    last["removedIds"] = json!([1]);
    assert_eq!(save(&reopened, &last), Ok(3));
    assert_eq!(file_count(&dir), 0);
    let restored = open(&dir).load_library().unwrap();
    assert!(restored.materials.is_empty());
    assert_eq!(restored.next_material_id, 3);
}

#[test]
fn deleting_the_last_reference_unlinks_both_copies_and_replay_is_harmless() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let objects = dir.path().join("objects");
    let book = objects.join(assets::hash(BOOK));
    let quiz = objects.join(assets::hash(QUIZ));
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(save(&storage, &remove()), Ok(2));
    assert_eq!(fs::read(&book).unwrap(), BOOK);
    assert_eq!(fs::read(&quiz).unwrap(), QUIZ);
    #[cfg(unix)]
    let handles = [
        fs::File::open(&book).unwrap(),
        fs::File::open(&quiz).unwrap(),
    ];

    let mut last = remove();
    last["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be35");
    last["expectedRevision"] = json!(2);
    last["order"] = json!([]);
    last["removedIds"] = json!([1]);
    assert_eq!(save(&storage, &last), Ok(3));
    drop(storage);
    #[cfg(unix)]
    for file in handles {
        use std::os::unix::fs::MetadataExt;
        assert_eq!(file.metadata().unwrap().nlink(), 0);
    }
    assert_eq!(file_count(&dir), 0);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    let reopened = open(&dir);
    assert!(reopened.load_library().unwrap().materials.is_empty());
    for digest in [assets::hash(BOOK), assets::hash(QUIZ)] {
        assert!(!assets::registered(&reopened.connection().unwrap(), &digest).unwrap());
    }
    fs::write(&book, b"unrelated").unwrap();
    assert_eq!(save(&reopened, &last), Ok(3));
    assert_eq!(fs::read(book).unwrap(), b"unrelated");
}

#[test]
fn failed_removal_keeps_both_copies_and_the_last_committed_revision() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let mut last = remove();
    last["removedIds"] = json!([1, 2]);
    last["order"] = json!([]);
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER reject BEFORE UPDATE ON library_meta
         BEGIN SELECT RAISE(ABORT,'模拟移除提交失败'); END;",
        )
        .unwrap();
    assert!(save(&storage, &last).is_err());
    drop(storage);
    let reopened = open(&dir);
    let snapshot = reopened.load_library().unwrap();
    assert_eq!(snapshot.revision, 1);
    assert_eq!(snapshot.materials.len(), 2);
    for bytes in [BOOK, QUIZ] {
        assert_eq!(read(&reopened, &assets::hash(bytes)).unwrap(), bytes);
    }
    assert_eq!(save(&reopened, &last), Ok(2));
    assert_eq!(file_count(&dir), 0);
}

#[test]
fn progress_without_order_keeps_the_list_and_replays_after_restart() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let mut request = edit();
    request.as_object_mut().unwrap().remove("order");
    request["generation"] = json!(current_generation(&storage));
    let update = SaveRequest::deserialize(&request).expect("普通进度不需要提交顺序");
    assert!(json!(update).get("order").is_none());
    assert_eq!(storage.save_library(&update), Ok(2));
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(reopened.save_library(&update), Ok(2));
    assert_eq!(save(&reopened, &edit()), Err(REVISION_CONFLICT.into()));
    let library = reopened.load_library().unwrap();
    assert_eq!(
        json!(library.materials),
        json!([material(2), edit()["upserts"][0]])
    );
    assert_eq!(library.revision, 2);
}

#[test]
fn reorder_only_leaves_unrelated_assets_alone_and_replays_after_restart() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let digest = assets::hash(OTHER);
    let file = dir.path().join("objects").join(&digest);
    fs::write(&file, OTHER).unwrap();
    storage
        .connection()
        .unwrap()
        .execute("INSERT INTO library_assets VALUES(?1)", [&digest])
        .unwrap();
    // 孤立登记仍须阻止增删和混合请求，但与单独调序无关。
    assert!(save(&storage, &remove()).is_err());
    assert!(save(&storage, &edit()).is_err());
    let mut reorder = edit();
    reorder["upserts"] = json!([]);
    assert_eq!(save(&storage, &reorder), Ok(2));
    drop(storage);

    let reopened = open(&dir);
    assert_eq!(save(&reopened, &reorder), Ok(2));
    assert!(reopened.load_library().is_err());
    assert_eq!(fs::read(file).unwrap(), OTHER);
    assert_eq!(
        reopened
            .connection()
            .unwrap()
            .execute("DELETE FROM library_assets WHERE digest=?1", [&digest])
            .unwrap(),
        1
    );
    let library = reopened.load_library().unwrap();
    assert_eq!(library.revision, 2);
    assert_eq!(json!(library.materials), json!([material(1), material(2)]));
}

#[test]
fn reorder_only_refuses_to_overwrite_a_broken_order() {
    for damage in [
        "DELETE FROM library_order WHERE position=1",
        "UPDATE library_order SET position=3 WHERE position=1",
        "INSERT INTO library_order VALUES(2,99)",
    ] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        assert_eq!(save(&storage, &initial()), Ok(1));
        let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
        other.execute_batch("PRAGMA foreign_keys=OFF").unwrap();
        other.execute(damage, []).unwrap();
        let mut reorder = edit();
        reorder["upserts"] = json!([]);
        assert!(save(&storage, &reorder).is_err(), "{damage}");
        assert_eq!(metadata(&other).unwrap().revision, 1);
        assert!(storage.load_library().is_err());
    }
}

#[test]
fn insert_and_remove_require_explicit_order_and_null_is_invalid() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let mut insert = initial();
    insert.as_object_mut().unwrap().remove("order");
    assert!(save(&storage, &insert).is_err());
    assert_eq!(file_count(&dir), 0);
    assert_eq!(save(&storage, &initial()), Ok(1));

    let mut delete = remove();
    delete.as_object_mut().unwrap().remove("order");
    assert!(save(&storage, &delete).is_err());
    let mut update = edit();
    update["order"] = Value::Null;
    update["generation"] = json!(storage.generation);
    assert!(SaveRequest::deserialize(&update).is_err());
    update["order"] = json!([]);
    assert!(save(&storage, &update).is_err());
    let library = storage.load_library().unwrap();
    assert_eq!(library.revision, 1);
    assert_eq!(json!(library.materials), json!([material(2), material(1)]));
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn progress_without_order_requires_an_existing_ordered_material() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let mut request = edit();
    request.as_object_mut().unwrap().remove("order");
    storage
        .connection()
        .unwrap()
        .execute("DELETE FROM library_order WHERE material_id=1", [])
        .unwrap();
    assert!(save(&storage, &request).is_err());
    assert_eq!(
        metadata(&storage.connection().unwrap()).unwrap().revision,
        1
    );
    assert!(storage.load_library().is_err());
}

#[test]
fn orderless_replacement_cannot_clean_up_unrelated_orphaned_files() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let digest = assets::hash(OTHER);
    let file = dir.path().join("objects").join(&digest);
    fs::write(&file, OTHER).unwrap();
    storage
        .connection()
        .unwrap()
        .execute("INSERT INTO library_assets(digest) VALUES(?1)", [&digest])
        .unwrap();
    let mut request = edit();
    request.as_object_mut().unwrap().remove("order");
    request["upserts"][0]["quiz"] = Value::Null;
    request["upserts"][0]["info"]["questionCount"] = json!(0);
    request["upserts"][0]["info"]["questionTypes"] = json!("");
    request["upserts"][0]["info"]["currentQuestion"] = json!(0);
    request["upserts"][0]["progress"]["practice"] = json!({"answers":{}, "pages":{}});
    assert!(save(&storage, &request).is_err());
    assert_eq!(
        metadata(&storage.connection().unwrap()).unwrap().revision,
        1
    );
    assert_eq!(fs::read(file).unwrap(), OTHER);
    assert!(storage.load_library().is_err());
}

#[test]
fn persisted_receipts_recognize_the_same_request_after_restart() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(save(&storage, &edit()), Ok(2));
    let receipt: String = storage
        .connection()
        .unwrap()
        .query_row(
            "SELECT fingerprint FROM library_meta WHERE id=1",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        receipt,
        "9e6a0f859c5811bc75c60f59a8508928128fdda86a43be370002b25324886d05"
    );
    drop(storage);
    assert_eq!(save(&open(&dir), &edit()), Ok(2));
}

#[test]
fn replay_must_match_the_persisted_order_counter_and_records() {
    for sql in [
        "DELETE FROM library_order WHERE material_id=1",
        "UPDATE library_meta SET next_material_id=8",
        "UPDATE library_entries SET material_name='其他资料' WHERE id=2",
    ] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        assert_eq!(save(&storage, &initial()), Ok(1));
        storage.connection().unwrap().execute_batch(sql).unwrap();
        assert!(save(&storage, &initial()).is_err(), "{sql}");
        assert_eq!(file_count(&dir), 2);
    }
}

#[test]
fn skipped_deletes_and_order_inserts_are_rolled_back_before_issuing_a_receipt() {
    for event in ["DELETE ON library_entries", "INSERT ON library_order"] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        assert_eq!(save(&storage, &initial()), Ok(1));
        let before = serde_json::to_value(storage.load_library().unwrap()).unwrap();
        storage
            .connection()
            .unwrap()
            .execute_batch(&format!(
                "CREATE TEMP TRIGGER skip BEFORE {event} BEGIN SELECT RAISE(IGNORE); END;"
            ))
            .unwrap();
        assert!(save(&storage, &remove()).is_err(), "{event}");
        drop(storage);
        let reopened = open(&dir);
        assert_eq!(
            serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
            before
        );
        assert_eq!(save(&reopened, &remove()), Ok(2));
    }
}

#[test]
fn progress_that_cannot_be_restored_must_not_replace_the_last_good_record() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let mut no_quiz = edit();
    no_quiz["upserts"][0]["quiz"] = Value::Null;
    assert!(save(&storage, &no_quiz).is_err());
    for (field, value) in [
        ("extra", json!(true)),
        ("version", json!(1)),
        ("practice", json!({"pages":{}, "answers":{}, "summary":{}})),
        ("practice", json!({"pages":{"0":0}, "answers":{}})),
        ("practice", json!({"pages":{}, "answers":{"02":{}}})),
        (
            "marks",
            json!({"1":{"highlight":[{"start":2, "end":1}], "underline":[]}}),
        ),
        (
            "notes",
            json!([{"sectionIndex":0,"range":null,"content":" "}]),
        ),
    ] {
        let mut invalid = edit();
        invalid["generation"] = json!(current_generation(&storage));
        invalid["upserts"][0]["progress"][field] = value;
        assert!(
            SaveRequest::deserialize(&invalid)
                .map_or(true, |request| storage.save_library(&request).is_err()),
            "{field}"
        );
    }
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(
        serde_json::to_value(&reopened.load_library().unwrap().materials[1].progress).unwrap(),
        material(1)["progress"]
    );
    assert_eq!(save(&reopened, &edit()), Ok(2));
}

#[test]
fn versioned_progress_in_a_current_database_stops_loading_and_writing() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let mut progress = material(1)["progress"].clone();
    progress["version"] = json!(1);
    let raw = progress.to_string();
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_entries SET progress=?1 WHERE id=1", [&raw])
        .unwrap();
    drop(storage);
    let reopened = open(&dir);
    assert!(reopened.load_library().is_err());
    assert!(save(&reopened, &edit()).is_err());
    let (revision, unchanged): (i64, String) = reopened.connection().unwrap().query_row(
        "SELECT revision, progress FROM library_meta JOIN library_entries USING (id) WHERE id=1",
        [], |row| Ok((row.get(0)?, row.get(1)?))
    ).unwrap();
    assert_eq!((revision, unchanged), (1, raw));
}

#[test]
fn duplicate_question_keys_in_stored_json_must_not_silently_discard_answers() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let raw = r#"{"selectedSectionIndex":0,"marks":{},"notes":[],
        "practice":{"pages":{},"answers":{
            "1":{"draft":"原答案","submitted":null,"result":null,"retrying":false},
            "1":{"draft":"另一份答案","submitted":null,"result":null,"retrying":false}
        }}}"#;
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_entries SET progress=?1 WHERE id=1", [raw])
        .unwrap();
    drop(storage);
    let reopened = open(&dir);
    assert!(reopened.load_library().is_err());
    assert!(save(&reopened, &edit()).is_err());
    let unchanged: String = reopened
        .connection()
        .unwrap()
        .query_row(
            "SELECT progress FROM library_entries WHERE id=1",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(unchanged, raw);
}

#[test]
fn names_and_source_extensions_must_be_readable_by_the_web_importers() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    for (role, name) in [("book", "教材.json"), ("quiz", "练习.txt")] {
        let mut invalid = initial();
        invalid["upserts"][0][role]["fileName"] = json!(name);
        assert!(save(&storage, &invalid).is_err(), "{role}");
    }
    let mut request = initial();
    request["upserts"][0]["materialName"] = json!("\u{feff}");
    assert!(save(&storage, &request).is_err());
    request["upserts"][0]["materialName"] = json!("\u{85}");
    request["upserts"][0]["book"]["fileName"] = json!("教材.TxT");
    request["upserts"][0]["quiz"]["fileName"] = json!("题库.JSON");
    assert_eq!(save(&storage, &request), Ok(1));
    assert_eq!(
        open(&dir).load_library().unwrap().materials[1].material_name,
        "\u{85}"
    );
}

#[cfg(unix)]
#[test]
fn refuses_a_different_regular_objects_directory_after_open() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let objects = dir.path().join("objects");
    fs::rename(&objects, dir.path().join("previous")).unwrap();
    fs::create_dir(&objects).unwrap();
    assert!(save(&storage, &initial()).is_err(), "写入了替换目录");
    assert_eq!(file_count(&dir), 0);
    drop(storage);
    assert_eq!(open(&dir).load_library().unwrap().revision, 0);
}

#[cfg(unix)]
#[test]
fn refuses_an_app_data_directory_that_is_itself_a_symlink() {
    let dir = tempdir().unwrap();
    let outside = tempdir().unwrap();
    let link = dir.path().join("app");
    std::os::unix::fs::symlink(outside.path(), &link).unwrap();
    assert!(Storage::open(&link).is_err());
    assert!(!outside.path().join("pageloop.db").exists());
}

#[test]
fn concurrent_windows_must_compare_revisions_after_acquiring_the_write_lock() {
    let dir = tempdir().unwrap();
    let first = open(&dir);
    let second = open(&dir);
    assert_eq!(save(&first, &initial()), Ok(1));
    let start = Arc::new(Barrier::new(2));
    let write = |storage: Storage, request: Value| {
        let barrier = Arc::clone(&start);
        thread::spawn(move || {
            barrier.wait();
            save(&storage, &request)
        })
    };
    let a = write(first, edit());
    let b = write(second, remove());
    let results = (a.join().unwrap(), b.join().unwrap());
    let restored = open(&dir).load_library().unwrap();
    assert_eq!(restored.revision, 2);
    match results {
        (Ok(2), Err(message)) => {
            assert_eq!(message, "CONFLICT");
            assert_eq!(restored.materials.len(), 2);
            assert_eq!(restored.materials[0].progress.selected_section_index, 1);
        }
        (Err(message), Ok(2)) => {
            assert_eq!(message, "CONFLICT");
            assert_eq!(restored.materials.len(), 1);
            assert_eq!(restored.materials[0].progress.selected_section_index, 0);
        }
        _ => panic!("必须且只能提交一笔写入，实际结果 {results:?}"),
    }
}

#[test]
fn failed_quiz_replacement_preserves_prior_sources_and_answers_and_allows_retry() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    save(&storage, &edit()).unwrap();
    let old = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    let mut replacement = edit();
    replacement["expectedRevision"] = json!(2);
    replacement["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be36");
    replacement["upserts"][0]["quiz"] = source("新版.json", OTHER);
    replacement["upserts"][0]["progress"]["practice"] = json!({"pages":{},"answers":{}});
    replacement["assets"] = json!([upload(OTHER)]);
    replacement["removedIds"] = json!([2]);
    replacement["order"] = json!([1]);
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER reject BEFORE UPDATE ON library_meta
         BEGIN SELECT RAISE(ABORT,'模拟元数据写入失败'); END;",
        )
        .unwrap();
    assert!(save(&storage, &replacement).is_err());
    assert_eq!(file_count(&dir), 2);
    assert!(read(&storage, &assets::hash(QUIZ)).is_ok());
    assert_eq!(
        serde_json::to_value(open(&dir).load_library().unwrap()).unwrap(),
        old
    );
    drop(storage);
    let retry = open(&dir);
    assert_eq!(save(&retry, &replacement), Ok(3));
    assert_eq!(file_count(&dir), 2);
    assert!(read(&retry, &assets::hash(QUIZ)).is_err());
    assert!(!dir.path().join("objects").join(assets::hash(QUIZ)).exists());
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    assert!(read(&retry, &assets::hash(OTHER)).is_ok());
    assert_eq!(
        serde_json::to_value(&retry.load_library().unwrap().materials[0].progress).unwrap(),
        replacement["upserts"][0]["progress"]
    );
}

#[test]
fn rejects_invalid_commands_before_mutating_files_or_database() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let mut partial = initial();
    partial["generation"] = json!(current_generation(&storage));
    partial["upserts"][0]
        .as_object_mut()
        .unwrap()
        .remove("quiz");
    assert!(serde_json::from_value::<SaveRequest>(partial).is_err());
    for (field, bad) in [
        ("version", json!(2)),
        ("nextMaterialId", json!(1)),
        ("requestId", json!("")),
        ("requestId", json!("0:")),
        ("requestId", json!("0:导入")),
        ("requestId", json!("0:00000000-0000-0000-0000-000000000000")),
        ("requestId", json!("1:8c1ff764-ab85-46b4-8405-79c6fa61be37")),
        ("order", json!([1, 1])),
        ("order", json!([1])),
        ("removedIds", json!([1])),
        ("upserts", json!([material(1), material(1)])),
        ("assets", json!([upload(BOOK), upload(BOOK)])),
        (
            "assets",
            json!([upload(BOOK),{"digest":assets::hash(QUIZ),"base64":"?"}]),
        ),
        (
            "assets",
            json!([upload(BOOK),{"digest":assets::hash(QUIZ),"base64":"YQ=="}]),
        ),
        ("assets", json!([])),
    ] {
        let mut request = initial();
        request[field] = bad;
        assert!(save(&storage, &request).is_err(), "{field}");
        assert_eq!(file_count(&dir), 0);
        assert_eq!(storage.load_library().unwrap().revision, 0);
    }
    assert!(read(&storage, "../pageloop.db").is_err());
}

#[test]
fn retrying_failed_imports_does_not_accumulate_identical_copies() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let mut invalid = initial();
    invalid["assets"][1]["base64"] = json!("?");
    assert!(save(&storage, &invalid).is_err());
    drop(storage);
    let storage = open(&dir);
    assert!(save(&storage, &invalid).is_err());
    assert_eq!(file_count(&dir), 0);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    assert_eq!(file_count(&dir), 2);
    drop(storage);
    assert_eq!(read(&open(&dir), &assets::hash(BOOK)).unwrap(), BOOK);
}

#[test]
fn catalog_and_progress_reopen_without_reading_the_originals() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let mut invalid = edit();
    invalid["upserts"][0]["info"]["currentQuestion"] = json!(3);
    assert!(save(&storage, &invalid).is_err());
    assert_eq!(storage.load_library().unwrap().revision, 1);
    assert_eq!(save(&storage, &edit()), Ok(2));
    drop(storage);

    let digest = assets::hash(QUIZ);
    fs::remove_file(dir.path().join("objects").join(&digest)).unwrap();
    let reopened = open(&dir);
    let library = reopened.load_library().unwrap();
    assert_eq!(library.revision, 2);
    assert_eq!(library.materials.len(), 2);
    assert_eq!(
        serde_json::to_value(&library.materials[0]).unwrap(),
        edit()["upserts"][0]
    );
    assert_eq!(
        serde_json::to_value(&library.materials[1]).unwrap(),
        material(2)
    );
    assert!(read(&reopened, &digest).is_err());
    assert_eq!(read(&reopened, &assets::hash(BOOK)).unwrap(), BOOK);
}

#[test]
fn missing_or_corrupt_asset_cannot_be_returned_or_overwritten() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let digest = assets::hash(BOOK);
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, "损坏").unwrap();
    assert!(read(&storage, &digest).is_err());
    let mut duplicate = edit();
    duplicate["assets"] = json!([upload(BOOK)]);
    assert!(save(&storage, &duplicate).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "损坏");
    fs::remove_file(&path).unwrap();
    assert!(read(&storage, &digest).is_err());
    assert!(save(&storage, &edit()).is_err());
    assert_eq!(storage.load_library().unwrap().revision, 1);
}

#[test]
fn rejects_no_op_requests_without_replacing_the_last_receipt() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let mut unchanged = edit();
    unchanged["upserts"] = json!([]);
    unchanged["order"] = json!([2, 1]);
    assert!(save(&storage, &unchanged).is_err());
    unchanged["upserts"] = json!([material(1)]);
    assert!(save(&storage, &unchanged).is_err());
    assert_eq!(save(&storage, &initial()), Ok(1));
    unchanged["nextMaterialId"] = json!(4);
    assert_eq!(save(&storage, &unchanged), Ok(2));
    assert_eq!(storage.load_library().unwrap().next_material_id, 4);
}

#[test]
fn rejects_new_references_to_replaced_bytes_without_upload_and_allows_repair() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let path = dir.path().join("objects").join(assets::hash(BOOK));
    fs::write(&path, "外部文件").unwrap();
    let mut reuse = edit();
    reuse["upserts"] = json!([material(3)]);
    reuse["order"] = json!([3, 2, 1]);
    reuse["nextMaterialId"] = json!(4);
    assert!(save(&storage, &reuse).is_err());
    assert_eq!(storage.load_library().unwrap().revision, 1);
    assert_eq!(fs::read_to_string(&path).unwrap(), "外部文件");
    fs::write(path, BOOK).unwrap();
    assert_eq!(save(&storage, &reuse), Ok(2));
}

#[test]
fn removing_the_last_reference_preserves_a_file_replaced_externally() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let path = dir.path().join("objects").join(assets::hash(QUIZ));
    fs::write(&path, "外部文件").unwrap();
    let mut last = remove();
    last["removedIds"] = json!([1, 2]);
    last["order"] = json!([]);
    assert_eq!(save(&storage, &last), Ok(2));
    assert_eq!(fs::read_to_string(path).unwrap(), "外部文件");
    assert_eq!(file_count(&dir), 1);
    assert!(open(&dir).load_library().unwrap().materials.is_empty());
}

#[test]
fn mismatched_receipt_must_not_acknowledge_a_different_revision() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_meta SET revision=5", [])
        .unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert!(storage.load_library().is_err());
}

#[test]
fn a_broken_asset_reference_blocks_recovery_and_mutation() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    other
        .execute_batch("PRAGMA foreign_keys=OFF; DELETE FROM library_assets")
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(save(&storage, &remove()).is_err());
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn a_missing_catalog_must_not_purge_registered_originals_on_the_next_save() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch("DELETE FROM library_order; DELETE FROM library_entries;")
        .unwrap();
    let mut advance = remove();
    advance["removedIds"] = json!([]);
    advance["order"] = json!([]);
    advance["nextMaterialId"] = json!(4);
    let recovered = storage.load_library();
    let saved = save(&storage, &advance);
    assert_eq!(file_count(&dir), 2);
    assert!(recovered.is_err());
    assert!(saved.is_err());
}

#[test]
fn opening_a_catalog_must_not_write_to_another_databases_hard_link() {
    let dir = tempdir().unwrap();
    let db = dir.path().join("pageloop.db");
    let other = dir.path().join("other.db");
    fs::write(&other, []).unwrap();
    fs::hard_link(&other, &db).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert!(fs::read(&other).unwrap().is_empty());
}

#[test]
fn missing_database_must_not_initialize_over_managed_files() {
    let dir = tempdir().unwrap();
    save(&open(&dir), &initial()).unwrap();
    let db = dir.path().join("pageloop.db");
    fs::remove_file(&db).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert!(!db.exists());
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn refuses_an_unrecognized_database_without_creating_tables_or_directories() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("pageloop.db");
    let db = Connection::open(&path).unwrap();
    db.execute_batch(
        "CREATE TABLE sqliteBooks(id INTEGER PRIMARY KEY); INSERT INTO sqliteBooks VALUES(1);",
    )
    .unwrap();
    drop(db);
    let before = fs::read(&path).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(fs::read(&path).unwrap(), before);
    assert!(!dir.path().join("objects").exists());
}

#[test]
fn rejects_newer_schema_without_resetting_database() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .pragma_update(None, "user_version", SCHEMA_VERSION + 1)
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(save(&storage, &edit()).is_err());
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(file_count(&dir), 2);
    let version: i64 = storage
        .connection()
        .unwrap()
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    assert_eq!(version, SCHEMA_VERSION + 1);
}

#[test]
fn a_busy_writer_can_retry_the_same_request_without_orphan_files() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    storage
        .connection()
        .unwrap()
        .busy_timeout(Duration::ZERO)
        .unwrap();
    let mut other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    let lock = other
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .unwrap();
    let error = save(&storage, &initial()).unwrap_err();
    assert!(error.contains("占用"));
    assert_eq!(storage.load_library().unwrap().revision, 0);
    assert_eq!(file_count(&dir), 0);
    lock.rollback().unwrap();
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
}

#[cfg(unix)]
#[test]
fn refuses_symlinked_files_and_directories() {
    use std::os::unix::fs::symlink;
    let dir = tempdir().unwrap();
    let original = dir.path().join("outside.txt");
    fs::write(&original, BOOK).unwrap();
    let base = dir.path().join("app");
    let storage = Storage::open(&base).unwrap();
    let objects = base.join("objects");
    let link = objects.join(assets::hash(BOOK));
    symlink(&original, &link).unwrap();
    assert!(save(&storage, &initial()).is_err());
    fs::remove_file(&link).unwrap();
    fs::remove_dir(&objects).unwrap();
    symlink(dir.path(), &objects).unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert!(Storage::open(&base).is_err());
    assert!(!dir.path().join(assets::hash(BOOK)).exists());

    assert_eq!(fs::read(original).unwrap(), BOOK);
}

#[test]
fn load_read_write_and_replay_are_scoped_to_one_generation() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let id = current_generation(&storage);
    assert!(
        SaveRequest::deserialize(&initial()).is_err(),
        "缺少库代号的旧协议通过了校验"
    );
    let bind = |mut data: Value| {
        data["generation"] = json!(id);
        SaveRequest::deserialize(&data).unwrap()
    };
    let import = bind(initial());
    let edit = bind(edit());
    assert_eq!(storage.save_library(&import), Ok(1));
    let next = new_uuid_v4().unwrap();
    let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    other
        .execute("UPDATE library_meta SET generation=?1", [&next])
        .unwrap();
    assert_eq!(storage.save_library(&import), Err(REVISION_CONFLICT.into()));
    assert_eq!(storage.save_library(&edit), Err(REVISION_CONFLICT.into()));
    assert_eq!(
        storage.read_asset(&assets::hash(BOOK), &id),
        Err(REVISION_CONFLICT.into())
    );
    let reopened = open(&dir);
    let library = reopened.load_library().unwrap();
    assert_eq!(library.generation, next);
    assert_eq!(library.revision, 1);
    assert_eq!(library.next_material_id, 3);
    assert_eq!(library.materials[0].id, 2);
    assert_eq!(
        reopened.read_asset(&assets::hash(BOOK), &next).unwrap(),
        BOOK
    );
}

#[test]
fn unsupported_schema_is_rejected_without_migrating_over_the_original() {
    for version in [0, 1, 2, 3, 4] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        save(&storage, &initial()).unwrap();
        save(&storage, &edit()).unwrap();
        let db = dir.path().join("pageloop.db");
        storage
            .connection()
            .unwrap()
            .pragma_update(None, "user_version", version)
            .unwrap();
        assert!(storage.load_library().is_err());
        assert!(save(&storage, &edit()).is_err());
        drop(storage);
        let before = fs::read(&db).unwrap();
        assert!(Storage::open(dir.path()).is_err());
        assert_eq!(fs::read(db).unwrap(), before);
        assert_eq!(file_count(&dir), 2);
    }
}

#[test]
fn corrupt_identity_must_not_be_reissued_on_open() {
    let dir = tempdir().unwrap();
    let storage = Storage::open(dir.path()).unwrap();
    let raw = Connection::open(dir.path().join("pageloop.db")).unwrap();
    raw.execute("UPDATE library_meta SET generation=?1", ["0".repeat(36)])
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(Storage::open(dir.path()).is_err());
    raw.execute("DELETE FROM library_meta", []).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(
        raw.pragma_query_one::<i64>(None, "user_version").unwrap(),
        SCHEMA_VERSION
    );
}

#[test]
fn generation_changed_during_write_cannot_receive_a_save_receipt() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let before = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER replace_identity AFTER UPDATE ON library_meta
         BEGIN UPDATE library_meta SET generation='18e06d1a-8f33-4b22-a760-d08bf12d6619'; END;",
        )
        .unwrap();
    assert_eq!(save(&storage, &edit()), Err(REVISION_CONFLICT.into()));
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(
        serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
        before
    );
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
}
