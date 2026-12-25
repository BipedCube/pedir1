# PediR1 — Estudo Offline para Residência de Pediatria & Concursos

Aplicativo **PWA offline-first** de flashcards com repetição espaçada real (**FSRS v5** via `ts-fsrs`), armazenamento local em **IndexedDB** (`dexie`), importação de Anki/CSV/resumos editáveis e um **Companheiro de estudos** movido 100% a XP real.

**App online (GitHub Pages):** https://bipedcube.github.io/pedir1/

---

## Como instalar no iPhone (Safari)

1. Abra o link https://bipedcube.github.io/pedir1/ no **Safari** do iPhone.
2. Toque no botão **Compartilhar** (quadrado com seta para cima, na barra inferior).
3. Toque em **Adicionar à Tela de Início** → **Adicionar**.
4. O **PediR1** passa a abrir em tela cheia com o ícone verde, funcionando mesmo **offline** no plantão.

> **Dica de segurança:** os seus flashcards, datas do FSRS, resumos e mascote ficam salvos localmente no seu aparelho (IndexedDB). Use o botão **Backup .json** na aba **Biblioteca** periodicamente para guardar uma cópia no iCloud / Arquivos ou transferir para outro aparelho.

---

## Como editar e aprimorar pelo celular usando ChatGPT Plus

Existem duas formas simples de evoluir o app direto do celular:

### Opção 1 — ChatGPT Plus conectado ao GitHub (recomendada)
1. Adicione a conta GitHub como colaboradora em **Settings → Collaborators** (ou faça um **Fork** deste repositório).
2. No app do **ChatGPT** (com assinatura Plus), conecte o conector do **GitHub / Codex** a este repositório.
3. Peça as melhorias desejadas (ex.: *"adicione um novo baralho"*, *"ajuste o layout dos botões"*, *"crie novos cards de PNI"*).
4. Quando aceitar/fazer **Merge** da alteração no app do GitHub, o workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) roda testes, compila o PWA e atualiza o link público automaticamente em ~1 minuto.

### Opção 2 — Edição em arquivo único
O arquivo [`standalone/pedir1_app.html`](standalone/pedir1_app.html) contém uma versão completa e autossuficiente em HTML único, fácil de enviar ou editar diretamente no chat do ChatGPT Plus pelo celular.

---

## Estrutura do projeto

- `src/lib/fsrsEngine.ts` — motor real de repetição espaçada FSRS (`ts-fsrs`) e estatísticas reais
- `src/lib/db.ts` — persistência IndexedDB (`dexie` v2), cronograma semanal, desfazer atômico e backup/restauração JSON
- `src/lib/clinicalData.ts` — calculadora pediátrica (doses com seletor de concentração, Holliday-Segar com trava neonatal, 5 escores clínicos e calendário PNI 2026)
- `src/lib/parsers.ts` — importação Anki/CSV/Quizlet e extração estruturada de notas
- `src/lib/seedData.ts` — cards iniciais verificados (PNI 2026 / SBP / SUS / RLM) e rotina semanal inicial
- `src/components/` — 6 telas: **Hoje**, **Plantão Clínico**, **Cronograma**, **Adicionar**, **Biblioteca** e **Companheiro**
- `standalone/pedir1_app.html` — versão simplificada em arquivo único para visualização rápida offline

## Desenvolvimento local

```bash
npm install
npm run dev      # servidor local
npm test         # testes unitários (Vitest)
npm run lint     # checagem estática (oxlint)
npm run build    # build de produção PWA
```
