import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X, ChevronLeft, Sparkles, Check, ArrowRight, MoveLeft, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';

export interface TourStep {
  stepId: string;
  stepNumber: number;
  totalSteps: number;
  title: string;
  badge: string;
  icon: string;
  actionInstruction: string;
  description: string;
  bubblePosition: 'top' | 'center' | 'bottom';
  targetSelector?: string;
  tailDirection?: 'up' | 'down' | 'left' | 'right' | 'none';
  tailOffset?: string;
  showSwipeAnim?: 'right' | 'left' | 'none';
}

const TOTAL_STEPS = 14;

const TOUR_STEPS: TourStep[] = [
  {
    stepId: 'step_1_presence',
    stepNumber: 1,
    totalSteps: TOTAL_STEPS,
    title: "1/14 • Pointer votre présence",
    badge: "Action requise",
    icon: "🤽",
    actionInstruction: "Cliquez sur Présent (P) ou Absent (A) pour le prochain événement :",
    description: "Votre vote sur l'événement sera automatiquement annulé après le test pour ne pas modifier vos vraies données.",
    bubblePosition: 'bottom',
    tailDirection: 'up',
    tailOffset: '20%'
  },
  {
    stepId: 'step_2_scrubber',
    stepNumber: 2,
    totalSteps: TOTAL_STEPS,
    title: "2/14 • Défilement rapide & précis",
    badge: "Geste requis",
    icon: "⚡",
    actionInstruction: "Scrollez avec la barre sur le côté droit, ou maintenez et déplacez vers la gauche pour un réglage ultra précis !",
    description: "La réglette à droite vous permet de sauter rapidement dans les mois et saisons, ou d'ajuster au jour près en étirant vers la gauche.",
    bubblePosition: 'top',
    targetSelector: '#timeline-scrubber',
    tailDirection: 'right',
    tailOffset: '65px'
  },
  {
    stepId: 'step_3_first_click_timeline',
    stepNumber: 3,
    totalSteps: TOTAL_STEPS,
    title: "3/14 • Retour au prochain événement",
    badge: "1er clic",
    icon: "🎯",
    actionInstruction: "Cliquez une 1ère fois sur l'icône 'Timeline' en bas pour vous repositionner sur le prochain événement !",
    description: "Un appui sur le bouton Timeline vous ramène instantanément sur la prochaine séance à venir.",
    bubblePosition: 'bottom',
    targetSelector: '#nav-timeline',
    tailDirection: 'down'
  },
  {
    stepId: 'step_4_second_click_timeline',
    stepNumber: 4,
    totalSteps: TOTAL_STEPS,
    title: "4/14 • Basculer vers Hors-Club",
    badge: "2e clic",
    icon: "🏊",
    actionInstruction: "Cliquez une 2e fois sur l'icône 'Timeline' en bas pour basculer vers la Timeline Hors-Club !",
    description: "Un second clic rapide alterne automatiquement entre le calendrier officiel du club et vos séances Hors-Club.",
    bubblePosition: 'bottom',
    targetSelector: '#nav-timeline',
    tailDirection: 'down'
  },
  {
    stepId: 'step_5_double_slide_teams',
    stepNumber: 5,
    totalSteps: TOTAL_STEPS,
    title: "5/14 • Aller sur l'onglet Équipes",
    badge: "Geste Swipe",
    icon: "🛡️",
    actionInstruction: "Faites un double slide de droite à gauche sur l'écran (ou cliquez sur 'Équipes' en bas) !",
    description: "Depuis Hors-Club (tout à gauche), glissez 2 fois vers la gauche pour traverser le Club et atteindre l'onglet Équipes.",
    bubblePosition: 'top',
    targetSelector: '#nav-teams',
    tailDirection: 'none',
    showSwipeAnim: 'left'
  },
  {
    stepId: 'step_6_click_team',
    stepNumber: 6,
    totalSteps: TOTAL_STEPS,
    title: "6/14 • Composition & Statistiques",
    badge: "Action requise",
    icon: "📊",
    actionInstruction: "Cliquez sur une équipe pour déplier sa composition et ses statistiques !",
    description: "Consultez les taux d'assiduité, les graphiques de présences et la liste des joueurs de chaque collectif.",
    bubblePosition: 'bottom',
    targetSelector: '.checkbox-row',
    tailDirection: 'up',
    tailOffset: '40%'
  },
  {
    stepId: 'step_7_stats_filters',
    stepNumber: 7,
    totalSteps: TOTAL_STEPS,
    title: "7/14 • Filtres temporels des stats",
    badge: "Action requise",
    icon: "📅",
    actionInstruction: "Cliquez sur l'un des filtres temporels : Semaine, Mois ou Saison !",
    description: "Mesurez la dynamique récente de présence ou faites un bilan complet sur l'ensemble de la saison sportive.",
    bubblePosition: 'bottom',
    targetSelector: '#team-stats-period-selector',
    tailDirection: 'down'
  },
  {
    stepId: 'step_8_player_profile',
    stepNumber: 8,
    totalSteps: TOTAL_STEPS,
    title: "8/14 • Profils des Joueurs",
    badge: "Action requise",
    icon: "👤",
    actionInstruction: "Cliquez sur l'un des prénoms dans 'Joueurs affectés' (à droite) pour afficher sa fiche de profil.",
    description: "Consultez ses coordonnées complètes, ses postes préférés et tout son historique individuel.",
    bubblePosition: 'bottom',
    targetSelector: '#team-players-list .team-player-badge',
    tailDirection: 'up'
  },
  {
    stepId: 'step_9_player_back',
    stepNumber: 9,
    totalSteps: TOTAL_STEPS,
    title: "9/14 • Revenir à la liste",
    badge: "Action requise",
    icon: "🔙",
    actionInstruction: "Cliquez sur le bouton '← Retour' en haut à gauche pour revenir à la liste.",
    description: "Revenez simplement en arrière pour continuer votre navigation.",
    bubblePosition: 'bottom',
    tailDirection: 'none'
  },
  {
    stepId: 'step_10_sort_players',
    stepNumber: 10,
    totalSteps: TOTAL_STEPS,
    title: "10/14 • L'onglet Joueurs & Tri",
    badge: "Action requise",
    icon: "👥",
    actionInstruction: "Allez sur l'onglet 'Joueurs' et changez l'option de tri (ex: Temps d'effort ou Par équipe) !",
    description: "Classez instantanément l'effectif selon le temps de jeu cumulé dans la saison ou par collectif.",
    bubblePosition: 'bottom',
    tailDirection: 'down'
  },
  {
    stepId: 'step_11_swipe_settings',
    stepNumber: 11,
    totalSteps: TOTAL_STEPS,
    title: "11/14 • L'onglet Paramètres",
    badge: "Geste Swipe",
    icon: "⚙️",
    actionInstruction: "Slidez vers la gauche ou cliquez sur l'onglet 'Paramètres' !",
    description: "Accédez à votre compte, mot de passe, apparence sombre/claire et outils club.",
    bubblePosition: 'bottom',
    targetSelector: '#nav-settings',
    tailDirection: 'down',
    showSwipeAnim: 'left'
  },
  {
    stepId: 'step_12_click_notifications',
    stepNumber: 12,
    totalSteps: TOTAL_STEPS,
    title: "12/14 • Ouvrir les Notifications",
    badge: "Action requise",
    icon: "🔔",
    actionInstruction: "Cliquez sur la section 'Notifications' pour ouvrir ses réglages !",
    description: "Découvrez toutes les options d'alertes pour ne rien manquer des convocations et séances.",
    bubblePosition: 'bottom',
    targetSelector: '[data-menu-id="notifications"]',
    tailDirection: 'up'
  },
  {
    stepId: 'step_13_notifications_settings',
    stepNumber: 13,
    totalSteps: TOTAL_STEPS,
    title: "13/14 • Personnaliser vos rappels de présence",
    badge: "Libre & Flexible",
    icon: "⏰",
    actionInstruction: "Chacun est libre de choisir quand recevoir ses rappels de présence !",
    description: "Définissez vos délais personnalisés (ex : 24h, 12h ou 6h avant la séance). Note : pour activer les notifications push sur mobile, l'installation du raccourci écran d'accueil est nécessaire.",
    bubblePosition: 'bottom',
    tailDirection: 'none'
  },
  {
    stepId: 'step_14_pwa_youtube',
    stepNumber: 14,
    totalSteps: TOTAL_STEPS,
    title: "14/14 • Raccourci Écran d'accueil (Mode Appli)",
    badge: "Étape finale",
    icon: "📲",
    actionInstruction: "Installez le raccourci sur votre écran d'accueil via ces vidéos :",
    description: "💡 Ultra léger : Ce n'est pas une application lourde mais un raccourci direct vers le site web. Il ne prend quasiment aucun espace de stockage sur votre téléphone car il tourne en ligne !",
    bubblePosition: 'center',
    tailDirection: 'none'
  }
];

