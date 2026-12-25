import type {
  AppSettings,
  PetProfile,
  ScheduleState,
  StudyCard,
  StudySummaryDoc,
} from '../types';
import { createNewFsrsCard } from './fsrsEngine';

export function buildSeedCards(now: Date = new Date()): StudyCard[] {
  const ts = now.getTime();
  const baseCard = () => createNewFsrsCard(now);

  return [
    {
      id: 'seed_pni_rotavirus_2026',
      deck: 'Pediatria & Plantão',
      tag: 'PNI 2026 • Rotavírus',
      source: 'Base PNI/SBP 2026',
      front:
        'Quais são as idades mínima e máxima atuais no PNI (Nota Técnica 193/2024 e Calendário 2026) para a 1ª e 2ª doses da vacina Rotavírus (VRH)?',
      back:
        '1ª dose: de 1 mês e 15 dias até 11 meses e 29 dias. 2ª dose: de 3 meses e 15 dias até 23 meses e 29 dias (intervalo recomendado de 60 dias; mínimo de 30 dias).',
      tip: 'Atenção: o limite antigo (3m15d e 7m29d) foi ampliado pelo Ministério da Saúde — pegadinha super atual em concursos e R+!',
      createdAt: ts - 60000,
      updatedAt: ts - 60000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_pni_meningo_pneumo_2026',
      deck: 'Pediatria & Plantão',
      tag: 'PNI 2026 • Meningo e Pneumo',
      source: 'Base PNI/SBP 2026',
      front:
        'No Calendário Nacional de Vacinação (PNI 2026), qual o esquema primário e o reforço de 12 meses para Meningocócica e Pneumocócica?',
      back:
        'Meningocócica C aos 3 e 5 meses e reforço ACWY aos 12 meses. Pneumocócica em esquema 2+1 aos 2, 4 e 12 meses. Na transição do PNI para a Pneumo 20, o calendário prevê VPC20, VPC10 e reforço VPC20, respectivamente.',
      tip: 'Fique atento às duas mudanças recentes do SUS: ACWY no reforço de 12 meses (2025) e VPC20 em substituição à VPC10 (2026).',
      createdAt: ts - 50000,
      updatedAt: ts - 50000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_sbp_bronquiolite',
      deck: 'Pediatria & Plantão',
      tag: 'Bronquiolite • SBP',
      source: 'Base PNI/SBP 2026',
      front:
        'Lactente de 4 meses com 1º episódio típico de bronquiolite viral aguda e SatO2 93% em ar ambiente. Qual a recomendação da SBP para broncodilatador e corticoide?',
      back:
        'NÃO usar salbutamol nem corticoide (sistêmico ou inalatório) de rotina. O tratamento é de suporte: higiene nasal com SF 0,9%, manutenção da hidratação/oferta nutricional e O2 apenas se hipoxemia (SatO2 persistente < 90–92%).',
      tip: 'Cuidado com prescrição automática de beta-2 ou prednisolona em lactentes sem história prévia de sibilância recorrente/asma.',
      createdAt: ts - 40000,
      updatedAt: ts - 40000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_sbp_reanimacao_neo',
      deck: 'Pediatria & Plantão',
      tag: 'Reanimação Neonatal • SBP',
      source: 'Base PNI/SBP 2026',
      front:
        'RN ≥ 34 semanas nasce respirando/chorando e com tônus muscular em flexão. Qual o tempo de clampeamento do cordão recomendado pela SBP e qual o papel do Apgar na decisão de reanimar?',
      back:
        'Clampeamento oportuno após pelo menos 60 segundos, em contato pele a pele materno. O Boletim de Apgar NÃO decide início de reanimação e NÃO faz diagnóstico isolado de asfixia — serve para avaliar vitalidade e resposta às manobras.',
      tip: 'Em caso de vitalidade inadequada, seguir o fluxograma SBP 2026 para estímulo tátil e manejo do cordão. Não atrasar a ventilação quando indicada.',
      createdAt: ts - 30000,
      updatedAt: ts - 30000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_ms_desidratacao_b',
      deck: 'Casos da Residência',
      tag: 'Diarreia Aguda • Plano B MS',
      source: 'Base PNI/SBP 2026',
      front:
        'Criança com diarreia aguda e desidratação sem gravidade (Plano B do MS). Qual o volume e tempo de SRO na unidade, e quando indicar gastróclise (SNG)?',
      back:
        'Ofertar 50 a 100 mL/kg de SRO em 4 a 6 horas na unidade, mantendo aleitamento materno. Indicar SNG (gastróclise) se vômitos persistentes, recusa/incapacidade de ingerir SRO ou perda de peso após 2h de TRO.',
      tip: 'No protocolo do MS, conferir a indicação e a dose de zinco por faixa etária, por 10 a 14 dias.',
      createdAt: ts - 25000,
      updatedAt: ts - 25000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_sus_8142',
      deck: 'SUS & Legislação',
      tag: 'Lei 8.142/90 • EBSERH',
      source: 'Base PNI/SBP 2026',
      front:
        'Quais as duas instâncias colegiadas da Lei nº 8.142/90, qual a periodicidade da Conferência de Saúde e a composição paritária do Conselho de Saúde?',
      back:
        '1) Conferência de Saúde: reúne-se a cada 4 anos para avaliar a situação de saúde e propor diretrizes. 2) Conselho de Saúde: caráter permanente e deliberativo, com 50% usuários, 25% trabalhadores da saúde e 25% gestores/prestadores.',
      tip: 'Pegadinha clássica: trocar o caráter "deliberativo" do Conselho por "consultivo".',
      createdAt: ts - 20000,
      updatedAt: ts - 20000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_sus_8080_principios',
      deck: 'SUS & Legislação',
      tag: 'Lei 8.080/90 • Princípios',
      source: 'Base PNI/SBP 2026',
      front:
        'Quais são os 3 princípios doutrinários e os principais princípios organizativos do SUS cobrados em concursos médicos?',
      back:
        'Doutrinários: Universalidade, Integralidade e Equidade. Organizativos: Descentralização (com direção única em cada esfera), Regionalização, Hierarquização e Participação da Comunidade.',
      tip: 'Na Lei 8.080 (art. 18), cabe à direção MUNICIPAL executar diretamente os serviços públicos de saúde e vigilância.',
      createdAt: ts - 15000,
      updatedAt: ts - 15000,
      fsrs: baseCard(),
    },
    {
      id: 'seed_rlm_negacao',
      deck: 'Português & RLM',
      tag: 'RLM • Negação Condicional',
      source: 'Base PNI/SBP 2026',
      front:
        'Qual é a negação lógica correta de "Se o lactente tem tiragem subcostal, então requer reavaliação imediata" (P → Q)?',
      back:
        'P ∧ ¬Q: "O lactente tem tiragem subcostal E NÃO requer reavaliação imediata" (regra prática: Mantém a 1ª E Nega a 2ª).',
      tip: 'A negação de um condicional nunca é outro "Se... então" — ela sempre vira conjunção ("E").',
      createdAt: ts - 10000,
      updatedAt: ts - 10000,
      fsrs: baseCard(),
    },
  ];
}

