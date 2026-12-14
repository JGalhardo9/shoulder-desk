/* =====================================================================
   ShoulderDesk - 002: carga inicial
   Valores levantados no Desk Manager em 14/12/2026 (ver MAPEAMENTO_DESK.md).
   Idempotente: só insere o que ainda não existe.
   ===================================================================== */
USE ShoulderDesk;
GO
SET NOCOUNT ON;
GO

/* ---------- Status ---------- */
INSERT desk.Status (Nome, Situacao, Inicial, FrasePadrao, Ordem)
SELECT v.Nome, v.Situacao, v.Inicial, v.Frase, v.Ordem
FROM (VALUES
    (N'Aguardando Atendimento', 'A', 1, NULL,                               1),
    (N'Andamento',              'A', 0, N'Chamado em Andamento',            2),
    (N'Pendente',               'A', 0, N'Chamado Pendente',                3),
    (N'Transferência',          'A', 0, NULL,                               4),
    (N'Agendamento',            'P', 0, NULL,                               5),
    (N'Aguardando Aprovação',   'P', 0, NULL,                               6),
    (N'Aguardando Cliente',     'P', 0, NULL,                               7),
    (N'Aguardando Terceiros',   'P', 0, NULL,                               8),
    (N'Resolvido',              'F', 0, N'Chamado Finalizado com Sucesso',  9),
    (N'Cancelado',              'C', 0, N'Chamado Cancelado',              10)
) v (Nome, Situacao, Inicial, Frase, Ordem)
WHERE NOT EXISTS (SELECT 1 FROM desk.Status s WHERE s.Nome = v.Nome);
GO

/* ---------- Prioridade e matriz Impacto x Urgência (padrão ITIL) ---------- */
INSERT desk.Prioridade (Id, Nome, Cor)
SELECT v.Id, v.Nome, v.Cor
FROM (VALUES
    (1, N'Crítica',   '#D32F2F'),
    (2, N'Alta',      '#F57C00'),
    (3, N'Média',     '#FBC02D'),
    (4, N'Baixa',     '#1976D2'),
    (5, N'Planejada', '#757575')
) v (Id, Nome, Cor)
WHERE NOT EXISTS (SELECT 1 FROM desk.Prioridade p WHERE p.Id = v.Id);
GO

-- Impacto/Urgência: 1 = Baixa, 2 = Média, 3 = Alta
INSERT desk.MatrizPrioridade (Impacto, Urgencia, PrioridadeId)
SELECT v.Impacto, v.Urgencia, v.PrioridadeId
FROM (VALUES
    (3, 3, 1),
    (3, 2, 2), (2, 3, 2),
    (3, 1, 3), (2, 2, 3), (1, 3, 3),
    (2, 1, 4), (1, 2, 4),
    (1, 1, 5)
) v (Impacto, Urgencia, PrioridadeId)
WHERE NOT EXISTS (SELECT 1 FROM desk.MatrizPrioridade m WHERE m.Impacto = v.Impacto AND m.Urgencia = v.Urgencia);
GO

/* ---------- Canais ("Solicitações" no Desk) ---------- */
INSERT desk.Canal (Nome)
SELECT v.Nome FROM (VALUES
    (N'Portal do Solicitante'), (N'Email'), (N'WhatsApp'), (N'Telefone'), (N'Internamente')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Canal c WHERE c.Nome = v.Nome);
GO

/* ---------- Tipos de ocorrência ---------- */
INSERT desk.TipoOcorrencia (Nome)
SELECT v.Nome FROM (VALUES
    (N'Requisição de Serviço'), (N'Requisição de Acesso'), (N'Incidente'),
    (N'Problema'), (N'Tarefa'), (N'Informação')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.TipoOcorrencia t WHERE t.Nome = v.Nome);
GO

