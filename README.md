# PediR1 — Estudo Offline para Residência de Pediatria & Concursos

Aplicativo **PWA offline-first** de flashcards com repetição espaçada real (**FSRS** via `ts-fsrs`), armazenamento local em **IndexedDB** (`dexie`), importação de Anki/CSV/resumos editáveis e um **Companheiro de estudos** movido 100% a XP real.

**App online (GitHub Pages):** https://bipedcube.github.io/pedir1/

---

## Paleta do PediR1

Compare as telas de computador e celular no [tema claro](docs/tema-claro.svg) e no [tema escuro](docs/tema-escuro.svg). As ilustrações usam dados de exemplo.

## Life OS pessoal

A navegação lateral (recolhível no computador, menu ao tocar no iPhone) reúne **Início**, **Estudos**, **Vida pessoal** (agenda, hábitos, metas e notas), **Lazer**, **Finanças**, **Pet** e **Plantão Clínico**. Cada área tem endereço próprio (ex.: `#/lazer/livros`), então recarregar ou favoritar volta ao mesmo lugar. O **Início** abre com a rotina e os estudos do dia e um cartão de backup com a data do último e exportação em um toque. com a rotina e os estudos do dia. Use o lápis ao lado da saudação para colocar seu nome. Toque no título de cada item para editar ou excluir e no quadrado para marcar como concluído.

- **Painel** reúne as três prioridades da semana, tarefas, compromissos, hábitos, próxima prova e a meta real de flashcards. As marcações dos blocos de estudo também aparecem no cronograma.
- **Agenda** organiza tarefas, compromissos e provas por dia, semana, mês e área. A sugestão para adiar tarefas sem horário nem prioridade considera os próximos sete dias e só move o item ao tocar em **Mover**.
- **Hábitos** permite escolher dias da semana, treinos e desafios com data final. Toque no dia para registrar a atividade.
- **Metas** liga objetivos mensais aos anuais. Ao adiar, o histórico continua no período anterior.
- **Notas** aceita listas, busca e notas fixadas. **Lazer** reúne a wishlist de comprinhas (foto opcional, preço, link, prioridade e já comprei), os livros (capa buscada pelo nome ou foto do aparelho, miniatura acima do título, avaliação de até cinco estrelas e situação Quero ler/Lendo/Terminado com filtro por cor) e as listas de compras pessoais.

Os dados ficam no navegador e no aparelho em uso. Não há sincronização automática. Em **Estudos → Biblioteca**, use **Backup (.json)** para salvar uma cópia privada e **Restaurar** no outro aparelho. A restauração substitui os dados dos estudos e, se o arquivo incluir o planner, também substitui o planner local. Um arquivo antigo sem planner preserva o planner local.

## Como acompanhar o plano

A aba **Estudar hoje** mostra quantos cards diferentes você estudou e qual é a próxima atividade. Toque em **Base** para alternar entre 10, 20 e 30 cards. Toque no quadro de blocos para abrir a agenda. As revisões já estudadas que voltam à fila têm prioridade sobre novos cards.

- **Em dias de estudo**, some à base um terço dos cards que ficaram na fila de dias anteriores, arredondado para cima. O acréscimo é limitado a 50% da base e o total aos cards disponíveis até o fim do dia. Com base 20 e 12 pendências, a meta será de 24 se houver cards suficientes. Conforme você responde, o saldo cai sem reduzir a meta que acabou de cumprir.
- **Em plantões**, a sugestão fica em até 10 cards. **Nas folgas**, a revisão é opcional. Nenhum desses dias recebe carga extra.
- **Na Agenda**, marque os blocos ao terminar. Toda segunda-feira a rotina se renova automaticamente. O app distribui um bloco atrasado por dia de estudo, na ordem das datas originais. Veja a previsão para os próximos sete dias em **Ver pendências e próximas datas**. O excedente permanece na fila. Também é possível concluir pendências pela lista.
- **Aproveitamento** é a proporção dos blocos de estudo concluídos entre os previstos até hoje na semana e os trazidos de semanas anteriores. Ficam de fora os dias de folga e os blocos de descanso e plantão. Um bloco de estudo agendado no plantão entra na conta. O percentual fica em branco quando não há atividades previstas.
- **Acertos** usam todas as respostas registradas nos últimos 30 dias. Repetições de um mesmo card contam uma vez por dia na meta. O FSRS mantém suas datas. Cada bloco rende 15 XP na primeira conclusão e o bônus da meta vale uma vez ao dia.

