import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app import seed
from app.db import criar_engine, get_db
from app.main import app
from app.models import Base


@pytest.fixture
def engine():
    """SQLite em memória, novo a cada teste."""
    e = criar_engine("sqlite://")
    Base.metadata.create_all(e)
    yield e
    e.dispose()


@pytest.fixture
def db(engine):
    with Session(engine) as sessao:
        yield sessao


@pytest.fixture
def client(engine):
    """Cliente HTTP da API usando um banco em memória já com a carga inicial."""
    fabrica = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with fabrica() as s:
        seed.carregar(s)

    def _get_db():
        with fabrica() as s:
            yield s

    app.dependency_overrides[get_db] = _get_db
    yield TestClient(app)  # sem "with": não roda a inicialização que usa o arquivo local
    app.dependency_overrides.clear()
