import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Droplets,
  Pill,
  RotateCcw,
  Search,
  Syringe,
} from 'lucide-react';
import {
  AGE_BANDS,
  CLINICAL_SCORES,
  PNI_2026_MILESTONES,
  computeHydration,
  computePediatricDoses,
  formatPt,
  getAgeBand,
  type AgeBandKey,
  type ClinicalScoreDefinition,
  type ConcentrationPrefs,
  type DrugCategory,
} from '../lib/clinicalData';

type PocketTab = 'doses' | 'fluids' | 'scores' | 'vaccines';

const DRUG_CATEGORIES: DrugCategory[] = [
  'Todas',
  'Antibióticos',
  'Sintomáticos',
  'Respiratório',
  'Emergência',
];

const WEIGHT_PRESETS: { label: string; kg: number; age: AgeBandKey }[] = [
  { label: 'RN 3,2 kg', kg: 3.2, age: 'rn' },
  { label: '6m • 8 kg', kg: 8, age: '6-11m' },
  { label: '2a • 12 kg', kg: 12, age: '1-2a' },
  { label: '5a • 18 kg', kg: 18, age: '3-5a' },
  { label: '8a • 26 kg', kg: 26, age: '6-11a' },
];

function buildDefaultScoreValues(): Record<ClinicalScoreDefinition['id'], Record<string, number>> {
  const out = {} as Record<ClinicalScoreDefinition['id'], Record<string, number>>;
  for (const score of CLINICAL_SCORES) {
    const map: Record<string, number> = {};
    for (const c of score.criteria) {
      map[c.id] = c.options[0]?.points ?? 0;
    }
    out[score.id] = map;
  }
  return out;
}