As marcações da agenda anterior são preservadas. O acompanhamento dos blocos começa na primeira abertura desta versão porque a antiga não gravava datas por ocorrência. A fila de cards anterior já tem datas e entra no cálculo desde o início. Os dados ficam no navegador em que você usa o aplicativo. Exporte um backup antes de trocar de dispositivo.

## Revisão do aplicativo e arquivos alterados

| Arquivos | Alterações |
| --- | --- |
| `src/lib/studyPlan.ts`, `src/types.ts` | Metas por tipo de dia, datas locais, renovação semanal e fila de retomada. |
| `src/App.tsx`, `src/components/TodayScreen.tsx`, `src/components/ScheduleScreen.tsx`, `src/index.css` | Painel de progresso, agenda, atualização ao retornar ao app, acessibilidade e ajustes para telas estreitas. |
| `src/lib/db.ts`, `src/lib/validateBackup.ts`, `src/lib/fsrsEngine.ts`, `src/components/PetScreen.tsx` | Bônus alinhado à meta, proteção contra XP repetido, desfazer sem perder outras mudanças, estatísticas por data local e validação do backup antes da troca dos dados. O esquema v3 adiciona a tabela do planner e mantém a leitura do JSON v1. |
| `src/components/AddScreen.tsx`, `src/components/LibraryScreen.tsx`, `src/lib/parsers.ts` | Salvamento conjunto de resumo e cards, verificação de duplicatas após editar, preservação de baralho e tag na reimportação, confirmação de exclusão e de restauração. |
| `src/components/ClinicalPocketScreen.tsx`, `src/lib/clinicalData.ts`, `src/lib/seedData.ts` | Validação de peso e idade, volumes conforme o frasco, alertas, escores completos, separação entre manutenção e Plano C e atualização de textos originais do PNI e da SBP. |
| `src/lib/core.test.ts`, `src/lib/studyPlan.test.ts`, `README.md` | Testes de regressão e documentação. |

### Escopo clínico

O Plantão Clínico é material de estudo. Verifique a bula específica, os limites por faixa etária, contraindicações e o protocolo institucional antes de qualquer uso assistencial. Os testes de software não substituem revisão clínica independente. O calendário destaca pontos de prova e a fase de transição da pneumocócica 20-valente, com esquema 2+1.

