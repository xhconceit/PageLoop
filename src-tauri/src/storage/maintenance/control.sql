CREATE TABLE operations (
  id TEXT PRIMARY KEY,
  generation TEXT NOT NULL UNIQUE,
  prior TEXT REFERENCES operations(id),
  plan TEXT NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('building','sealed','cancelled','committed')),
  seal TEXT,
  serial INTEGER UNIQUE CHECK(serial>0),
  receipt TEXT,
  confirmed_empty INTEGER CHECK(confirmed_empty IN (0,1)),
  acknowledged INTEGER NOT NULL DEFAULT 0 CHECK(acknowledged IN (0,1)),
  CHECK(phase NOT IN ('sealed','committed') OR seal IS NOT NULL),
  CHECK((phase='committed') = (serial IS NOT NULL)),
  CHECK((phase='committed') = (receipt IS NOT NULL)),
  CHECK((phase='committed') = (confirmed_empty IS NOT NULL)),
  CHECK(phase='committed' OR acknowledged=0)
) STRICT;
CREATE TABLE selection (
  id INTEGER PRIMARY KEY CHECK(id=1),
  anchor TEXT NOT NULL,
  original TEXT NOT NULL,
  enrollment TEXT,
  head TEXT REFERENCES operations(id)
) STRICT;
PRAGMA user_version=1;