/* ---------- Causas ---------- */
INSERT desk.Causa (Nome)
SELECT v.Nome FROM (VALUES
    (N'Melhoria'), (N'Sem ação do TI'), (N'Esclarecimento de Dúvidas'),
    (N'Falha Sistêmica'), (N'Falha Operacional')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Causa c WHERE c.Nome = v.Nome);
GO

/* ---------- Categorias ---------- */
INSERT desk.Categoria (Nome)
SELECT v.Nome FROM (VALUES
    (N'Backlog'), (N'ChatBot'), (N'DÚVIDAS'), (N'INTEGRAÇÕES'),
    (N'RH - Comissões'), (N'RH - Folha de Pagamento'), (N'RH - Saúde e Segurança'),
    (N'TI - PAROU DE FUNCIONAR'), (N'TI - PRECISO ALGO NOVO')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Categoria c WHERE c.Nome = v.Nome);
GO

/* ---------- Sub-categorias ----------
   ATENÇÃO: lista PARCIAL (12 das que apareceram no levantamento).
   Completar com a exportação do Desk na parte 9. */
INSERT desk.SubCategoria (CategoriaId, Nome)
SELECT c.Id, v.Sub
FROM (VALUES
    (N'Backlog', N'Zendesk'),
    (N'ChatBot', N'Desligamento dúvidas'),
    (N'ChatBot', N'Dúvidas'),
    (N'ChatBot', N'RH - Desligamento'),
    (N'ChatBot', N'RH - Desligamento dúvidas'),
    (N'ChatBot', N'RH - Desligamento homologação'),
    (N'ChatBot', N'RH - Outras Dúvidas'),
    (N'DÚVIDAS', N'AÇÕES MKT VENDAS'),
    (N'DÚVIDAS', N'B2C'),
    (N'DÚVIDAS', N'BI'),
    (N'DÚVIDAS', N'BPM'),
    (N'DÚVIDAS', N'COMPUTADOR E PERIFÉRICOS')
) v (Cat, Sub)
JOIN desk.Categoria c ON c.Nome = v.Cat
WHERE NOT EXISTS (SELECT 1 FROM desk.SubCategoria s WHERE s.CategoriaId = c.Id AND s.Nome = v.Sub);
GO

/* ---------- Tipos ----------
   ATENÇÃO: lista PARCIAL (12 das que apareceram). Completar na parte 9. */
INSERT desk.Tipo (Nome)
SELECT v.Nome FROM (VALUES
    (N'NOVA VERSÃO TESTES'), (N'PERDA DE ACESSO'), (N'INFORMAÇÃO NÃO PROCEDE'),
    (N'ALTERAÇÃO'), (N'MELHORIAS'), (N'CAIXAS ON-LINE'), (N'NEGÓCIOS'),
    (N'REMOÇÃO DE ATIVOS'), (N'GMAIL'), (N'WAKE'), (N'WORKVIVO'), (N'ACADEMIA SHOULDER')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Tipo t WHERE t.Nome = v.Nome);
GO

/* ---------- Grupos de atendimento (os que apareceram no levantamento) ---------- */
INSERT desk.Grupo (Nome)
SELECT v.Nome FROM (VALUES
    (N'Sistemas'), (N'Negócios'), (N'Redes Lojas'), (N'Engenharia de Dados')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Grupo g WHERE g.Nome = v.Nome);
GO

/* ---------- Catálogos de serviço ---------- */
INSERT desk.Catalogo (Nome)
SELECT v.Nome FROM (VALUES (N'Lojas'), (N'Sistemas')) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Catalogo c WHERE c.Nome = v.Nome);
GO

/* Não carregados aqui (dados não levantados ainda):
   - FormaAtendimento  -> a tela do Desk não carregou no levantamento
   - Sla               -> configuração de SLA fica na administração (parte 10)
   - AutoCategoria, FrasePronta -> importar da exportação do Desk (parte 9)
   - Unidade, Usuario  -> sincronizar do cadastro de lojas / Google Workspace (parte 11) */

PRINT 'Carga inicial concluída.';
GO
