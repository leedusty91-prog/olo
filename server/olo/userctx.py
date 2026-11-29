"""Who the current request (or background job) is acting for.

The value lives in the same context variable as demo guests (``olo.guest``), so
account tokens and ``X-Olo-Guest`` cannot diverge. Outside any request the
default is the original seeded user: CLI scripts and single-user installs
behave as before.

``SEEDED_USER_ID`` here is that constant owner id. ``olo.sessions.SEEDED_USER_ID``
is the dynamic id modules already pass into SQL; it follows this context.
"""
import uuid

from olo.guest import OWNER_USER_ID, bind_user, current_user_id as _bound_id, reset_user

SEEDED_USER_ID = OWNER_USER_ID


def current_user_id() -> uuid.UUID:
    return _bound_id()


def set_current_user(user_id: uuid.UUID | str):
    return bind_user(user_id if isinstance(user_id, uuid.UUID) else uuid.UUID(str(user_id)))


def reset_current_user(token) -> None:
    reset_user(token)


def all_user_ids(conn) -> list[uuid.UUID]:
    """Owner plus email accounts. Anonymous demo guests are not background-job users."""
    return [
        r[0]
        for r in conn.execute(
            """
            SELECT id FROM users
            WHERE email IS NOT NULL OR id = %s
            ORDER BY created_at NULLS FIRST, id
            """,
            (SEEDED_USER_ID,),
        ).fetchall()
    ]


def for_each_user(fn, *, log=None) -> dict:
    """Run fn() once per account with that user bound.

    One user's failure is logged and does not stop the others. Returns {user_id: result}.
    """
    from olo.db import connect

    with connect() as conn:
        ids = all_user_ids(conn)
    out: dict = {}
    for uid in ids:
        token = set_current_user(uid)
        try:
            out[uid] = fn()
        except Exception as exc:  # noqa: BLE001
            if log is not None:
                log.warning("per-user job failed for one user: %s", type(exc).__name__)
            out[uid] = exc
        finally:
            reset_current_user(token)
    return out
