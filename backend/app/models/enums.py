import enum


class Perfil(enum.StrEnum):
    SOLICITANTE = "S"
    OPERADOR = "O"
    ADMINISTRADOR = "A"


class SituacaoStatus(enum.StrEnum):
    """O que o status faz com o chamado e o SLA."""

    ABERTO = "A"  # SLA correndo
    PAUSADO = "P"  # aguardando algo externo, SLA parado
    FINALIZADO = "F"
    CANCELADO = "C"


class Nivel(enum.IntEnum):
    """Escala de Impacto e Urgência."""

    BAIXA = 1
    MEDIA = 2
    ALTA = 3


class DecisaoAprovacao(enum.StrEnum):
    APROVADO = "A"
    REPROVADO = "R"


class TipoCampo(enum.StrEnum):
    """Tipo de um campo extra do formulário de abertura."""

    TEXTO = "T"
    NUMERO = "N"
    DATA = "D"
    LISTA = "L"  # escolha entre as opções (uma, ou várias se "multipla")
