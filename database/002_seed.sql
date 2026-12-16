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
    (N'TI - PAROU DE FUNCIONAR'), (N'TI - PRECISO ALGO NOVO'), (N'CABINE FISCAL')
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
    (N'Sistemas'), (N'Negócios'), (N'Redes Lojas'), (N'Engenharia de Dados'),
    (N'Redes e Serviços'), (N'Cabine Fiscal')
) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Grupo g WHERE g.Nome = v.Nome);
GO

/* ---------- Setores (TI, Fiscal, RH) e o que cada área resolve ---------- */
INSERT desk.Setor (Nome, Descricao, Icone, Ordem)
SELECT v.Nome, v.Descricao, v.Icone, v.Ordem FROM (VALUES
    (N'TI', N'Computadores, sistemas, redes, acessos e dados.', 'computador', 1),
    (N'Fiscal', N'Notas fiscais, documentos e faturamento.', 'recibo', 2),
    (N'Gente e Gestão', N'Folha de pagamento, benefícios, admissão e desligamento.', 'pessoas', 3)
) v (Nome, Descricao, Icone, Ordem)
WHERE NOT EXISTS (SELECT 1 FROM desk.Setor s WHERE s.Nome = v.Nome);
GO

UPDATE g SET SetorId = s.Id, Descricao = COALESCE(g.Descricao, v.Descricao)
FROM desk.Grupo g
JOIN (VALUES
    (N'Sistemas', N'TI', N'Linx Retaguarda, RM/TOTVS, PLM, WMS e franquias.'),
    (N'Engenharia de Dados', N'TI', N'BI, BPM, relatórios e integração de dados.'),
    (N'Redes e Serviços', N'TI', N'Computador, impressora, e-mail, internet, celular e acessos do escritório.'),
    (N'Redes Lojas', N'TI', N'Rede, equipamentos, celular e telefone das lojas.'),
    (N'Suporte Lojas', N'TI', N'Linx Lojas, NFC-e e ações de vendas no dia a dia da loja.'),
    (N'Digital', N'TI', N'B2B, B2C, VTEX e sellers.'),
    (N'Negócios', N'TI', N'Caixas on-line.'),
    (N'Cabine Fiscal', N'Fiscal', N'Entrega de documentos, faturamento e notas.'),
    (N'Gente e Gestão', N'Gente e Gestão', NULL)
) v (Grupo, Setor, Descricao) ON v.Grupo = g.Nome
JOIN desk.Setor s ON s.Nome = v.Setor
WHERE g.SetorId IS NULL;
GO

/* Imagem (ícone) de cada equipe */
UPDATE g SET Icone = v.Icone
FROM desk.Grupo g
JOIN (VALUES
    (N'Sistemas', 'codigo'), (N'Engenharia de Dados', 'dados'), (N'Redes e Serviços', 'rede'),
    (N'Redes Lojas', 'wifi'), (N'Suporte Lojas', 'atendimento'), (N'Digital', 'digital'),
    (N'Negócios', 'grafico'), (N'Cabine Fiscal', 'recibo'), (N'Gente e Gestão', 'pessoas')
) v (Grupo, Icone) ON v.Grupo = g.Nome
WHERE g.Icone IS NULL;
GO

/* ---------- Catálogos de serviço ---------- */
INSERT desk.Catalogo (Nome)
SELECT v.Nome FROM (VALUES (N'Lojas'), (N'Sistemas')) v (Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Catalogo c WHERE c.Nome = v.Nome);
GO

/* ---------- SLA (minutos úteis), expediente e feriados nacionais ---------- */
INSERT desk.Sla (PrioridadeId, Nome, Minutos)
SELECT v.PrioridadeId, v.Nome, v.Minutos FROM (VALUES
    (1, N'SLA Crítica',    240),
    (2, N'SLA Alta',       480),
    (3, N'SLA Média',      600),
    (4, N'SLA Baixa',     1200),
    (5, N'SLA Planejada', 3000)
) v (PrioridadeId, Nome, Minutos)
WHERE NOT EXISTS (SELECT 1 FROM desk.Sla s WHERE s.PrioridadeId = v.PrioridadeId);
GO

-- segunda (0) a sexta (4), 08:00 às 18:00 (horário de Brasília)
INSERT desk.Expediente (DiaSemana, Inicio, Fim)
SELECT v.DiaSemana, 480, 1080 FROM (VALUES (0), (1), (2), (3), (4)) v (DiaSemana)
WHERE NOT EXISTS (SELECT 1 FROM desk.Expediente e WHERE e.DiaSemana = v.DiaSemana);
GO

INSERT desk.Feriado (Data, Nome)
SELECT v.Data, v.Nome FROM (VALUES
    ('2026-01-01', N'Confraternização Universal'), ('2026-04-03', N'Sexta-feira Santa'),
    ('2026-04-21', N'Tiradentes'), ('2026-05-01', N'Dia do Trabalho'), ('2026-09-07', N'Independência'),
    ('2026-10-12', N'Nossa Senhora Aparecida'), ('2026-11-02', N'Finados'),
    ('2026-11-15', N'Proclamação da República'), ('2026-11-20', N'Consciência Negra'), ('2026-12-25', N'Natal'),
    ('2027-01-01', N'Confraternização Universal'), ('2027-03-26', N'Sexta-feira Santa'),
    ('2027-04-21', N'Tiradentes'), ('2027-05-01', N'Dia do Trabalho'), ('2027-09-07', N'Independência'),
    ('2027-10-12', N'Nossa Senhora Aparecida'), ('2027-11-02', N'Finados'),
    ('2027-11-15', N'Proclamação da República'), ('2027-11-20', N'Consciência Negra'), ('2027-12-25', N'Natal')
) v (Data, Nome)
WHERE NOT EXISTS (SELECT 1 FROM desk.Feriado f WHERE f.Data = v.Data);
GO

/* Não carregados aqui (dados não levantados ainda):
   - FormaAtendimento  -> a tela do Desk não carregou no levantamento
   - AutoCategoria, CampoExtra, FrasePronta -> importar da exportação do Desk (parte 9)
   - Unidade, Usuario  -> sincronizar do cadastro de lojas / Google Workspace (parte 11) */

PRINT 'Carga inicial concluída.';
GO
