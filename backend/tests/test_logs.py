import logging

from app.logs import configurar_logging


def test_resposta_traz_id_e_o_log_usa_o_mesmo_id(client, caplog):
    with caplog.at_level(logging.INFO, logger="shoulderdesk.requisicao"):
        r = client.get("/health?token=segredo", headers={"X-Request-ID": "abc-12345678"})
    assert r.headers["X-Request-ID"] == "abc-12345678"
    linha = next(x for x in caplog.records if x.name == "shoulderdesk.requisicao")
    assert "GET /health -> 200" in linha.getMessage()
    assert "segredo" not in caplog.text  # query string fora do log


def test_gera_id_quando_ausente_ou_invalido(client):
    a = client.get("/health").headers["X-Request-ID"]
    b = client.get("/health", headers={"X-Request-ID": "x\ninjetado"}).headers["X-Request-ID"]
    assert len(a) == 16 and len(b) == 16 and a != b


def test_arquivo_de_log_rotativo_com_id(tmp_path, monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("LOG_DIR", str(tmp_path))
    get_settings.cache_clear()
    raiz = logging.getLogger("shoulderdesk")
    antes = list(raiz.handlers)
    for h in antes:
        raiz.removeHandler(h)
    try:
        configurar_logging("teste")
        configurar_logging("teste")  # idempotente
        assert len([h for h in raiz.handlers if getattr(h, "_shoulderdesk", False)]) == 2
        from app.logs import id_requisicao
        token = id_requisicao.set("req-99999999")
        logging.getLogger("shoulderdesk.x").warning("olá")
        id_requisicao.reset(token)
        for h in raiz.handlers:
            h.flush()
        assert "[req-99999999]" in (tmp_path / "teste.log").read_text(encoding="utf-8")
    finally:
        for h in list(raiz.handlers):
            raiz.removeHandler(h)
            h.close()
        for h in antes:
            raiz.addHandler(h)
        get_settings.cache_clear()