export function buildSeedSummaries(now: Date = new Date()): StudySummaryDoc[] {
  const ts = now.getTime();
  return [
    {
      id: 'sum_pni_2026',
      title: 'Calendário Vacinal PNI 2026 — Pontos Quentes de Prova',
      deck: 'Pediatria & Plantão',
      format: 'MD',
      createdAt: ts - 86400000,
      updatedAt: ts - 86400000,
      cardsGenerated: 2,
      content: [
        'Rotavírus 1ª dose (PNI 2026): de 1 mês e 15 dias até 11 meses e 29 dias.',
        'Rotavírus 2ª dose (PNI 2026): de 3 meses e 15 dias até 23 meses e 29 dias.',
        'Meningocócica no SUS: Meningo C aos 3 e 5 meses + reforço aos 12 meses com Meningo ACWY.',
        'Pneumocócica 2+1 na transição para a VPC20. Aos 2 meses, VPC20. Aos 4 meses, VPC10. Aos 12 meses, reforço VPC20.',
        'Poliomielite 100% VIP aos 2, 4 e 6 meses, com reforços aos 15 meses e aos 4 anos.',
      ].join('\n'),
    },
    {
      id: 'sum_lei_8080',
      title: 'Leis 8.080 e 8.142 — Resumo Rápido EBSERH / Prefeituras',
      deck: 'SUS & Legislação',
      format: 'NOTA',
      createdAt: ts - 43200000,
      updatedAt: ts - 43200000,
      cardsGenerated: 2,
      content: [
        'Direção Municipal do SUS (art. 18): planeja, organiza, controla e EXECUTA serviços de saúde e vigilância sanitária/epidemiológica.',
        'Direção Estadual do SUS (art. 17): coordena a rede regionalizada e executa ações em caráter complementar.',
        'Requisitos Art. 4º Lei 8.142 para repasse fundo a fundo: Fundo de Saúde, Conselho de Saúde, Plano de Saúde, Relatórios de Gestão, contrapartida orçamentária e comissão de PCCS.',
      ].join('\n'),
    },
  ];
}

export function buildInitialPet(now: Date = new Date()): PetProfile {
  return {
    id: 'singleton',
    name: 'Pedinho',
    species: 'bear',
    energy: 65,
    mood: 80,
    xp: 0,
    snacks: 2,
    meals: 1,
    coffees: 0,
    equipped: {
      stetho: true,
      cap: false,
      glasses: false,
      cape: false,
      crown: false,
    },
    lastSpeech: 'Pronto para começar! Cada revisão real no FSRS rende XP e lanchinho.',
    lastUpdatedAt: now.getTime(),
  };
}

export function buildInitialSettings(): AppSettings {
  return {
    id: 'singleton',
    dailyGoal: 20,
    ratingButtonsMode: 'two',
    theme: 'light',
    lastGoalBonusDate: null,
  };
}

