import React, { useState, useEffect } from 'react';
import { useData } from '../context/DataContext';
import type { MatchData } from '../types';
import { getPlayerShortNamesMap } from '../utils/nameUtils';

interface MatchModalProps {
  eventId: string;
  matchId?: string | null;
  onClose: () => void;
}

export const MatchModal: React.FC<MatchModalProps> = ({ eventId, matchId, onClose }) => {
  const { data, addMatch, updateMatch, deleteMatch } = useData();
  const shortNamesMap = getPlayerShortNamesMap(data.players);

  // Rechercher le match si mode édition
  const editingMatch = matchId ? data.matchs.find(m => m.id === matchId) : null;

  // États du formulaire
  const [teamId, setTeamId] = useState('');
  const [opponent, setOpponent] = useState('');
  const [scoreUs, setScoreUs] = useState(0);
  const [scoreOpponent, setScoreOpponent] = useState(0);
  const [halfTimeDuration, setHalfTimeDuration] = useState(15);
  const [pauseDuration, setPauseDuration] = useState(5);
  const [penalties, setPenalties] = useState<Array<{ playerId: string; penalty: '1' | '2' | '5' | 'def' }>>([]);

  // États pour l'ajout d'une pénalité (prison)
  const [selectedPlayerId, setSelectedPlayerId] = useState('');
  const [selectedPenalty, setSelectedPenalty] = useState<'1' | '2' | '5' | 'def'>('2');

  // Charger les données en mode édition
  useEffect(() => {
    if (editingMatch) {
      setTeamId(editingMatch.team_id);
      setOpponent(editingMatch.opponent);
      setScoreUs(editingMatch.score.us);
      setScoreOpponent(editingMatch.score.opponent);
      setHalfTimeDuration(editingMatch.halfTimeDuration);
      setPauseDuration(editingMatch.pauseDuration);
      setPenalties(editingMatch.penalties || []);
    } else if (data.teams.length > 0) {
      setTeamId(data.teams[0].id_equipe);
    }
  }, [editingMatch, data.teams]);

  // Récupérer la liste des joueurs de l'équipe sélectionnée
  const activeTeam = data.teams.find(t => t.id_equipe === teamId);
  const activeTeamPlayers = activeTeam
    ? data.players.filter(p => activeTeam.players.includes(p.id))
    : [];

  // Mettre à jour le joueur par défaut lorsque l'équipe change
  useEffect(() => {
    if (activeTeamPlayers.length > 0) {
      setSelectedPlayerId(activeTeamPlayers[0].id);
    } else {
      setSelectedPlayerId('');
    }
  }, [teamId]);

  const handleAddPenalty = () => {
    if (!selectedPlayerId) return;
    
    // Éviter les doublons exacts ou accumuler
    setPenalties(prev => [
      ...prev,
      { playerId: selectedPlayerId, penalty: selectedPenalty }
    ]);
  };

  const handleRemovePenalty = (index: number) => {
    setPenalties(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamId || !opponent.trim()) return;

    const newMatch: MatchData = {
      id: editingMatch?.id || 'm_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
      event_id: eventId,
      team_id: teamId,
      opponent: opponent.trim(),
      score: { us: Number(scoreUs), opponent: Number(scoreOpponent) },
      halfTimeDuration: Number(halfTimeDuration),
      pauseDuration: Number(pauseDuration),
      penalties
    };

    if (editingMatch) {
      updateMatch(newMatch);
    } else {
      addMatch(newMatch);
    }

    onClose();
  };

  const handleDelete = () => {
    if (editingMatch && window.confirm("Supprimer ce match définitivement ?")) {
      deleteMatch(editingMatch.id);
      onClose();
    }
  };

  return (
    <div className="modal" style={{ display: 'flex', zIndex: 300 }}>
      <div className="modal-backdrop" onClick={onClose}></div>
      <div className="modal-content" style={{ maxWidth: '500px' }}>
        <h3>{editingMatch ? "Modifier le match" : "Nouveau match"}</h3>

        <form onSubmit={handleSubmit}>
          <label htmlFor="match-team-select">Notre équipe :</label>
          <select 
            id="match-team-select"
            value={teamId} 
            onChange={(e) => setTeamId(e.target.value)}
            required
          >
            <option value="" disabled>Sélectionner une équipe</option>
            {data.teams.map(team => (
              <option key={team.id_equipe} value={team.id_equipe}>{team.name}</option>
            ))}
          </select>

          <label htmlFor="match-opponent-input">Adversaire :</label>
          <input 
            type="text" 
            id="match-opponent-input"
            value={opponent} 
            onChange={(e) => setOpponent(e.target.value)} 
            placeholder="Nom de l'équipe adverse"
            required 
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label htmlFor="score-us">Score (Nous) :</label>
              <input 
                type="number" 
                id="score-us"
                value={scoreUs} 
                onChange={(e) => setScoreUs(Number(e.target.value))} 
                min={0}
                required 
              />
            </div>
            <div>
              <label htmlFor="score-opp">Score (Eux) :</label>
              <input 
                type="number" 
                id="score-opp"
                value={scoreOpponent} 
                onChange={(e) => setScoreOpponent(Number(e.target.value))} 
                min={0}
                required 
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label htmlFor="half-duration">Durée mi-temps (min) :</label>
              <input 
                type="number" 
                id="half-duration"
                value={halfTimeDuration} 
                onChange={(e) => setHalfTimeDuration(Number(e.target.value))} 
                min={1}
                required 
              />
            </div>
            <div>
              <label htmlFor="pause-duration">Pause mi-temps (min) :</label>
              <input 
                type="number" 
                id="pause-duration"
                value={pauseDuration} 
                onChange={(e) => setPauseDuration(Number(e.target.value))} 
                min={0}
                required 
              />
            </div>
          </div>

          {/* Section Prisons / Pénalités */}
          <div style={{ borderTop: '1px solid var(--surface-border)', marginTop: '16px', paddingTop: '16px' }}>
            <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', marginBottom: '8px' }}>Pénalités (Prisons) :</h4>
            
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <select 
                value={selectedPlayerId} 
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                style={{ flex: 2, marginBottom: 0 }}
              >
                <option value="" disabled>Joueur pénalisé</option>
                {activeTeamPlayers.map(p => (
                  <option key={p.id} value={p.id}>{shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`}</option>
                ))}
              </select>

              <select 
                value={selectedPenalty} 
                onChange={(e) => setSelectedPenalty(e.target.value as any)}
                style={{ flex: 1, marginBottom: 0 }}
              >
                <option value="1">1 min</option>
                <option value="2">2 min</option>
                <option value="5">5 min</option>
                <option value="def">Définitif</option>
              </select>

              <button 
                type="button" 
                onClick={handleAddPenalty}
                disabled={!selectedPlayerId}
                style={{ padding: '8px 12px' }}
              >
                Ajouter
              </button>
            </div>

            {penalties.length > 0 && (
              <div className="checkbox-list" style={{ maxHeight: '120px', overflowY: 'auto' }}>
                {penalties.map((pen, idx) => {
                  const p = data.players.find(pl => pl.id === pen.playerId);
                  return (
                    <div key={idx} className="checkbox-row justify-between items-center" style={{ padding: '8px 12px' }}>
                      <span style={{ fontSize: '0.85rem' }}>
                        🛑 {p ? (shortNamesMap[p.id] || `${p.firstName} ${p.lastName || ''}`) : pen.playerId} : <b>{pen.penalty === 'def' ? 'Définitif' : `${pen.penalty} min`}</b>
                      </span>
                      <button 
                        type="button" 
                        onClick={() => handleRemovePenalty(idx)}
                        style={{ padding: '2px 6px', background: 'var(--danger-color)', color: '#fff', fontSize: '0.75rem' }}
                      >
                        Retirer
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="buttons-row" style={{ marginTop: '24px' }}>
            {editingMatch && (
              <button 
                type="button" 
                onClick={handleDelete} 
                style={{ background: 'var(--danger-color)', color: '#fff', marginRight: 'auto' }}
              >
                Supprimer
              </button>
            )}

            <button type="button" onClick={onClose}>
              Annuler
            </button>
            
            <button type="submit" className="btn-primary">
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
