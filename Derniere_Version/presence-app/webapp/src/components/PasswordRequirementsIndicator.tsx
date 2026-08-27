import React from 'react';
import { Check, X, Shield, Sparkles } from 'lucide-react';
import { checkPasswordStrength } from '../utils/passwordPolicy';

interface Props {
  password: string;
  showAlways?: boolean;
}

export const PasswordRequirementsIndicator: React.FC<Props> = ({ password, showAlways = false }) => {
  if (!password && !showAlways) return null;
  const { hasMinLength, hasLetterAndNumber, hasRecommendedLength, hasMixedCase } = checkPasswordStrength(password);

  return (
    <div style={{
      marginTop: '8px',
      marginBottom: '12px',
      padding: '10px 12px',
      borderRadius: '8px',
      background: 'var(--list-bg, rgba(255, 255, 255, 0.04))',
      border: '1px solid var(--surface-border, rgba(255, 255, 255, 0.1))',
      fontSize: '0.8rem'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
        <Shield size={14} style={{ color: 'var(--primary-color, #3b82f6)' }} />
        <span>Règles de sécurité du mot de passe :</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '5px' }}>
        {/* Obligatoires */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: hasMinLength ? '#10b981' : (password ? '#ef4444' : 'var(--text-secondary)') }}>
          {hasMinLength ? <Check size={14} /> : <X size={14} />}
          <span><b>8 caractères minimum</b> <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>(obligatoire)</span></span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: hasLetterAndNumber ? '#10b981' : (password ? '#ef4444' : 'var(--text-secondary)') }}>
          {hasLetterAndNumber ? <Check size={14} /> : <X size={14} />}
          <span><b>Au moins 1 lettre et 1 chiffre</b> <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>(obligatoire)</span></span>
        </div>

        {/* Conseillés */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: hasRecommendedLength ? '#10b981' : 'var(--text-secondary)' }}>
          {hasRecommendedLength ? <Check size={14} /> : <Sparkles size={14} style={{ color: '#f59e0b' }} />}
          <span>12 caractères ou plus <span style={{ fontSize: '0.72rem', color: '#f59e0b' }}>(conseillé)</span></span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: hasMixedCase ? '#10b981' : 'var(--text-secondary)' }}>
          {hasMixedCase ? <Check size={14} /> : <Sparkles size={14} style={{ color: '#f59e0b' }} />}
          <span>Majuscules et minuscules <span style={{ fontSize: '0.72rem', color: '#f59e0b' }}>(conseillé)</span></span>
        </div>
      </div>
    </div>
  );
};
