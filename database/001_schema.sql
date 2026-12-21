/* =====================================================================
   ShoulderDesk - 001: schema e tabelas
   Idempotente: pode ser executado mais de uma vez.
   Convenções:
     - schema "desk"
     - datas em UTC (datetime2(0), SYSUTCDATETIME()); a tela converte p/ horário local
     - Impacto / Urgência: 1 = Baixa, 2 = Média, 3 = Alta
     - Ativo = 0 desativa o cadastro sem apagar o histórico
   ===================================================================== */
USE ShoulderDesk;
GO

IF SCHEMA_ID(N'desk') IS NULL EXEC(N'CREATE SCHEMA desk');
GO

/* ---------------------------------------------------------------------
   PESSOAS E ESTRUTURA
   --------------------------------------------------------------------- */

-- Lojas / escritórios (ex.: "072" - "Shoulder Leblon")
IF OBJECT_ID(N'desk.Unidade') IS NULL
CREATE TABLE desk.Unidade (
    Id          int IDENTITY        CONSTRAINT PK_Unidade PRIMARY KEY,
    Codigo      varchar(20)         NOT NULL CONSTRAINT UQ_Unidade_Codigo UNIQUE,
    Nome        nvarchar(150)       NOT NULL,
    Marca       nvarchar(50)        NULL,       -- Shoulder, Oriba, Haight...
    Email       varchar(200)        NULL,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Unidade_Ativo DEFAULT 1
);
GO

