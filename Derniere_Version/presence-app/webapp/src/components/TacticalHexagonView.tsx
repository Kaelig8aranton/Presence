import React from 'react';

interface Props {
  group: string[];
  trainingPositions: Record<string, string>;
  data: any;
  guestPlayers: any[];
  departAnticipes: Record<string, string>;
  isActuallyEarlyDeparture: (time?: string) => boolean;
  color: any;
  selectedSwapPlayerId?: string | null;
  swappingPlayerIds?: string[];
  userRole?: string;
  onPlayerClick?: (pid: string) => void;
  onPositionClick?: (position: string) => void;
  shortNamesMap: Record<string, string>;
}

export const TacticalHexagonView: React.FC<Props> = ({ 
  group, trainingPositions, data, guestPlayers, departAnticipes, isActuallyEarlyDeparture, color,
  selectedSwapPlayerId, swappingPlayerIds, onPlayerClick, onPositionClick, shortNamesMap
}) => {
  const parseWishlist = (val: any): string[] => {
    let list = val;
    if (typeof val === 'string') {
      try { list = JSON.parse(val); } catch(e) { list = []; }
    }
    if (!Array.isArray(list)) list = [];
    return list.map((p: string) => {
      if (['Ag', 'Ad'].includes(p)) return 'A';
      if (['Pg', 'Pd'].includes(p)) return 'P';
      return p;
    }).filter(Boolean);
  };

  const getPlayerPositionRank = (player: any, assignedPos?: string): number | null => {
    if (!player || !assignedPos || assignedPos === 'Unknown') return null;
    
    let macroPos = assignedPos;
    if (['Ag', 'Ad'].includes(assignedPos)) macroPos = 'A';
    if (['Pg', 'Pd'].includes(assignedPos)) macroPos = 'P';

    const defaultPos = ['A', 'P', 'Avc', 'Ar'];
    let wishlist = parseWishlist(player.postes_souhaites);

    defaultPos.forEach(p => {
      if (!wishlist.includes(p)) wishlist.push(p);
    });
    wishlist = wishlist.slice(0, 4);

    const idx = wishlist.indexOf(macroPos);
    return idx !== -1 ? idx + 1 : null;
  };

  const getPlayerDisplay = (pid: string, idx: number) => {
    let player = (data?.players || []).find((p: any) => p.id === pid);
    let isGuest = false;
    if (!player) {
      const guest = (guestPlayers || []).find((g: any) => g && g.id === pid);
      if (guest) {
        player = { firstName: guest.name, lastName: '(Invité)', postes_souhaites: guest.postes_souhaites };
        isGuest = true;
      }
    }
    if (!player) return null;
    const departsTime = departAnticipes ? departAnticipes[pid] : undefined;
    const isEarly = isActuallyEarlyDeparture ? isActuallyEarlyDeparture(departsTime) : false;
    
    const isSelected = selectedSwapPlayerId === pid;
    const isSwapping = swappingPlayerIds?.includes(pid);
    const assignedPos = (trainingPositions && trainingPositions[pid]) || 'Unknown';
    const rank = getPlayerPositionRank(player, assignedPos);
    
    let itemClass = "training-player-item";
    if (isSelected) itemClass += " shake-ios";
    if (isSwapping) itemClass += " swap-pulse";

    return (
      <div 
        key={`${pid}_${idx}`} 
        className={itemClass}
        onClick={(e) => {
          if (onPlayerClick) {
            e.stopPropagation();
            onPlayerClick(pid);
          }
        }}
        style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          background: 'rgba(0,0,0,0.6)', 
          padding: '4px 6px', 
          borderRadius: '6px', 
          border: `1px solid ${color?.header || '#a5b4fc'}`, 
          backdropFilter: 'blur(4px)',
          marginTop: idx > 0 ? '4px' : '0',
          cursor: onPlayerClick ? 'pointer' : 'default',
          boxShadow: isSelected ? '0 0 0 2px #3b82f6' : 'none'
        }}
      >
        <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#fff', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'baseline', gap: '2px' }}>
          <span>{isGuest ? player.firstName : (shortNamesMap?.[pid] || `${player.firstName} ${player.lastName || ''}`)}</span>
          {rank !== null && (
            <sub 
              style={{ 
                fontSize: '0.65rem', 
                fontWeight: '800', 
                color: rank === 1 ? '#60a5fa' : rank === 2 ? '#c4b5fd' : rank === 3 ? '#fbbf24' : '#94a3b8',
                lineHeight: 1
              }}
              title={`Poste souhaité n°${rank}`}
            >
              {rank}
            </sub>
          )}
        </span>
        {isEarly && <span style={{ fontSize: '0.65rem', color: '#fbbf24' }}>🕒 {departsTime}</span>}
      </div>
    );
  };

  const playersByPos: Record<string, string[]> = {
    'Ag': [], 'Avc': [], 'Ad': [], 'A': [],
    'Pg': [], 'Ar': [], 'Pd': [], 'P': [],
    'Unknown': []
  };

  (group || []).forEach(pid => {
    const pos = (trainingPositions && trainingPositions[pid]) || 'Unknown';
    if (playersByPos[pos]) playersByPos[pos].push(pid);
    else playersByPos['Unknown'].push(pid);
  });

  const renderZone = (targetPosition: string, pids: string[]) => {
    const isTargetMode = !!selectedSwapPlayerId;
    return (
      <div 
        onClick={(e) => {
          if (isTargetMode && onPositionClick) {
            e.stopPropagation();
            onPositionClick(targetPosition);
          }
        }}
        style={{ 
          flex: 1, 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center',
          minHeight: '60px',
          padding: '4px',
          borderRadius: '8px',
          cursor: isTargetMode ? 'pointer' : 'default',
          background: isTargetMode ? 'rgba(255,255,255,0.08)' : 'transparent',
          border: isTargetMode ? '1px dashed rgba(255,255,255,0.4)' : '1px solid transparent',
          transition: 'background 0.2s, border 0.2s',
          position: 'relative'
        }}
        onMouseEnter={(e) => {
          if (isTargetMode) e.currentTarget.style.background = 'rgba(255,255,255,0.15)';
        }}
        onMouseLeave={(e) => {
          if (isTargetMode) e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
        }}
      >
        {pids.length === 0 && isTargetMode && (
          <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', fontWeight: 'bold', margin: 'auto' }}>
            {targetPosition}
          </span>
        )}
        {pids.map((pid, idx) => getPlayerDisplay(pid, idx))}
      </div>
    );
  };


  return (
    <div style={{ 
      position: 'relative', 
      width: '100%', 
      minHeight: '240px',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '20px 10px',
      background: 'linear-gradient(180deg, #1e3a8a 0%, #172554 100%)',
      overflow: 'hidden',
    }}>
      {/* Tactical pool markings */}
      <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', background: 'rgba(255,255,255,0.1)', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', top: '50%', left: '50%', width: '60px', height: '60px', transform: 'translate(-50%, -50%)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '50%', pointerEvents: 'none' }} />

      {/* Positions: Ligne d'avant (Top half) */}
      <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'flex-start', zIndex: 1 }}>
        {renderZone('Ag', [...playersByPos['Ag'], ...playersByPos['A']])}
        {renderZone('Avc', playersByPos['Avc'])}
        {renderZone('Ad', playersByPos['Ad'])}
      </div>

      {/* Unknowns in center */}
      <div style={{ display: 'flex', justifyContent: 'center', margin: '20px 0', zIndex: 1, minHeight: playersByPos['Unknown'].length > 0 ? 'auto' : '60px' }}>
        {renderZone('Unknown', playersByPos['Unknown'])}
      </div>

      {/* Positions: Ligne d'arrière (Bottom half) */}
      <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'flex-end', marginTop: playersByPos['Unknown'].length > 0 ? '0' : '20px', zIndex: 1 }}>
        {renderZone('Pg', [...playersByPos['Pg'], ...playersByPos['P']])}
        {renderZone('Ar', playersByPos['Ar'])}
        {renderZone('Pd', playersByPos['Pd'])}
      </div>
    </div>
  );
};