- [Ministério da Saúde · Calendário Nacional de Vacinação](https://www.gov.br/saude/pt-br/vacinacao/calendario)
- [Ministério da Saúde · Instrução Normativa do Calendário 2026](https://www.gov.br/saude/pt-br/vacinacao/publicacoes/instrucao-normativa-que-instrui-o-calendario-nacional-de-vacinacao-2026.pdf)
- [Ministério da Saúde · Manejo da diarreia](https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/svsa/doencas-diarreicas-agudas/manejo-do-paciente-com-diarreia-avaliacao-do-estado-de-hidratacao-do-paciente-arquivo-com-marcas-de-corte)
- [SBP · Reanimação neonatal](https://www.sbp.com.br/especiais/reanimacao/) e [AAP · Boletim de Apgar](https://publications.aap.org/pediatrics/article/117/4/1444/70944/The-Apgar-Score)
- [SBP · Abordagem da febre aguda em pediatria](https://www.sbp.com.br/fileadmin/user_upload/sbp/2025/maio/15/24896e-DC_-Abordag_Febre_Aguda_em_Pediatria_e_Reflexoes_DIGITAL.pdf)
- [SBP e ASBAI · Consenso sobre alergia alimentar e anafilaxia](https://www.sbp.com.br/fileadmin/user_upload/sbp/2023/agosto/15/aaai_vol_2_n_01_a05__7_.pdf)
- [AHA e AAP · Algoritmo pediátrico de parada cardíaca](https://cpr.heart.org/en/-/media/CPR-Files/CPR-Guidelines-Files/2025-Algorithms/Algorithm-PALS-CA-250123.pdf)


## Como instalar no iPhone (Safari)

1. Abra o link https://bipedcube.github.io/pedir1/ no **Safari** do iPhone.
2. Toque no botão **Compartilhar** (quadrado com seta para cima, na barra inferior).
3. Toque em **Adicionar à Tela de Início** → **Adicionar**.
4. O **PediR1** passa a abrir em tela cheia com o ícone rosé, funcionando mesmo **offline** no plantão.

> **Dica de segurança:** os seus flashcards, datas do FSRS, resumos e mascote ficam salvos localmente no seu aparelho (IndexedDB). Use o botão **Backup .json** em **Estudos → Biblioteca** periodicamente para guardar uma cópia no iCloud / Arquivos ou transferir para outro aparelho.

---

## Como editar e aprimorar pelo celular usando ChatGPT Plus

Existem duas formas simples de evoluir o app direto do celular:

### Opção 1 — ChatGPT Plus conectado ao GitHub (recomendada)
1. Adicione a conta GitHub como colaboradora em **Settings → Collaborators** (ou faça um **Fork** deste repositório).
2. No app do **ChatGPT** (com assinatura Plus), conecte o conector do **GitHub / Codex** a este repositório.
3. Peça as melhorias desejadas (ex.: *"adicione um novo baralho"*, *"ajuste o layout dos botões"*, *"crie novos cards de PNI"*).
4. Quando aceitar/fazer **Merge** da alteração no app do GitHub, o workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) roda testes, compila o PWA e atualiza o link público automaticamente em ~1 minuto.

### Opção 2 — Edição em arquivo único
O arquivo [`standalone/pedir1_app.html`](standalone/pedir1_app.html) é um protótipo anterior em HTML, com armazenamento separado e sem o plano adaptativo. O aplicativo que o GitHub Pages publica fica em `src/`. Use o PWA para manter o histórico de estudo e os backups compatíveis.

---

## Estrutura do projeto

- `src/lib/fsrsEngine.ts` — motor real de repetição espaçada FSRS (`ts-fsrs`) e estatísticas reais
- `src/lib/db.ts` — persistência IndexedDB (`dexie`, esquema v3), cronograma semanal, desfazer atômico e backup/restauração JSON
- `src/lib/clinicalData.ts` — calculadora pediátrica (doses com seletor de concentração, Holliday-Segar com trava neonatal, 5 escores clínicos e calendário PNI 2026)
- `src/lib/parsers.ts` — importação Anki/CSV/Quizlet e extração estruturada de notas
- `src/lib/seedData.ts` — cards iniciais verificados (PNI 2026 / SBP / SUS / RLM) e rotina semanal inicial
- `src/components/` — telas de **Meu planner** (com **Lazer**: wishlist, livros e lista de compras), **Estudos** (Estudar hoje, Cronograma, Novo resumo/flashcards e Biblioteca), **Plantão Clínico** e **Companheiro**
- `standalone/pedir1_app.html` — versão simplificada em arquivo único para visualização rápida offline

## Desenvolvimento local

```bash
npm ci
npm run dev      # servidor local
npm test         # testes unitários (Vitest)
npm run lint     # checagem estática (oxlint)
VITE_BASE_PATH=/pedir1/ npm run build    # produção no GitHub Pages
```
