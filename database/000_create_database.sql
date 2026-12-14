/* =====================================================================
   ShoulderDesk - 000: criação do banco
   Rodar conectado ao master. Pode ser pulado se o DBA já criou o banco.
   Collation CI_AI: buscas ignoram maiúsculas e acentos ("duvida" = "DÚVIDA").
   ===================================================================== */
IF DB_ID(N'ShoulderDesk') IS NULL
BEGIN
    CREATE DATABASE ShoulderDesk COLLATE Latin1_General_100_CI_AI;
END
GO

ALTER DATABASE ShoulderDesk SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
GO
