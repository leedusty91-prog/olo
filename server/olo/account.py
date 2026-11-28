"""Account data export and deletion, plus reply reports.

Tables are discovered from information_schema (any public table with a user_id column),
so new per-user tables are covered without editing this file.
"""
import datetime as dt
import decimal
import uuid

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from olo.db import connect
from olo.sessions import ApiError, router
from olo.userctx import SEEDED_USER_ID, current_user_id

CONFIRM_PHRASE = "DELETE"
SKIP_TABLES = {"alembic_version"}


def user_tables(conn) -> list[str]:
    rows = conn.execute(
        """
        SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'user_id'
        ORDER BY table_name
        """
    ).fetchall()
    return [r[0] for r in rows if r[0] not in SKIP_TABLES]


def _child_tables(conn) -> list[tuple[str, str, str, str]]:
    """(child, child_col, parent, parent_col) foreign keys among public tables."""
    return conn.execute(
        """
        SELECT tc.table_name, kcu.column_name, ccu.table_name, ccu.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu
          ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
        """
    ).fetchall()


def _jsonable(value):
    if isinstance(value, (dt.datetime, dt.date)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, decimal.Decimal):
        return float(value)
    if isinstance(value, (bytes, memoryview)):
        return None
    return value


def _rows(cur) -> list[dict]:
    cols = [c.name for c in cur.description]
    return [{k: _jsonable(v) for k, v in zip(cols, row, strict=True)} for row in cur.fetchall()]


def _scoped_statements(conn, user_id):
    """DELETE statements for this user's rows, direct and one hop through a child table.

    Retried with savepoints so foreign-key order does not have to be known up front.
    """
    owned = set(user_tables(conn))
    edges = _child_tables(conn)
    stmts: list[tuple[str, tuple]] = []
    for child, ccol, parent, pcol in edges:
        if parent in owned and child != parent:
            stmts.append((
                f'DELETE FROM "{child}" c USING "{parent}" p '
                f'WHERE c."{ccol}" = p."{pcol}" AND p.user_id = %s',
                (user_id,),
            ))
    for child, ccol, mid, mid_col in edges:
        if mid in owned or child == mid:
            continue
        for mid_name, mid_fk, parent, pcol in edges:
            if mid_name != mid or parent not in owned or mid_name == parent:
                continue
            stmts.append((
                f'DELETE FROM "{child}" c USING "{mid}" m, "{parent}" p '
                f'WHERE c."{ccol}" = m."{mid_col}" AND m."{mid_fk}" = p."{pcol}" AND p.user_id = %s',
                (user_id,),
            ))
    for table in sorted(owned):
        stmts.append((f'DELETE FROM "{table}" WHERE user_id = %s', (user_id,)))
    return stmts


def export_user(conn, user_id=None) -> dict:
    user_id = user_id or current_user_id()
    tables = user_tables(conn)
    owned = set(tables)
    out: dict[str, list[dict]] = {}
    me = conn.execute(
        "SELECT id, display_name, email, locale, created_at FROM users WHERE id = %s",
        (user_id,),
    ).fetchone()
    if me:
        out["users"] = [
            dict(zip(("id", "display_name", "email", "locale", "created_at"), map(_jsonable, me), strict=True))
        ]
    for table in tables:
        cur = conn.execute(f'SELECT * FROM "{table}" WHERE user_id = %s', (user_id,))
        out[table] = _rows(cur)
    edges = _child_tables(conn)
    for child, ccol, parent, pcol in edges:
        if child in owned or parent not in owned or child in out:
            continue
        cur = conn.execute(
            f'SELECT c.* FROM "{child}" c JOIN "{parent}" p ON c."{ccol}" = p."{pcol}" WHERE p.user_id = %s',
            (user_id,),
        )
        out[child] = _rows(cur)
    for child, ccol, mid, mid_col in edges:
        if child in owned or child in out or mid in owned:
            continue
        for mid_name, mid_fk, parent, pcol in edges:
            if mid_name != mid or parent not in owned:
                continue
            cur = conn.execute(
                f'SELECT c.* FROM "{child}" c '
                f'JOIN "{mid}" m ON c."{ccol}" = m."{mid_col}" '
                f'JOIN "{parent}" p ON m."{mid_fk}" = p."{pcol}" WHERE p.user_id = %s',
                (user_id,),
            )
            out[child] = _rows(cur)
            break
    return {
        "user_id": str(user_id),
        "exported_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "tables": out,
    }