export const InteractiveTour: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { updateRsvp } = useData();

  const [isTourActive, setIsTourActive] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [targetRect, setTargetRect] = useState<{ left: number; right: number; top: number; width: number; height: number; bottom: number } | null>(null);

  // Clé globale par appareil pour ne proposer le tutoriel qu'une seule fois (même en changeant de compte)
  const promptStorageKey = 'presence_tutorial_prompted_device_v1';

  // 1. Proposer automatiquement le tutoriel UNIQUEMENT une seule fois lors de la 1re connexion
  useEffect(() => {
    if (!user || user.mustChangePassword) return;

    const hasPrompted = localStorage.getItem(promptStorageKey) || localStorage.getItem(`presence_tutorial_prompted_${user.id}`);
    if (!hasPrompted) {
      localStorage.setItem(promptStorageKey, 'true');
      const timer = setTimeout(() => {
        setShowPromptModal(true);
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [user, user?.mustChangePassword]);

  // 2. Écouteur global pour lancer le tutoriel (depuis les Paramètres)
  useEffect(() => {
    const handleStartTour = () => {
      if (user) {
        startTour();
      }
    };
    window.addEventListener('start-interactive-tour', handleStartTour);
    return () => window.removeEventListener('start-interactive-tour', handleStartTour);
  }, [user]);

  // 3. Résolution dynamique du sélecteur selon la page active
  const currentStep = TOUR_STEPS[currentStepIndex];

  const getActiveTargetSelector = (): string | undefined => {
    if (!currentStep) return undefined;
    if (currentStep.stepId === 'step_10_sort_players') {
      return location.pathname === '/players' ? '#list-player-sort' : '#nav-players';
    }
    return currentStep.targetSelector;
  };

  // 4. Mesure dynamique de l'élément cible pour un alignement parfait de la flèche
  useEffect(() => {
    if (!isTourActive) return;

    const updateTarget = () => {
      const selector = getActiveTargetSelector();
      if (selector) {
        const el = document.querySelector(selector);
        if (el) {
          const r = el.getBoundingClientRect();
          setTargetRect({ left: r.left, right: r.right, top: r.top, width: r.width, height: r.height, bottom: r.bottom });
          return;
        }
      }
      setTargetRect(null);
    };

    updateTarget();
    const interval = setInterval(updateTarget, 150);
    window.addEventListener('resize', updateTarget);
    return () => {
      clearInterval(interval);
      window.removeEventListener('resize', updateTarget);
    };
  }, [isTourActive, currentStepIndex, location.pathname]);

  // 5. Écouteurs d'événements et détection interactive pour progresser
  useEffect(() => {
    if (!isTourActive) return;
    if (!currentStep) return;

    // Étape 1 : Détection du vote de présence sur le vrai événement (avec annulation automatique)
    const handlePresenceVoted = (e: CustomEvent) => {
      if (currentStep.stepId === 'step_1_presence') {
        const { eventId, playerId, prevStatus, prevRetard, prevDepart } = e.detail || {};
        setTimeout(() => {
          if (eventId && playerId && prevStatus) {
            updateRsvp(eventId, playerId, prevStatus, prevRetard, prevDepart);
          }
          setCurrentStepIndex(1); // Passe à l'étape 2 (scrubber)
        }, 800);
      }
    };

    // Étape 2 : Détection de l'utilisation du Scrubber ou du scroll sur la Timeline
    const handleScrubberUsed = () => {
      if (currentStep.stepId === 'step_2_scrubber') {
        setTimeout(() => {
          setCurrentStepIndex(2); // Passe à l'étape 3 (1er clic Timeline)
        }, 500);
      }
    };

    // Étape 3 : 1er clic sur Timeline -> événement 'timeline-action'
    const handleTimelineAction = () => {
      if (currentStep.stepId === 'step_3_first_click_timeline') {
        setTimeout(() => {
          setCurrentStepIndex(3); // Passe à l'étape 4 (2e clic pour Hors-Club)
        }, 400);
      }
    };

    // Étape 4 : 2e clic sur Timeline -> événement 'switch-timeline' ou arrivée sur '/hors-club'
    const handleSwitchTimeline = () => {
      if (currentStep.stepId === 'step_4_second_click_timeline') {
        setTimeout(() => {
          setCurrentStepIndex(4); // Passe à l'étape 5 (double slide vers équipes)
        }, 400);
      }
    };

    // Étape 6 : Clic sur une équipe -> événement 'tour-team-selected'
    const handleTeamSelected = () => {
      if (currentStep.stepId === 'step_6_click_team') {
        setTimeout(() => {
          setCurrentStepIndex(6); // Passe à l'étape 7 (filtres stats)
        }, 400);
      }
    };

    // Étape 7 : Changement de filtre stats -> événement 'tour-stats-filter-changed'
    const handleStatsFilterChanged = () => {
      if (currentStep.stepId === 'step_7_stats_filters') {
        setTimeout(() => {
          setCurrentStepIndex(7); // Passe à l'étape 8 (profil joueur)
        }, 400);
      }
    };

    // Étape 8 : Clic sur un joueur -> événement 'tour-player-selected'
    const handlePlayerSelected = () => {
      if (currentStep.stepId === 'step_8_player_profile') {
        setTimeout(() => {
          setCurrentStepIndex(8); // Passe à l'étape 9 (retour liste)
        }, 400);
      }
    };

    // Étape 9 : Clic retour -> événement 'tour-back-to-list'
    const handleBackToList = () => {
      if (currentStep.stepId === 'step_9_player_back') {
        setTimeout(() => {
          setCurrentStepIndex(9); // Passe à l'étape 10 (onglet joueurs)
        }, 400);
      }
    };

    // Étape 10 : Changement de tri joueurs -> événement 'tour-player-sort-changed'
    const handlePlayerSortChanged = () => {
      if (currentStep.stepId === 'step_10_sort_players') {
        setTimeout(() => {
          setCurrentStepIndex(10); // Passe à l'étape 11 (slide vers paramètres)
        }, 400);
      }
    };

    // Étape 12 : Ouverture de la section Notifications dans les paramètres
    const handleSettingsSectionOpened = (e: CustomEvent) => {
      if (currentStep.stepId === 'step_12_click_notifications' && e.detail?.sectionId === 'notifications') {
        setTimeout(() => {
          setCurrentStepIndex(12); // Passe à l'étape 13 (personnaliser notifs)
        }, 400);
      }
    };

    window.addEventListener('tour-presence-voted', handlePresenceVoted as EventListener);
    window.addEventListener('tour-scrubber-used', handleScrubberUsed);
    window.addEventListener('timeline-action', handleTimelineAction);
    window.addEventListener('switch-timeline', handleSwitchTimeline);
    window.addEventListener('tour-team-selected', handleTeamSelected);
    window.addEventListener('tour-stats-filter-changed', handleStatsFilterChanged);
    window.addEventListener('tour-player-selected', handlePlayerSelected);
    window.addEventListener('tour-back-to-list', handleBackToList);
    window.addEventListener('tour-player-sort-changed', handlePlayerSortChanged);
    window.addEventListener('tour-settings-section-opened', handleSettingsSectionOpened as EventListener);

    // Détection via URL
    if (currentStep.stepId === 'step_4_second_click_timeline' && location.pathname === '/hors-club') {
      setTimeout(() => setCurrentStepIndex(4), 400);
    }
    if (currentStep.stepId === 'step_5_double_slide_teams' && location.pathname === '/teams') {
      setTimeout(() => setCurrentStepIndex(5), 400);
    }
    if (currentStep.stepId === 'step_6_click_team' && location.pathname === '/teams' && location.search.includes('id=')) {
      setTimeout(() => setCurrentStepIndex(6), 400);
    }
    if (currentStep.stepId === 'step_8_player_profile' && location.pathname === '/players' && location.search.includes('id=')) {
      setTimeout(() => setCurrentStepIndex(8), 400);
    }
    if (currentStep.stepId === 'step_11_swipe_settings' && location.pathname === '/settings') {
      setTimeout(() => setCurrentStepIndex(11), 400);
    }
    if (currentStep.stepId === 'step_12_click_notifications' && location.pathname === '/settings' && location.search.includes('section=notifications')) {
      setTimeout(() => setCurrentStepIndex(12), 400);
    }

    return () => {
      window.removeEventListener('tour-presence-voted', handlePresenceVoted as EventListener);
      window.removeEventListener('tour-scrubber-used', handleScrubberUsed);
      window.removeEventListener('timeline-action', handleTimelineAction);
      window.removeEventListener('switch-timeline', handleSwitchTimeline);
      window.removeEventListener('tour-team-selected', handleTeamSelected);
      window.removeEventListener('tour-stats-filter-changed', handleStatsFilterChanged);
      window.removeEventListener('tour-player-selected', handlePlayerSelected);
      window.removeEventListener('tour-back-to-list', handleBackToList);
      window.removeEventListener('tour-player-sort-changed', handlePlayerSortChanged);
      window.removeEventListener('tour-settings-section-opened', handleSettingsSectionOpened as EventListener);
    };
  }, [isTourActive, currentStepIndex, location.pathname, location.search, updateRsvp, currentStep]);

  // Ne rien afficher si l'utilisateur n'est pas connecté
  if (!user) {
    return null;
  }

  const startTour = () => {
    setShowPromptModal(false);
    if (promptStorageKey) {
      localStorage.setItem(promptStorageKey, 'true');
    }
    setCurrentStepIndex(0);
    setIsTourActive(true);
    navigate('/');
  };

  const declinePrompt = () => {
    setShowPromptModal(false);
    if (promptStorageKey) {
      localStorage.setItem(promptStorageKey, 'true');
    }
  };

  const closeTour = () => {
    setIsTourActive(false);
  };

  if (!currentStep) return null;

  // Calcul dynamique de la position de la bulle et de sa flèche
  const bubbleWidth = Math.min(window.innerWidth - 24, 440);
  let bubbleLeft = (window.innerWidth - bubbleWidth) / 2;
  let computedTailOffset = currentStep.tailOffset || '50%';
  let activeTailDirection = currentStep.tailDirection;

  // Calcul dynamique de la position verticale
  let verticalStyle: React.CSSProperties = { top: '50%', transform: 'translateY(-50%)' };

  if (currentStep.stepId === 'step_9_player_back') {
    // Étape 9 : Laisser le haut de l'écran 100% dégagé sur mobile et ordi
    activeTailDirection = 'up';
    bubbleLeft = Math.max(12, Math.min(window.innerWidth - bubbleWidth - 12, 16));
    verticalStyle = { bottom: '75px', transform: 'none' };
    computedTailOffset = '28px';
  } else if (currentStep.stepId === 'step_13_notifications_settings') {
    if (window.innerWidth >= 850) {
      activeTailDirection = 'left';
      bubbleLeft = Math.max(460, Math.min(window.innerWidth - bubbleWidth - 20, (targetRect?.left || 0) + 420));
      const bubbleTop = Math.max(100, Math.min(window.innerHeight - 280, (targetRect?.top || 140) - 15));
      verticalStyle = { top: `${bubbleTop}px`, transform: 'none' };
      computedTailOffset = '28px';
    } else {
      activeTailDirection = 'none';
      verticalStyle = { bottom: '75px', transform: 'none' };
    }
  } else if (targetRect && activeTailDirection !== 'none') {
    const targetCenterX = targetRect.left + targetRect.width / 2;
    bubbleLeft = Math.max(12, Math.min(window.innerWidth - bubbleWidth - 12, targetCenterX - bubbleWidth / 2));
    const tailX = targetCenterX - bubbleLeft;
    const clampedTailX = Math.max(24, Math.min(bubbleWidth - 24, tailX));
    computedTailOffset = `${clampedTailX}px`;

    // Si on est sur l'onglet Joueurs et qu'on cible le sélecteur en haut
    if (currentStep.stepId === 'step_10_sort_players' && location.pathname === '/players') {
      activeTailDirection = 'up';
    }

    if (activeTailDirection === 'up') {
      const bubbleTop = Math.max(65, Math.min(window.innerHeight - 250, targetRect.bottom + 14));
      verticalStyle = { top: `${bubbleTop}px`, transform: 'none' };
    } else if (activeTailDirection === 'down') {
      const bubbleBottom = Math.max(70, window.innerHeight - targetRect.top + 14);
      verticalStyle = { bottom: `${bubbleBottom}px`, transform: 'none' };
    } else if (activeTailDirection === 'left') {
      const bubbleTop = Math.max(65, Math.min(window.innerHeight - 250, targetRect.top - 10));
      verticalStyle = { top: `${bubbleTop}px`, transform: 'none' };
    } else if (activeTailDirection === 'right') {
      const bubbleTop = Math.max(65, Math.min(window.innerHeight - 250, targetRect.top + 10));
      verticalStyle = { top: `${bubbleTop}px`, transform: 'none' };
    }
  } else {
    if (currentStep.bubblePosition === 'top') {
      verticalStyle = { top: '65px', transform: 'none' };
    } else if (currentStep.bubblePosition === 'bottom') {
      verticalStyle = { bottom: '75px', transform: 'none' };
    }
  }

  return (
    <>
      {/* 1. MODALE DE PROPOSITION AU 1ER LANCEMENT DU COMPTE */}
      {showPromptModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 99999,
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          animation: 'fadeIn 0.25s ease-out'
        }}>
          <div style={{
            background: 'var(--surface-color, #1e293b)',
            border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.15))',
            borderRadius: '16px',
            padding: '24px',
            maxWidth: '420px',
            width: '100%',
            boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
            textAlign: 'center'
          }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #38bdf8, #3b82f6)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto',
              fontSize: '1.8rem',
              boxShadow: '0 8px 20px rgba(56, 189, 248, 0.35)'
            }}>
              👋
            </div>

            <h3 style={{ margin: '0 0 10px 0', fontSize: '1.25rem', color: 'var(--text-primary)' }}>
              Bienvenue sur Présence !
            </h3>

            <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: '1.5', margin: '0 0 22px 0' }}>
              Voulez-vous jouer le tutoriel pour découvrir les fonctionnalités du site ?
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={startTour}
                className="btn-primary"
                style={{
                  width: '100%',
                  padding: '12px',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  borderRadius: '10px'
                }}
              >
                <Sparkles size={18} />
                Oui, lancer le tutoriel (14 étapes)
              </button>

              <button
                type="button"
                onClick={declinePrompt}
                className="btn-secondary"
                style={{
                  width: '100%',
                  padding: '10px',
                  fontSize: '0.9rem',
                  borderRadius: '10px',
                  color: 'var(--text-secondary)'
                }}
              >
                Non
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. OVERLAY DU GUIDE INTERACTIF */}
      {isTourActive && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 99990,
          pointerEvents: 'none'
        }}>
          {/* Bouton de fermeture permanent en haut à droite */}
          <button
            type="button"
            onClick={closeTour}
            style={{
              position: 'fixed',
              top: '12px',
              right: '12px',
              zIndex: 99999,
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '30px',
              background: 'rgba(239, 68, 68, 0.92)',
              color: '#fff',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              boxShadow: '0 4px 14px rgba(239, 68, 68, 0.4)',
              fontSize: '0.82rem',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'transform 0.15s, background 0.15s'
            }}
          >
            <X size={16} />
            <span>Quitter le tutoriel</span>
          </button>

          {/* ANIMATION FLOTTANTE DU GESTE SWIPE */}
          {currentStep.showSwipeAnim === 'left' && (
            <div style={{
              position: 'fixed',
              top: '52%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 99992,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px'
            }}>
              <div style={{
                width: '120px',
                height: '60px',
                borderRadius: '30px',
                background: 'rgba(56, 189, 248, 0.25)',
                border: '2px dashed #38bdf8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'swipeLeftAnim 1.6s ease-in-out infinite'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#38bdf8' }}>
                  <MoveLeft size={28} />
                  <span style={{ fontSize: '1.8rem' }}>👈</span>
                </div>
              </div>
              <div style={{
                background: 'rgba(15, 23, 42, 0.85)',
                backdropFilter: 'blur(4px)',
                padding: '6px 14px',
                borderRadius: '20px',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                color: '#38bdf8',
                fontSize: '0.82rem',
                fontWeight: 600
              }}>
                ⬅️ Glissez vers la gauche
              </div>
            </div>
          )}

          {/* BULLE DE BD FLOTTANTE AVEC POSITIONNEMENT DYNAMIQUE */}
          <div style={{
            position: 'fixed',
            left: `${bubbleLeft}px`,
            width: `${bubbleWidth}px`,
            ...verticalStyle,
            pointerEvents: 'auto',
            animation: 'fadeIn 0.2s ease-out'
          }}>
            <div style={{
              position: 'relative',
              background: 'var(--surface-color, #1e293b)',
              border: '2.5px solid #38bdf8',
              borderRadius: '18px',
              padding: '16px 18px',
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5), 0 0 20px rgba(56, 189, 248, 0.3)',
              color: 'var(--text-primary)'
            }}>

              {/* Flèche de BD pointant vers le haut */}
              {activeTailDirection === 'up' && (
                <div style={{
                  position: 'absolute',
                  top: '-12px',
                  left: computedTailOffset,
                  transform: 'translateX(-50%)',
                  width: 0,
                  height: 0,
                  borderLeft: '12px solid transparent',
                  borderRight: '12px solid transparent',
                  borderBottom: '12px solid #38bdf8',
                  filter: 'drop-shadow(0 -2px 4px rgba(0,0,0,0.2))'
                }}>
                  <div style={{
                    position: 'absolute',
                    top: '3px',
                    left: '-10px',
                    width: 0,
                    height: 0,
                    borderLeft: '10px solid transparent',
                    borderRight: '10px solid transparent',
                    borderBottom: '10px solid var(--surface-color, #1e293b)'
                  }} />
                </div>
              )}

              {/* Flèche de BD pointant vers le bas (alignée précisément sur l'élément cible) */}
              {activeTailDirection === 'down' && (
                <div style={{
                  position: 'absolute',
                  bottom: '-12px',
                  left: computedTailOffset,
                  transform: 'translateX(-50%)',
                  width: 0,
                  height: 0,
                  borderLeft: '12px solid transparent',
                  borderRight: '12px solid transparent',
                  borderTop: '12px solid #38bdf8',
                  filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.2))'
                }}>
                  <div style={{
                    position: 'absolute',
                    bottom: '3px',
                    left: '-10px',
                    width: 0,
                    height: 0,
                    borderLeft: '10px solid transparent',
                    borderRight: '10px solid transparent',
                    borderTop: '10px solid var(--surface-color, #1e293b)'
                  }} />
                </div>
              )}

              {/* Flèche de BD pointant vers la gauche */}
              {activeTailDirection === 'left' && (
                <div style={{
                  position: 'absolute',
                  top: currentStep.tailOffset || '20px',
                  left: '-12px',
                  width: 0,
                  height: 0,
                  borderTop: '10px solid transparent',
                  borderBottom: '10px solid transparent',
                  borderRight: '12px solid #38bdf8'
                }}>
                  <div style={{
                    position: 'absolute',
                    top: '-8px',
                    left: '3px',
                    width: 0,
                    height: 0,
                    borderTop: '8px solid transparent',
                    borderBottom: '8px solid transparent',
                    borderRight: '10px solid var(--surface-color, #1e293b)'
                  }} />
                </div>
              )}

              {/* Flèche de BD pointant vers la droite (ex: Scrubber) */}
              {activeTailDirection === 'right' && (
                <div style={{
                  position: 'absolute',
                  top: currentStep.tailOffset || '20px',
                  right: '-12px',
                  width: 0,
                  height: 0,
                  borderTop: '10px solid transparent',
                  borderBottom: '10px solid transparent',
                  borderLeft: '12px solid #38bdf8'
                }}>
                  <div style={{
                    position: 'absolute',
                    top: '-8px',
                    right: '3px',
                    width: 0,
                    height: 0,
                    borderTop: '8px solid transparent',
                    borderBottom: '8px solid transparent',
                    borderLeft: '10px solid var(--surface-color, #1e293b)'
                  }} />
                </div>
              )}

              {/* Barre de progression supérieure */}
              <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '4px',
                background: 'rgba(255, 255, 255, 0.1)',
                borderTopLeftRadius: '16px',
                borderTopRightRadius: '16px',
                overflow: 'hidden'
              }}>
                <div style={{
                  height: '100%',
                  width: `${(currentStep.stepNumber / currentStep.totalSteps) * 100}%`,
                  background: 'linear-gradient(90deg, #38bdf8, #3b82f6)',
                  transition: 'width 0.3s ease'
                }} />
              </div>

              {/* En-tête de la bulle */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', marginTop: '2px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.4rem' }}>{currentStep.icon}</span>
                  <span style={{ 
                    fontWeight: 'bold', 
                    fontSize: '0.98rem', 
                    color: '#38bdf8' 
                  }}>
                    {currentStep.title}
                  </span>
                </div>
                <span className="badge" style={{ 
                  background: 'rgba(56, 189, 248, 0.15)', 
                  color: '#38bdf8', 
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: '12px'
                }}>
                  {currentStep.badge}
                </span>
              </div>

              {/* Action attendue mise en valeur */}
              <div style={{ 
                margin: '0 0 8px 0', 
                fontSize: '0.94rem', 
                fontWeight: 600, 
                color: '#f8fafc',
                lineHeight: '1.45',
                background: 'rgba(56, 189, 248, 0.1)',
                padding: '8px 10px',
                borderRadius: '8px',
                borderLeft: '3px solid #38bdf8'
              }}>
                👉 {currentStep.actionInstruction}
              </div>

              {/* Description explicative */}
              <p style={{ 
                margin: '0 0 14px 0', 
                fontSize: '0.82rem', 
                color: 'var(--text-secondary)',
                lineHeight: '1.45'
              }}>
                {currentStep.description}
              </p>

              {/* Liens vidéo PWA intégrés pour l'étape finale 14/14 */}
              {currentStep.stepId === 'step_14_pwa_youtube' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                  <a
                    href="https://youtube.com/shorts/03H4-8znji4?feature=share"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'rgba(59, 130, 246, 0.15)',
                      border: '1px solid rgba(59, 130, 246, 0.35)',
                      color: '#60a5fa',
                      textDecoration: 'none',
                      fontSize: '0.86rem',
                      fontWeight: 600
                    }}
                  >
                    <span>🍎 Tutoriel iOS (iPhone / iPad)</span>
                    <ExternalLink size={15} />
                  </a>

                  <a
                    href="https://youtube.com/shorts/SIHjTQCb-io?feature=share"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'rgba(16, 185, 129, 0.15)',
                      border: '1px solid rgba(16, 185, 129, 0.35)',
                      color: '#34d399',
                      textDecoration: 'none',
                      fontSize: '0.86rem',
                      fontWeight: 600
                    }}
                  >
                    <span>🤖 Tutoriel Android (Samsung, Xiaomi, Pixel...)</span>
                    <ExternalLink size={15} />
                  </a>
                </div>
              )}

              {/* Navigation de secours / Suivant */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingTop: '4px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                {currentStepIndex > 0 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentStepIndex(prev => Math.max(0, prev - 1))}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      background: 'transparent',
                      border: '1px solid var(--surface-border)',
                      color: 'var(--text-secondary)',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <ChevronLeft size={14} /> Précédent
                  </button>
                ) : <div />}

                {currentStep.stepId === 'step_14_pwa_youtube' ? (
                  <button
                    type="button"
                    onClick={closeTour}
                    className="btn-primary"
                    style={{
                      padding: '7px 16px',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: '#22c55e',
                      borderColor: '#16a34a',
                      color: '#fff',
                      cursor: 'pointer'
                    }}
                  >
                    <Check size={16} /> Terminer le tutoriel 🎉
                  </button>
                ) : currentStep.stepId === 'step_13_notifications_settings' ? (
                  <button
                    type="button"
                    onClick={() => setCurrentStepIndex(13)}
                    className="btn-primary"
                    style={{
                      padding: '6px 14px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer'
                    }}
                  >
                    Étape suivante (Raccourci) <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCurrentStepIndex(prev => Math.min(TOUR_STEPS.length - 1, prev + 1))}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      background: 'transparent',
                      border: 'none',
                      color: '#38bdf8',
                      fontSize: '0.78rem',
                      fontWeight: '500',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    Passer cette étape <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
