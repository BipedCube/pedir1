import { useState } from 'react';
import { Heart, Sparkles } from 'lucide-react';
import type { PetProfile, PetSpecies } from '../types';
import { PetSvg } from './PetSvg';

interface PetScreenProps {
  pet: PetProfile;
  onUpdatePet: (next: PetProfile) => Promise<void>;
  onGoStudy: () => void;
}

const WARDROBE: {
  key: keyof PetProfile['equipped'];
  name: string;
  minXp: number;
  desc: string;
}[] = [
  { key: 'stetho', name: 'Estetoscópio Pediátrico', minXp: 0, desc: 'Liberado desde o início' },
  { key: 'cap', name: 'Touca Estampada', minXp: 60, desc: 'Desbloqueia com 60 XP' },
  { key: 'glasses', name: 'Óculos de Concurso', minXp: 150, desc: 'Desbloqueia com 150 XP' },
  { key: 'cape', name: 'Capa Super-R1', minXp: 350, desc: 'Desbloqueia com 350 XP' },
  { key: 'crown', name: 'Coroa Aprovado / TEP', minXp: 700, desc: 'Desbloqueia com 700 XP' },
];

const PANTRY: {
  key: 'snacks' | 'meals' | 'coffees';
  name: string;
  how: string;
  effect: string;
  energy: number;
  mood: number;
  speech: string;
}[] = [
  {
    key: 'snacks',
    name: 'Lanchinho Rápido',
    how: 'Ganho ao acertar flashcards',
    effect: '+12% Energia • +6% Humor',
    energy: 12,
    mood: 6,
    speech: 'Nham! Cada flashcard revisado deixa a memória e a barriguinha fortes!',
  },
  {
    key: 'meals',
    name: 'Marmita de Plantão',
    how: 'Ganho ao salvar caso ou resumo',
    effect: '+28% Energia • +15% Humor',
    energy: 28,
    mood: 15,
    speech: 'Refeição completa! Caso real transformado em revisão que não falha.',
  },
  {
    key: 'coffees',
    name: 'Cafezinho de Plantão',
    how: 'Ganho ao bater a meta diária',
    effect: '+18% Energia • +25% Humor',
    energy: 18,
    mood: 25,
    speech: 'Meta do dia batida! Energia renovada para o próximo plantão!',
  },
];

function getStage(xp: number): { level: number; title: string; nextXp: number; pct: number } {
  const level = Math.floor(xp / 100) + 1;
  const into = xp % 100;
  const title =
    level < 3
      ? 'Interno Curioso'
      : level < 6
        ? 'R1 de Pediatria'
        : level < 10
          ? 'R2 de Plantão'
          : 'Pediatra Aprovado (TEP)';
  return { level, title, nextXp: level * 100, pct: into };
}

