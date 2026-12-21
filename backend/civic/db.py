"""SQLite storage with numbered SQL migrations. One short-lived connection per call (the API runs in a thread pool)."""
from __future__ import annotations

import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import config

MIGRATIONS = Path(__file__).parent / "migrations"


def connect() -> sqlite3.Connection:
    path = Path(config.DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


@contextmanager
def session() -> Iterator[sqlite3.Connection]:
    """Commit on success, roll back on any error."""
    con = connect()
    try:
        yield con
        con.commit()
    except BaseException:
        con.rollback()
        raise
    finally:
        con.close()


def migrate() -> list[str]:
    """Apply every migration file not yet recorded, in order. Returns the names applied now."""
    done: list[str] = []
    with session() as con:
        con.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
        have = {r["name"] for r in con.execute("SELECT name FROM schema_migrations")}
        for f in sorted(MIGRATIONS.glob("*.sql")):
            if not re.fullmatch(r"\d{4}_[a-z0-9_]+\.sql", f.name):
                raise RuntimeError(f"bad migration file name: {f.name}")
            if f.name in have:
                continue
            # executescript commits first, so run each file in its own transaction by hand
            con.executescript("BEGIN;\n" + f.read_text(encoding="utf-8") + f"\nINSERT INTO schema_migrations VALUES ('{f.name}', datetime('now'));\nCOMMIT;")
            done.append(f.name)
    return done
