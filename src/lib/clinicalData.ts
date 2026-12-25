export type AgeBandKey =
  | 'rn'
  | '1-2m'
  | '3-5m'
  | '6-11m'
  | '1-2a'
  | '3-5a'
  | '6-11a'
  | '12a+';

export interface AgeBandOption {
  key: AgeBandKey;
  label: string;
  isNeonatal: boolean;
  under3Months: boolean;
  under6Months: boolean;
}

export const AGE_BANDS: AgeBandOption[] = [
  { key: 'rn', label: 'Recém-nascido (0–28 dias)', isNeonatal: true, under3Months: true, under6Months: true },
  { key: '1-2m', label: '1–2 meses', isNeonatal: false, under3Months: true, under6Months: true },
  { key: '3-5m', label: '3–5 meses', isNeonatal: false, under3Months: false, under6Months: true },
  { key: '6-11m', label: '6–11 meses', isNeonatal: false, under3Months: false, under6Months: false },
  { key: '1-2a', label: '1–2 anos', isNeonatal: false, under3Months: false, under6Months: false },
  { key: '3-5a', label: '3–5 anos', isNeonatal: false, under3Months: false, under6Months: false },
  { key: '6-11a', label: '6–11 anos', isNeonatal: false, under3Months: false, under6Months: false },
  { key: '12a+', label: '≥ 12 anos', isNeonatal: false, under3Months: false, under6Months: false },
];

export function getAgeBand(key: AgeBandKey): AgeBandOption {
  const age = AGE_BANDS.find(a => a.key === key);
  if (!age) throw new RangeError('Selecione a faixa etária.');
  return age;
}

export function validWeight(kg: number) {
  return Number.isFinite(kg) && kg >= 0.5 && kg <= 120;
}

export function parseWeight(input: string) {
  const text = input.trim();
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(text)) return null;
  const kg = Number(text.replace(',', '.'));
  return validWeight(kg) ? kg : null;
}

