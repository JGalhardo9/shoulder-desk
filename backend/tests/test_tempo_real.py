"""Avisos em tempo real: quem recebe o quê quando algo é gravado."""

import asyncio
import json

from tests.test_api_notificacoes import LOJA, OPERADOR, abrir_em_sistemas, interagir

from app.tempo_real import central

ANDAMENTO = 2


def _eventos(conexao):
    itens = []
    while not conexao.fila.empty():
        itens.append(json.loads(conexao.fila.get_nowait().removeprefix("data: ")))
    return itens


def test_quem_recebe_cada_aviso(client):
    async def cenario():
        operador = central.conectar(2, operador=True)
        loja = central.conectar(3, operador=False)
        outra_loja = central.conectar(99, operador=False)
        try:
            c = await asyncio.to_thread(abrir_em_sistemas, client)
            await asyncio.sleep(0.05)
            assert {"tipo": "chamado", "id": c["id"]} in _eventos(operador)
            assert {"tipo": "chamado", "id": c["id"]} in _eventos(loja)  # o próprio chamado
            assert _eventos(outra_loja) == []  # chamado de outra pessoa: não fica sabendo

            await asyncio.to_thread(interagir, client, c["id"], OPERADOR,
                                    texto="Vou olhar", publico=True, status_id=ANDAMENTO)
            await asyncio.sleep(0.05)
            recebidos = _eventos(loja)
            assert {"tipo": "chamado", "id": c["id"]} in recebidos
            assert {"tipo": "notificacao"} in recebidos  # resposta ao solicitante: sino
            assert _eventos(outra_loja) == []
        finally:
            for x in (operador, loja, outra_loja):
                central.desconectar(x)

    asyncio.run(cenario())


def test_sem_ninguem_conectado_nada_quebra(client):
    c = abrir_em_sistemas(client)
    interagir(client, c["id"], LOJA, texto="oi", publico=True)
