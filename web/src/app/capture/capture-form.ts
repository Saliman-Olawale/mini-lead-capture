import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CaptureOutcome, CaptureService } from './capture.service';
import { strictEmail } from './email.validator';

/** Tout ce que le formulaire peut afficher : un seul état à la fois. */
type FormStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'error'; readonly reason: string }
  | CaptureOutcome;

type ControlName = 'firstName' | 'lastName' | 'email' | 'company';

const MAX_LENGTH = 255; // aligné sur VARCHAR(255) côté Postgres

/** Adaptateur d'entrée côté front : traduit la saisie utilisateur vers le use case. */
@Component({
  selector: 'app-capture-form',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capture-form.html',
  styleUrl: './capture-form.scss',
})
export class CaptureForm {

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly capture = inject(CaptureService);

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, Validators.maxLength(MAX_LENGTH)]],
    lastName: ['', [Validators.required, Validators.maxLength(MAX_LENGTH)]],
    email: ['', [Validators.required, strictEmail, Validators.maxLength(MAX_LENGTH)]],
    company: ['', [Validators.maxLength(MAX_LENGTH)]],
  });

  protected readonly status = signal<FormStatus>({ kind: 'idle' });

  protected async submit(): Promise<void> {
    if (this.status().kind === 'submitting') return; // évite le double envoi
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { firstName, lastName, email, company } = this.form.getRawValue();
    this.status.set({ kind: 'submitting' });

    try {
      const outcome = await this.capture.capture({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        company: company.trim() || undefined,
      });
      this.status.set(outcome);
      if (outcome.kind !== 'rejected') this.form.reset(); // en cas de refus, on garde la saisie à corriger
    } catch {
      // Seul cas possible : l'appareil n'a pas pu enregistrer la saisie (IndexedDB indisponible).
      this.status.set({ kind: 'error', reason: "Impossible d'enregistrer la saisie sur cet appareil." });
    }
  }

  protected hasError(control: ControlName, error: string): boolean {
    const c = this.form.controls[control];
    return c.touched && c.hasError(error);
  }

  protected isInvalid(control: ControlName): boolean {
    const c = this.form.controls[control];
    return c.touched && c.invalid;
  }
}