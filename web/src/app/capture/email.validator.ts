import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Email au format exigé par les CRM (Salesforce, HubSpot) : domaine public avec extension.
 * Plus strict que Validators.email, qui accepte "sample@gmail" (valide techniquement, refusé par Salesforce).
 * Même règle que le hub (Contact.java) et l'Apex (ContactLeadService.cls).
 */
const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

export const strictEmail: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = typeof control.value === 'string' ? control.value.trim() : '';
  // Vide : c'est le rôle de Validators.required, pas de celui-ci.
  return value === '' || EMAIL_PATTERN.test(value) ? null : { email: true };
};