def delete_user(conn, user_id=None) -> dict[str, int]:
    """Delete every row owned by user_id, children first. One transaction."""
    user_id = user_id or current_user_id()
    counts: dict[str, int] = {}
    with conn.transaction():
        pending = _scoped_statements(conn, user_id)
        for _ in range(len(pending) + 1):
            if not pending:
                break
            left = []
            for sql, params in pending:
                try:
                    with conn.transaction():
                        cur = conn.execute(sql, params)
                    name = sql.split('"')[1] if '"' in sql else sql.split()[2]
                    counts[name] = counts.get(name, 0) + (cur.rowcount or 0)
                except Exception:
                    left.append((sql, params))
            if left == pending:
                break
            pending = left
        if pending:
            raise RuntimeError("could not delete every table for this account")
        email = conn.execute("SELECT email FROM users WHERE id = %s", (user_id,)).fetchone()
        if email and email[0]:
            conn.execute("DELETE FROM auth_codes WHERE email = %s", (email[0],))
        counts["users"] = conn.execute("DELETE FROM users WHERE id = %s", (user_id,)).rowcount
        if user_id == SEEDED_USER_ID:
            # The shared dev token keeps working: the seeded user starts over, empty.
            from olo.auth import provision_user

            provision_user(conn, SEEDED_USER_ID, None)
    return counts


class ReportBody(BaseModel):
    reason: str = ""


@router.get("/account/export")
def get_export(request: Request) -> JSONResponse:
    with connect() as conn:
        data = export_user(conn)
    mem = getattr(getattr(request.app.state, "runtime", None), "memory", None)
    try:
        data["memories"] = list(mem.list_memories()) if mem is not None else []
    except Exception:  # noqa: BLE001 - memory store warming or unavailable
        data["memories"] = None
    return JSONResponse(data, headers={"Content-Disposition": 'attachment; filename="olo-export.json"'})


@router.delete("/account")
def delete_account(request: Request, x_confirm_delete: str | None = Header(default=None)) -> dict:
    if x_confirm_delete != CONFIRM_PHRASE:
        raise ApiError(400, "CONFIRM_REQUIRED", "send header X-Confirm-Delete: DELETE")
    uid = current_user_id()
    mem = getattr(getattr(request.app.state, "runtime", None), "memory", None)
    wiped = False
    if mem is not None:
        try:
            if hasattr(mem, "wipe_user"):
                mem.wipe_user(uid)
                wiped = True
            elif uid == SEEDED_USER_ID:
                for row in list(mem.list_memories()):
                    mem.delete_memory(row["id"])
                wiped = True
        except Exception as exc:  # noqa: BLE001
            raise ApiError(503, "MEMORY_UNAVAILABLE", f"memory store busy, retry: {type(exc).__name__}") from None
    with connect() as conn:
        counts = delete_user(conn, uid)
    return {"deleted": counts, "vector_memory_wiped": wiped}


@router.post("/messages/{message_id}/report")
def report_reply(message_id: uuid.UUID, body: ReportBody | None = None) -> dict:
    """User flags an olo reply. Stored for review; only their own messages."""
    reason = str((body.reason if body else "") or "")[:500]
    uid = current_user_id()
    with connect() as conn:
        owned = conn.execute(
            """
            SELECT 1 FROM messages m
            JOIN sessions s ON s.id = m.session_id
            WHERE m.id = %s AND s.user_id = %s
            """,
            (message_id, uid),
        ).fetchone()
        if not owned:
            raise ApiError(404, "NOT_FOUND", "message not found")
        conn.execute(
            "INSERT INTO reply_reports (id, user_id, message_id, reason) VALUES (%s, %s, %s, %s)",
            (uuid.uuid4(), uid, message_id, reason),
        )
    return {"reported": True}


def register_account(app: FastAPI) -> None:
    """Routes live on the shared /v1 router; importing this module attaches them."""
    return None
