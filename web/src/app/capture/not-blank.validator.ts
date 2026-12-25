import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Refuse une saisie faite uniquement d'espaces, que Validators.required laisse passer.
 * Renvoie la même erreur que required : le message « obligatoire » s'affiche sans rien ajouter.
 */
export const notBlank: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value;
  return typeof value === 'string' && value.length > 0 && value.trim() === '' ? { required: true } : null;
};