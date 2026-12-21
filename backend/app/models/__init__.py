"""Modelos (tabelas) do banco, espelhando database/001_schema.sql.

Importar daqui garante que todas as tabelas estão registradas em Base.metadata.
"""

from app.models.auditoria import AuditoriaLog
from app.models.base import Base
from app.models.catalogo import (
    AutoCategoria,
    AutoCategoriaAprovador,
    AutoCategoriaCampoExtra,
    AutoCategoriaCatalogo,
    CampoExtra,
    Catalogo,
    FrasePronta,
)
from app.models.chamados import (
    Anexo,
    Aprovacao,
    Chamado,
    ChamadoCampoExtra,
    ChamadoLog,
    ChamadoSequencia,
    ChamadoTag,
    Comentario,
    ComentarioMencao,
    Interacao,
    Notificacao,
    SugestaoIa,
    Tag,
    VisaoSalva,
    TarefaAgendada,
    TarefaAplicada,
)
from app.models.classificacao import (
    Canal,
    Categoria,
    Causa,
    Expediente,
    Feriado,
    FormaAtendimento,
    MatrizPrioridade,
    Prioridade,
    Sla,
    Status,
    SubCategoria,
    Tipo,
    TipoOcorrencia,
)
from app.models.enums import DecisaoAprovacao, Nivel, Perfil, SituacaoStatus, TipoCampo
from app.models.estrutura import (
    ApiToken,
    Grupo,
    GrupoOperador,
    Setor,
    Terceiro,
    Unidade,
    Usuario,
    Webhook,
    WebhookEntrega,
)

__all__ = [
    "Anexo", "ApiToken", "Aprovacao", "AuditoriaLog", "AutoCategoria", "AutoCategoriaAprovador", "AutoCategoriaCampoExtra", "AutoCategoriaCatalogo",
    "Base", "CampoExtra", "ChamadoCampoExtra", "TipoCampo",
    "Canal", "Catalogo", "Categoria", "Causa", "Chamado", "ChamadoLog", "ChamadoSequencia", "Comentario",
    "ComentarioMencao", "DecisaoAprovacao", "Expediente", "Feriado", "FormaAtendimento", "FrasePronta", "Grupo", "GrupoOperador", "Setor",
    "Interacao", "MatrizPrioridade", "Notificacao", "Nivel", "Perfil", "Prioridade", "SituacaoStatus", "Sla", "Status",
    "SubCategoria", "Tag", "ChamadoTag", "TarefaAgendada", "TarefaAplicada", "Terceiro", "Tipo", "TipoOcorrencia", "Unidade", "Usuario", "VisaoSalva", "Webhook", "WebhookEntrega",
]
