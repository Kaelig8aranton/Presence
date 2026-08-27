import React, { useState } from 'react';
import { Lightbulb, X } from 'lucide-react';

const ALL_POSITIONS = ['Ar', 'Avc', 'P', 'A'];

interface PositionBufferManagerProps {
  postesCompetition?: string[];
  postesSouhaites: string[];
  onChange: (comp: string[], souh: string[]) => void;
}

export const PositionBufferManager: React.FC<PositionBufferManagerProps> = ({
  postesCompetition = [],
  postesSouhaites = [],
  onChange
}) => {
  const [selectedPoolPos, setSelectedPoolPos] = useState<string | null>(null);
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  // Normalisation automatique des 4 postes
  const defaultPos = ['A', 'P', 'Avc', 'Ar'];
  let currentList: string[] = (postesSouhaites || []).map(p => {
    if (['Ag', 'Ad'].includes(p)) return 'A';
    if (['Pg', 'Pd'].includes(p)) return 'P';
    return p;
  }).filter(p => ALL_POSITIONS.includes(p));

  defaultPos.forEach(pos => {
    if (!currentList.includes(pos)) currentList.push(pos);
  });
  currentList = currentList.slice(0, 4);

  const handlePoolClick = (pos: string) => {
    setSwappingIndex(null);
    if (!currentList.includes(pos)) {
      onChange(postesCompetition, [...currentList, pos]);
      setSelectedPoolPos(null);
    } else {
      setSelectedPoolPos(selectedPoolPos === pos ? null : pos);
    }
  };

  const handleBadgeClick = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();

    if (selectedPoolPos) {
      if (!currentList.includes(selectedPoolPos)) {
        onChange(postesCompetition, [...currentList, selectedPoolPos]);
      }
      setSelectedPoolPos(null);
      return;
    }

    if (swappingIndex !== null) {
      if (swappingIndex === index) {
        setSwappingIndex(null);
        return;
      }
      const list = [...currentList];
      const temp = list[swappingIndex];
      list[swappingIndex] = list[index];
      list[index] = temp;
      
      onChange(postesCompetition, list);
      setSwappingIndex(null);
    } else {
      setSwappingIndex(index);
    }
  };

  const handleRemove = (e: React.MouseEvent, pos: string) => {
    e.stopPropagation();
    onChange(postesCompetition, currentList.filter(p => p !== pos));
    setSwappingIndex(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '16px' }}>
      
      {/* Help Section */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '-8px' }}>
        <button 
          type="button" 
          onClick={() => setShowHelp(!showHelp)} 
          style={{ 
            background: 'none', 
            border: 'none', 
            cursor: 'pointer', 
            color: showHelp ? '#fbbf24' : 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            borderRadius: '16px',
            transition: 'background 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'var(--list-bg)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
        >
          <Lightbulb size={18} />
          <span style={{ fontSize: '0.85rem' }}>À quoi ça sert ?</span>
        </button>
      </div>

      {showHelp && (
        <div style={{
          background: 'rgba(245, 158, 11, 0.1)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          borderRadius: '8px',
          padding: '16px',
          fontSize: '0.9rem',
          color: 'var(--text-primary)',
          position: 'relative'
        }}>
          <button 
            type="button" 
            onClick={() => setShowHelp(false)} 
            style={{ position: 'absolute', top: '8px', right: '8px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
          >
            <X size={16} />
          </button>
          <h4 style={{ color: '#fbbf24', marginTop: 0, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Lightbulb size={16} /> Ordre de préférence des postes
          </h4>
          <p style={{ margin: '0 0 8px 0' }}>
            Lors de la génération d'équipes d'entraînement (Option D), l'algorithme utilise votre ordre de postes souhaités pour vous placer sur le terrain :
          </p>
          <ol style={{ margin: '0 0 8px 0', paddingLeft: '24px' }}>
            <li><b>⭐ 1er (Phare) :</b> Votre poste de prédilection en priorité.</li>
            <li><b>🥈 2e (Secondaire) :</b> Utilisé si votre poste phare est déjà pourvu dans les équipes.</li>
            <li><b>🥉 3e :</b> 3ème choix de repli.</li>
            <li><b>4️⃣ 4e :</b> Dernier choix.</li>
          </ol>
          <p style={{ margin: 0 }}>
            💡 <i>Astuce : Cliquez sur deux badges pour échanger leur ordre de priorité instantanément.</i>
          </p>
        </div>
      )}

      {/* Buffer Souhaités */}
      <div 
        style={{ 
          border: '1px solid var(--surface-border)', 
          borderRadius: '12px',
          padding: '14px',
          background: 'var(--list-bg)',
          transition: 'all 0.2s'
        }}
      >
        <div style={{ fontSize: '0.9rem', marginBottom: '12px', color: 'var(--text-secondary)', fontWeight: 600 }}>
          Postes souhaités (par ordre de priorité) :
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {currentList.map((pos, idx) => {
            const isSwapping = swappingIndex === idx;
            const rankLabels = ['⭐ 1er choix (Poste phare)', '🥈 2e choix (Poste secondaire)', '🥉 3e choix (Repli)', '4️⃣ 4e choix (Dernier recours)'];
            const rankColors = ['#fbbf24', '#93c5fd', '#fca5a5', '#d1d5db'];
            const label = rankLabels[idx] || `Poste ${idx + 1}`;
            const posFullNames: Record<string, string> = {
              'Ar': 'Arrière',
              'Avc': 'Avant centre',
              'P': 'Pivot',
              'A': 'Ailier'
            };
            return (
              <div 
                key={pos} 
                onClick={(e) => handleBadgeClick(e, idx)}
                className={`badge ${isSwapping ? 'shake-animation' : ''}`}
                title="Cliquez sur deux badges pour intervertir leur priorité"
                style={{ 
                  background: isSwapping ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.03)', 
                  border: isSwapping ? '1px solid #fbbf24' : '1px solid var(--surface-border)',
                  color: 'var(--text-primary)', 
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  fontSize: '0.9rem',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              >
                {/* Ligne 1 : Niveau de priorité et action */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontWeight: 600, color: rankColors[idx] || '#fbbf24', fontSize: '0.86rem' }}>
                    {label}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.75rem', color: isSwapping ? '#fbbf24' : 'var(--text-secondary)', fontWeight: isSwapping ? 'bold' : 'normal' }}>
                      {isSwapping ? 'Sélectionnez un autre' : 'Inverser ⇅'}
                    </span>
                    <span 
                      onClick={(e) => handleRemove(e, pos)} 
                      style={{ 
                        opacity: 0.7, 
                        padding: '0 4px', 
                        cursor: 'pointer', 
                        fontSize: '1.2rem',
                        lineHeight: 1,
                        color: '#ef4444' 
                      }}
                      title="Retirer ce poste"
                    >
                      ×
                    </span>
                  </div>
                </div>

                {/* Ligne 2 : Poste assigné (Retour à la ligne) */}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <span style={{ 
                    padding: '4px 10px', 
                    borderRadius: '6px', 
                    background: 'rgba(245, 158, 11, 0.16)', 
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#fbbf24', 
                    fontWeight: 'bold',
                    fontSize: '0.88rem'
                  }}>
                    {pos} — {posFullNames[pos] || pos}
                  </span>
                </div>
              </div>
            );
          })}
          {currentList.length === 0 && (
            <span style={{ opacity: 0.5, fontSize: '0.85rem', fontStyle: 'italic', padding: '4px 0' }}>
              Aucun poste sélectionné. Cliquez sur un poste ci-dessous pour l'ajouter.
            </span>
          )}
        </div>
      </div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: rotate(0deg); }
          25% { transform: rotate(-5deg); }
          50% { transform: rotate(0deg); }
          75% { transform: rotate(5deg); }
        }
        .shake-animation {
          animation: shake 0.3s infinite;
          box-shadow: 0 0 8px rgba(255,255,255,0.5);
        }
      `}</style>

      {/* Pool */}
      <div>
        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
          Ajouter un poste :
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {ALL_POSITIONS.map(pos => {
            const isAlreadyAdded = currentList.includes(pos);
            return (
              <button
                key={pos}
                type="button"
                onClick={() => handlePoolClick(pos)}
                disabled={isAlreadyAdded}
                className="badge"
                style={{
                  cursor: isAlreadyAdded ? 'not-allowed' : 'pointer',
                  background: isAlreadyAdded ? 'rgba(255,255,255,0.04)' : 'var(--surface-color)',
                  border: isAlreadyAdded ? '1px solid var(--surface-border)' : '1px solid rgba(245, 158, 11, 0.4)',
                  color: isAlreadyAdded ? 'var(--text-secondary)' : '#fbbf24',
                  opacity: isAlreadyAdded ? 0.4 : 1,
                  padding: '6px 14px',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  transition: 'all 0.15s'
                }}
              >
                {pos === 'Ar' ? 'Ar (Arrière)' : pos === 'Avc' ? 'Avc (Avant centre)' : pos === 'P' ? 'P (Pivot)' : 'A (Ailier)'}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
