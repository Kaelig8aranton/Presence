import type { EventData, PlayerData, User } from '../types';

export const canViewVideo = (
  ev: EventData, 
  user: User | null, 
  players: PlayerData[]
): boolean => {
  if (!ev.videoLink?.trim()) return false;
  if (!user) return false;
  
  // Admin always sees everything
  if (user.role === 'admin') return true;
  
  // Determine visibility type for the video
  // Fallback to the event's visibility logic if not explicitly set for video
  const visType = ev.videoVisibilityType || ev.visibilityType || (ev.scope === 'team' ? 'team' : 'club');
  
  if (visType === 'team') {
    const tId = ev.videoTeamId || ev.team_id;
    if (!user?.playerId) return false;
    const player = players.find(p => p.id === user.playerId);
    if (!player?.teams || !tId) return false;
    const allowedTeams = tId.split(',');
    if (!player.teams.some(teamId => allowedTeams.includes(teamId))) return false;
  } else if (visType === 'manual') {
    const manualIds = ev.videoUserIds || ev.visibilityUserIds || [];
    if (!user?.playerId || !manualIds.includes(user.playerId)) return false;
  }
  
  return true;
};
