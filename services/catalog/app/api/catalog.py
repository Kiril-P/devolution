"""Catalog routes (spec §5). GET is public; POST/PUT/DELETE need X-Admin-Key."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Request, Response

from app.api.models import Catalog, Stage, StageIn, Tier, TierIn, Upgrade, UpgradeIn
from app.domain.catalog import (
    admin_key_ok,
    is_stage_number,
    is_valid_id,
    stage_problem,
    tier_problem,
    upgrade_problem,
)
from app.errors import ApiError

router = APIRouter()


def repo(request: Request):
    return request.app.state.repo


def require_admin(request: Request, x_admin_key: Annotated[str | None, Header()] = None) -> None:
    if not admin_key_ok(x_admin_key, request.app.state.admin_key):
        raise ApiError(401, "admin_key_required", "This change needs a valid X-Admin-Key header.")


Repo = Annotated[object, Depends(repo)]
Admin = [Depends(require_admin)]


def check(problem: str | None) -> None:
    if problem:
        raise ApiError(422, "validation_error", problem)


def not_found(kind: str) -> ApiError:
    return ApiError(404, f"{kind}_not_found", f"No {kind} with that id.")


@router.get("/catalog", response_model=Catalog)
def get_catalog(db: Repo):
    return {
        "stages": db.list_stages(),
        "tiers": db.list_items("tiers"),
        "upgrades": db.list_items("upgrades"),
    }


# --- Stages: 1-5 are fixed, so no POST or DELETE.


@router.get("/stages", response_model=list[Stage])
def list_stages(db: Repo):
    return db.list_stages()


@router.get("/stages/{number}", response_model=Stage)
def get_stage(number: int, db: Repo):
    row = db.get_stage(number) if is_stage_number(number) else None
    if row is None:
        raise ApiError(404, "stage_not_found", "No stage with that number.")
    return row


@router.put("/stages/{number}", response_model=Stage, dependencies=Admin)
def put_stage(number: int, body: StageIn, db: Repo):
    if not is_stage_number(number):
        raise ApiError(404, "stage_not_found", "No stage with that number.")
    data = body.model_dump()
    check(stage_problem(number, data))
    if not db.update_stage(number, data):
        raise ApiError(404, "stage_not_found", "No stage with that number.")
    return {"number": number, **data}


# --- Tiers and upgrades: the same CRUD, so one function builds both routers.


def crud_routes(table: str, kind: str, model, model_in, problem) -> None:
    @router.get(f"/{table}", response_model=list[model])
    def list_all(db: Repo):
        return db.list_items(table)

    @router.get(f"/{table}/{{item_id}}", response_model=model)
    def get_one(item_id: str, db: Repo):
        row = db.get_item(table, item_id) if is_valid_id(item_id) else None
        if row is None:
            raise not_found(kind)
        return row

    @router.post(f"/{table}", response_model=model, status_code=201, dependencies=Admin)
    def create(body: model, db: Repo):
        data = body.model_dump()
        if not is_valid_id(data["id"]):
            check("id must match ^[a-z0-9-]{2,40}$.")
        check(problem(data))
        if not db.create_item(table, data):
            raise ApiError(409, f"{kind}_exists", f"A {kind} with id {data['id']} already exists.")
        return data

    @router.put(f"/{table}/{{item_id}}", response_model=model, dependencies=Admin)
    def update(item_id: str, body: model_in, db: Repo):
        # The id first, so an unknown id is always 404 whatever the body says.
        if not is_valid_id(item_id) or db.get_item(table, item_id) is None:
            raise not_found(kind)
        data = {**body.model_dump(), "id": item_id}
        check(problem(data))
        if not db.update_item(table, item_id, data):
            raise not_found(kind)  # deleted in between
        return data

    @router.delete(f"/{table}/{{item_id}}", status_code=204, dependencies=Admin)
    def delete(item_id: str, db: Repo):
        if not is_valid_id(item_id) or not db.delete_item(table, item_id):
            raise not_found(kind)
        return Response(status_code=204)


crud_routes("tiers", "tier", Tier, TierIn, tier_problem)
crud_routes("upgrades", "upgrade", Upgrade, UpgradeIn, upgrade_problem)
