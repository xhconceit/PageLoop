CREATE TABLE library_meta (
    id INTEGER PRIMARY KEY CHECK (id=1),
    generation TEXT NOT NULL CHECK (length(generation)=36),
    revision INTEGER NOT NULL CHECK (revision >= 0),
    next_material_id INTEGER NOT NULL CHECK (next_material_id > 0),
    request_id TEXT,
    fingerprint TEXT,
    CHECK ((revision=0 AND request_id IS NULL AND fingerprint IS NULL)
        OR (revision>0 AND request_id IS NOT NULL AND fingerprint IS NOT NULL AND length(fingerprint)=64))
) STRICT;

CREATE TABLE library_assets (
    digest TEXT PRIMARY KEY CHECK (length(digest)=64 AND digest NOT GLOB '*[^0-9a-f]*')
) STRICT;

CREATE TABLE library_entries (
    id INTEGER PRIMARY KEY CHECK (id > 0),
    material_name TEXT NOT NULL,
    book_name TEXT NOT NULL,
    book_digest TEXT NOT NULL REFERENCES library_assets(digest),
    quiz_name TEXT,
    quiz_digest TEXT REFERENCES library_assets(digest),
    info TEXT NOT NULL CHECK (json_valid(info)),
    progress TEXT NOT NULL CHECK (json_valid(progress)),
    CHECK ((quiz_name IS NULL) = (quiz_digest IS NULL))
) STRICT;
CREATE INDEX library_book_digest ON library_entries(book_digest);
CREATE INDEX library_quiz_digest ON library_entries(quiz_digest);

CREATE TABLE library_order (
    position INTEGER PRIMARY KEY CHECK (position >= 0),
    material_id INTEGER NOT NULL UNIQUE REFERENCES library_entries(id) DEFERRABLE INITIALLY DEFERRED
) STRICT;