export function formatWeight(kg: number) {
  return kg.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

export function formatPt(value: number, decimals = 1): string {
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export type DrugCategory = 'Todas' | 'Antibióticos' | 'Sintomáticos' | 'Respiratório' | 'Emergência';

export interface DrugDoseResult {
  id: string;
  category: Exclude<DrugCategory, 'Todas'>;
  name: string;
  presentation: string;
  primaryDose: string;
  detail: string;
  warning?: string;
  concentrationOptions?: { id: string; label: string }[];
  selectedConcentrationId?: string;
}

export interface ConcentrationPrefs {
  amox: '250' | '400';
  ibu: '100' | '50';
  pred: '3' | '1';
}

export function computePediatricDoses(
  rawKg: number,
  ageKey: AgeBandKey,
  prefs: ConcentrationPrefs
): DrugDoseResult[] {
  if (!validWeight(rawKg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  const kg = rawKg;
  const age = getAgeBand(ageKey);

  if (age.isNeonatal || kg < 3) return [];
  if (!['250','400'].includes(prefs.amox) || !['50','100'].includes(prefs.ibu) || !['1','3'].includes(prefs.pred)) {
    throw new RangeError('Confirme a concentração do frasco.');
  }
  // Amoxicilina: ALWAYS calculate volume from the EXACT selected concentration
  const amoxMgPerMl = Number(prefs.amox) / 5; // 400mg/5mL = 80 mg/mL; 250mg/5mL = 50 mg/mL
  const amox50MgDose = Math.min(500, (kg * 50) / 3);
  const amox50Ml = amox50MgDose / amoxMgPerMl;
  const amox90MgDose = Math.min(1000, (kg * 90) / 2);
  const amox90Ml = amox90MgDose / amoxMgPerMl;

  // Amoxicilina + Clavulanato 400 + 57 mg / 5 mL (80 mg/mL amoxicilina)
  const amoxClavMgDose = Math.min(875, (kg * 45) / 2);
  const amoxClavMl = amoxClavMgDose / 80;

  // Azitromicina 200 mg / 5 mL (40 mg/mL)
  const azitroMg = Math.min(500, kg * 10);
  const azitroMl = azitroMg / 40;

  // Ceftriaxona EV/IM
  const ceftri50 = Math.min(2000, Math.round(kg * 50));
  const ceftri100 = Math.min(4000, Math.round(kg * 100));

  // SBP, Abordagem da febre aguda em pediatria, tabela de antitérmicos.
  // Use mg/mL: the number of drops per mL depends on the actual product.
  const dipironaMg = Math.min(1000, kg * 15);
  const paraLow = Math.min(500, kg * 10);
  const paraHigh = Math.min(750, kg * 15);
  const ibuMgDose = Math.min(400, kg * 10);

  // Ondansetrona VO/EV
  const ondaCap = kg < 40 ? 4 : 8;
  const ondaMg = Math.min(ondaCap, kg * 0.15);

  // Prednisolona solução oral: 3 mg/mL OU 1 mg/mL
  const predMgPerMl = prefs.pred === '1' ? 1 : 3;
  const predMg = Math.min(60, kg * 1);
  const predMl = predMg / predMgPerMl;

  // Dexametasona (Crupe)
  const dexaMg = Math.min(16, kg * 0.6);

  // Salbutamol spray 100 mcg/jato
  const salbJatos = kg < 20 ? '2–4 jatos' : '4–6 jatos';

  // Adrenalina RCP (1:10.000 -> 0,1 mg/mL)
  const adrRcpMl = Math.min(10, kg * 0.1);
  const adrRcpMg = adrRcpMl * 0.1;

  // Adrenalina Anafilaxia (1:1.000 pura -> 1 mg/mL)
  const adrAnafMl = kg * 0.01;

  const doses: DrugDoseResult[] = [
    {
      id: 'amox',
      category: 'Antibióticos',
      name: 'Amoxicilina suspensão oral',
      presentation: prefs.amox === '400' ? '400 mg / 5 mL (80 mg/mL)' : '250 mg / 5 mL (50 mg/mL)',
      primaryDose: `${formatPt(amox50Ml)} mL VO 8/8h`,
      detail: `50 mg/kg/dia (teto aplicado de 500 mg/dose): ${Math.round(amox50MgDose)} mg (${formatPt(amox50Ml)} mL) 8/8h • Dose alta se indicada (90 mg/kg/dia, teto aplicado de 1.000 mg/dose): ${Math.round(amox90MgDose)} mg (${formatPt(amox90Ml)} mL) 12/12h nesta mesma concentração (${prefs.amox} mg/5 mL).`,
      concentrationOptions: [
        { id: '250', label: '250 mg/5 mL' },
        { id: '400', label: '400 mg/5 mL' },
      ],
      selectedConcentrationId: prefs.amox,
    },
    {
      id: 'amox_clav',
      category: 'Antibióticos',
      name: 'Amoxicilina + Clavulanato',
      presentation: '400 + 57 mg / 5 mL (80 mg/mL amox)',
      primaryDose: `${formatPt(amoxClavMl)} mL VO 12/12h`,
      detail: `45 mg/kg/dia (componente amoxicilina): ${Math.round(amoxClavMgDose)} mg/dose 12/12h (máx 875 mg/dose). Administrar junto às refeições.`,
      warning: age.under3Months
        ? 'Evitar apresentação 400 mg/5 mL em < 3 meses (risco de excesso de clavulanato/diarreia — usar protocolo específico).'
        : undefined,
    },
    {
      id: 'azitro',
      category: 'Antibióticos',
      name: 'Azitromicina suspensão',
      presentation: '200 mg / 5 mL (40 mg/mL)',
      primaryDose: `${formatPt(azitroMl)} mL VO 1x/dia`,
      detail: `10 mg/kg/dia (${Math.round(azitroMg)} mg/dia, máx 500 mg/dia) por 3 a 5 dias conforme indicação.`,
    },
    {
      id: 'ceftriaxona',
      category: 'Antibióticos',
      name: 'Ceftriaxona',
      presentation: 'EV ou IM',
      primaryDose: `${ceftri50} mg/dia`,
      detail: `Infecções habituais (50 mg/kg/dia, 1x/dia, máx 2 g/d): ${ceftri50} mg • Meningite / sepse (100 mg/kg/dia, 12/12h, máx 4 g/d): ${ceftri100} mg/dia.`,
    },
    {
      id: 'dipirona',
      category: 'Sintomáticos',
      name: 'Dipirona oral',
      presentation: '500 mg/mL',
      primaryDose: `${formatPt(dipironaMg / 500, 2)} mL VO por dose`,
      detail: `15 mg/kg/dose (${formatPt(dipironaMg)} mg) a cada 6 a 8 h. Teto aplicado de 1 g/dose. Conferir o máximo da bula para peso e idade.`,
      warning: age.under3Months || kg <= 5 ? 'Fora da referência usada para dipirona (a partir de 3 meses e acima de 5 kg).' : undefined,
    },
    {
      id: 'paracetamol',
      category: 'Sintomáticos',
      name: 'Paracetamol oral',
      presentation: '200 mg/mL',
      primaryDose: `${formatPt(paraLow / 200, 2)}–${formatPt(paraHigh / 200, 2)} mL VO por dose`,
      detail: `10–15 mg/kg/dose (${formatPt(paraLow)}–${formatPt(paraHigh)} mg) a cada 6 h. Teto aplicado de 750 mg/dose. Confira a dose máxima diária e a apresentação.`,
      warning: kg <= 3 ? 'Peso fora da referência utilizada. Conferir o protocolo da unidade.' : undefined,
    },
    {
      id: 'ibuprofeno',
      category: 'Sintomáticos',
      name: 'Ibuprofeno oral',
      presentation: `${prefs.ibu} mg/mL`,
      primaryDose: `${formatPt(ibuMgDose / Number(prefs.ibu), 2)} mL VO por dose`,
      detail: `10 mg/kg/dose (${formatPt(ibuMgDose)} mg) a cada 6 a 8 h. Teto aplicado de 400 mg/dose. Confira o máximo da bula. Evitar em suspeita de dengue ou desidratação.`,
      warning: age.under6Months || kg <= 5 ? 'Fora da referência usada para ibuprofeno (a partir de 6 meses e acima de 5 kg).' : undefined,
      concentrationOptions: [
        { id: '100', label: '100 mg/mL' },
        { id: '50', label: '50 mg/mL' },
      ],
      selectedConcentrationId: prefs.ibu,
    },
    {
      id: 'ondansetrona',
      category: 'Sintomáticos',
      name: 'Ondansetrona',
      presentation: 'VO / EV',
      primaryDose: `${formatPt(ondaMg)} mg dose única`,
      detail: `0,15 mg/kg/dose (máx ${ondaCap} mg) — útil para viabilizar TRO em vômitos persistentes.`,
      warning: age.under6Months ? 'Uso em < 6 meses requer critério médico rigoroso.' : undefined,
    },
    {
      id: 'prednisolona',
      category: 'Respiratório',
      name: 'Prednisolona solução oral',
      presentation: prefs.pred === '1' ? '1 mg / mL' : '3 mg / mL',
      primaryDose: `${formatPt(predMl)} mL VO 1x/dia`,
      detail: `1 mg/kg/dia (${Math.round(predMg)} mg/dia) em ${prefs.pred} mg/mL. Crise de asma: 1–2 mg/kg/dia por 3–5 dias (máx 40–60 mg/dia).`,
      concentrationOptions: [
        { id: '3', label: '3 mg/mL' },
        { id: '1', label: '1 mg/mL' },
      ],
      selectedConcentrationId: prefs.pred,
    },
    {
      id: 'dexametasona',
      category: 'Respiratório',
      name: 'Dexametasona (Crupe)',
      presentation: 'VO / IM / IV',
      primaryDose: `${formatPt(dexaMg)} mg dose única`,
      detail: `0,6 mg/kg (crupe leve pode usar 0,15–0,6 mg/kg) • Máx 10–16 mg.`,
    },
    {
      id: 'salbutamol',
      category: 'Respiratório',
      name: 'Salbutamol spray (Aerossol)',
      presentation: '100 mcg / jato + espaçador',
      primaryDose: `${salbJatos} a cada 20 min`,
      detail: `Até 3 ciclos na 1ª hora em crise de asma. Não indicar de rotina na bronquiolite viral aguda típica (SBP).`,
    },
    {
      id: 'adrenalina_rcp',
      category: 'Emergência',
      name: 'Adrenalina RCP (1:10.000)',
      presentation: '0,1 mg/mL após diluição de 1 mL de adrenalina 1 mg/mL em 9 mL de SF 0,9%',
      primaryDose: `${formatPt(adrRcpMl)} mL IV/IO`,
      detail: `0,01 mg/kg (${formatPt(adrRcpMg, 2)} mg = 0,1 mL/kg da 1:10.000) a cada 3–5 min • Máx 10 mL (1 mg).`,
    },
    {
      id: 'adrenalina_anafilaxia',
      category: 'Emergência',
      name: 'Adrenalina Anafilaxia (1:1.000)',
      presentation: '1 mg/mL sem diluir — IM vasto lateral da coxa',
      primaryDose: adrAnafMl <= 0.3 ? `${formatPt(adrAnafMl, 3)} mL IM` : 'Ver limites por estágio puberal',
      detail: `0,01 mg/kg IM. Pré-púberes até 0,3 mg (${formatPt(Math.min(0.3, adrAnafMl), 3)} mL para este peso). Adolescentes até 0,5 mg (${formatPt(Math.min(0.5, adrAnafMl), 3)} mL para este peso). Considerar repetição em 5–15 min conforme resposta e protocolo.`,
    },
  ];
  return doses.map(d => d.warning
    ? { ...d, primaryDose: 'Cálculo bloqueado', detail: 'Consultar protocolo específico para a idade e o peso.' }
    : d);
}

export interface HydrationResult {
  applicable: boolean;
  neonatalWarning?: string;
  dailyMl: number;
  hourlyMl: number;
  macroDropsPerMin: number;
  formulaNote: string;
  planoBMinMl: number;
  planoBMaxMl: number;
}

/**
 * Holliday-Segar maintenance fluid calculator with strict neonatal safety guard.
 * Holliday-Segar MUST NOT be applied to newborns (0–28 days) or < 3 kg.
 */
export function computeHydration(rawKg: number, ageKey: AgeBandKey): HydrationResult {
  if (!validWeight(rawKg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  const kg = rawKg;
  const age = getAgeBand(ageKey);

  const planoBMinMl = Math.round(kg * 50);
  const planoBMaxMl = Math.round(kg * 100);

  if (age.isNeonatal || kg < 3) {
    return {
      applicable: false,
      neonatalWarning:
        'Holliday-Segar NÃO deve ser aplicado a recém-nascidos (0–28 dias) ou pacientes < 3 kg. No período neonatal, a oferta hídrica depende da idade gestacional, peso de nascimento e dias de vida (ex.: RNT costuma iniciar em 60–80 mL/kg/dia no D1 com progressão diária conforme peso, diurese e natremia — seguir protocolo de Neonatologia).',
      dailyMl: 0,
      hourlyMl: 0,
      macroDropsPerMin: 0,
      formulaNote: '',
      planoBMinMl: 0,
      planoBMaxMl: 0,
    };
  }

  let dailyMl = 0;
  let formulaNote = '';
  if (kg <= 10) {
    dailyMl = kg * 100;
    formulaNote = `${formatWeight(kg)} kg × 100 mL/kg = ${Math.round(dailyMl)} mL/24h.`;
  } else if (kg <= 20) {
    dailyMl = 1000 + (kg - 10) * 50;
    formulaNote = `1.000 mL (10 kg) + (${formatWeight(kg - 10)} kg × 50 mL) = ${Math.round(dailyMl)} mL/24h.`;
  } else {
    dailyMl = 1500 + (kg - 20) * 20;
    formulaNote = `1.500 mL (20 kg) + (${formatWeight(kg - 20)} kg × 20 mL) = ${Math.round(dailyMl)} mL/24h.`;
  }

  const hourlyMl = dailyMl / 24;
  return {
    applicable: true,
    dailyMl: Math.round(dailyMl),
    hourlyMl,
    macroDropsPerMin: Math.round(hourlyMl / 3),
    formulaNote,
    planoBMinMl,
    planoBMaxMl,
  };
}

export interface ScoreCriterion {
  id: string;
  label: string;
  options: { label: string; points: number }[];
}

export interface ScoreInterpretation {
  severity: 'ok' | 'warn' | 'danger';
  title: string;
  conduct: string;
}

export interface ClinicalScoreDefinition {
  id: 'westley' | 'wdf' | 'silverman' | 'apgar' | 'glasgow';
  shortName: string;
  title: string;
  subtitle: string;
  criteria: ScoreCriterion[];
  interpret: (total: number) => ScoreInterpretation;
}

export const CLINICAL_SCORES: ClinicalScoreDefinition[] = [
  {
    id: 'westley',
    shortName: 'Westley (Crupe)',
    title: 'Escore de Westley — Crupe / Laringotraqueíte',
    subtitle: 'Pontuação total de 0 a 17 pontos',
    criteria: [
      {
        id: 'stridor',
        label: 'Estridor inspiratório',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Apenas à agitação (1)', points: 1 },
          { label: 'Em repouso (2)', points: 2 },
        ],
      },
      {
        id: 'retractions',
        label: 'Retrações torácicas',
        options: [
          { label: 'Ausentes (0)', points: 0 },
          { label: 'Leves (1)', points: 1 },
          { label: 'Moderadas (2)', points: 2 },
          { label: 'Graves (3)', points: 3 },
        ],
      },
      {
        id: 'air',
        label: 'Entrada de ar',
        options: [
          { label: 'Normal (0)', points: 0 },
          { label: 'Diminuída (1)', points: 1 },
          { label: 'Muito diminuída (2)', points: 2 },
        ],
      },
      {
        id: 'cyanosis',
        label: 'Cianose',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'À agitação (4)', points: 4 },
          { label: 'Em repouso (5)', points: 5 },
        ],
      },
      {
        id: 'loc',
        label: 'Nível de consciência',
        options: [
          { label: 'Normal (0)', points: 0 },
          { label: 'Desorientado / agitação grave (5)', points: 5 },
        ],
      },
    ],
    interpret: (total) => {
      if (total <= 2) {
        return {
          severity: 'ok',
          title: `Crupe Leve (${total}/17)`,
          conduct:
            'Dexametasona VO dose única (0,15–0,6 mg/kg). Observar resposta clínica, orientar sinais de alarme e hidratação.',
        };
      }
      if (total <= 7) {
        return {
          severity: 'warn',
          title: `Crupe Moderado (${total}/17)`,
          conduct:
            'Dexametasona 0,6 mg/kg + nebulização com adrenalina pura (0,5 mL/kg, máx 5 mL). Observar por 2–4h após adrenalina pelo risco de efeito rebote.',
        };
      }
      return {
        severity: 'danger',
        title: `Crupe Grave / Risco de Insuficiência Respiratória (${total}/17)`,
        conduct:
          'Sala de emergência: O2, adrenalina inalatória imediata, dexametasona 0,6 mg/kg (IM/IV se sem VO), evitar agitação e preparar suporte avançado de via aérea.',
      };
    },
  },
  {
    id: 'wdf',
    shortName: 'Wood-Downes-Ferrés',
    title: 'Wood-Downes Modificado por Ferrés — Bronquiolite / BVA',
    subtitle: 'De 1 a 3 leve, 4 a 7 moderada e 8 a 14 grave. Para FR de exatamente 30 irpm ou FC de 120 bpm, verifique os critérios do protocolo local antes de pontuar.',
    criteria: [
      {
        id: 'wheeze',
        label: 'Sibilância',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Final da expiração (1)', points: 1 },
          { label: 'Toda a expiração (2)', points: 2 },
          { label: 'Inspiratória e expiratória (3)', points: 3 },
        ],
      },
      {
        id: 'retractions',
        label: 'Tiragem / Retrações',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Subcostal + intercostal inferior (1)', points: 1 },
          { label: '+ Supraclavicular + BAN (2)', points: 2 },
          { label: '+ Intercostal superior + supraesternal (3)', points: 3 },
        ],
      },
      {
        id: 'rr',
        label: 'Frequência respiratória (lactente)',
        options: [
          { label: '< 30 irpm (0)', points: 0 },
          { label: '31–45 irpm (1)', points: 1 },
          { label: '46–60 irpm (2)', points: 2 },
          { label: '> 60 irpm (3)', points: 3 },
        ],
      },
      {
        id: 'hr',
        label: 'Frequência cardíaca',
        options: [
          { label: '< 120 bpm (0)', points: 0 },
          { label: '> 120 bpm (1)', points: 1 },
        ],
      },
      {
        id: 'vent',
        label: 'Ventilação (MV)',
        options: [
          { label: 'Boa e simétrica (0)', points: 0 },
          { label: 'Regular e simétrica (1)', points: 1 },
          { label: 'Muito diminuída (2)', points: 2 },
          { label: 'Tórax silencioso (3)', points: 3 },
        ],
      },
      {
        id: 'cyan',
        label: 'Cianose',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Presente (1)', points: 1 },
        ],
      },
    ],
    interpret: (total) => {
      if (total === 0) {
        return { severity: 'ok', title: 'Sem pontos nos critérios (0/14)', conduct: 'Interpretar junto ao exame clínico e à evolução.' };
      }
      if (total <= 3) {
        return {
          severity: 'ok',
          title: `Bronquiolite Leve (${total}/14)`,
          conduct:
            'Suporte: lavagem nasal com SF 0,9%, fracionamento de mamadas e sinais de alerta. Sem salbutamol ou corticoide de rotina (SBP).',
        };
      }
      if (total <= 7) {
        return {
          severity: 'warn',
          title: `Bronquiolite Moderada (${total}/14)`,
          conduct:
            'Observação hospitalar / internação: O2 se SatO2 < 90–92%, monitorização de esforço, hidratação cuidadosa e reavaliação seriada.',
        };
      }
      return {
        severity: 'danger',
        title: `Bronquiolite Grave (${total}/14)`,
        conduct:
          'Risco de fadiga/falência respiratória: monitorização contínua, avaliar CNAF / VNI / UTIP conforme protocolo institucional.',
      };
    },
  },
  {
    id: 'silverman',
    shortName: 'Silverman-Andersen (RN)',
    title: 'Boletim de Silverman-Andersen — Desconforto Neonatal',
    subtitle: 'Quanto maior a pontuação (0–10), maior o esforço respiratório do RN',
    criteria: [
      {
        id: 'sync',
        label: 'Movimento toracoabdominal',
        options: [
          { label: 'Sincronizado (0)', points: 0 },
          { label: 'Tórax imóvel / atraso inspiratório (1)', points: 1 },
          { label: 'Respiração em gangorra (2)', points: 2 },
        ],
      },
      {
        id: 'intercostal',
        label: 'Tiragem intercostal',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Discreta (1)', points: 1 },
          { label: 'Acentuada (2)', points: 2 },
        ],
      },
      {
        id: 'xiphoid',
        label: 'Retração xifoide',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Discreta (1)', points: 1 },
          { label: 'Acentuada (2)', points: 2 },
        ],
      },
      {
        id: 'ban',
        label: 'Batimento de asa nasal (BAN)',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Discreto (1)', points: 1 },
          { label: 'Acentuado (2)', points: 2 },
        ],
      },
      {
        id: 'grunt',
        label: 'Gemido expiratório',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Audível apenas com estetoscópio (1)', points: 1 },
          { label: 'Audível sem estetoscópio (2)', points: 2 },
        ],
      },
    ],
    interpret: (total) => {
      if (total === 0) {
        return {
          severity: 'ok',
          title: 'Sem desconforto respiratório (0/10)',
          conduct: 'Manter rotina de observação neonatal e sinais vitais.',
        };
      }
      if (total <= 3) {
        return {
          severity: 'ok',
          title: `Desconforto Leve (${total}/10)`,
          conduct:
            'Reavaliar de forma seriada a cada 30–60 min, acompanhar SatO2, temperatura, glicemia e etiologia.',
        };
      }
      if (total <= 6) {
        return {
          severity: 'warn',
          title: `Desconforto Moderado (${total}/10)`,
          conduct:
            'Escore ≥ 5 costuma indicar necessidade de suporte respiratório (ex.: CPAP nasal) conforme protocolo da unidade, gasometria e tendência clínica.',
        };
      }
      return {
        severity: 'danger',
        title: `Desconforto Grave (${total}/10)`,
        conduct:
          'Suporte ventilatório imediato e avaliação em UTI Neonatal (avaliar CPAP / VNI / intubação conforme quadro clínico e gasométrico).',
      };
    },
  },
  {
    id: 'apgar',
    shortName: 'Apgar (SBP)',
    title: 'Boletim de Apgar (1º e 5º minutos — SBP)',
    subtitle: 'Avalia vitalidade ao nascer e resposta às manobras (0–10)',
    criteria: [
      {
        id: 'hr',
        label: 'Frequência cardíaca',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: '1 a 99 bpm (1)', points: 1 },
          { label: '≥ 100 bpm (2)', points: 2 },
        ],
      },
      {
        id: 'resp',
        label: 'Esforço respiratório',
        options: [
          { label: 'Ausente (0)', points: 0 },
          { label: 'Lento / irregular (1)', points: 1 },
          { label: 'Bom / choro forte (2)', points: 2 },
        ],
      },
      {
        id: 'tone',
        label: 'Tônus muscular',
        options: [
          { label: 'Flácido (0)', points: 0 },
          { label: 'Alguma flexão de extremidades (1)', points: 1 },
          { label: 'Movimentos ativos (2)', points: 2 },
        ],
      },
      {
        id: 'reflex',
        label: 'Irritabilidade reflexa',
        options: [
          { label: 'Sem resposta (0)', points: 0 },
          { label: 'Careta (1)', points: 1 },
          { label: 'Tosse / espirro / choro (2)', points: 2 },
        ],
      },
      {
        id: 'color',
        label: 'Cor da pele',
        options: [
          { label: 'Pálido / cianose central (0)', points: 0 },
          { label: 'Corpo róseo, extremidades cianóticas (1)', points: 1 },
          { label: 'Completamente róseo (2)', points: 2 },
        ],
      },
    ],
    interpret: (total) => {
      const label = total >= 7 ? 'Faixa tranquilizadora' : total >= 4 ? 'Pontuação reduzida' : 'Pontuação muito baixa';
      return {
        severity: total >= 7 ? 'ok' : total >= 4 ? 'warn' : 'danger',
        title: `${label} no 5º minuto (${total}/10)`,
        conduct: 'O Apgar não decide o início da reanimação e não diagnostica isoladamente asfixia perinatal. Seguir o fluxograma de Reanimação Neonatal (SBP). Se abaixo de 7 no 5º minuto, repetir a cada 5 minutos até 20 minutos.',
      };
    },
  },
  {
    id: 'glasgow',
    shortName: 'Glasgow Pediátrico',
    title: 'Escala de Coma de Glasgow Pediátrica',
    subtitle: 'Pontuação de 3 a 15 (adaptada para lactentes e crianças)',
    criteria: [
      {
        id: 'eye',
        label: 'Abertura ocular',
        options: [
          { label: 'Espontânea (4)', points: 4 },
          { label: 'Ao comando verbal / fala (3)', points: 3 },
          { label: 'À pressão / dor (2)', points: 2 },
          { label: 'Ausente (1)', points: 1 },
        ],
      },
      {
        id: 'verbal',
        label: 'Resposta verbal (< 2a / ≥ 2a)',
        options: [
          { label: 'Balbucia, sorri / Orientada (5)', points: 5 },
          { label: 'Choro consolável / Confusa (4)', points: 4 },
          { label: 'Choro à dor / Palavras inapropriadas (3)', points: 3 },
          { label: 'Gemido à dor / Sons incompreensíveis (2)', points: 2 },
          { label: 'Ausente (1)', points: 1 },
        ],
      },
      {
        id: 'motor',
        label: 'Resposta motora',
        options: [
          { label: 'Movimentos espontâneos / Obedece comandos (6)', points: 6 },
          { label: 'Retira ao toque / Localiza dor (5)', points: 5 },
          { label: 'Retira à dor / Flexão normal (4)', points: 4 },
          { label: 'Flexão anormal — decorticação (3)', points: 3 },
          { label: 'Extensão anormal — descerebração (2)', points: 2 },
          { label: 'Ausente (1)', points: 1 },
        ],
      },
    ],
    interpret: (total) => {
      if (total >= 13) {
        return {
          severity: 'ok',
          title: `Glasgow ${total}/15 — TCE / Comprometimento Leve`,
          conduct: 'Reavaliação neurológica seriada, pupilas e critérios de imagem (ex.: PECARN no TCE).',
        };
      }
      if (total >= 9) {
        return {
          severity: 'warn',
          title: `Glasgow ${total}/15 — Comprometimento Moderado`,
          conduct: 'Monitorização contínua, estabilização ABCDE, glicemia capilar e investigação imediata.',
        };
      }
      return {
        severity: 'danger',
        title: `Glasgow ${total}/15 — Grave (≤ 8)`,
        conduct: 'Atenção imediata à proteção de via aérea (intubação orotraqueal), estabilização ABCDE e neuroproteção.',
      };
    },
  },
];