-- Perfil: S = Solicitante, O = Operador, A = Administrador
IF OBJECT_ID(N'desk.Usuario') IS NULL
CREATE TABLE desk.Usuario (
    Id          int IDENTITY        CONSTRAINT PK_Usuario PRIMARY KEY,
    Nome        nvarchar(150)       NOT NULL,
    Email       varchar(200)        NOT NULL CONSTRAINT UQ_Usuario_Email UNIQUE,
    Perfil      char(1)             NOT NULL CONSTRAINT DF_Usuario_Perfil DEFAULT 'S'
                                    CONSTRAINT CK_Usuario_Perfil CHECK (Perfil IN ('S','O','A')),
    UnidadeId   int                 NULL CONSTRAINT FK_Usuario_Unidade REFERENCES desk.Unidade(Id),
    Ativo       bit                 NOT NULL CONSTRAINT DF_Usuario_Ativo DEFAULT 1,
    CriadoEm    datetime2(0)        NOT NULL CONSTRAINT DF_Usuario_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO

-- Setores que atendem (TI, Fiscal, RH...): agrupam as áreas no Criar Chamado
IF OBJECT_ID(N'desk.Setor') IS NULL
CREATE TABLE desk.Setor (
    Id          int IDENTITY        CONSTRAINT PK_Setor PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Setor_Nome UNIQUE,
    Descricao   nvarchar(300)       NULL,
    Icone       varchar(30)         NULL,
    Ordem       smallint            NOT NULL CONSTRAINT DF_Setor_Ordem DEFAULT 0,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Setor_Ativo DEFAULT 1
);
GO

-- Grupos de atendimento = áreas (Sistemas, Redes Lojas, Engenharia de Dados...)
IF OBJECT_ID(N'desk.Grupo') IS NULL
CREATE TABLE desk.Grupo (
    Id          int IDENTITY        CONSTRAINT PK_Grupo PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Grupo_Nome UNIQUE,
    SetorId     int                 NULL CONSTRAINT FK_Grupo_Setor REFERENCES desk.Setor(Id),
    Descricao   nvarchar(300)       NULL,   -- o que a área resolve (aparece no Criar Chamado)
    Icone       varchar(30)         NULL,   -- imagem da equipe (nome de um ícone da tela)
    Ativo       bit                 NOT NULL CONSTRAINT DF_Grupo_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.GrupoOperador') IS NULL
CREATE TABLE desk.GrupoOperador (
    GrupoId     int NOT NULL CONSTRAINT FK_GrupoOperador_Grupo   REFERENCES desk.Grupo(Id),
    UsuarioId   int NOT NULL CONSTRAINT FK_GrupoOperador_Usuario REFERENCES desk.Usuario(Id),
    CONSTRAINT PK_GrupoOperador PRIMARY KEY (GrupoId, UsuarioId)
);
GO

-- Fornecedores / terceiros (para status "Aguardando Terceiros")
IF OBJECT_ID(N'desk.Terceiro') IS NULL
CREATE TABLE desk.Terceiro (
    Id          int IDENTITY        CONSTRAINT PK_Terceiro PRIMARY KEY,
    Nome        nvarchar(150)       NOT NULL CONSTRAINT UQ_Terceiro_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Terceiro_Ativo DEFAULT 1
);
GO

/* ---------------------------------------------------------------------
   CADASTROS DE CLASSIFICAÇÃO
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'desk.Categoria') IS NULL
CREATE TABLE desk.Categoria (
    Id          int IDENTITY        CONSTRAINT PK_Categoria PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Categoria_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Categoria_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.SubCategoria') IS NULL
CREATE TABLE desk.SubCategoria (
    Id          int IDENTITY        CONSTRAINT PK_SubCategoria PRIMARY KEY,
    CategoriaId int                 NOT NULL CONSTRAINT FK_SubCategoria_Categoria REFERENCES desk.Categoria(Id),
    Nome        nvarchar(100)       NOT NULL,
    Ativo       bit                 NOT NULL CONSTRAINT DF_SubCategoria_Ativo DEFAULT 1,
    CONSTRAINT UQ_SubCategoria UNIQUE (CategoriaId, Nome)
);
GO

IF OBJECT_ID(N'desk.Tipo') IS NULL
CREATE TABLE desk.Tipo (
    Id          int IDENTITY        CONSTRAINT PK_Tipo PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Tipo_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Tipo_Ativo DEFAULT 1
);
GO

-- "Solicitações" no Desk: canal de entrada (WhatsApp, Email, Portal...)
IF OBJECT_ID(N'desk.Canal') IS NULL
CREATE TABLE desk.Canal (
    Id          int IDENTITY        CONSTRAINT PK_Canal PRIMARY KEY,
    Nome        nvarchar(50)        NOT NULL CONSTRAINT UQ_Canal_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Canal_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.TipoOcorrencia') IS NULL
CREATE TABLE desk.TipoOcorrencia (
    Id          int IDENTITY        CONSTRAINT PK_TipoOcorrencia PRIMARY KEY,
    Nome        nvarchar(50)        NOT NULL CONSTRAINT UQ_TipoOcorrencia_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_TipoOcorrencia_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.FormaAtendimento') IS NULL
CREATE TABLE desk.FormaAtendimento (
    Id          int IDENTITY        CONSTRAINT PK_FormaAtendimento PRIMARY KEY,
    Nome        nvarchar(50)        NOT NULL CONSTRAINT UQ_FormaAtendimento_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_FormaAtendimento_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.Causa') IS NULL
CREATE TABLE desk.Causa (
    Id          int IDENTITY        CONSTRAINT PK_Causa PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Causa_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Causa_Ativo DEFAULT 1
);
GO

/* Status
   Situacao: A = aberto (SLA corre), P = pausado (SLA parado),
             F = finalizado, C = cancelado
   Inicial = 1 no status em que o chamado nasce (só um). */
IF OBJECT_ID(N'desk.Status') IS NULL
CREATE TABLE desk.Status (
    Id          int IDENTITY        CONSTRAINT PK_Status PRIMARY KEY,
    Nome        nvarchar(50)        NOT NULL CONSTRAINT UQ_Status_Nome UNIQUE,
    Situacao    char(1)             NOT NULL CONSTRAINT CK_Status_Situacao CHECK (Situacao IN ('A','P','F','C')),
    Inicial     bit                 NOT NULL CONSTRAINT DF_Status_Inicial DEFAULT 0,
    FrasePadrao nvarchar(500)       NULL,
    Icone       varchar(50)         NULL,
    Cor         varchar(7)          NULL,       -- #RRGGBB
    Ordem       int                 NOT NULL CONSTRAINT DF_Status_Ordem DEFAULT 0,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Status_Ativo DEFAULT 1
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_Status_Inicial')
    CREATE UNIQUE INDEX UX_Status_Inicial ON desk.Status(Inicial) WHERE Inicial = 1;
GO

/* Prioridade: 1 = Crítica ... 5 = Planejada */
IF OBJECT_ID(N'desk.Prioridade') IS NULL
CREATE TABLE desk.Prioridade (
    Id          tinyint             CONSTRAINT PK_Prioridade PRIMARY KEY,
    Nome        nvarchar(30)        NOT NULL,
    Cor         varchar(7)          NULL
);
GO

/* Matriz ITIL: Impacto x Urgência -> Prioridade */
IF OBJECT_ID(N'desk.MatrizPrioridade') IS NULL
CREATE TABLE desk.MatrizPrioridade (
    Impacto     tinyint NOT NULL CONSTRAINT CK_MatrizPrioridade_Impacto  CHECK (Impacto  BETWEEN 1 AND 3),
    Urgencia    tinyint NOT NULL CONSTRAINT CK_MatrizPrioridade_Urgencia CHECK (Urgencia BETWEEN 1 AND 3),
    PrioridadeId tinyint NOT NULL CONSTRAINT FK_MatrizPrioridade_Prioridade REFERENCES desk.Prioridade(Id),
    CONSTRAINT PK_MatrizPrioridade PRIMARY KEY (Impacto, Urgencia)
);
GO

/* SLA por prioridade (tempos em minutos úteis: só contam dentro do expediente). */
IF OBJECT_ID(N'desk.Sla') IS NULL
CREATE TABLE desk.Sla (
    Id                          int IDENTITY    CONSTRAINT PK_Sla PRIMARY KEY,
    Nome                        nvarchar(100)   NOT NULL,
    PrioridadeId                tinyint         NOT NULL CONSTRAINT FK_Sla_Prioridade REFERENCES desk.Prioridade(Id),
    Minutos                     int             NOT NULL,   -- prazo do chamado inteiro (abertura até a solução)
    Ativo                       bit             NOT NULL CONSTRAINT DF_Sla_Ativo DEFAULT 1
);
GO

/* Calendário útil do SLA (horário de Brasília) */
IF OBJECT_ID(N'desk.Expediente') IS NULL
CREATE TABLE desk.Expediente (
    DiaSemana   tinyint     NOT NULL CONSTRAINT PK_Expediente PRIMARY KEY, -- 0 = segunda ... 6 = domingo
    Inicio      smallint    NOT NULL,   -- minutos desde 00:00 (480 = 08:00)
    Fim         smallint    NOT NULL,
    CONSTRAINT CK_Expediente_Horario CHECK (Inicio >= 0 AND Fim <= 1440 AND Fim > Inicio)
);
GO

IF OBJECT_ID(N'desk.Feriado') IS NULL
CREATE TABLE desk.Feriado (
    Id      int IDENTITY    CONSTRAINT PK_Feriado PRIMARY KEY,
    Data    date            NOT NULL CONSTRAINT UQ_Feriado_Data UNIQUE,
    Nome    nvarchar(100)   NOT NULL
);
GO

/* ---------------------------------------------------------------------
   CATÁLOGO / AUTO-CATEGORIAS
   O solicitante escolhe o "Assunto" (auto-categoria) e o chamado já nasce
   classificado, priorizado e roteado ao grupo.
   --------------------------------------------------------------------- */

IF OBJECT_ID(N'desk.Catalogo') IS NULL
CREATE TABLE desk.Catalogo (
    Id          int IDENTITY        CONSTRAINT PK_Catalogo PRIMARY KEY,
    Nome        nvarchar(100)       NOT NULL CONSTRAINT UQ_Catalogo_Nome UNIQUE,
    Ativo       bit                 NOT NULL CONSTRAINT DF_Catalogo_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.AutoCategoria') IS NULL
CREATE TABLE desk.AutoCategoria (
    Id                  int IDENTITY    CONSTRAINT PK_AutoCategoria PRIMARY KEY,
    Assunto             nvarchar(300)   NOT NULL CONSTRAINT UQ_AutoCategoria_Assunto UNIQUE,
    GrupoId             int             NOT NULL CONSTRAINT FK_AutoCategoria_Grupo          REFERENCES desk.Grupo(Id),
    TipoOcorrenciaId    int             NOT NULL CONSTRAINT FK_AutoCategoria_TipoOcorrencia REFERENCES desk.TipoOcorrencia(Id),
    CategoriaId         int             NOT NULL CONSTRAINT FK_AutoCategoria_Categoria      REFERENCES desk.Categoria(Id),
    SubCategoriaId      int             NULL     CONSTRAINT FK_AutoCategoria_SubCategoria   REFERENCES desk.SubCategoria(Id),
    TipoId              int             NULL     CONSTRAINT FK_AutoCategoria_Tipo           REFERENCES desk.Tipo(Id),
    Impacto             tinyint         NOT NULL CONSTRAINT CK_AutoCategoria_Impacto  CHECK (Impacto  BETWEEN 1 AND 3),
    Urgencia            tinyint         NOT NULL CONSTRAINT CK_AutoCategoria_Urgencia CHECK (Urgencia BETWEEN 1 AND 3),
    ExigeAprovacao      bit             NOT NULL CONSTRAINT DF_AutoCategoria_ExigeAprovacao DEFAULT 0,
    PermiteFcr          bit             NOT NULL CONSTRAINT DF_AutoCategoria_PermiteFcr DEFAULT 1,
    ExigeAnexo          bit             NOT NULL CONSTRAINT DF_AutoCategoria_ExigeAnexo DEFAULT 0,  -- solicitante precisa anexar ao abrir
    ValorPadraoHora     decimal(10,2)   NULL,
    Descricao           nvarchar(max)   NULL,       -- texto de orientação exibido ao solicitante
    Ativo               bit             NOT NULL CONSTRAINT DF_AutoCategoria_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.AutoCategoriaCatalogo') IS NULL
CREATE TABLE desk.AutoCategoriaCatalogo (
    AutoCategoriaId int NOT NULL CONSTRAINT FK_AutoCategoriaCatalogo_AutoCategoria REFERENCES desk.AutoCategoria(Id),
    CatalogoId      int NOT NULL CONSTRAINT FK_AutoCategoriaCatalogo_Catalogo      REFERENCES desk.Catalogo(Id),
    CONSTRAINT PK_AutoCategoriaCatalogo PRIMARY KEY (AutoCategoriaId, CatalogoId)
);
GO

-- Aprovadores padrão de uma auto-categoria (em ordem)
IF OBJECT_ID(N'desk.AutoCategoriaAprovador') IS NULL
CREATE TABLE desk.AutoCategoriaAprovador (
    AutoCategoriaId int     NOT NULL CONSTRAINT FK_AutoCategoriaAprovador_AutoCategoria REFERENCES desk.AutoCategoria(Id),
    UsuarioId       int     NOT NULL CONSTRAINT FK_AutoCategoriaAprovador_Usuario       REFERENCES desk.Usuario(Id),
    Ordem           tinyint NOT NULL CONSTRAINT DF_AutoCategoriaAprovador_Ordem DEFAULT 1,
    CONSTRAINT PK_AutoCategoriaAprovador PRIMARY KEY (AutoCategoriaId, UsuarioId)
);
GO

-- Campos extras: perguntas a mais no formulário de abertura (ex.: "Nº da nota")
IF OBJECT_ID(N'desk.CampoExtra') IS NULL
CREATE TABLE desk.CampoExtra (
    Id          int IDENTITY    CONSTRAINT PK_CampoExtra PRIMARY KEY,
    Nome        nvarchar(150)   NOT NULL,
    Tipo        char(1)         NOT NULL CONSTRAINT DF_CampoExtra_Tipo DEFAULT 'T'
                                CONSTRAINT CK_CampoExtra_Tipo CHECK (Tipo IN ('T','N','D','L')),  -- texto, número, data, lista
    Opcoes      nvarchar(max)   NULL,       -- tipo lista: uma opção por linha
    Multipla    bit             NOT NULL CONSTRAINT DF_CampoExtra_Multipla DEFAULT 0,
    Obrigatorio bit             NOT NULL CONSTRAINT DF_CampoExtra_Obrigatorio DEFAULT 0,
    Ajuda       nvarchar(300)   NULL,       -- dica exibida ao lado do campo
    Mascara     varchar(50)     NULL,       -- ex.: 000.000.000-00
    Ativo       bit             NOT NULL CONSTRAINT DF_CampoExtra_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.AutoCategoriaCampoExtra') IS NULL
CREATE TABLE desk.AutoCategoriaCampoExtra (
    AutoCategoriaId int      NOT NULL CONSTRAINT FK_AutoCategoriaCampoExtra_AutoCategoria REFERENCES desk.AutoCategoria(Id),
    CampoExtraId    int      NOT NULL CONSTRAINT FK_AutoCategoriaCampoExtra_CampoExtra    REFERENCES desk.CampoExtra(Id),
    Ordem           smallint NOT NULL CONSTRAINT DF_AutoCategoriaCampoExtra_Ordem DEFAULT 0,
    CONSTRAINT PK_AutoCategoriaCampoExtra PRIMARY KEY (AutoCategoriaId, CampoExtraId)
);
GO

IF OBJECT_ID(N'desk.FrasePronta') IS NULL
CREATE TABLE desk.FrasePronta (
    Id              int IDENTITY    CONSTRAINT PK_FrasePronta PRIMARY KEY,
    UsuarioId       int             NULL CONSTRAINT FK_FrasePronta_Usuario REFERENCES desk.Usuario(Id), -- dono: frase é individual
    Nome            nvarchar(150)   NOT NULL,
    Texto           nvarchar(max)   NOT NULL,
    AutoCategoriaId int             NULL CONSTRAINT FK_FrasePronta_AutoCategoria REFERENCES desk.AutoCategoria(Id),
    Ativo           bit             NOT NULL CONSTRAINT DF_FrasePronta_Ativo DEFAULT 1
);
GO

/* ---------------------------------------------------------------------
   CHAMADOS
   --------------------------------------------------------------------- */

-- Contador anual para o código "MMAA-NNNNNN" (ex.: 1226-002351)
IF OBJECT_ID(N'desk.ChamadoSequencia') IS NULL
CREATE TABLE desk.ChamadoSequencia (
    Ano     smallint NOT NULL CONSTRAINT PK_ChamadoSequencia PRIMARY KEY,
    Ultimo  int      NOT NULL
);
GO

IF OBJECT_ID(N'desk.Chamado') IS NULL
CREATE TABLE desk.Chamado (
    Id                      int IDENTITY    CONSTRAINT PK_Chamado PRIMARY KEY,
    Codigo                  varchar(15)     NOT NULL CONSTRAINT UQ_Chamado_Codigo UNIQUE,

    -- quem pediu
    SolicitanteId           int             NOT NULL CONSTRAINT FK_Chamado_Solicitante  REFERENCES desk.Usuario(Id),
    UnidadeId               int             NULL     CONSTRAINT FK_Chamado_Unidade      REFERENCES desk.Unidade(Id),
    CanalId                 int             NOT NULL CONSTRAINT FK_Chamado_Canal        REFERENCES desk.Canal(Id),
    AbertoPorId             int             NOT NULL CONSTRAINT FK_Chamado_AbertoPor    REFERENCES desk.Usuario(Id), -- operador pode abrir em nome do solicitante

    -- o quê
    Assunto                 nvarchar(300)   NOT NULL,
    Descricao               nvarchar(max)   NOT NULL,
    AutoCategoriaId         int             NULL CONSTRAINT FK_Chamado_AutoCategoria    REFERENCES desk.AutoCategoria(Id),
    TipoOcorrenciaId        int             NULL CONSTRAINT FK_Chamado_TipoOcorrencia   REFERENCES desk.TipoOcorrencia(Id),
    CategoriaId             int             NULL CONSTRAINT FK_Chamado_Categoria        REFERENCES desk.Categoria(Id),
    SubCategoriaId          int             NULL CONSTRAINT FK_Chamado_SubCategoria     REFERENCES desk.SubCategoria(Id),
    TipoId                  int             NULL CONSTRAINT FK_Chamado_Tipo             REFERENCES desk.Tipo(Id),

    -- prioridade
    Impacto                 tinyint         NOT NULL CONSTRAINT DF_Chamado_Impacto  DEFAULT 1 CONSTRAINT CK_Chamado_Impacto  CHECK (Impacto  BETWEEN 1 AND 3),
    Urgencia                tinyint         NOT NULL CONSTRAINT DF_Chamado_Urgencia DEFAULT 1 CONSTRAINT CK_Chamado_Urgencia CHECK (Urgencia BETWEEN 1 AND 3),
    PrioridadeId            tinyint         NOT NULL CONSTRAINT FK_Chamado_Prioridade   REFERENCES desk.Prioridade(Id),

    -- situação e responsável
    StatusId                int             NOT NULL CONSTRAINT FK_Chamado_Status       REFERENCES desk.Status(Id),
    GrupoId                 int             NULL     CONSTRAINT FK_Chamado_Grupo        REFERENCES desk.Grupo(Id),   -- NULL = sem classificação
    OperadorId              int             NULL     CONSTRAINT FK_Chamado_Operador     REFERENCES desk.Usuario(Id), -- NULL = na fila
    TerceiroId              int             NULL     CONSTRAINT FK_Chamado_Terceiro     REFERENCES desk.Terceiro(Id),
    ChamadoPaiId            int             NULL     CONSTRAINT FK_Chamado_Pai          REFERENCES desk.Chamado(Id),
    CausaId                 int             NULL     CONSTRAINT FK_Chamado_Causa        REFERENCES desk.Causa(Id),
    ResolvidoPrimeiroContato bit            NOT NULL CONSTRAINT DF_Chamado_Fcr DEFAULT 0,

    -- SLA
    SlaId                   int             NULL CONSTRAINT FK_Chamado_Sla REFERENCES desk.Sla(Id),
    SlaExpiraEm             datetime2(0)    NULL,   -- prazo do chamado (NULL enquanto pausado)
    SlaViolado              bit             NOT NULL CONSTRAINT DF_Chamado_SlaViolado DEFAULT 0,
    SlaPausadoEm            datetime2(0)    NULL,   -- início da pausa atual (status pausado ou encerrado)
    SlaMinutosPausado       int             NOT NULL CONSTRAINT DF_Chamado_SlaMinutosPausado DEFAULT 0, -- minutos úteis já pausados
    SlaAvisado              bit             NOT NULL CONSTRAINT DF_Chamado_SlaAvisado DEFAULT 0,         -- já avisou que o prazo está perto de vencer (volta a 0 se o prazo muda)

    -- agenda
    AgendamentoInicio       datetime2(0)    NULL,
    AgendamentoFim          datetime2(0)    NULL,

    -- datas (UTC)
    CriadoEm                datetime2(0)    NOT NULL CONSTRAINT DF_Chamado_CriadoEm DEFAULT SYSUTCDATETIME(),
    AtualizadoEm            datetime2(0)    NOT NULL CONSTRAINT DF_Chamado_AtualizadoEm DEFAULT SYSUTCDATETIME(),
    PrimeiroAtendimentoEm   datetime2(0)    NULL,
    ResolvidoEm             datetime2(0)    NULL,
    CanceladoEm             datetime2(0)    NULL,

    -- controle de concorrência (dois operadores editando ao mesmo tempo)
    Versao                  rowversion      NOT NULL
);
GO

-- Bancos criados antes do aviso de SLA: a criação da tabela acima não roda de novo, então acrescenta a coluna
IF COL_LENGTH(N'desk.Chamado', N'SlaAvisado') IS NULL
    ALTER TABLE desk.Chamado ADD SlaAvisado bit NOT NULL CONSTRAINT DF_Chamado_SlaAvisado DEFAULT 0;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Chamado_Status_Grupo')
    CREATE INDEX IX_Chamado_Status_Grupo ON desk.Chamado(StatusId, GrupoId) INCLUDE (OperadorId, PrioridadeId, SlaExpiraEm);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Chamado_Operador')
    CREATE INDEX IX_Chamado_Operador ON desk.Chamado(OperadorId, StatusId);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Chamado_Solicitante')
    CREATE INDEX IX_Chamado_Solicitante ON desk.Chamado(SolicitanteId, CriadoEm DESC);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Chamado_CriadoEm')
    CREATE INDEX IX_Chamado_CriadoEm ON desk.Chamado(CriadoEm);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Chamado_SlaPendente')
    CREATE INDEX IX_Chamado_SlaPendente ON desk.Chamado(SlaExpiraEm)
        WHERE ResolvidoEm IS NULL AND CanceladoEm IS NULL;
GO

-- Respostas aos campos extras, dadas ao abrir o chamado
IF OBJECT_ID(N'desk.ChamadoCampoExtra') IS NULL
CREATE TABLE desk.ChamadoCampoExtra (
    ChamadoId    int           NOT NULL CONSTRAINT FK_ChamadoCampoExtra_Chamado    REFERENCES desk.Chamado(Id),
    CampoExtraId int           NOT NULL CONSTRAINT FK_ChamadoCampoExtra_CampoExtra REFERENCES desk.CampoExtra(Id),
    Valor        nvarchar(max) NOT NULL,    -- lista múltipla: uma opção por linha
    CONSTRAINT PK_ChamadoCampoExtra PRIMARY KEY (ChamadoId, CampoExtraId)
);
GO

/* Interação = cada ação do operador ou resposta do solicitante (timeline).
   Publica = 1 aparece para o solicitante. */
IF OBJECT_ID(N'desk.Interacao') IS NULL
CREATE TABLE desk.Interacao (
    Id                      bigint IDENTITY CONSTRAINT PK_Interacao PRIMARY KEY,
    ChamadoId               int             NOT NULL CONSTRAINT FK_Interacao_Chamado REFERENCES desk.Chamado(Id),
    AutorId                 int             NOT NULL CONSTRAINT FK_Interacao_Autor   REFERENCES desk.Usuario(Id),
    CanalId                 int             NULL     CONSTRAINT FK_Interacao_Canal   REFERENCES desk.Canal(Id),
    Texto                   nvarchar(max)   NULL,
    Publica                 bit             NOT NULL CONSTRAINT DF_Interacao_Publica DEFAULT 1,

    StatusAnteriorId        int             NULL CONSTRAINT FK_Interacao_StatusAnterior REFERENCES desk.Status(Id),
    StatusId                int             NULL CONSTRAINT FK_Interacao_Status         REFERENCES desk.Status(Id),
    FormaAtendimentoId      int             NULL CONSTRAINT FK_Interacao_FormaAtendimento REFERENCES desk.FormaAtendimento(Id),
    CausaId                 int             NULL CONSTRAINT FK_Interacao_Causa          REFERENCES desk.Causa(Id),
    TransferidoGrupoId      int             NULL CONSTRAINT FK_Interacao_TransfGrupo    REFERENCES desk.Grupo(Id),
    TransferidoOperadorId   int             NULL CONSTRAINT FK_Interacao_TransfOperador REFERENCES desk.Usuario(Id),
    TerceiroId              int             NULL CONSTRAINT FK_Interacao_Terceiro       REFERENCES desk.Terceiro(Id),
    ProtocoloTerceiro       nvarchar(100)   NULL,
    FraseProntaId           int             NULL CONSTRAINT FK_Interacao_FrasePronta    REFERENCES desk.FrasePronta(Id),
    MinutosGastos           int             NULL CONSTRAINT CK_Interacao_Minutos CHECK (MinutosGastos >= 0),

    CriadoEm                datetime2(0)    NOT NULL CONSTRAINT DF_Interacao_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Interacao_Chamado')
    CREATE INDEX IX_Interacao_Chamado ON desk.Interacao(ChamadoId, CriadoEm DESC);
GO

-- Comentários internos entre operadores (nunca visíveis ao solicitante)
IF OBJECT_ID(N'desk.Comentario') IS NULL
CREATE TABLE desk.Comentario (
    Id          bigint IDENTITY CONSTRAINT PK_Comentario PRIMARY KEY,
    ChamadoId   int             NOT NULL CONSTRAINT FK_Comentario_Chamado REFERENCES desk.Chamado(Id),
    AutorId     int             NOT NULL CONSTRAINT FK_Comentario_Autor   REFERENCES desk.Usuario(Id),
    Texto       nvarchar(max)   NOT NULL,
    CriadoEm    datetime2(0)    NOT NULL CONSTRAINT DF_Comentario_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Comentario_Chamado')
    CREATE INDEX IX_Comentario_Chamado ON desk.Comentario(ChamadoId, CriadoEm DESC);
GO

IF OBJECT_ID(N'desk.ComentarioMencao') IS NULL
CREATE TABLE desk.ComentarioMencao (
    ComentarioId bigint NOT NULL CONSTRAINT FK_ComentarioMencao_Comentario REFERENCES desk.Comentario(Id),
    UsuarioId    int    NOT NULL CONSTRAINT FK_ComentarioMencao_Usuario    REFERENCES desk.Usuario(Id),
    CONSTRAINT PK_ComentarioMencao PRIMARY KEY (ComentarioId, UsuarioId)
);
GO

-- Arquivo fica fora do banco (pasta/storage); aqui só o caminho. Limite 20 MB.
IF OBJECT_ID(N'desk.Anexo') IS NULL
CREATE TABLE desk.Anexo (
    Id              bigint IDENTITY CONSTRAINT PK_Anexo PRIMARY KEY,
    ChamadoId       int             NOT NULL CONSTRAINT FK_Anexo_Chamado    REFERENCES desk.Chamado(Id),
    InteracaoId     bigint          NULL     CONSTRAINT FK_Anexo_Interacao  REFERENCES desk.Interacao(Id),
    NomeArquivo     nvarchar(260)   NOT NULL,
    Caminho         nvarchar(500)   NOT NULL,
    ContentType     varchar(150)    NOT NULL,
    TamanhoBytes    bigint          NOT NULL CONSTRAINT CK_Anexo_Tamanho CHECK (TamanhoBytes BETWEEN 0 AND 20971520),
    EnviadoPorId    int             NOT NULL CONSTRAINT FK_Anexo_EnviadoPor REFERENCES desk.Usuario(Id),
    CriadoEm        datetime2(0)    NOT NULL CONSTRAINT DF_Anexo_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Anexo_Chamado')
    CREATE INDEX IX_Anexo_Chamado ON desk.Anexo(ChamadoId);
GO

-- Decisao: NULL = pendente, A = aprovado, R = reprovado
IF OBJECT_ID(N'desk.Aprovacao') IS NULL
CREATE TABLE desk.Aprovacao (
    Id              int IDENTITY    CONSTRAINT PK_Aprovacao PRIMARY KEY,
    ChamadoId       int             NOT NULL CONSTRAINT FK_Aprovacao_Chamado   REFERENCES desk.Chamado(Id),
    AprovadorId     int             NOT NULL CONSTRAINT FK_Aprovacao_Aprovador REFERENCES desk.Usuario(Id),
    Ordem           tinyint         NOT NULL CONSTRAINT DF_Aprovacao_Ordem DEFAULT 1,
    Decisao         char(1)         NULL CONSTRAINT CK_Aprovacao_Decisao CHECK (Decisao IN ('A','R')),
    Justificativa   nvarchar(1000)  NULL,
    CriadoEm        datetime2(0)    NOT NULL CONSTRAINT DF_Aprovacao_CriadoEm DEFAULT SYSUTCDATETIME(),
    DecididoEm      datetime2(0)    NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Aprovacao_Pendentes')
    CREATE INDEX IX_Aprovacao_Pendentes ON desk.Aprovacao(AprovadorId) WHERE Decisao IS NULL;
GO

-- Auditoria: toda alteração do chamado (aba "Log")
IF OBJECT_ID(N'desk.ChamadoLog') IS NULL
CREATE TABLE desk.ChamadoLog (
    Id          bigint IDENTITY CONSTRAINT PK_ChamadoLog PRIMARY KEY,
    ChamadoId   int             NOT NULL CONSTRAINT FK_ChamadoLog_Chamado REFERENCES desk.Chamado(Id),
    UsuarioId   int             NULL     CONSTRAINT FK_ChamadoLog_Usuario REFERENCES desk.Usuario(Id), -- NULL = sistema
    Acao        varchar(50)     NOT NULL,   -- CRIADO, STATUS, TRANSFERENCIA, CATEGORIZACAO, SLA_VIOLADO...
    Detalhe     nvarchar(max)   NULL CONSTRAINT CK_ChamadoLog_Json CHECK (Detalhe IS NULL OR ISJSON(Detalhe) = 1),
    CriadoEm    datetime2(0)    NOT NULL CONSTRAINT DF_ChamadoLog_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ChamadoLog_Chamado')
    CREATE INDEX IX_ChamadoLog_Chamado ON desk.ChamadoLog(ChamadoId, CriadoEm DESC);
GO

/* Avisos de cada pessoa (o sino no topo) */
IF OBJECT_ID(N'desk.Notificacao') IS NULL
CREATE TABLE desk.Notificacao (
    Id          bigint IDENTITY CONSTRAINT PK_Notificacao PRIMARY KEY,
    UsuarioId   int             NOT NULL CONSTRAINT FK_Notificacao_Usuario REFERENCES desk.Usuario(Id), -- quem recebe
    ChamadoId   int             NOT NULL CONSTRAINT FK_Notificacao_Chamado REFERENCES desk.Chamado(Id),
    AutorId     int             NULL     CONSTRAINT FK_Notificacao_Autor REFERENCES desk.Usuario(Id), -- NULL = sistema
    Tipo        varchar(30)     NOT NULL,   -- NOVO_CHAMADO, RESPOSTA, STATUS, TRANSFERENCIA, MENCAO, SLA_AVISO, SLA_VIOLADO, LEMBRETE...
    Texto       nvarchar(300)   NOT NULL,
    CriadoEm    datetime2(0)    NOT NULL CONSTRAINT DF_Notificacao_CriadoEm DEFAULT SYSUTCDATETIME(),
    LidaEm      datetime2(0)    NULL,
    VistoEm     datetime2(0)    NULL    -- apareceu no sino aberto (apaga a bolinha do sino)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Notificacao_Usuario')
    CREATE INDEX IX_Notificacao_Usuario ON desk.Notificacao(UsuarioId, LidaEm, CriadoEm DESC);
GO

/* Auditoria do sistema: quem alterou cadastros, SLA e acessos (só se grava e se consulta) */
IF OBJECT_ID(N'desk.AuditoriaLog') IS NULL
CREATE TABLE desk.AuditoriaLog (
    Id          bigint IDENTITY CONSTRAINT PK_AuditoriaLog PRIMARY KEY,
    CriadoEm    datetime2(0)    NOT NULL CONSTRAINT DF_AuditoriaLog_CriadoEm DEFAULT SYSUTCDATETIME(),
    UsuarioId   int             NULL CONSTRAINT FK_AuditoriaLog_Usuario REFERENCES desk.Usuario(Id), -- NULL = sistema
    Origem      varchar(10)     NOT NULL,   -- USUARIO | TOKEN | SISTEMA
    Area        varchar(10)     NOT NULL,   -- CADASTROS | SLA | ACESSOS
    Entidade    varchar(50)     NOT NULL,   -- nome da tabela alterada
    RegistroId  varchar(40)     NOT NULL,
    Rotulo      nvarchar(200)   NULL,       -- nome do registro na hora da alteração
    Acao        varchar(10)     NOT NULL CONSTRAINT CK_AuditoriaLog_Acao CHECK (Acao IN ('CRIAR','ALTERAR','APAGAR')),
    Antes       nvarchar(max)   NULL,       -- JSON: só os campos que mudaram
    Depois      nvarchar(max)   NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AuditoriaLog_CriadoEm')
    CREATE INDEX IX_AuditoriaLog_CriadoEm ON desk.AuditoriaLog(CriadoEm DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AuditoriaLog_Registro')
    CREATE INDEX IX_AuditoriaLog_Registro ON desk.AuditoriaLog(Entidade, RegistroId, Id DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AuditoriaLog_Area')
    CREATE INDEX IX_AuditoriaLog_Area ON desk.AuditoriaLog(Area, Id DESC);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_AuditoriaLog_Usuario')
    CREATE INDEX IX_AuditoriaLog_Usuario ON desk.AuditoriaLog(UsuarioId, Id DESC);
GO

/* Tags: etiquetas internas dos chamados (só operadores) */
IF OBJECT_ID(N'desk.Tag') IS NULL
CREATE TABLE desk.Tag (
    Id      int IDENTITY    CONSTRAINT PK_Tag PRIMARY KEY,
    Nome    nvarchar(50)    NOT NULL CONSTRAINT UQ_Tag_Nome UNIQUE,
    Cor     varchar(7)      NULL,   -- #RRGGBB
    Ativo   bit             NOT NULL CONSTRAINT DF_Tag_Ativo DEFAULT 1
);
GO

IF OBJECT_ID(N'desk.ChamadoTag') IS NULL
CREATE TABLE desk.ChamadoTag (
    ChamadoId     int          NOT NULL CONSTRAINT FK_ChamadoTag_Chamado REFERENCES desk.Chamado(Id),
    TagId         int          NOT NULL CONSTRAINT FK_ChamadoTag_Tag     REFERENCES desk.Tag(Id),
    CriadoPorId   int          NULL     CONSTRAINT FK_ChamadoTag_Usuario REFERENCES desk.Usuario(Id),
    CriadoEm      datetime2(0) NOT NULL CONSTRAINT DF_ChamadoTag_CriadoEm DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_ChamadoTag PRIMARY KEY (ChamadoId, TagId)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ChamadoTag_Tag')
    CREATE INDEX IX_ChamadoTag_Tag ON desk.ChamadoTag(TagId, ChamadoId);
GO

/* Visões salvas: filtros da lista de chamados com nome. UsuarioId NULL = compartilhada (só admin gerencia) */
IF OBJECT_ID(N'desk.VisaoSalva') IS NULL
CREATE TABLE desk.VisaoSalva (
    Id         int IDENTITY    CONSTRAINT PK_VisaoSalva PRIMARY KEY,
    Nome       nvarchar(100)   NOT NULL,
    UsuarioId  int             NULL     CONSTRAINT FK_VisaoSalva_Usuario REFERENCES desk.Usuario(Id),
    Filtros    nvarchar(max)   NOT NULL,   -- JSON com os parâmetros de GET /chamados
    CriadoEm   datetime2(0)    NOT NULL CONSTRAINT DF_VisaoSalva_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_VisaoSalva_Usuario')
    CREATE INDEX IX_VisaoSalva_Usuario ON desk.VisaoSalva(UsuarioId);
GO

/* Token de API pessoal: só o hash é guardado; age como o dono, limitado aos escopos */
IF OBJECT_ID(N'desk.ApiToken') IS NULL
CREATE TABLE desk.ApiToken (
    Id            int IDENTITY    CONSTRAINT PK_ApiToken PRIMARY KEY,
    UsuarioId     int             NOT NULL CONSTRAINT FK_ApiToken_Usuario REFERENCES desk.Usuario(Id),
    Nome          nvarchar(100)   NOT NULL,
    Prefixo       varchar(12)     NOT NULL,   -- começo do token, para a pessoa reconhecê-lo
    TokenHash     varchar(64)     NOT NULL CONSTRAINT UQ_ApiToken_Hash UNIQUE,  -- SHA-256 em hexadecimal
    Escopos       varchar(300)    NOT NULL,   -- separados por vírgula: chamados:ler, chamados:escrever...
    ExpiraEm      datetime2(0)    NULL,
    UltimoUsoEm   datetime2(0)    NULL,
    RevogadoEm    datetime2(0)    NULL,
    CriadoEm      datetime2(0)    NOT NULL CONSTRAINT DF_ApiToken_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO

/* Webhooks de saída: POST assinado (HMAC-SHA256) quando acontece um evento de chamado */
IF OBJECT_ID(N'desk.Webhook') IS NULL
CREATE TABLE desk.Webhook (
    Id            int IDENTITY    CONSTRAINT PK_Webhook PRIMARY KEY,
    Nome          nvarchar(100)   NOT NULL,
    Url           varchar(500)    NOT NULL,
    Segredo       varchar(300)    NOT NULL,   -- chave da assinatura, cifrada pela API (Fernet)
    Eventos       varchar(500)    NOT NULL,   -- separados por vírgula: chamado.criado, chamado.status...
    Ativo         bit             NOT NULL CONSTRAINT DF_Webhook_Ativo DEFAULT 1,
    CriadoPorId   int             NOT NULL CONSTRAINT FK_Webhook_CriadoPor REFERENCES desk.Usuario(Id),
    CriadoEm      datetime2(0)    NOT NULL CONSTRAINT DF_Webhook_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO

-- Bancos criados antes de o segredo ser cifrado: o texto cifrado é maior que 100 caracteres
IF COL_LENGTH(N'desk.Webhook', N'Segredo') < 300
    ALTER TABLE desk.Webhook ALTER COLUMN Segredo varchar(300) NOT NULL;
GO

/* Fila e registro dos envios (tentativas e falhas) */
IF OBJECT_ID(N'desk.WebhookEntrega') IS NULL
CREATE TABLE desk.WebhookEntrega (
    Id                  bigint IDENTITY CONSTRAINT PK_WebhookEntrega PRIMARY KEY,
    WebhookId           int             NOT NULL CONSTRAINT FK_WebhookEntrega_Webhook REFERENCES desk.Webhook(Id),
    Evento              varchar(50)     NOT NULL,
    Payload             nvarchar(max)   NOT NULL,   -- JSON enviado
    Situacao            varchar(10)     NOT NULL CONSTRAINT DF_WebhookEntrega_Situacao DEFAULT 'PENDENTE'
                        CONSTRAINT CK_WebhookEntrega_Situacao CHECK (Situacao IN ('PENDENTE','ENVIADA','FALHA')),
    Tentativas          int             NOT NULL CONSTRAINT DF_WebhookEntrega_Tentativas DEFAULT 0,
    ProximaTentativaEm  datetime2(0)    NULL,
    HttpStatus          int             NULL,
    Erro                nvarchar(500)   NULL,
    CriadoEm            datetime2(0)    NOT NULL CONSTRAINT DF_WebhookEntrega_CriadoEm DEFAULT SYSUTCDATETIME(),
    EnviadaEm           datetime2(0)    NULL
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WebhookEntrega_Fila')
    CREATE INDEX IX_WebhookEntrega_Fila ON desk.WebhookEntrega(Situacao, ProximaTentativaEm);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WebhookEntrega_Webhook')
    CREATE INDEX IX_WebhookEntrega_Webhook ON desk.WebhookEntrega(WebhookId, Id DESC);
GO

/* Tarefas agendadas: ação automática por tempo sobre chamados parados num status */
IF OBJECT_ID(N'desk.TarefaAgendada') IS NULL
CREATE TABLE desk.TarefaAgendada (
    Id                  int IDENTITY    CONSTRAINT PK_TarefaAgendada PRIMARY KEY,
    Nome                nvarchar(150)   NOT NULL,
    Ativo               bit             NOT NULL CONSTRAINT DF_TarefaAgendada_Ativo DEFAULT 1,
    Acao                varchar(20)     NOT NULL CONSTRAINT CK_TarefaAgendada_Acao CHECK (Acao IN ('FECHAR','LEMBRETE')),
    StatusId            int             NOT NULL CONSTRAINT FK_TarefaAgendada_Status   REFERENCES desk.Status(Id),   -- chamados neste status...
    GrupoId             int             NULL     CONSTRAINT FK_TarefaAgendada_Grupo    REFERENCES desk.Grupo(Id),    -- ...(opcional) deste grupo...
    DiasParado          int             NOT NULL CONSTRAINT CK_TarefaAgendada_Dias CHECK (DiasParado >= 1),          -- ...sem movimentação há X dias
    StatusDestinoId     int             NULL     CONSTRAINT FK_TarefaAgendada_Destino  REFERENCES desk.Status(Id),   -- FECHAR: finalizado/cancelado
    CausaId             int             NULL     CONSTRAINT FK_TarefaAgendada_Causa    REFERENCES desk.Causa(Id),    -- FECHAR finalizando: causa
    Mensagem            nvarchar(500)   NULL,
    LimitePorExecucao   int             NOT NULL CONSTRAINT DF_TarefaAgendada_Limite DEFAULT 50 CONSTRAINT CK_TarefaAgendada_Limite CHECK (LimitePorExecucao BETWEEN 1 AND 500),
    IntervaloMinutos    int             NOT NULL CONSTRAINT DF_TarefaAgendada_Intervalo DEFAULT 60 CONSTRAINT CK_TarefaAgendada_Intervalo CHECK (IntervaloMinutos >= 1),
    ProximaExecucaoEm   datetime2(0)    NULL,
    ExecutandoAte       datetime2(0)    NULL,   -- reserva: alguém está rodando a tarefa (vale até este momento)
    UltimaExecucaoEm    datetime2(0)    NULL,
    UltimaQuantidade    int             NULL,
    UltimoErro          nvarchar(500)   NULL,
    CriadoPorId         int             NOT NULL CONSTRAINT FK_TarefaAgendada_CriadoPor REFERENCES desk.Usuario(Id), -- autor das respostas automáticas
    CriadoEm            datetime2(0)    NOT NULL CONSTRAINT DF_TarefaAgendada_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO

/* Chamado já tratado por uma tarefa (evita repetir o lembrete) */
IF OBJECT_ID(N'desk.TarefaAplicada') IS NULL
CREATE TABLE desk.TarefaAplicada (
    Id          bigint IDENTITY CONSTRAINT PK_TarefaAplicada PRIMARY KEY,
    TarefaId    int             NOT NULL CONSTRAINT FK_TarefaAplicada_Tarefa  REFERENCES desk.TarefaAgendada(Id),
    ChamadoId   int             NOT NULL CONSTRAINT FK_TarefaAplicada_Chamado REFERENCES desk.Chamado(Id),
    CriadoEm    datetime2(0)    NOT NULL CONSTRAINT DF_TarefaAplicada_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TarefaAplicada_Tarefa')
    CREATE INDEX IX_TarefaAplicada_Tarefa ON desk.TarefaAplicada(TarefaId, ChamadoId);
GO

/* Sugestão de solução da IA para o operador (protótipo, Engenharia de Dados) */
IF OBJECT_ID(N'desk.SugestaoIa') IS NULL
CREATE TABLE desk.SugestaoIa (
    Id              bigint IDENTITY CONSTRAINT PK_SugestaoIa PRIMARY KEY,
    ChamadoId       int             NOT NULL CONSTRAINT FK_SugestaoIa_Chamado REFERENCES desk.Chamado(Id),
    SolicitadaPorId int             NOT NULL CONSTRAINT FK_SugestaoIa_Usuario REFERENCES desk.Usuario(Id),
    Modelo          varchar(50)     NOT NULL,
    Conteudo        nvarchar(max)   NOT NULL,   -- JSON: causa, passos, resposta, confiança, chamados base
    Consultas       int             NOT NULL CONSTRAINT DF_SugestaoIa_Consultas DEFAULT 0,
    TokensEntrada   int             NOT NULL CONSTRAINT DF_SugestaoIa_TokensEntrada DEFAULT 0,
    TokensSaida     int             NOT NULL CONSTRAINT DF_SugestaoIa_TokensSaida DEFAULT 0,
    CustoUsd        decimal(10,4)   NOT NULL CONSTRAINT DF_SugestaoIa_CustoUsd DEFAULT 0, -- estimativa
    Util            bit             NULL,       -- avaliação do operador (NULL = não avaliou)
    AvaliadaEm      datetime2(0)    NULL,
    CriadoEm        datetime2(0)    NOT NULL CONSTRAINT DF_SugestaoIa_CriadoEm DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SugestaoIa_Chamado')
    CREATE INDEX IX_SugestaoIa_Chamado ON desk.SugestaoIa(ChamadoId, CriadoEm DESC);
GO

/* ---------------------------------------------------------------------
   PROCEDURES
   --------------------------------------------------------------------- */

/* Gera o próximo código no formato MMAA-NNNNNN, numeração reinicia a cada ano.
   Usa o horário de Brasília para decidir mês/ano. Seguro com acessos simultâneos. */
CREATE OR ALTER PROCEDURE desk.usp_GerarCodigoChamado
    @Codigo varchar(15) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @agora datetime2(0) =
        CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'E. South America Standard Time' AS datetime2(0));
    DECLARE @ano smallint = YEAR(@agora);
    DECLARE @numero int;

    BEGIN TRAN;

    -- HOLDLOCK trava a faixa da chave: duas sessões não criam o mesmo ano em paralelo
    IF NOT EXISTS (SELECT 1 FROM desk.ChamadoSequencia WITH (UPDLOCK, HOLDLOCK) WHERE Ano = @ano)
        INSERT desk.ChamadoSequencia (Ano, Ultimo) VALUES (@ano, 0);

    UPDATE desk.ChamadoSequencia
       SET @numero = Ultimo = Ultimo + 1
     WHERE Ano = @ano;

    COMMIT;

    SET @Codigo = FORMAT(MONTH(@agora), '00') + RIGHT(CAST(@ano AS varchar(4)), 2)
                + '-' + FORMAT(@numero, '000000');
END
GO
