import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Droplets,
  Pill,
  RotateCcw,
  Search,
  Syringe,
  UserPlus,
} from 'lucide-react';
import {
  CLINICAL_SCORES,
  PNI_2026_MILESTONES,
  checkWeightAgePlausibility,
  computeHydration,
  computePalsReference,
  computePediatricDoses,
  formatExactAge,
  formatPt,
  formatWeight,
  parseAge,
  parseWeight,
  type AgeUnit,
  type ApgarMinute,
  type ClinicalScoreDefinition,
  type ConcentrationPrefs,
  type DrugCategory,
  type PatientAge,
} from '../lib/clinicalData';

type PocketTab = 'doses' | 'fluids' | 'scores' | 'vaccines';

const DRUG_CATEGORIES: DrugCategory[] = [
  'Todas',
  'Antibióticos',
  'Antifúngicos',
  'Antiparasitários',
  'Sintomáticos',
  'Respiratório',
  'Emergência',
];

const STUDY_PRESETS: { label: string; kg: string; ageVal: string; unit: AgeUnit }[] = [
  { label: 'RN 10d • 3,2 kg', kg: '3,2', ageVal: '10', unit: 'days' },
  { label: '6m • 8 kg', kg: '8', ageVal: '6', unit: 'months' },
  { label: '18m • 11 kg', kg: '11', ageVal: '18', unit: 'months' },
  { label: '5a • 18 kg', kg: '18', ageVal: '5', unit: 'years' },
  { label: '8a • 26 kg', kg: '26', ageVal: '8', unit: 'years' },
];

const APGAR_MINUTES: ApgarMinute[] = ['1º minuto', '5º minuto', '10º minuto'];

const DEFAULT_CONC_PREFS: ConcentrationPrefs = {
  amox: '250',
  cefaclor: '250',
  ibu: '100',
  pred: '3',
};