export function PetScreen({ pet, onUpdatePet, onGoStudy }: PetScreenProps) {
  const [renaming, setRenaming] = useState(false);
  const [nameInput, setNameInput] = useState(pet.name);
  const [hopping, setHopping] = useState(false);
  const [floatText, setFloatText] = useState<string | null>(null);

  const stage = getStage(pet.xp);

  const triggerBounce = (label: string) => {
    setHopping(true);
    setFloatText(label);
    window.setTimeout(() => setHopping(false), 480);
    window.setTimeout(() => setFloatText(null), 1100);
  };

  const isPetFull = pet.energy >= 100 && pet.mood >= 100;

  const handleFeed = async (item: (typeof PANTRY)[number]) => {
    if (pet[item.key] <= 0 || isPetFull) return;
    await onUpdatePet({
      ...pet,
      [item.key]: pet[item.key] - 1,
      energy: Math.min(100, pet.energy + item.energy),
      mood: Math.min(100, pet.mood + item.mood),
      lastSpeech: item.speech,
      lastUpdatedAt: Date.now(),
    });
    const gainedEnergy = Math.min(100 - pet.energy, item.energy);
    const gainedMood = Math.min(100 - pet.mood, item.mood);
    triggerBounce(gainedEnergy > 0 ? `+${gainedEnergy}% Energia` : `+${gainedMood}% Humor`);
  };

  const handleCuddle = async () => {
    const lines = [
      'A residência de março vai ser incrível — seguimos firmes!',
      'Constância diária vence plantão puxado!',
      'Mais alguns minutinhos de FSRS hoje e o aprendizado gruda!',
    ];
    await onUpdatePet({
      ...pet,
      mood: Math.min(100, pet.mood + 5),
      lastSpeech: lines[Math.floor(Math.random() * lines.length)],
      lastUpdatedAt: Date.now(),
    });
    triggerBounce('+Carinho ♥');
  };

  const handleSpecies = async (species: PetSpecies) => {
    await onUpdatePet({
      ...pet,
      species,
      lastSpeech: 'Visual pronto para acompanhar seus plantões e revisões!',
      lastUpdatedAt: Date.now(),
    });
    triggerBounce('Atualizado!');
  };

  const handleToggleWear = async (key: keyof PetProfile['equipped']) => {
    const nextVal = !pet.equipped[key];
    await onUpdatePet({
      ...pet,
      equipped: { ...pet.equipped, [key]: nextVal },
      lastSpeech: nextVal ? 'Adorei esse acessório de plantão!' : 'Visual mais leve agora!',
      lastUpdatedAt: Date.now(),
    });
    triggerBounce(nextVal ? 'Equipado!' : 'Removido');
  };

  const commitRename = async () => {
    const trimmed = nameInput.trim();
    setRenaming(false);
    if (!trimmed) return;
    await onUpdatePet({
      ...pet,
      name: trimmed.slice(0, 22),
      lastSpeech: `Adorei o nome ${trimmed.slice(0, 22)}! Vamos estudar juntos!`,
      lastUpdatedAt: Date.now(),
    });
    triggerBounce('Nome salvo!');
  };

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Companheiro de Plantão</h1>
          <p className="page-subtitle">
            Todo XP e comida aqui vêm 100% das suas revisões reais no FSRS e resumos salvos.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onGoStudy}>
          <Sparkles size={14} />
          Estudar para ganhar comida
        </button>
      </div>

      <div className="two-col">
        {/* Left: Mascot Stage */}
        <div className="card stack-md" style={{ justifyContent: 'space-between' }}>
          <div className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
            <div className="row-gap">
              {renaming ? (
                <>
                  <input
                    className="input"
                    style={{ width: 140, padding: '5px 8px' }}
                    maxLength={22}
                    value={nameInput}
                    autoFocus
                    onChange={(e) => setNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename();
                      if (e.key === 'Escape') setRenaming(false);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void commitRename()}
                  >
                    OK
                  </button>
                </>
              ) : (
                <>
                  <strong style={{ fontSize: 16 }}>{pet.name}</strong>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setNameInput(pet.name);
                      setRenaming(true);
                    }}
                  >
                    Renomear
                  </button>
                </>
              )}
            </div>

            <div className="row-gap">
              {(
                [
                  ['bear', 'Ursinho'],
                  ['cat', 'Gatinho'],
                  ['dog', 'Cachorrinho'],
                ] as const
              ).map(([sp, label]) => (
                <button
                  key={sp}
                  type="button"
                  className={`btn btn-sm ${pet.species === sp ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => void handleSpecies(sp)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="stack-md"
            style={{ alignItems: 'center', textAlign: 'center', padding: '10px 0' }}
          >
            <div className="card-subtle" style={{ maxWidth: 400, fontSize: 13 }}>
              &ldquo;{pet.lastSpeech}&rdquo;
            </div>

            <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
              {floatText && <span className="badge badge-brand pet-float">{floatText}</span>}
              <div
                className={hopping ? 'pet-hopping' : 'pet-idle'}
                style={{ cursor: 'pointer' }}
                onClick={() => void handleCuddle()}
                title="Clique para fazer carinho"
              >
                <PetSvg pet={pet} size={190} />
              </div>
            </div>

            <div className="row-gap" style={{ justifyContent: 'center' }}>
              <span className="badge badge-brand">
                Nível {stage.level} • {stage.title}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCuddle()}
              >
                <Heart size={13} />
                Fazer carinho
              </button>
            </div>
          </div>

          {/* Bars */}
          <div className="stack-sm" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <div className="row-between" style={{ fontSize: 12 }}>
              <span className="muted">Energia / Saciedade</span>
              <span className="mono">{Math.round(pet.energy)}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(pet.energy)}%` }} />
            </div>

            <div className="row-between" style={{ fontSize: 12, paddingTop: 4 }}>
              <span className="muted">Humor</span>
              <span className="mono">{Math.round(pet.mood)}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(pet.mood)}%` }} />
            </div>

            <div className="row-between" style={{ fontSize: 12, paddingTop: 4 }}>
              <span className="muted">
                Próximo nível em {stage.nextXp - pet.xp} XP
              </span>
              <span className="mono">{pet.xp} XP</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${stage.pct}%` }} />
            </div>
          </div>
        </div>

        {/* Right: Pantry + Wardrobe */}
        <div className="stack-md">
          <div className="card card-compact stack-md">
            <div>
              <h2 className="card-title">Despensa de Estudos</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                {isPetFull
                  ? `${pet.name} já está com 100% de energia e humor — guarde seus itens para depois.`
                  : 'Alimente seu companheiro com o que ganhou estudando'}
              </p>
            </div>

            <div className="stack-sm">
              {PANTRY.map((item) => {
                const count = pet[item.key];
                const disabled = count <= 0 || isPetFull;
                return (
                  <div key={item.key} className="card-subtle row-between">
                    <div className="stack-sm" style={{ gap: 2 }}>
                      <div className="row-gap">
                        <strong style={{ fontSize: 13 }}>{item.name}</strong>
                        <span className={`badge ${count > 0 ? 'badge-brand' : 'badge-muted'}`}>
                          ×{count}
                        </span>
                      </div>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {item.effect} • {item.how}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      className={`btn btn-sm ${!disabled ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => void handleFeed(item)}
                    >
                      {isPetFull ? 'Satisfeito' : 'Alimentar'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card card-compact stack-md">
            <div>
              <h2 className="card-title">Guarda-roupa (desbloqueia com XP real)</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                Continue revisando para liberar todos os acessórios
              </p>
            </div>

            <div className="stack-sm">
              {WARDROBE.map((w) => {
                const unlocked = pet.xp >= w.minXp;
                const equipped = pet.equipped[w.key];
                return (
                  <button
                    key={w.key}
                    type="button"
                    disabled={!unlocked}
                    className="card-subtle row-between"
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      opacity: unlocked ? 1 : 0.55,
                    }}
                    onClick={() => void handleToggleWear(w.key)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{w.name}</div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {unlocked ? (equipped ? 'Equipado agora' : 'Clique para vestir') : w.desc}
                      </div>
                    </div>
                    <span
                      className={`badge ${!unlocked ? 'badge-muted' : equipped ? 'badge-brand' : 'badge-muted'}`}
                    >
                      {!unlocked ? `${w.minXp} XP` : equipped ? 'Usando' : 'Vestir'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
