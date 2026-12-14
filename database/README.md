# database

Scripts SQL do banco `ShoulderDesk` (SQL Server 2019+). Executar **em ordem** no SSMS/Azure Data Studio:

| Script | O que faz | Conectado em |
|---|---|---|
| `000_create_database.sql` | cria o banco (collation `Latin1_General_100_CI_AI`) | master — pular se o DBA já criou |
| `001_schema.sql` | schema `desk`, tabelas, índices e a proc `desk.usp_GerarCodigoChamado` | ShoulderDesk |
| `002_seed.sql` | carga inicial: status, prioridades, matriz Impacto×Urgência, canais, tipos de ocorrência, causas, categorias, grupos, catálogos | ShoulderDesk |

Todos são **idempotentes**: podem ser executados de novo sem duplicar nada.

## Convenções
- Datas em **UTC** (`SYSUTCDATETIME()`); a aplicação converte para o horário de Brasília.
- Impacto / Urgência: `1` Baixa, `2` Média, `3` Alta → prioridade pela tabela `desk.MatrizPrioridade`.
- Status → `Situacao`: `A` aberto (SLA corre), `P` pausado (SLA parado), `F` finalizado, `C` cancelado.
- Cadastros nunca são apagados: `Ativo = 0`.
- Anexos ficam fora do banco; `desk.Anexo` guarda só o caminho (máx. 20 MB por arquivo).
- Código do chamado: `MMAA-NNNNNN` (ex.: `1226-002351`), numeração reinicia a cada ano.

## Tabelas

```
Pessoas/estrutura : Unidade, Usuario, Grupo, GrupoOperador, Terceiro
Classificação     : Categoria, SubCategoria, Tipo, Canal, TipoOcorrencia,
                    FormaAtendimento, Causa, Status, Prioridade, MatrizPrioridade, Sla
Catálogo          : Catalogo, AutoCategoria, AutoCategoriaCatalogo,
                    AutoCategoriaAprovador, FrasePronta
Chamados          : ChamadoSequencia, Chamado, Interacao, Comentario,
                    ComentarioMencao, Anexo, Aprovacao, ChamadoLog
```

## Testar a geração de código
```sql
DECLARE @c varchar(15);
EXEC desk.usp_GerarCodigoChamado @Codigo = @c OUTPUT;
SELECT @c;   -- ex.: 1226-000001
```
