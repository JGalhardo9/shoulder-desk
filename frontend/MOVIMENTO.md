# Movimento e UX — como o frontend anima

Ferramentas e o papel de cada uma:

| Ferramenta | Usada para |
|---|---|
| **Tailwind CSS 4** | todo o visual; cores semânticas por tema em `src/index.css` (`bg-superficie`, `text-suave`…) |
| **Motion** (antigo Framer Motion, `motion/react`) | estados da interface: hover, toque, abrir/fechar, troca de página, indicadores que deslizam |
| **GSAP** | coreografias com linha do tempo: entrada do dashboard, contagem dos números, luzes do fundo |
| **Lenis** | rolagem suave da página (o menu lateral e os modais ficam fora dela) |

Valores comuns (durações, curvas, molas) ficam em `src/ui/movimento.ts`. Nenhum componente inventa os próprios.

## Os 12 princípios clássicos da animação

1. **Squash & stretch:** o botão afunda ao ser pressionado. A bolinha do interruptor estica enquanto é segurada.
2. **Antecipação:** o botão encolhe um pouco antes da ação, e o ícone dos avisos de tela balança antes de assentar.
3. **Staging:** o título da página entra primeiro e o conteúdo vem depois. O modal escurece e desfoca o fundo.
4. **Pose a pose:** os estados são definidos (oculto → visível → saindo) e o Motion faz a passagem entre eles.
5. **Follow-through / overlapping:** as molas têm um leve overshoot, e na timeline do GSAP as etapas se sobrepõem (`-=0.5`).
6. **Slow in / slow out:** a entrada usa `EASE_SAIDA` (rápida e assenta devagar) e a saída usa `EASE_ENTRADA`.
7. **Arcos:** o ícone de tema sai girando e o novo entra girando do lado oposto.
8. **Ação secundária:** no hover, o ícone do cartão gira e a seta anda. As luzes do fundo derivam devagar.
9. **Timing:** micro-interações ficam entre 150 e 250 ms e entradas em até cerca de 400 ms. Saídas são mais rápidas que entradas.
10. **Exagero (com moderação):** o cartão sobe 3 px e o botão 1 px. O exagero é sutil para um sistema de trabalho diário.
11. **Solid drawing:** sombras e bordas são consistentes, e a luz que segue o mouse dá profundidade aos cartões.
12. **Apelo:** marca com gradiente violeta, tipografia Inter, tema escuro desenhado (não invertido).

## Princípios de UX aplicados ao movimento

13. **Feedback imediato:** o interruptor muda na hora (atualização otimista), e toda gravação gera um aviso.
14. **Continuidade:** um único indicador desliza até o item ativo do menu e do filtro (`layoutId`).
15. **Hierarquia por cascata:** listas e cartões entram em sequência curta, na ordem de leitura.
16. **Origem espacial:** o menu do usuário cresce a partir do botão que o abriu, e o modal cresce do centro.
17. **Estado do sistema visível:** esqueletos de carregamento no formato do conteúdo, indicador "ao vivo/atualizando…" e uma barra de tempo nos avisos.
18. **Acessibilidade:** quem ativa "reduzir movimento" no sistema fica sem Lenis, sem as animações do GSAP e sem as transições do Motion. Também há foco visível, Esc fecha, foco preso no modal e rótulos em botões só de ícone.
19. **Movimento com propósito:** nada anima em loop chamando atenção, exceto o "ao vivo" enquanto atualiza. Nada atrasa uma tarefa: a troca de página leva menos de 0,5 s.