export function ClinicalPocketScreen() {
  const [subTab, setSubTab] = useState<PocketTab>('doses');
  const [weightInput, setWeightInput] = useState('');
  const [ageValueInput, setAgeValueInput] = useState('');
  const [ageUnit, setAgeUnit] = useState<AgeUnit>('years');
  const [confirmedPlausibilityKey, setConfirmedPlausibilityKey] = useState<string | null>(null);
  const [doseCategory, setDoseCategory] = useState<DrugCategory>('Todas');
  const [doseSearch, setDoseSearch] = useState('');
  const [concPrefs, setConcPrefs] = useState<ConcentrationPrefs>(DEFAULT_CONC_PREFS);
  const [activeScoreId, setActiveScoreId] = useState<ClinicalScoreDefinition['id']>('westley');
  const [apgarMinute, setApgarMinute] = useState<ApgarMinute>('5º minuto');
  const [scoreValues, setScoreValues] = useState<Record<string, Record<string, number>>>({});
  const [vaccineFilter, setVaccineFilter] = useState('');

  const weightInputRef = useRef<HTMLInputElement | null>(null);

  const parsedKg = parseWeight(weightInput);
  const parsedAge: PatientAge | null = parseAge(ageValueInput, ageUnit);

  const contextKey =
    parsedKg !== null && parsedAge !== null
      ? `${parsedKg}|${parsedAge.value}|${parsedAge.unit}`
      : null;

  const plausibility = useMemo(
    () => (parsedKg !== null && parsedAge !== null ? checkWeightAgePlausibility(parsedKg, parsedAge) : null),
    [parsedKg, parsedAge]
  );

  const contextReady =
    parsedKg !== null &&
    parsedAge !== null &&
    plausibility !== null &&
    (plausibility.plausible || confirmedPlausibilityKey === contextKey);

  const doses = useMemo(
    () => (contextReady && parsedKg !== null && parsedAge !== null ? computePediatricDoses(parsedKg, parsedAge, concPrefs) : []),
    [contextReady, parsedKg, parsedAge, concPrefs]
  );

  const palsRef = useMemo(
    () => (contextReady && parsedKg !== null && parsedAge !== null ? computePalsReference(parsedKg, parsedAge) : null),
    [contextReady, parsedKg, parsedAge]
  );

  const filteredDoses = useMemo(() => {
    const q = doseSearch.trim().toLowerCase();
    return doses.filter((d) => {
      if (doseCategory !== 'Todas' && d.category !== doseCategory) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.detail.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [doses, doseCategory, doseSearch]);

  const hydration = useMemo(
    () => (contextReady && parsedKg !== null && parsedAge !== null ? computeHydration(parsedKg, parsedAge) : null),
    [contextReady, parsedKg, parsedAge]
  );

  const activeScore = useMemo(
    () => CLINICAL_SCORES.find((s) => s.id === activeScoreId) ?? CLINICAL_SCORES[0],
    [activeScoreId]
  );

  const answers = scoreValues[activeScore.id] ?? {};
  const completed = activeScore.criteria.filter((c) => answers[c.id] !== undefined);
  const activeScoreTotal = completed.reduce((sum, crit) => sum + answers[crit.id], 0);
  const activeScoreResult =
    completed.length === activeScore.criteria.length
      ? activeScore.interpret(activeScoreTotal, activeScore.id === 'apgar' ? apgarMinute : undefined)
      : null;

  const filteredMilestones = useMemo(() => {
    const q = vaccineFilter.trim().toLowerCase();
    if (!q) return PNI_2026_MILESTONES;
    return PNI_2026_MILESTONES.filter(
      (m) =>
        m.age.toLowerCase().includes(q) ||
        m.vaccines.some((v) => v.toLowerCase().includes(q)) ||
        m.devNote.toLowerCase().includes(q) ||
        (m.highlight ?? '').toLowerCase().includes(q)
    );
  }, [vaccineFilter]);

  const hasAnyPatientInput = weightInput.trim().length > 0 || ageValueInput.trim().length > 0;

  const handleClearPatient = () => {
    setWeightInput('');
    setAgeValueInput('');
    setConfirmedPlausibilityKey(null);
    setDoseSearch('');
    setConcPrefs(DEFAULT_CONC_PREFS);
    window.setTimeout(() => weightInputRef.current?.focus(), 0);
  };

  const handleConcentrationChange = (drugId: string, optionId: string) => {
    setConcPrefs((prev) => {
      if (drugId === 'amox') return { ...prev, amox: optionId as '250' | '400' };
      if (drugId === 'cefaclor') return { ...prev, cefaclor: optionId as '250' | '375' };
      if (drugId === 'ibuprofeno') return { ...prev, ibu: optionId as '100' | '50' };
      if (drugId === 'prednisolona') return { ...prev, pred: optionId as '3' | '1' };
      return prev;
    });
  };

  const handleSelectScoreOption = (criterionId: string, points: number) => {
    setScoreValues((prev) => ({
      ...prev,
      [activeScore.id]: {
        ...(prev[activeScore.id] ?? {}),
        [criterionId]: points,
      },
    }));
  };

  const handleResetActiveScore = () => {
    setScoreValues((prev) => ({ ...prev, [activeScore.id]: {} }));
  };

  return (
    <section className="page-section">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Plantão Clínico</h1>
          <p className="page-subtitle">
            Doses por peso e idade exata, hidratação, escores pediátricos e calendário PNI 2026.
          </p>
        </div>
      </div>

      {/* Clinical disclaimer */}
      <div className="clinical-banner" role="note">
        <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          <strong>Apoio rápido de consulta e estudo:</strong> sempre conferir dose, concentração do frasco,
          idade/função renal e o protocolo institucional antes de prescrever.
        </span>
      </div>

      {/* Sub-navigation tabs */}
      <div className="pills-row" role="tablist" aria-label="Ferramentas de plantão">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'doses'}
          className="pill-btn"
          data-active={subTab === 'doses'}
          onClick={() => setSubTab('doses')}
        >
          <Pill size={14} /> Doses por Peso
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'fluids'}
          className="pill-btn"
          data-active={subTab === 'fluids'}
          onClick={() => setSubTab('fluids')}
        >
          <Droplets size={14} /> Hidratação
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'scores'}
          className="pill-btn"
          data-active={subTab === 'scores'}
          onClick={() => setSubTab('scores')}
        >
          <Activity size={14} /> Escores Clínicos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'vaccines'}
          className="pill-btn"
          data-active={subTab === 'vaccines'}
          onClick={() => setSubTab('vaccines')}
        >
          <Syringe size={14} /> PNI 2026 &amp; Marcos
        </button>
      </div>

      {/* Shared Weight & Exact Age Bar for Doses and Fluids */}
      {(subTab === 'doses' || subTab === 'fluids') && (
        <div className="card card-compact stack-sm">
          <div className="row-between">
            <strong style={{ fontSize: 13 }}>Dados do paciente</strong>
            {hasAnyPatientInput && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClearPatient}
              >
                <UserPlus size={13} /> Novo paciente / Limpar
              </button>
            )}
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="patient-weight">
                Peso (kg)
              </label>
              <input
                ref={weightInputRef}
                id="patient-weight"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="Ex.: 12,5"
                aria-invalid={Boolean(weightInput && parsedKg === null)}
                className="input mono"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="patient-age-value">
                Idade exata (ativa travas por idade)
              </label>
              <div className="row-gap" style={{ flexWrap: 'nowrap', gap: 6 }}>
                <input
                  id="patient-age-value"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={ageUnit === 'days' ? 'Ex.: 20' : ageUnit === 'months' ? 'Ex.: 18' : 'Ex.: 5'}
                  aria-invalid={Boolean(ageValueInput && parsedAge === null)}
                  className="input mono"
                  style={{ flex: '1 1 80px', minWidth: 0 }}
                  value={ageValueInput}
                  onChange={(e) => setAgeValueInput(e.target.value)}
                />
                <select
                  id="patient-age-unit"
                  aria-label="Unidade da idade"
                  className="select"
                  style={{ width: 112, flexShrink: 0 }}
                  value={ageUnit}
                  onChange={(e) => setAgeUnit(e.target.value as AgeUnit)}
                >
                  <option value="days">dias</option>
                  <option value="months">meses</option>
                  <option value="years">anos</option>
                </select>
              </div>
            </div>
          </div>

          <details className="planner-details" style={{ marginTop: 2 }}>
            <summary style={{ fontSize: 12 }}>Simular exemplo de estudo</summary>
            <div className="pills-row" style={{ marginTop: 8 }} aria-label="Exemplos rápidos para estudo">
              {STUDY_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setWeightInput(p.kg);
                    setAgeValueInput(p.ageVal);
                    setAgeUnit(p.unit);
                    setConfirmedPlausibilityKey(null);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </details>
        </div>
      )}

      {/* Missing / invalid weight or age prompt */}
      {(subTab === 'doses' || subTab === 'fluids') && (parsedKg === null || parsedAge === null) && (
        <div className="card card-compact" role="status">
          Informe um peso válido (0,5 a 120 kg) e a idade exata (em dias, meses ou anos) para liberar os cálculos.
        </div>
      )}

      {/* Plausibility warning (blocks typos like 120 kg for a 2-year-old until explicitly confirmed) */}
      {(subTab === 'doses' || subTab === 'fluids') &&
        parsedKg !== null &&
        parsedAge !== null &&
        plausibility &&
        !plausibility.plausible &&
        confirmedPlausibilityKey !== contextKey && (
          <div className="card stack-sm" role="alert" style={{ borderColor: 'var(--danger)' }}>
            <div className="clinical-alert-danger">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Peso incomum para a idade informada</strong>
                <div style={{ marginTop: 4 }}>{plausibility.message}</div>
              </div>
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setWeightInput('');
                  window.setTimeout(() => weightInputRef.current?.focus(), 0);
                }}
              >
                Corrigir peso
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmedPlausibilityKey(contextKey)}
              >
                Confirmar peso ({formatWeight(parsedKg)} kg) mesmo assim
              </button>
            </div>
          </div>
        )}

      {/* ==================== TAB 1: DOSES ==================== */}
      {subTab === 'doses' && contextReady && hydration && !hydration.applicable && (
        <div className="clinical-alert-danger" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Doses gerais e PALS bloqueados ({formatWeight(parsedKg!)} kg · {formatExactAge(parsedAge!)})</strong>
            <div style={{ marginTop: 4 }}>
              Para recém-nascidos (0–28 dias) e pesos abaixo de 3 kg, consulte o protocolo específico de Neonatologia.
            </div>
          </div>
        </div>
      )}

      {subTab === 'doses' && contextReady && hydration?.applicable && parsedKg !== null && parsedAge !== null && (
        <div className="stack-md">
          <div className="card card-compact stack-sm">
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                className="muted"
                style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Filtrar medicação (ex: cefalexina, fluconazol, ivermectina, dipirona)..."
                value={doseSearch}
                onChange={(e) => setDoseSearch(e.target.value)}
              />
            </div>

            <div className="pills-row">
              {DRUG_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className="pill-btn"
                  data-active={doseCategory === cat}
                  onClick={() => setDoseCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="plan-caption">
            Paciente atual: <strong>{formatWeight(parsedKg)} kg · {formatExactAge(parsedAge)}</strong>. Confira os
            mg/mL do frasco e use dosador graduado em mL.
          </div>

          <div className="stack-sm">
            {filteredDoses.map((drug) => (
              <div key={drug.id} className="card card-compact stack-sm">
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div className="stack-sm" style={{ gap: 4, flex: '1 1 240px' }}>
                    <div className="row-gap">
                      <strong style={{ fontSize: 15 }}>{drug.name}</strong>
                      <span
                        className={
                          drug.category === 'Emergência' ? 'badge badge-danger' : 'badge badge-brand'
                        }
                      >
                        {drug.category}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {drug.presentation}
                    </div>
                  </div>

                  <div className="dose-pill mono">{drug.primaryDose}</div>
                </div>

                {drug.concentrationOptions && (
                  <div className="row-gap" style={{ fontSize: 12 }}>
                    <span className="muted">Frasco:</span>
                    {drug.concentrationOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className="pill-btn"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        data-active={drug.selectedConcentrationId === opt.id}
                        aria-pressed={drug.selectedConcentrationId === opt.id}
                        onClick={() => handleConcentrationChange(drug.id, opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                  {drug.detail}
                </div>

                {drug.warning && (
                  <div className="clinical-alert-danger">
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{drug.warning}</span>
                  </div>
                )}
              </div>
            ))}

            {filteredDoses.length === 0 && (
              <div className="card" style={{ textAlign: 'center' }}>
                <div className="muted">Nenhuma medicação encontrada para “{doseSearch}”.</div>
              </div>
            )}
          </div>

          {/* Quick PALS Reference Strip — strictly inside Emergência category */}
          {doseCategory === 'Emergência' && palsRef && (
            <div className="card card-compact stack-sm">
              <div className="row-between">
                <h2 className="card-title">Referência Rápida PALS ({formatWeight(parsedKg)} kg)</h2>
                <span className="badge badge-muted">{formatExactAge(parsedAge)}</span>
              </div>
              <div className="pals-grid">
                <div className="card-subtle">
                  <div className="muted" style={{ fontSize: 11 }}>
                    TOT com cuff estimado
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {palsRef.totCuffedLabel}
                  </div>
                  <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                    {palsRef.totNote}
                  </div>
                </div>
                <div className="card-subtle">
                  <div className="muted" style={{ fontSize: 11 }}>
                    Desfibrilação (FV/TVsp)
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {palsRef.defibFirstJ} J → {palsRef.defibSecondJ} J
                  </div>
                  <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                    2 J/kg (1º) → 4 J/kg (seguintes; máx 10 J/kg ou carga adulta)
                  </div>
                </div>
                <div className="card-subtle">
                  <div className="muted" style={{ fontSize: 11 }}>
                    Hipoglicemia (SG 10%)
                  </div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                    {formatPt(palsRef.sg10Ml)} mL IV
                  </div>
                  <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                    2 mL/kg = {formatPt(palsRef.sg10Grams, 1)} g (0,2 g/kg; teto 250 mL). Reavaliar glicemia em 15–30 min.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: HIDRATAÇÃO ==================== */}
      {subTab === 'fluids' && contextReady && parsedKg !== null && parsedAge !== null && hydration && (
        <div className="stack-md">
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="card-title">Manutenção Venosa — Holliday-Segar</h2>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  Regra 100 / 50 / 20 mL/kg/dia para crianças &gt; 28 dias de vida e ≥ 3 kg
                </p>
              </div>
              <span className="badge badge-brand mono">
                {formatWeight(parsedKg)} kg · {formatExactAge(parsedAge)}
              </span>
            </div>

            {!hydration.applicable ? (
              <div className="clinical-alert-danger">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Alerta Neonatal — Holliday-Segar bloqueado</strong>
                  <div style={{ marginTop: 4 }}>{hydration.neonatalWarning}</div>
                </div>
              </div>
            ) : (
              <>
                <div className="pals-grid">
                  <div className="card-subtle">
                    <div className="muted" style={{ fontSize: 11 }}>
                      Volume em 24h
                    </div>
                    <div className="mono" style={{ fontWeight: 800, fontSize: 20, color: 'var(--brand-link)' }}>
                      {hydration.dailyMl.toLocaleString('pt-BR')} mL
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div className="muted" style={{ fontSize: 11 }}>
                      Bomba de infusão
                    </div>
                    <div className="mono" style={{ fontWeight: 800, fontSize: 20 }}>
                      {formatPt(hydration.hourlyMl)} mL/h
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div className="muted" style={{ fontSize: 11 }}>
                      Macrogotas (equipo 20 gts/mL)
                    </div>
                    <div className="mono" style={{ fontWeight: 800, fontSize: 20 }}>
                      {hydration.macroDropsPerMin} gts/min
                    </div>
                  </div>
                </div>

                {hydration.highWeightNote && (
                  <div className="clinical-alert-warn">
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{hydration.highWeightNote}</span>
                  </div>
                )}

                <div className="card-subtle stack-sm" style={{ fontSize: 13 }}>
                  <div>
                    <strong>Cálculo:</strong> {hydration.formulaNote}
                  </div>
                  <div className="muted">
                    <strong>Composição (SBP / AAP):</strong> preferir solução isotônica (NaCl 0,9% em SG 5%)
                    para reduzir risco de hiponatremia hospitalar; associar KCl apenas após diurese confirmada
                    e conforme eletrólitos.
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Plano B & Plano C remain accessible even when Holliday-Segar is blocked */}
          <div className="grid-2">
            <div className="card card-compact stack-sm">
              <div className="row-between">
                <h3 className="card-title">Plano B (MS) — Reidratação Oral</h3>
                <span className="badge badge-brand">TRO 4–6h</span>
              </div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: 'var(--brand-link)' }}>
                {hydration.planoBMinMl.toLocaleString('pt-BR')} – {hydration.planoBMaxMl.toLocaleString('pt-BR')} mL de SRO
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                Orientação inicial de 50–100 mL/kg em 4–6 horas na unidade de saúde (teto prático 4.000 mL; oferecer conforme sede/aceitação). Reavaliar com frequência e manter aleitamento materno.
              </p>
            </div>

            <div className="card card-compact stack-sm">
              <div className="row-between">
                <h3 className="card-title">Plano C (MS) · Desidratação grave</h3>
                <span className="badge badge-warn">
                  {hydration.planoCUnder1Year ? '< 1 ano (6h)' : '≥ 1 ano (3h)'}
                </span>
              </div>
              <p className="plan-caption" style={{ margin: 0 }}>
                Expansão com SF 0,9% ou Ringer lactato (100 mL/kg total = {(hydration.planoCFase1Ml + hydration.planoCFase2Ml).toLocaleString('pt-BR')} mL):
              </p>
              <div className="card-subtle stack-sm" style={{ fontSize: 13 }}>
                <div>
                  <strong>1ª fase (30 mL/kg):</strong>{' '}
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {hydration.planoCFase1Ml.toLocaleString('pt-BR')} mL
                  </span>{' '}
                  em {hydration.planoCUnder1Year ? '1 hora' : '30 minutos'}
                </div>
                <div>
                  <strong>2ª fase (70 mL/kg):</strong>{' '}
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {hydration.planoCFase2Ml.toLocaleString('pt-BR')} mL
                  </span>{' '}
                  em {hydration.planoCUnder1Year ? '5 horas' : '2h30'}
                </div>
              </div>
              <div className="clinical-alert-warn" style={{ fontSize: 12 }}>
                Em RN, desnutrição grave ou cardiopatia grave (&lt; 5 anos), o MS orienta iniciar com{' '}
                <strong>10 mL/kg ({hydration.planoCCardioStartMl} mL)</strong> e reavaliar continuamente sinais de sobrecarga.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: ESCORES CLÍNICOS ==================== */}
      {subTab === 'scores' && (
        <div className="stack-md">
          <div className="pills-row" aria-label="Selecionar escore clínico">
            {CLINICAL_SCORES.map((s) => (
              <button
                key={s.id}
                type="button"
                className="pill-btn"
                data-active={activeScore.id === s.id}
                onClick={() => setActiveScoreId(s.id)}
              >
                {s.shortName}
              </button>
            ))}
          </div>

          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="card-title">{activeScore.title}</h2>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  {activeScore.subtitle}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleResetActiveScore}
              >
                <RotateCcw size={13} /> Limpar
              </button>
            </div>

            {activeScore.id === 'apgar' && (
              <div className="row-gap" style={{ fontSize: 12 }}>
                <span className="muted">Momento avaliado:</span>
                <div className="segmented" role="group" aria-label="Minuto do Apgar">
                  {APGAR_MINUTES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="seg-btn"
                      data-active={apgarMinute === m}
                      onClick={() => setApgarMinute(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeScore.id === 'apgar' && !activeScoreResult && (
              <div className="clinical-alert-warn">
                O Apgar não orienta o início da reanimação nem confirma asfixia perinatal isoladamente.
              </div>
            )}

            {activeScoreResult ? (
              <div
                role="status"
                className={
                  activeScoreResult.severity === 'danger'
                    ? 'clinical-alert-danger'
                    : activeScoreResult.severity === 'warn'
                      ? 'clinical-alert-warn'
                      : 'clinical-alert-ok'
                }
              >
                <div className="stack-sm" style={{ gap: 4, width: '100%' }}>
                  <div className="row-between">
                    <strong style={{ fontSize: 15 }}>{activeScoreResult.title}</strong>
                    <span className="mono" style={{ fontWeight: 800, fontSize: 18 }}>
                      {activeScoreTotal} pts
                      {activeScore.id === 'glasgow' &&
                        ` (E${answers.eye} V${answers.verbal} M${answers.motor})`}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.5 }}>{activeScoreResult.conduct}</div>
                </div>
              </div>
            ) : (
              <div className="card-subtle" role="status">
                {completed.length} de {activeScore.criteria.length} critérios preenchidos. Selecione uma opção em cada item para ver o resultado.
              </div>
            )}

            {/* Interactive criteria */}
            <div className="stack-md">
              {activeScore.criteria.map((crit) => {
                const selectedVal = answers[crit.id];
                return (
                  <div key={crit.id} className="stack-sm">
                    <div className="field-label">{crit.label}</div>
                    <div className="score-options-row">
                      {crit.options.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          className="score-opt-btn"
                          data-active={selectedVal === opt.points}
                          aria-pressed={selectedVal === opt.points}
                          onClick={() => handleSelectScoreOption(crit.id, opt.points)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: VACINAS PNI 2026 ==================== */}
      {subTab === 'vaccines' && (
        <div className="stack-md">
          <div className="card card-compact stack-sm">
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                className="muted"
                style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="search"
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Buscar vacina ou idade (ex: rotavírus, meningo, 12 meses, pneumo 20)..."
                value={vaccineFilter}
                onChange={(e) => setVaccineFilter(e.target.value)}
              />
            </div>
          </div>

          <div className="stack-sm">
            {filteredMilestones.map((m) => (
              <div key={m.age} className="card card-compact stack-sm">
                <div className="row-between">
                  <strong style={{ fontSize: 15 }}>{m.age}</strong>
                  <span className="badge badge-brand">PNI 2026</span>
                </div>

                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {m.vaccines.map((v) => (
                    <li key={v} style={{ fontSize: 13 }}>
                      {v}
                    </li>
                  ))}
                </ul>

                {m.highlight && (
                  <div className="clinical-alert-ok" style={{ fontSize: 12 }}>
                    <strong>Atualização / Pegadinha:</strong> {m.highlight}
                  </div>
                )}

                {m.devNote && (
                  <div className="muted" style={{ fontSize: 12 }}>
                    <strong>Puericultura / Marcos:</strong> {m.devNote}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <details className="planner-details">
        <summary>Referências para conferir online</summary>
        <div className="stack-sm">
          <a href="https://www.gov.br/saude/pt-br/vacinacao/calendario" target="_blank" rel="noreferrer">
            Ministério da Saúde · Calendário de vacinação
          </a>
          <a href="https://www.sbp.com.br/especiais/reanimacao/" target="_blank" rel="noreferrer">
            SBP · Reanimação neonatal
          </a>
          <a
            href="https://www.sbp.com.br/fileadmin/user_upload/sbp/2025/maio/15/24896e-DC_-Abordag_Febre_Aguda_em_Pediatria_e_Reflexoes_DIGITAL.pdf"
            target="_blank"
            rel="noreferrer"
          >
            SBP · Abordagem da febre aguda
          </a>
          <a
            href="https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/svsa/doencas-diarreicas-agudas/manejo-do-paciente-com-diarreia-avaliacao-do-estado-de-hidratacao-do-paciente-arquivo-com-marcas-de-corte"
            target="_blank"
            rel="noreferrer"
          >
            Ministério da Saúde · Manejo da diarreia
          </a>
          <a
            href="https://www.sbp.com.br/fileadmin/user_upload/22207d-GPA_-_Parasitoses_intestinais_-_diagnostico_e_tratamento.pdf"
            target="_blank"
            rel="noreferrer"
          >
            SBP · Parasitoses intestinais
          </a>
          <a
            href="https://www.sbp.com.br/fileadmin/user_upload/22626c-DC_-_Infeccoes_Fungicas_Superficiais.pdf"
            target="_blank"
            rel="noreferrer"
          >
            SBP · Infecções fúngicas superficiais
          </a>
        </div>
      </details>
    </section>
  );
}
