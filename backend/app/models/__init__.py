"""Modelos (tabelas) do banco, espelhando database/001_schema.sql.

Importar daqui garante que todas as tabelas estão registradas em Base.metadata.
"""

from app.models.base import Base
from app.models.catalogo import AutoCategoria, AutoCategoriaAprovador, AutoCategoriaCatalogo, Catalogo, FrasePronta
from app.models.chamados import (
    Anexo,
    Aprovacao,
    Chamado,
    ChamadoLog,
    ChamadoSequencia,
    Comentario,
    ComentarioMencao,
    Interacao,
)
from app.models.classificacao import (
    Canal,
    Categoria,
    Causa,
    FormaAtendimento,
    MatrizPrioridade,
    Prioridade,
    Sla,
    Status,
    SubCategoria,
    Tipo,
    TipoOcorrencia,
)
from app.models.enums import DecisaoAprovacao, Nivel, Perfil, SituacaoStatus
from app.models.estrutura import Grupo, GrupoOperador, Terceiro, Unidade, Usuario

__all__ = [
    "Anexo", "Aprovacao", "AutoCategoria", "AutoCategoriaAprovador", "AutoCategoriaCatalogo", "Base",
    "Canal", "Catalogo", "Categoria", "Causa", "Chamado", "ChamadoLog", "ChamadoSequencia", "Comentario",
    "ComentarioMencao", "DecisaoAprovacao", "FormaAtendimento", "FrasePronta", "Grupo", "GrupoOperador",
    "Interacao", "MatrizPrioridade", "Nivel", "Perfil", "Prioridade", "SituacaoStatus", "Sla", "Status",
    "SubCategoria", "Terceiro", "Tipo", "TipoOcorrencia", "Unidade", "Usuario",
]