export function ClinicalPocketScreen() {
  // Always opens directly on "doses" — never blank
  const [subTab, setSubTab] = useState<PocketTab>('doses');
  const [weightInput, setWeightInput] = useState('12');
  const [ageKey, setAgeKey] = useState<AgeBandKey>('1-2a');
  const [doseCategory, setDoseCategory] = useState<DrugCategory>('Todas');
  const [doseSearch, setDoseSearch] = useState('');
  const [concPrefs, setConcPrefs] = useState<ConcentrationPrefs>({
    amox: '250',
    ibu: '100',
    pred: '3',
  });
  const [activeScoreId, setActiveScoreId] = useState<ClinicalScoreDefinition['id']>('westley');
  const [scoreValues, setScoreValues] = useState(buildDefaultScoreValues);
  const [vaccineFilter, setVaccineFilter] = useState('');

  const parsedKg = useMemo(() => {
    const normalized = weightInput.replace(',', '.').trim();
    const num = Number.parseFloat(normalized);
    if (!Number.isFinite(num) || num <= 0) return 10;
    return Math.min(120, Math.max(0.5, num));
  }, [weightInput]);

  const ageBand = useMemo(() => getAgeBand(ageKey), [ageKey]);

  const doses = useMemo(
    () => computePediatricDoses(parsedKg, ageKey, concPrefs),
    [parsedKg, ageKey, concPrefs]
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

  const hydration = useMemo(() => computeHydration(parsedKg, ageKey), [parsedKg, ageKey]);

  const activeScore = useMemo(
    () => CLINICAL_SCORES.find((s) => s.id === activeScoreId) ?? CLINICAL_SCORES[0],
    [activeScoreId]
  );

  const activeScoreTotal = useMemo(() => {
    const currentMap = scoreValues[activeScore.id] ?? {};
    return activeScore.criteria.reduce((sum, crit) => sum + (currentMap[crit.id] ?? 0), 0);
  }, [activeScore, scoreValues]);

  const activeScoreResult = useMemo(
    () => activeScore.interpret(activeScoreTotal),
    [activeScore, activeScoreTotal]
  );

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

  const handleConcentrationChange = (drugId: string, optionId: string) => {
    setConcPrefs((prev) => {
      if (drugId === 'amox') return { ...prev, amox: optionId as '250' | '400' };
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
    const defaults: Record<string, number> = {};
    for (const c of activeScore.criteria) {
      defaults[c.id] = c.options[0]?.points ?? 0;
    }
    setScoreValues((prev) => ({
      ...prev,
      [activeScore.id]: defaults,
    }));
  };

  // PALS quick airway/defib numbers
  const palsTotUncuffed = ageBand.approxYears >= 1 ? formatPt(ageBand.approxYears / 4 + 4) : '3,0–3,5';
  const palsTotCuffed = ageBand.approxYears >= 1 ? formatPt(ageBand.approxYears / 4 + 3.5) : '3,0';
  const defibFirst = Math.min(200, Math.round(parsedKg * 2));
  const defibNext = Math.min(360, Math.round(parsedKg * 4));
  const sg10Bolus = Math.round(parsedKg * 2);

  return (
    <section className="page-section">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Plantão Clínico</h1>
          <p className="page-sub">
            Doses por peso, hidratação, escores pediátricos e calendário PNI 2026 com travas de segurança.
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

      {/* Shared Weight & Age Bar for Doses and Fluids */}
      {(subTab === 'doses' || subTab === 'fluids') && (
        <div className="card card-compact stack-sm">
          <div className="form-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="patient-weight">
                Peso do paciente (kg)
              </label>
              <input
                id="patient-weight"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.5"
                max="120"
                className="input mono"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="patient-age">
                Faixa etária (ativa alertas de segurança)
              </label>
              <select
                id="patient-age"
                className="select"
                value={ageKey}
                onChange={(e) => setAgeKey(e.target.value as AgeBandKey)}
              >
                {AGE_BANDS.map((band) => (
                  <option key={band.key} value={band.key}>
                    {band.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pills-row" aria-label="Atalhos rápidos de peso">
            {WEIGHT_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setWeightInput(String(p.kg));
                  setAgeKey(p.age);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 1: DOSES ==================== */}
      {subTab === 'doses' && (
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
                placeholder="Filtrar medicação (ex: amoxicilina, dipirona, adrenalina)..."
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

          {/* Quick PALS Reference Strip */}
          <div className="card card-compact stack-sm">
            <div className="row-between">
              <h2 className="card-title">Referência Rápida PALS ({formatPt(parsedKg)} kg)</h2>
              <span className="badge badge-muted">{ageBand.label}</span>
            </div>
            <div className="pals-grid">
              <div className="card-subtle">
                <div className="muted" style={{ fontSize: 11 }}>
                  TOT com cuff / sem cuff
                </div>
                <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>
                  {palsTotCuffed} / {palsTotUncuffed} mm
                </div>
              </div>
              <div className="card-subtle">
                <div className="muted" style={{ fontSize: 11 }}>
                  Desfibrilação (FV/TVsp)
                </div>
                <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>
                  {defibFirst} J → {defibNext} J
                </div>
              </div>
              <div className="card-subtle">
                <div className="muted" style={{ fontSize: 11 }}>
                  Hipoglicemia (SG 10%)
                </div>
                <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 2 }}>
                  {sg10Bolus} mL IV (2 mL/kg)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: HIDRATAÇÃO ==================== */}
      {subTab === 'fluids' && (
        <div className="stack-md">
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="card-title">Manutenção Venosa — Holliday-Segar</h2>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  Regra 100 / 50 / 20 mL/kg/dia para crianças &gt; 28 dias de vida
                </p>
              </div>
              <span className="badge badge-brand mono">{formatPt(parsedKg)} kg</span>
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
                      Gotejamento (macrogotas)
                    </div>
                    <div className="mono" style={{ fontWeight: 800, fontSize: 20 }}>
                      {hydration.macroDropsPerMin} gts/min
                    </div>
                  </div>
                </div>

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

          <div className="grid-2">
            <div className="card card-compact stack-sm">
              <div className="row-between">
                <h3 className="card-title">Plano B (MS) — Reidratação Oral</h3>
                <span className="badge badge-brand">TRO 4–6h</span>
              </div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: 'var(--brand-link)' }}>
                {hydration.planoBMinMl} – {hydration.planoBMaxMl} mL de SRO
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                50–100 mL/kg em 4–6 horas na unidade de saúde com reavaliação periódica. Manter aleitamento
                materno e associar Zinco VO por 10–14 dias (10 mg/dia se &lt; 6m; 20 mg/dia se ≥ 6m).
              </p>
            </div>

            <div className="card card-compact stack-sm">
              <div className="row-between">
                <h3 className="card-title">
                  {ageBand.isNeonatal ? 'Expansão Neonatal' : 'Expansão Volêmica (Choque / Plano C)'}
                </h3>
                <span className="badge badge-warn">{ageBand.isNeonatal ? '10 mL/kg' : '20 mL/kg'}</span>
              </div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 800 }}>
                {hydration.expansionMl} mL de SF 0,9%
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                {ageBand.isNeonatal
                  ? 'Em RN, expansões usuais são de 10 mL/kg de SF 0,9% em 10–20 min com reavaliação cuidadosa de perfusão, FC e congestão.'
                  : 'Bolus de 20 mL/kg de cristaloide isotônico (SF 0,9% ou RL), reavaliando perfusão, FC, fígado e ausculta pulmonar após cada etapa.'}
              </p>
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
                <RotateCcw size={13} /> Zerar
              </button>
            </div>

            {/* Result summary pinned at top for fast bedside reading */}
            <div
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
                  </span>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>{activeScoreResult.conduct}</div>
              </div>
            </div>

            {/* Interactive criteria */}
            <div className="stack-md">
              {activeScore.criteria.map((crit) => {
                const selectedVal = scoreValues[activeScore.id]?.[crit.id] ?? crit.options[0]?.points ?? 0;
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

                <div className="muted" style={{ fontSize: 12 }}>
                  <strong>Puericultura / Marcos:</strong> {m.devNote}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
