export type AgeUnit = 'days' | 'months' | 'years';

export interface PatientAge {
  value: number;
  unit: AgeUnit;
}

export function parseAge(input: string, unit: AgeUnit): PatientAge | null {
  const text = input.trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < 0) return null;
  if (unit === 'days' && value > 365) return null;
  if (unit === 'months' && value > 240) return null;
  if (unit === 'years' && value > 18) return null;
  return { value, unit };
}

export function ageToDays(age: PatientAge): number {
  if (age.unit === 'days') return age.value;
  if (age.unit === 'months') return age.value * 30.4375;
  return age.value * 365.25;
}

export function ageToMonths(age: PatientAge): number {
  if (age.unit === 'months') return age.value;
  if (age.unit === 'years') return age.value * 12;
  return age.value / 30.4375;
}

export function isNeonatalAge(age: PatientAge): boolean {
  if (age.unit === 'days') return age.value <= 28;
  return age.value === 0;
}

export function formatExactAge(age: PatientAge): string {
  if (age.unit === 'days') {
    const base = age.value === 1 ? '1 dia' : `${age.value} dias`;
    return age.value <= 28 ? `${base} (RN)` : base;
  }
  if (age.unit === 'months') {
    if (age.value === 0) return '0 meses (RN)';
    const base = age.value === 1 ? '1 mês' : `${age.value} meses`;
    if (age.value >= 24) {
      const yrs = Math.floor(age.value / 12);
      const rem = age.value % 12;
      return rem === 0 ? `${base} (${yrs} anos)` : `${base} (${yrs}a ${rem}m)`;
    }
    return base;
  }
  if (age.value === 0) return '0 anos (RN)';
  return age.value === 1 ? '1 ano' : `${age.value} anos`;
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

export interface PlausibilityResult {
  plausible: boolean;
  minKg: number;
  maxKg: number;
  message?: string;
}

/**
 * Generous clinical plausibility guard to catch typos (e.g., 120 kg for a 2-year-old)
 * without silently masking extreme weights behind adult dose caps.
 */
export function checkWeightAgePlausibility(kg: number, age: PatientAge): PlausibilityResult {
  if (!validWeight(kg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  const months = ageToMonths(age);

  let minKg = 22;
  let maxKg = 120;
  if (isNeonatalAge(age)) {
    minKg = 0.5;
    maxKg = 6.5;
  } else if (months < 6) {
    minKg = 2.0;
    maxKg = 12.5;
  } else if (months < 12) {
    minKg = 4.0;
    maxKg = 17;
  } else if (months < 24) {
    minKg = 5.5;
    maxKg = 23;
  } else if (months < 60) {
    minKg = 7.5;
    maxKg = 38;
  } else if (months < 108) {
    minKg = 11;
    maxKg = 65;
  } else if (months < 144) {
    minKg = 16;
    maxKg = 95;
  }

  if (kg < minKg || kg > maxKg) {
    return {
      plausible: false,
      minKg,
      maxKg,
      message: `${formatWeight(kg)} kg está fora da faixa esperada (${formatWeight(minKg)}–${formatWeight(maxKg)} kg) para ${formatExactAge(age)}. Confirme se não houve erro de digitação antes de liberar os cálculos.`,
    };
  }
  return { plausible: true, minKg, maxKg };
}

export type DrugCategory =
  | 'Todas'
  | 'Antibióticos'
  | 'Antifúngicos'
  | 'Antiparasitários'
  | 'Sintomáticos'
  | 'Respiratório'
  | 'Emergência';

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
  cefaclor?: '250' | '375';
  ibu: '100' | '50';
  pred: '3' | '1';
}

function ivermectinDoseForWeight(kg: number): { label: string; detailMg: string } {
  if (kg <= 24) return { label: '½ comprimido (3 mg)', detailMg: '3 mg (tabela oficial 15–24 kg)' };
  if (kg <= 35) return { label: '1 comprimido (6 mg)', detailMg: '6 mg (tabela oficial 25–35 kg)' };
  if (kg <= 50) return { label: '1½ comprimido (9 mg)', detailMg: '9 mg (tabela oficial 36–50 kg)' };
  if (kg <= 65) return { label: '2 comprimidos (12 mg)', detailMg: '12 mg (tabela oficial 51–65 kg)' };
  if (kg <= 79) return { label: '2½ comprimidos (15 mg)', detailMg: '15 mg (tabela oficial 66–79 kg)' };
  const targetMg = Math.round(kg * 0.2);
  const halfTabs = Math.round((targetMg / 6) * 2) / 2;
  return {
    label: `${formatPt(halfTabs, halfTabs % 1 === 0 ? 0 : 1)} comprimidos (~${targetMg} mg)`,
    detailMg: `${targetMg} mg (200 mcg/kg para > 79 kg — conferir arredondamento em comprimidos de 6 mg)`,
  };
}

export function computePediatricDoses(
  rawKg: number,
  age: PatientAge,
  prefs: ConcentrationPrefs
): DrugDoseResult[] {
  if (!validWeight(rawKg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  const kg = rawKg;

  // Fail-closed boundary: newborns (0–28 days) or < 3 kg require dedicated neonatal protocol
  if (isNeonatalAge(age) || kg < 3) return [];

  const cefaclorConc = prefs.cefaclor ?? '250';
  if (
    !['250', '400'].includes(prefs.amox) ||
    !['250', '375'].includes(cefaclorConc) ||
    !['50', '100'].includes(prefs.ibu) ||
    !['1', '3'].includes(prefs.pred)
  ) {
    throw new RangeError('Confirme a concentração do frasco.');
  }

  const ageMonths = ageToMonths(age);
  const under2Months = ageMonths < 2;
  const under3Months = ageMonths < 3;
  const under6Months = ageMonths < 6;
  const under1Year = ageMonths < 12;
  const under2Years = ageMonths < 24;
  const under5Years = ageMonths < 60;

  // ==================== ANTIBIÓTICOS ====================
  const amoxMgPerMl = Number(prefs.amox) / 5; // 250/5=50 mg/mL; 400/5=80 mg/mL
  const amox50MgDose = Math.min(500, (kg * 50) / 3);
  const amox50Ml = amox50MgDose / amoxMgPerMl;
  const amox90MgDose = Math.min(1000, (kg * 90) / 2);
  const amox90Ml = amox90MgDose / amoxMgPerMl;

  // Amoxicilina + Clavulanato 400 + 57 mg / 5 mL (80 mg/mL amoxicilina)
  const amoxClavMgDose = Math.min(875, (kg * 45) / 2);
  const amoxClavMl = amoxClavMgDose / 80;

  // Sulfametoxazol + Trimetoprima 200 + 40 mg / 5 mL (8 mg/mL de TMP)
  const smxTmpLowMgDose = Math.min(160, (kg * 6) / 2); // 6 mg/kg/dia TMP
  const smxTmpHighMgDose = Math.min(160, (kg * 8) / 2); // 8 mg/kg/dia TMP
  const smxTmpLowMl = smxTmpLowMgDose / 8;
  const smxTmpHighMl = smxTmpHighMgDose / 8;

  // Cefalexina 250 mg / 5 mL (50 mg/mL)
  const cefalexina25MgDose = Math.min(500, (kg * 25) / 4);
  const cefalexina50MgDose = Math.min(500, (kg * 50) / 4);
  const cefalexina25Ml = cefalexina25MgDose / 50;
  const cefalexina50Ml = cefalexina50MgDose / 50;

  // Cefaclor 250 mg / 5 mL (50 mg/mL) OU 375 mg / 5 mL (75 mg/mL) — bula máx 1 g/dia
  const cefaclorMgPerMl = Number(cefaclorConc) / 5;
  const cefaclor20MgDose = Math.min(1000 / 3, (kg * 20) / 3);
  const cefaclor40MgDose = Math.min(1000 / 3, (kg * 40) / 3);
  const cefaclor20Ml = cefaclor20MgDose / cefaclorMgPerMl;
  const cefaclor40Ml = cefaclor40MgDose / cefaclorMgPerMl;

  // Azitromicina 200 mg / 5 mL (40 mg/mL)
  const azitroMg = Math.min(500, kg * 10);
  const azitroMl = azitroMg / 40;

  // Ceftriaxona EV/IM
  const ceftri50 = Math.min(2000, Math.round(kg * 50));
  const ceftri100 = Math.min(4000, Math.round(kg * 100));

  // Ceftazidima EV/IM (> 2 meses: 100 mg/kg/dia 8/8h; grave/Pseudomonas/meningite 150 mg/kg/dia 8/8h; máx 6 g/dia)
  const ceftaz100Dose = Math.min(2000, Math.round((kg * 100) / 3));
  const ceftaz150Dose = Math.min(2000, Math.round((kg * 150) / 3));

  // ==================== ANTIFÚNGICOS ====================
  const fluco3Mg = Math.min(400, Math.round(kg * 3));
  const fluco6Mg = Math.min(400, Math.round(kg * 6));
  const fluco12Mg = Math.min(800, Math.round(kg * 12));

  const grisLowMg = Math.min(1000, Math.round(kg * 15));
  const grisHighMg = Math.min(1000, Math.round(kg * 20));

  // ==================== ANTIPARASITÁRIOS ====================
  const iverm = ivermectinDoseForWeight(kg);

  // Metronidazol (Benzoilmetronidazol 40 mg/mL = 25 mg/mL de metronidazol base)
  const metroGiardiaMgDose = Math.min(250, (kg * 15) / 3);
  const metroGiardiaMl = metroGiardiaMgDose / 25;
  const metroAmebaMgDose = Math.min(750, (kg * 40) / 3);
  const metroAmebaMl = metroAmebaMgDose / 25;

  // Nitazoxanida 20 mg/mL (7,5 mg/kg/dose = 0,375 mL/kg/dose 12/12h por 3 dias, máx 500 mg/dose)
  const nitazoMgDose = Math.min(500, kg * 7.5);
  const nitazoMl = nitazoMgDose / 20;

  // ==================== SINTOMÁTICOS ====================
  // SBP, Abordagem da febre aguda em pediatria — sempre em mL (gotas/mL variam por fabricante)
  const dipironaMg = Math.min(1000, kg * 15);
  const dipironaMaxDayMg = Math.min(4000, Math.round(dipironaMg * 4));
  const paraLow = Math.min(500, kg * 10);
  const paraHigh = Math.min(750, kg * 15);
  const paraMaxDayMg = Math.min(4000, Math.round(kg * 75));
  const ibuMgDose = Math.min(400, kg * 10);
  const ibuMaxDayMg = Math.min(1200, Math.round(kg * 40));

  // Ondansetrona VO/EV
  const ondaCap = kg < 40 ? 4 : 8;
  const ondaMg = Math.min(ondaCap, kg * 0.15);

  // ==================== RESPIRATÓRIO ====================
  const predMgPerMl = prefs.pred === '1' ? 1 : 3;
  const predMg = Math.min(60, kg * 1);
  const predMl = predMg / predMgPerMl;

  // Dexametasona (Crupe): 0,6 mg/kg dose única (teto usual 10 mg pela SBP/AAP)
  const dexaMg = Math.min(10, kg * 0.6);

  const salbJatos = kg < 20 ? '2–4 jatos' : '4–6 jatos';

  // ==================== EMERGÊNCIA ====================
  // Adrenalina RCP (1:10.000 -> 0,1 mg/mL): 2 casas decimais para precisão em lactentes pequenos (ex.: 3,4 kg -> 0,34 mL)
  const adrRcpMl = Math.min(10, kg * 0.1);
  const adrRcpMg = adrRcpMl * 0.1;

  // Adrenalina Anafilaxia (1:1.000 pura -> 1 mg/mL)
  const adrAnafMl = kg * 0.01;

  const doses: DrugDoseResult[] = [
    // --- Antibióticos ---
    {
      id: 'amox',
      category: 'Antibióticos',
      name: 'Amoxicilina suspensão oral',
      presentation: prefs.amox === '400' ? '400 mg / 5 mL (80 mg/mL)' : '250 mg / 5 mL (50 mg/mL)',
      primaryDose: `${formatPt(amox50Ml)} mL VO 8/8h`,
      detail: `Regime padrão 50 mg/kg/dia (teto 500 mg/dose): ${Math.round(amox50MgDose)} mg (${formatPt(amox50Ml)} mL) 8/8h • Dose alta / OMA / PAC 90 mg/kg/dia (teto 1.000 mg/dose): ${Math.round(amox90MgDose)} mg (${formatPt(amox90Ml)} mL) 12/12h no frasco selecionado (${prefs.amox} mg/5 mL).`,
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
      detail: `45 mg/kg/dia (componente amoxicilina): ${Math.round(amoxClavMgDose)} mg/dose 12/12h (teto 875 mg/dose). Administrar junto às refeições.`,
      warning: under3Months
        ? 'Evitar apresentação 400 mg/5 mL em < 3 meses (risco de excesso de clavulanato/diarreia — usar protocolo específico).'
        : undefined,
    },
    {
      id: 'smx_tmp',
      category: 'Antibióticos',
      name: 'Sulfametoxazol + Trimetoprima (SMX-TMP)',
      presentation: '200 mg SMX + 40 mg TMP / 5 mL (8 mg/mL de TMP)',
      primaryDose: `${formatPt(smxTmpLowMl)}–${formatPt(smxTmpHighMl)} mL VO 12/12h`,
      detail: `Infecções habituais / ITU (6–8 mg/kg/dia de TMP): ${Math.round(smxTmpLowMgDose)}–${Math.round(smxTmpHighMgDose)} mg de TMP/dose 12/12h (teto habitual 160 mg TMP / 800 mg SMX = 20 mL/dose). Infecções graves / MRSA comunitário (8–12 mg/kg/dia de TMP): confirmar teto e esquema no protocolo local.`,
      warning: under2Months
        ? 'Contraindicado em < 2 meses (risco de hiperbilirrubinemia/kernicterus).'
        : undefined,
    },
    {
      id: 'cefalexina',
      category: 'Antibióticos',
      name: 'Cefalexina suspensão oral',
      presentation: '250 mg / 5 mL (50 mg/mL)',
      primaryDose: `${formatPt(cefalexina50Ml)} mL VO 6/6h`,
      detail: `Regime habitual pele/ITU 50 mg/kg/dia (teto usual 500 mg/dose): ${Math.round(cefalexina50MgDose)} mg (${formatPt(cefalexina50Ml)} mL) 6/6h • Quadros leves 25 mg/kg/dia: ${Math.round(cefalexina25MgDose)} mg (${formatPt(cefalexina25Ml)} mL) 6/6h • Infecções graves até 100 mg/kg/dia (máx 4 g/dia).`,
    },
    {
      id: 'cefaclor',
      category: 'Antibióticos',
      name: 'Cefaclor suspensão oral',
      presentation: cefaclorConc === '375' ? '375 mg / 5 mL (75 mg/mL)' : '250 mg / 5 mL (50 mg/mL)',
      primaryDose: `${formatPt(cefaclor20Ml)} mL VO 8/8h`,
      detail: `Regime usual 20 mg/kg/dia: ${Math.round(cefaclor20MgDose)} mg (${formatPt(cefaclor20Ml)} mL) 8/8h • Otite média / quadros mais graves 40 mg/kg/dia: ${Math.round(cefaclor40MgDose)} mg (${formatPt(cefaclor40Ml)} mL) 8/8h no frasco selecionado (${cefaclorConc} mg/5 mL). Teto de bula: 1 g/dia.`,
      concentrationOptions: [
        { id: '250', label: '250 mg/5 mL' },
        { id: '375', label: '375 mg/5 mL' },
      ],
      selectedConcentrationId: cefaclorConc,
    },
    {
      id: 'azitro',
      category: 'Antibióticos',
      name: 'Azitromicina suspensão',
      presentation: '200 mg / 5 mL (40 mg/mL)',
      primaryDose: `${formatPt(azitroMl)} mL VO 1x/dia`,
      detail: `10 mg/kg/dia (${Math.round(azitroMg)} mg/dia, teto 500 mg/dia) por 3 a 5 dias conforme indicação.${under2Months ? ' Atenção em < 2 meses: risco de estenose hipertrófica de piloro (confirmar indicação estrita, ex.: coqueluche).' : ''}`,
    },
    {
      id: 'ceftriaxona',
      category: 'Antibióticos',
      name: 'Ceftriaxona',
      presentation: 'EV ou IM',
      primaryDose: `${ceftri50} mg/dia (50 mg/kg/d)`,
      detail: `Infecções habituais 50 mg/kg/dia 1x/dia (teto 2 g/d): ${ceftri50} mg • Meningite / sepse 100 mg/kg/dia dividido 12/12h (teto 4 g/d): ${ceftri100} mg/dia. NÃO administrar simultaneamente na mesma via com soluções contendo cálcio IV/NPT.${under3Months ? ' Atenção em lactentes jovens (< 3m): contraindicação se hiperbilirrubinemia ou idade pós-concepcional ≤ 41 semanas (seguir protocolo institucional).' : ''}`,
    },
    {
      id: 'ceftazidima',
      category: 'Antibióticos',
      name: 'Ceftazidima',
      presentation: 'EV ou IM (cefalosporina 3ª geração antipseudomonas)',
      primaryDose: `${ceftaz100Dose} mg EV 8/8h`,
      detail: `Regime habitual hospitalar 100 mg/kg/dia 8/8h: ${ceftaz100Dose} mg/dose • Infecções graves / Pseudomonas / neutropenia febril / meningite 150 mg/kg/dia 8/8h: ${ceftaz150Dose} mg/dose (teto 2 g/dose = 6 g/dia). Ajustar em disfunção renal.`,
      warning: under2Months
        ? 'Lactentes < 2 meses usam esquema reduzido (25–60 mg/kg/dia 12/12h) por meia-vida prolongada — conferir protocolo hospitalar.'
        : undefined,
    },

    // --- Antifúngicos ---
    {
      id: 'fluconazol',
      category: 'Antifúngicos',
      name: 'Fluconazol',
      presentation: 'VO (suspensão / cápsula) ou EV (2 mg/mL)',
      primaryDose: `${fluco6Mg} mg 1x/dia (6 mg/kg)`,
      detail: `Candidíase orofaríngea: ataque 6 mg/kg (${fluco6Mg} mg) no D1 e manutenção 3 mg/kg/dia (${fluco3Mg} mg/d, teto 400 mg/d) • Candidíase invasiva / criptococose: 6–12 mg/kg/dia (${fluco6Mg}–${fluco12Mg} mg/d, teto 400–800 mg/d) • Tinea capitis (SBP): 6 mg/kg/dia por 3–6 sem. Conferir função renal e interações.`,
    },
    {
      id: 'nistatina',
      category: 'Antifúngicos',
      name: 'Nistatina suspensão oral',
      presentation: '100.000 UI / mL (candidíase oral / "sapinho")',
      primaryDose: under1Year ? '1–2 mL VO 6/6h' : '1–6 mL VO 6/6h',
      detail: under1Year
        ? 'Lactentes: 1 a 2 mL (100.000–200.000 UI) 4x/dia, metade em cada lado da boca. Manter por 48h após resolução das placas.'
        : 'Crianças: 1 a 6 mL (100.000–600.000 UI) 4x/dia; manter em contato com a mucosa oral antes de engolir. Continuar 48h após resolução.',
    },
    {
      id: 'miconazol_oral',
      category: 'Antifúngicos',
      name: 'Miconazol gel oral',
      presentation: '20 mg / g (uso tópico na mucosa oral)',
      primaryDose: under2Years ? '1,25 mL (¼ colher) 4x/dia' : '2,5 mL (½ colher) 4x/dia',
      detail:
        'Aplicar em pequenas porções sobre as lesões após as refeições (nunca no fundo da garganta). Manter por pelo menos 1 semana após desaparecimento dos sintomas.',
      warning: under6Months
        ? 'Contraindicado em < 6 meses pelo risco de engasgo/asfixia — preferir Nistatina suspensão oral.'
        : undefined,
    },
    {
      id: 'griseofulvina',
      category: 'Antifúngicos',
      name: 'Griseofulvina (Tinea capitis)',
      presentation: 'Comprimido 500 mg (1ª escolha SBP na Tinea capitis)',
      primaryDose: `${grisLowMg}–${grisHighMg} mg VO 1x/dia`,
      detail: `15–20 mg/kg/dia VO (teto 1.000 mg/dia para ≥ 50 kg) por ~8 semanas, ingerida com refeições gordurosas para melhor absorção (SBP).`,
      warning: under2Years
        ? 'Indicação pediátrica habitual a partir de 2 anos — em < 2 anos conferir protocolo dermatológico.'
        : undefined,
    },

    // --- Antiparasitários ---
    {
      id: 'ivermectina',
      category: 'Antiparasitários',
      name: 'Ivermectina',
      presentation: 'Comprimido 6 mg (escabiose, pediculose, estrongiloidíase, larva migrans)',
      primaryDose: `${iverm.label} dose única`,
      detail: `${iverm.detailMg} (~200 mcg/kg VO dose única com água). Na escabiose, repetir após 7–14 dias e tratar contactantes.`,
      warning:
        kg < 15 || under5Years
          ? 'Contraindicada em < 15 kg ou < 5 anos (bula / SBP). Na escabiose, preferir Permetrina loção 5% (≥ 2 meses).'
          : undefined,
    },
    {
      id: 'albendazol',
      category: 'Antiparasitários',
      name: 'Albendazol suspensão oral',
      presentation: '400 mg / 10 mL (40 mg/mL)',
      primaryDose: under2Years ? '5,0 mL (200 mg) VO' : '10,0 mL (400 mg) VO',
      detail: under2Years
        ? '12–23 meses (SBP / OMS): 200 mg (5 mL) VO dose única em helmintíases. Atenção: bula nacional frequentemente restringe o uso a ≥ 2 anos — conferir protocolo local.'
        : '≥ 2 anos: ascaridíase, enterobíase e ancilostomíase 400 mg (10 mL) VO dose única (repetir em 14d na enterobíase) • Giardíase 400 mg 1x/dia por 5 dias • Larva migrans 400 mg/dia por 3–5 dias.',
      warning: under1Year ? 'Contraindicado em < 1 ano de idade.' : undefined,
    },
    {
      id: 'mebendazol',
      category: 'Antiparasitários',
      name: 'Mebendazol suspensão oral',
      presentation: '100 mg / 5 mL (20 mg/mL)',
      primaryDose: '5,0 mL (100 mg) VO 12/12h',
      detail:
        'Helmintíases (ascaridíase, tricuríase, ancilostomíase): 100 mg (5 mL) 12/12h por 3 dias • Enterobíase: 100 mg (5 mL) dose única, repetir em 2 semanas.',
      warning: under2Years
        ? 'Uso habitual em bula a partir de 2 anos (relato raro de convulsões em lactentes; em 1–2 anos conferir protocolo local).'
        : undefined,
    },
    {
      id: 'metronidazol',
      category: 'Antiparasitários',
      name: 'Metronidazol (Benzoilmetronidazol)',
      presentation: '40 mg/mL de benzoilmetronidazol (= 25 mg/mL de metronidazol base)',
      primaryDose: `${formatPt(metroGiardiaMl)} mL VO 8/8h`,
      detail: `Giardíase (15 mg/kg/dia base, teto 250 mg/dose): ${Math.round(metroGiardiaMgDose)} mg (${formatPt(metroGiardiaMl)} mL) 8/8h por 5–7 dias • Amebíase invasiva (35–50 mg/kg/dia, calc. 40 mg/kg/d, teto 750 mg/dose): ${Math.round(metroAmebaMgDose)} mg (${formatPt(metroAmebaMl)} mL) 8/8h por 7–10 dias. Volume já calculado pela equivalência real de 25 mg/mL de metronidazol base.`,
    },
    {
      id: 'nitazoxanida',
      category: 'Antiparasitários',
      name: 'Nitazoxanida suspensão oral',
      presentation: '20 mg / mL (pó para suspensão oral — bula Brasil por peso)',
      primaryDose: `${formatPt(nitazoMl)} mL VO 12/12h`,
      detail: `7,5 mg/kg/dose (0,375 mL/kg/dose): ${Math.round(nitazoMgDose)} mg (${formatPt(nitazoMl)} mL) 12/12h por 3 dias junto às refeições (teto 500 mg = 25 mL/dose). Pode causar urina amarelo-esverdeada.`,
      warning: under1Year ? 'Contraindicada em menores de 1 ano de idade (bula / SBP).' : undefined,
    },
    {
      id: 'permetrina',
      category: 'Antiparasitários',
      name: 'Permetrina loção 5% (Escabiose)',
      presentation: 'Loção / creme 5% — 1ª escolha SBP (uso tópico)',
      primaryDose: 'Aplicação tópica noturna',
      detail:
        'Aplicar em toda a pele à noite (em lactentes e crianças pequenas incluir couro cabeludo e face, poupando olhos/boca), deixar 8–14 horas, lavar pela manhã e repetir em 7 dias. Tratar contactantes e higienizar roupas.',
      warning: under2Months
        ? 'Indicação SBP a partir de 2 meses de idade — em < 2 meses avaliar alternativa tópica (ex.: enxofre precipitado) conforme protocolo.'
        : undefined,
    },

    // --- Sintomáticos ---
    {
      id: 'dipirona',
      category: 'Sintomáticos',
      name: 'Dipirona oral',
      presentation: '500 mg/mL',
      primaryDose: `${formatPt(dipironaMg / 500, 2)} mL VO por dose`,
      detail: `15 mg/kg/dose (${formatPt(dipironaMg)} mg) a cada 6–8 h. Teto por dose: 1.000 mg • Teto diário (máx 4 doses/dia): ${dipironaMaxDayMg} mg/dia. Conferir bula.`,
      warning: under3Months || kg <= 5 ? 'Fora da referência usada para dipirona (a partir de 3 meses e acima de 5 kg).' : undefined,
    },
    {
      id: 'paracetamol',
      category: 'Sintomáticos',
      name: 'Paracetamol oral',
      presentation: '200 mg/mL',
      primaryDose: `${formatPt(paraLow / 200, 2)}–${formatPt(paraHigh / 200, 2)} mL VO por dose`,
      detail: `10–15 mg/kg/dose (${formatPt(paraLow)}–${formatPt(paraHigh)} mg) a cada 6 h. Teto por dose: 750 mg • Teto diário calculado (75 mg/kg/dia, máx 4 g/dia): ${paraMaxDayMg} mg/dia.`,
      warning: kg <= 3 ? 'Peso fora da referência utilizada. Conferir o protocolo da unidade.' : undefined,
    },
    {
      id: 'ibuprofeno',
      category: 'Sintomáticos',
      name: 'Ibuprofeno oral',
      presentation: `${prefs.ibu} mg/mL`,
      primaryDose: `${formatPt(ibuMgDose / Number(prefs.ibu), 2)} mL VO por dose`,
      detail: `10 mg/kg/dose (${formatPt(ibuMgDose)} mg) a cada 6–8 h no frasco de ${prefs.ibu} mg/mL. Teto por dose: 400 mg • Teto diário (40 mg/kg/dia, máx 1.200 mg/dia): ${ibuMaxDayMg} mg/dia. Evitar em suspeita de dengue ou desidratação.`,
      warning: under6Months || kg <= 5 ? 'Fora da referência usada para ibuprofeno (a partir de 6 meses e acima de 5 kg).' : undefined,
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
      primaryDose: `${formatPt(ondaMg, 2)} mg dose única`,
      detail: `0,15 mg/kg/dose (teto pediátrico usual 4 mg para < 40 kg; até 8 mg em ≥ 40 kg) — útil para viabilizar TRO em vômitos persistentes.`,
      warning: under6Months ? 'Uso em < 6 meses requer critério médico rigoroso.' : undefined,
    },

    // --- Respiratório ---
    {
      id: 'prednisolona',
      category: 'Respiratório',
      name: 'Prednisolona solução oral',
      presentation: prefs.pred === '1' ? '1 mg / mL' : '3 mg / mL',
      primaryDose: `${formatPt(predMl)} mL VO 1x/dia`,
      detail: `1 mg/kg/dia (${Math.round(predMg)} mg/dia) no frasco de ${prefs.pred} mg/mL. Crise de asma: 1–2 mg/kg/dia por 3–5 dias (teto 40–60 mg/dia).`,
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
      detail: `0,6 mg/kg dose única (crupe leve pode usar 0,15–0,6 mg/kg) • Teto aplicado: 10 mg (conforme SBP/AAP para crupe).`,
    },
    {
      id: 'salbutamol',
      category: 'Respiratório',
      name: 'Salbutamol spray (Aerossol)',
      presentation: '100 mcg / jato + espaçador',
      primaryDose: `${salbJatos} a cada 20 min`,
      detail: `Até 3 ciclos na 1ª hora em crise de asma. Não indicar de rotina na bronquiolite viral aguda típica (SBP).`,
    },

    // --- Emergência ---
    {
      id: 'adrenalina_rcp',
      category: 'Emergência',
      name: 'Adrenalina RCP (1:10.000)',
      presentation: '0,1 mg/mL (ampola pronta 0,1 mg/mL OU 1 mL da 1 mg/mL + 9 mL SF 0,9%)',
      primaryDose: `${formatPt(adrRcpMl, 2)} mL IV/IO`,
      detail: `0,01 mg/kg (${formatPt(adrRcpMg, 3)} mg = ${formatPt(adrRcpMl, 2)} mL da solução 0,1 mg/mL) a cada 3–5 min • Teto 10 mL (1 mg).`,
    },
    {
      id: 'adrenalina_anafilaxia',
      category: 'Emergência',
      name: 'Adrenalina Anafilaxia (1:1.000)',
      presentation: '1 mg/mL sem diluir — IM vasto lateral da coxa',
      primaryDose: adrAnafMl <= 0.3 ? `${formatPt(adrAnafMl, 2)} mL IM` : 'Ver limites por estágio puberal',
      detail: `0,01 mg/kg IM. Pré-púberes até 0,3 mg (${formatPt(Math.min(0.3, adrAnafMl), 2)} mL para este peso). Adolescentes até 0,5 mg (${formatPt(Math.min(0.5, adrAnafMl), 2)} mL para este peso). Repetir a cada 5–15 min se necessário.`,
    },
  ];
  return doses.map((d) =>
    d.warning
      ? { ...d, primaryDose: 'Cálculo bloqueado', detail: 'Consultar protocolo específico para a idade e o peso.' }
      : d
  );
}

export interface PalsReference {
  totCuffedLabel: string;
  totNote: string;
  defibFirstJ: number;
  defibSecondJ: number;
  sg10Ml: number;
  sg10Grams: number;
}

/**
 * Pure testable PALS quick reference (rendered strictly in Emergência tab, > 28 days & >= 3 kg).
 */
export function computePalsReference(rawKg: number, age: PatientAge): PalsReference | null {
  if (!validWeight(rawKg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  if (isNeonatalAge(age) || rawKg < 3) return null;

  const months = ageToMonths(age);
  const years = months / 12;

  let totCuffedLabel = '3,0–3,5 mm';
  let totNote = 'Lactente < 1 ano';
  if (months >= 24) {
    const rawMm = Math.min(7.5, 3.5 + years / 4);
    const roundedHalf = Math.round(rawMm * 2) / 2;
    totCuffedLabel = `${formatPt(roundedHalf, 1)} mm`;
    totNote = `Fórmula 3,5 + (idade ÷ 4) • ter 0,5 mm acima e abaixo`;
  } else if (months >= 12) {
    totCuffedLabel = '3,5–4,0 mm';
    totNote = 'Criança 1–2 anos • ter 0,5 mm acima e abaixo';
  }

  const sg10Ml = Math.min(250, Number((rawKg * 2).toFixed(1)));
  const sg10Grams = Number((sg10Ml * 0.1).toFixed(2));

  return {
    totCuffedLabel,
    totNote,
    defibFirstJ: Math.min(200, Math.round(rawKg * 2)),
    defibSecondJ: Math.min(360, Math.round(rawKg * 4)),
    sg10Ml,
    sg10Grams,
  };
}

export interface HydrationResult {
  applicable: boolean;
  neonatalWarning?: string;
  highWeightNote?: string;
  dailyMl: number;
  hourlyMl: number;
  macroDropsPerMin: number;
  formulaNote: string;
  planoBMinMl: number;
  planoBMaxMl: number;
  planoCFase1Ml: number;
  planoCFase2Ml: number;
  planoCUnder1Year: boolean;
  planoCCardioStartMl: number;
}

/**
 * Holliday-Segar maintenance fluid calculator with strict neonatal safety guard.
 * Separating Holliday-Segar lock from Plano B / Plano C so MS diarrhea plans remain accessible.
 */
export function computeHydration(rawKg: number, age: PatientAge): HydrationResult {
  if (!validWeight(rawKg)) throw new RangeError('Informe um peso válido de 0,5 a 120 kg.');
  const kg = rawKg;
  const months = ageToMonths(age);

  const planoBMinMl = Math.min(4000, Math.round(kg * 50));
  const planoBMaxMl = Math.min(4000, Math.round(kg * 100));
  const planoCFase1Ml = Math.round(kg * 30);
  const planoCFase2Ml = Math.round(kg * 70);
  const planoCCardioStartMl = Math.round(kg * 10);
  const planoCUnder1Year = months < 12;

  if (isNeonatalAge(age) || kg < 3) {
    return {
      applicable: false,
      neonatalWarning:
        'Holliday-Segar NÃO deve ser aplicado a recém-nascidos (0–28 dias) ou pacientes < 3 kg. No período neonatal, a oferta hídrica depende da idade gestacional, peso de nascimento e dias de vida (ex.: RNT costuma iniciar em 60–80 mL/kg/dia no D1 com progressão diária conforme peso, diurese e natremia — seguir protocolo de Neonatologia).',
      dailyMl: 0,
      hourlyMl: 0,
      macroDropsPerMin: 0,
      formulaNote: '',
      planoBMinMl,
      planoBMaxMl,
      planoCFase1Ml,
      planoCFase2Ml,
      planoCUnder1Year,
      planoCCardioStartMl,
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
    highWeightNote:
      kg > 50
        ? 'Atenção (> 50 kg / adolescente / obesidade): muitos protocolos aplicam teto de manutenção em 2.400–2.500 mL/24h ou peso ideal/ajustado — conferir protocolo local.'
        : undefined,
    dailyMl: Math.round(dailyMl),
    hourlyMl,
    macroDropsPerMin: Math.round(hourlyMl / 3), // equipo macrogotas padrão: 20 gotas/mL
    formulaNote,
    planoBMinMl,
    planoBMaxMl,
    planoCFase1Ml,
    planoCFase2Ml,
    planoCUnder1Year,
    planoCCardioStartMl,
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

export type ApgarMinute = '1º minuto' | '5º minuto' | '10º minuto';

export interface ClinicalScoreDefinition {
  id: 'westley' | 'wdf' | 'silverman' | 'apgar' | 'glasgow';
  shortName: string;
  title: string;
  subtitle: string;
  criteria: ScoreCriterion[];
  interpret: (total: number, minuteLabel?: ApgarMinute) => ScoreInterpretation;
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
            'Dexametasona VO dose única (0,15–0,6 mg/kg, teto 10 mg). Observar resposta clínica, orientar sinais de alarme e hidratação.',
        };
      }
      if (total <= 7) {
        return {
          severity: 'warn',
          title: `Crupe Moderado (${total}/17)`,
          conduct:
            'Dexametasona 0,6 mg/kg (teto 10 mg) + nebulização com adrenalina 1 mg/mL pura (0,5 mL/kg, máx 5 mL). Observar por 2–4h após adrenalina pelo risco de efeito rebote.',
        };
      }
      return {
        severity: 'danger',
        title: `Crupe Grave / Risco de Insuficiência Respiratória (${total}/17)`,
        conduct:
          'Sala de emergência: O2, adrenalina 1 mg/mL inalatória imediata (0,5 mL/kg, máx 5 mL), dexametasona 0,6 mg/kg (IM/IV se sem VO), evitar agitação e preparar suporte avançado de via aérea.',
      };
    },
  },
  {
    id: 'wdf',
    shortName: 'Wood-Downes-Ferrés',
    title: 'Wood-Downes Modificado por Ferrés — Bronquiolite / BVA',
    subtitle: 'Lactentes < 2 anos: 1–3 leve • 4–7 moderada • 8–14 grave',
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
          { label: '≤ 30 irpm (0)', points: 0 },
          { label: '31–45 irpm (1)', points: 1 },
          { label: '46–60 irpm (2)', points: 2 },
          { label: '> 60 irpm (3)', points: 3 },
        ],
      },
      {
        id: 'hr',
        label: 'Frequência cardíaca',
        options: [
          { label: '≤ 120 bpm (0)', points: 0 },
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
        return {
          severity: 'ok',
          title: 'Sem pontos nos critérios (0/14)',
          conduct: 'Interpretar junto ao exame clínico, idade do lactente e evolução.',
        };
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
    subtitle: 'Uso em recém-nascidos: quanto maior a pontuação (0–10), maior o esforço respiratório',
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
    title: 'Boletim de Apgar (1º, 5º e 10º minutos — SBP)',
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
    interpret: (total, minuteLabel = '5º minuto') => {
      const label =
        total >= 7 ? 'Faixa tranquilizadora' : total >= 4 ? 'Pontuação reduzida' : 'Pontuação muito baixa';
      return {
        severity: total >= 7 ? 'ok' : total >= 4 ? 'warn' : 'danger',
        title: `${label} no ${minuteLabel} (${total}/10)`,
        conduct:
          'O Apgar não decide o início da reanimação e não diagnostica isoladamente asfixia perinatal. Seguir o fluxograma de Reanimação Neonatal (SBP). Se abaixo de 7 no 5º minuto, repetir a cada 5 minutos até 20 minutos.',
      };
    },
  },
  {
    id: 'glasgow',
    shortName: 'Glasgow Pediátrico',
    title: 'Escala de Coma de Glasgow Pediátrica',
    subtitle: 'Pontuação de 3 a 15 (registrar também componentes E / V / M)',
    criteria: [
      {
        id: 'eye',
        label: 'Abertura ocular (E)',
        options: [
          { label: 'Espontânea (4)', points: 4 },
          { label: 'Ao comando verbal / fala (3)', points: 3 },
          { label: 'À pressão / dor (2)', points: 2 },
          { label: 'Ausente (1)', points: 1 },
        ],
      },
      {
        id: 'verbal',
        label: 'Resposta verbal (V — < 2a / ≥ 2a)',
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
        label: 'Resposta motora (M)',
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
        conduct:
          'Avaliar imediatamente proteção de via aérea (considerar intubação conforme quadro clínico/tendência), estabilização ABCDE e neuroproteção.',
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
    vaccines: [
      'Penta — 3ª dose',
      'VIP (Polio inativada) — 3ª dose',
      'Influenza anual até 5 anos, 11 meses e 29 dias. Na primeira vacinação, duas doses com 30 dias de intervalo.',
      'Covid-19 — 1ª dose (Comirnaty)',
    ],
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
      'Tetraviral (SCR + Varicela) — dose única (OU Tríplice Viral 2ª dose + Varicela 1ª dose monovalente, sem duplicar SCR)',
    ],
    devNote: 'Anda sozinho com mais segurança, aponta o que deseja, fala algumas palavras isoladas.',
    highlight: 'Não duplicar SCR: Tetraviral já contém Tríplice Viral (2ª dose) + Varicela (1ª dose).',
  },
  {
    age: '4 anos',
    vaccines: [
      'DTP — 2º reforço',
      'VIP (Polio inativada) — 2º reforço',
      'Febre Amarela — reforço',
      'Varicela — 2ª dose',
    ],
    devNote: 'Forma frases completas, brinca com outras crianças, veste-se com pouca ajuda.',
  },
];