export function buildInitialSchedule(now: Date = new Date()): ScheduleState {
  return {
    id: 'singleton',
    dayModes: {
      seg: 'study',
      ter: 'shift',
      qua: 'study',
      qui: 'study',
      sex: 'shift',
      sab: 'study',
      dom: 'off',
    },
    blocks: [
      {
        id: 'sch_seg_1',
        day: 'seg',
        title: 'Revisar fila FSRS (Pediatria + SUS)',
        category: 'Revisão FSRS',
        duration: '20 min',
        done: false,
      },
      {
        id: 'sch_seg_2',
        day: 'seg',
        title: '15 questões de Pediatria + criar cards dos erros',
        category: 'Questões',
        duration: '45 min',
        done: false,
      },
      {
        id: 'sch_ter_1',
        day: 'ter',
        title: 'Plantão / Ambulatório de Pediatria',
        category: 'Plantão / Residência',
        duration: '12h',
        done: false,
      },
      {
        id: 'sch_ter_2',
        day: 'ter',
        title: 'Revisão leve FSRS no intervalo do plantão',
        category: 'Revisão FSRS',
        duration: '15 min',
        done: false,
      },
      {
        id: 'sch_qua_1',
        day: 'qua',
        title: 'Revisar fila FSRS do dia',
        category: 'Revisão FSRS',
        duration: '20 min',
        done: false,
      },
      {
        id: 'sch_qua_2',
        day: 'qua',
        title: 'Bloco SUS & Legislação (Leis 8.080 / 8.142)',
        category: 'Questões',
        duration: '40 min',
        done: false,
      },
      {
        id: 'sch_qui_1',
        day: 'qui',
        title: 'Revisar fila FSRS + anotar caso da enfermaria',
        category: 'Revisão FSRS',
        duration: '25 min',
        done: false,
      },
      {
        id: 'sch_qui_2',
        day: 'qui',
        title: 'Português / RLM — 10 questões de prova',
        category: 'Questões',
        duration: '35 min',
        done: false,
      },
      {
        id: 'sch_sex_1',
        day: 'sex',
        title: 'Plantão / Pronto-Socorro Pediátrico',
        category: 'Plantão / Residência',
        duration: '12h',
        done: false,
      },
      {
        id: 'sch_sex_2',
        day: 'sex',
        title: 'Revisão rápida FSRS (modo leve)',
        category: 'Revisão FSRS',
        duration: '15 min',
        done: false,
      },
      {
        id: 'sch_sab_1',
        day: 'sab',
        title: 'Simulado curto (30 questões mistas) + caderno de erros',
        category: 'Questões',
        duration: '60 min',
        done: false,
      },
      {
        id: 'sch_sab_2',
        day: 'sab',
        title: 'Organizar resumos da semana na Biblioteca',
        category: 'Resumo / Leitura',
        duration: '25 min',
        done: false,
      },
      {
        id: 'sch_dom_1',
        day: 'dom',
        title: 'Só fila FSRS (10–15 min) e descanso merecido',
        category: 'Descanso',
        duration: '15 min',
        done: false,
      },
    ],
    updatedAt: now.getTime(),
  };
}

// Only update exact stock text. A user's edits, FSRS state and timestamps stay intact.
export function refreshSeedText(cards: StudyCard[], summaries: StudySummaryDoc[]) {
  const originals = buildSeedCards();
  const rules = [
    { id: 'seed_pni_meningo_pneumo_2026', field: 'back', previous: 'Meningocócica: 2 doses de Meningo C (3 e 5 meses) + reforço aos 12 meses com Meningo ACWY. Pneumocócica: incorporação da Pneumo 20-valente (VPC20) no SUS em 2026 em esquema 2+1 (2m, 4m e reforço aos 12 meses), substituindo gradualmente a Pneumo 10.' },
    { id: 'seed_sbp_reanimacao_neo', field: 'tip', previous: 'Se hipotônico ou sem respirar/chorar, clampear imediatamente e levar à mesa de reanimação (Minuto de Ouro).' },
    { id: 'seed_ms_desidratacao_b', field: 'tip', previous: 'Lembrar da suplementação de zinco (10 mg/d em < 6m; 20 mg/d em ≥ 6m, por 10–14 dias).' },
  ] as const;
  for (const { id, field, previous } of rules) {
    const saved = cards.find(c => c.id === id && c.source === 'Base PNI/SBP 2026');
    const original = originals.find(c => c.id === id);
    if (saved && original && saved[field] === previous) {
      if (field === 'back') saved.back = original.back;
      else saved.tip = original.tip;
    }
  }
  const doc = summaries.find(d => d.id === 'sum_pni_2026');
  if (!doc) return;
  const current = buildSeedSummaries()[0].content;
  const old = current.split('\n').slice(0, 3).concat([
    'Pneumocócica 20-valente (VPC20): incorporada ao PNI em 2026 em esquema 2+1 (2m, 4m e reforço 12m).',
    'Poliomielite (atualização PNI): esquema 100% VIP (2m, 4m, 6m e reforço aos 15 meses, substituindo VOP).',
  ]).join('\n');
  if (doc.content === old) doc.content = current;
}
