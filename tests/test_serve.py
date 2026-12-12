from fastapi.testclient import TestClient


def test_production_server_falls_back_only_for_web_routes(tmp_path, monkeypatch):
    from serve import app, assets

    (tmp_path / "index.html").write_text("<main>SPA shell</main>", encoding="utf-8")
    (tmp_path / "mark.svg").write_text("<svg/>", encoding="utf-8")
    static = next(route.app for route in app.routes if getattr(route, "name", None) == "web")
    monkeypatch.setattr(static, "directory", tmp_path)
    monkeypatch.setattr(static, "all_directories", [tmp_path])
    client = TestClient(app)
    assert client.get("/events/1").text == "<main>SPA shell</main>"
    assert client.get("/mark.svg").text == "<svg/>"
    api = client.get("/api/unknown")
    assert api.status_code == 404 and api.json() == {"detail": "Not Found"}
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").json()["paths"]
    assert assets.name == "dist"
