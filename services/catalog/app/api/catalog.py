"""Catalog routes: the v3 game definitions (docs/game-design-v3.md).

GET is public; POST/PUT/DELETE need X-Admin-Key. Bodies are the definitions' own JSON
(frontend/src/game/model.ts); app/domain/catalog.py checks their shape per kind.

Two rules span rows, so they are checked here against what is stored: definitions the
game code uses by id can't be deleted, and offices stay numbered 1..n.
"""

from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, Header, Request, Response

from app.domain.catalog import (
    BALANCE_ID,
    KINDS,
    admin_key_ok,
    assemble_content,
    definition_problem,
    display_order,
    is_engine_id,
    is_kind,
    is_valid_id,
    next_display_order,
    office_numbers_problem,
    own_order,
)
from app.errors import ApiError

router = APIRouter()


def repo(request: Request):
    return request.app.state.repo


def require_admin(request: Request, x_admin_key: Annotated[str | None, Header()] = None) -> None:
    if not admin_key_ok(x_admin_key, request.app.state.admin_key):
        raise ApiError(401, "admin_key_required", "This change needs a valid X-Admin-Key header.")


Repo = Annotated[Any, Depends(repo)]
Item = Annotated[Any, Body()]
Admin = [Depends(require_admin)]


def known_kind(kind: str) -> str:
    if not is_kind(kind):
        raise ApiError(404, "unknown_kind", f"Kind must be one of: {', '.join(KINDS)}.")
    return kind


def not_found(kind: str, item: str) -> ApiError:
    return ApiError(404, "definition_not_found", f"No {kind} with id {item}.")


def check(problem: str | None) -> None:
    if problem:
        raise ApiError(422, "validation_error", problem)


def no_balance_list_change() -> ApiError:
    return ApiError(
        405,
        "method_not_allowed",
        f"Balance is one fixed object: change it with PUT /definitions/balance/{BALANCE_ID}.",
    )


def check_offices(db, without: str | None = None, add: dict | None = None) -> None:
    """409 unless the offices, minus `without` and plus `add`, are numbered 1..n."""
    numbers = [r["data"]["number"] for r in db.list_rows("office") if r["id"] != without]
    if add is not None:
        numbers.append(add["number"])
    if problem := office_numbers_problem(numbers):
        raise ApiError(409, "office_numbers_conflict", problem)


def find(db, kind: str, item: str) -> dict:
    row = db.get_row(kind, item) if is_valid_id(item) else None
    if row is None:
        raise not_found(kind, item)
    return row


@router.get("/content")
def get_content(db: Repo):
    """Everything the game needs, in the shape of `Content` in model.ts."""
    return assemble_content(db.list_rows())


@router.get("/definitions/{kind}")
def list_definitions(kind: str, db: Repo):
    return [row["data"] for row in db.list_rows(known_kind(kind))]


@router.get("/definitions/{kind}/{item}")
def get_definition(kind: str, item: str, db: Repo):
    return find(db, known_kind(kind), item)["data"]


@router.post("/definitions/{kind}", status_code=201, dependencies=Admin)
def create_definition(kind: str, body: Item, db: Repo):
    if known_kind(kind) == "balance":
        raise no_balance_list_change()
    check(definition_problem(kind, body))
    if kind == "office":
        check_offices(db, add=body)
    order = display_order(body, next_display_order(db.list_rows(kind)))
    if not db.create_row(kind, body["id"], body, order):
        raise ApiError(409, "definition_exists", f"A {kind} with id {body['id']} already exists.")
    return body


@router.put("/definitions/{kind}/{item}", dependencies=Admin)
def update_definition(kind: str, item: str, body: Item, db: Repo):
    # The id first, so an unknown id is always 404 whatever the body says.
    row = find(db, known_kind(kind), item)
    check(definition_problem(kind, body, url_id=item))
    if kind == "office" and body["number"] != row["data"]["number"]:
        check_offices(db, without=item, add=body)
    # Kinds without an `order` keep their place: the UPDATE leaves the column as it is.
    if not db.update_row(kind, item, body, own_order(body)):
        raise not_found(kind, item)  # deleted in between
    return body


@router.delete("/definitions/{kind}/{item}", status_code=204, dependencies=Admin)
def delete_definition(kind: str, item: str, db: Repo):
    if known_kind(kind) == "balance":
        raise no_balance_list_change()
    if is_engine_id(kind, item):
        raise ApiError(
            409,
            "definition_required",
            f"The game code uses {kind} {item} by id, so it can't be deleted. Edit it instead.",
        )
    if kind == "office" and is_valid_id(item):
        find(db, kind, item)  # 404 before 409 for an office that isn't there
        check_offices(db, without=item)
    if not is_valid_id(item) or not db.delete_row(kind, item):
        raise not_found(kind, item)
    return Response(status_code=204)
