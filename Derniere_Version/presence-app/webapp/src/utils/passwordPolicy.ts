export interface PasswordValidationResult {
  hasMinLength: boolean;
  hasLetterAndNumber: boolean;
  hasRecommendedLength: boolean;
  hasMixedCase: boolean;
  isValid: boolean;
  errorMessage?: string;
}

export function checkPasswordStrength(password: string): PasswordValidationResult {
  const hasMinLength = (password || '').length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password || '');
  const hasNumber = /[0-9]/.test(password || '');
  const hasLetterAndNumber = hasLetter && hasNumber;
  const hasRecommendedLength = (password || '').length >= 12;
  const hasMixedCase = /[a-z]/.test(password || '') && /[A-Z]/.test(password || '');

  let errorMessage: string | undefined = undefined;
  if (!password || password.trim() === '') {
    errorMessage = 'Veuillez saisir un mot de passe.';
  } else if (!hasMinLength) {
    errorMessage = 'Le mot de passe doit comporter au moins 8 caractères.';
  } else if (!hasLetterAndNumber) {
    errorMessage = 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }

  return {
    hasMinLength,
    hasLetterAndNumber,
    hasRecommendedLength,
    hasMixedCase,
    isValid: hasMinLength && hasLetterAndNumber,
    errorMessage
  };
}