export interface PniMilestone {
  age: string;
  vaccines: string[];
  devNote: string;
  highlight?: string;
}

export const PNI_2026_MILESTONES: PniMilestone[] = [
  {
    age: 'Ao nascer',
    vaccines: ['BCG (dose única)', 'Hepatite B (1ª dose — idealmente nas primeiras 12–24h)'],
    devNote: 'Triagens: Teste do Pezinho (3º–5º dia), Coraçãozinho (24–48h), Olhinho, Orelhinha e Linguinha.',
  },
  {
    age: '2 meses',
    vaccines: [
      'Penta (DTP+Hib+HB) — 1ª dose',
      'VIP (Polio inativada) — 1ª dose',
      'Pneumocócica 20 (VPC20) — 1ª dose (substituindo VPC10 no SUS)',
      'Rotavírus (VORH) — 1ª dose',
    ],
    devNote: 'Sorriso social, acompanha objeto na linha média, sustenta parcialmente a cabeça em prono.',
    highlight: 'Rotavírus 1ª dose: janela ampliada de 1m15d até 11m29d (NT 193/2024 / PNI 2026).',
  },
  {
    age: '3 meses',
    vaccines: ['Meningocócica C — 1ª dose'],
    devNote: 'Firma melhor a cabeça, junta as mãos na linha média e vocaliza sons.',
  },
  {
    age: '4 meses',
    vaccines: [
      'Penta — 2ª dose',
      'VIP (Polio inativada) — 2ª dose',
      'Pneumocócica 20 (VPC20) — esquema 2+1. Na fase de transição, o PNI prevê VPC10 na 2ª dose aos 4 meses e VPC20 no reforço. Conferir a orientação local.',
      'Rotavírus (VORH) — 2ª dose',
    ],
    devNote: 'Sustento cefálico firme, leva objetos à boca, ri alto.',
    highlight: 'Rotavírus 2ª dose: janela ampliada de 3m15d até 23m29d (intervalo mínimo de 30 dias).',
  },
  {
    age: '5 meses',
    vaccines: ['Meningocócica C — 2ª dose'],
    devNote: 'Rola, busca objetos com as mãos e responde ao chamado.',
    highlight: 'Pegadinha clássica: não esquecer a 2ª dose de Meningo C aos 5 meses!',
  },
  {
    age: '6 meses',
    vaccines: ['Penta — 3ª dose', 'VIP (Polio inativada) — 3ª dose', 'Influenza anual até 5 anos, 11 meses e 29 dias. Na primeira vacinação, duas doses com 30 dias de intervalo.', 'Covid-19 — 1ª dose (Comirnaty)'],
    devNote: 'Início da introdução alimentar oportuna; senta com apoio e transfere objetos entre as mãos.',
  },
  {
    age: '7 meses',
    vaccines: ['Covid-19 — 2ª dose (Comirnaty)'],
    devNote: '',
  },
  {
    age: '9 meses',
    vaccines: ['Febre Amarela — 1ª dose', 'Covid-19 — 3ª dose (Comirnaty)'],
    devNote: 'Senta sem apoio, inicia pinça inferior, estranha desconhecidos, balbucia sílabas.',
  },
  {
    age: '12 meses',
    vaccines: [
      'Tríplice Viral (SCR) — 1ª dose',
      'Pneumocócica 20 (VPC20) — reforço (esquema 2+1)',
      'Meningocócica ACWY — reforço (atualização PNI substituindo Meningo C aos 12m)',
    ],
    devNote: 'Pinça superior (polegar-indicador), dá primeiros passos com apoio, primeiras palavras com sentido.',
    highlight: 'PNI 2026: reforço de 12 meses atualizado para Meningo ACWY + Pneumo 20.',
  },
  {
    age: '15 meses',
    vaccines: [
      'DTP — 1º reforço',
      'VIP (Polio inativada) — reforço (esquema 100% VIP, sem VOP gotinha na rotina)',
      'Hepatite A — dose única',
      'Tríplice viral (SCR) — 2ª dose',
      'Varicela — 1ª dose. Tetraviral se indisponível a varicela monovalente.',
    ],
    devNote: 'Anda sozinho com mais segurança, aponta o que deseja, fala algumas palavras isoladas.',
  },
  {
    age: '4 anos',
    vaccines: ['DTP — 2º reforço', 'VIP (Polio inativada) — 2º reforço', 'Febre Amarela — reforço', 'Varicela — 2ª dose'],
    devNote: 'Forma frases completas, brinca com outras crianças, veste-se com pouca ajuda.',
  },
];
