import json

from fastapi.testclient import TestClient

from app.main import create_app


def make_client(db_ok: bool) -> TestClient:
    app = create_app(run_migrations_on_startup=False, db_ping=lambda: db_ok)

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret detail")

    return TestClient(app, raise_server_exceptions=False)


def test_health_ok():
    res = make_client(True).get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "db": "ok"}


def test_health_503_when_db_down():
    res = make_client(False).get("/health")
    assert res.status_code == 503
    assert res.json() == {"status": "degraded", "db": "unavailable"}


def test_unknown_route_uses_error_shape():
    res = make_client(True).get("/nope")
    assert res.status_code == 404
    assert res.json()["error"] == "not_found"


def test_unhandled_error_hides_details():
    res = make_client(True).get("/boom")
    assert res.status_code == 500
    assert res.json() == {"error": "internal", "message": "Something broke on our side."}


def test_one_json_log_line_per_request(capsys):
    make_client(True).get("/health")
    lines = [line for line in capsys.readouterr().out.splitlines() if line.startswith("{")]
    assert len(lines) == 1
    entry = json.loads(lines[0])
    assert entry["method"] == "GET"
    assert entry["route"] == "/health"
    assert entry["status"] == 200
    assert set(entry) == {"svc", "method", "path", "route", "status", "duration_ms"}
