import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CaptureOutcome, CaptureService } from './capture.service';
import { RejectedCapture } from './contact';
import { strictEmail } from './email.validator';
import { notBlank } from './not-blank.validator';

/** Tout ce que le formulaire peut afficher : un seul état à la fois. */
type FormStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'error'; readonly reason: string }
  | CaptureOutcome;

type ControlName = 'firstName' | 'lastName' | 'email' | 'company';

/** Longueurs maximales des champs standard du Lead Salesforce : on bloque avant que le CRM ne refuse. */
export const LIMITS = { firstName: 40, lastName: 80, email: 80, company: 255 } as const;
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

  private readonly firstField = viewChild.required<ElementRef<HTMLInputElement>>('firstField');

    protected readonly limits = LIMITS;

  protected readonly form = this.fb.group({
    firstName: ['', [Validators.required, notBlank, Validators.maxLength(LIMITS.firstName)]],
    lastName: ['', [Validators.required, notBlank, Validators.maxLength(LIMITS.lastName)]],
    email: ['', [Validators.required, strictEmail, Validators.maxLength(LIMITS.email)]],
    company: ['', [Validators.maxLength(LIMITS.company)]],
  });

  protected readonly status = signal<FormStatus>({ kind: 'idle' });
  /** Identifiant du refus en cours de correction, ou null pour une nouvelle saisie. */
  protected readonly correcting = signal<string | null>(null);

  protected async submit(): Promise<void> {
    if (this.status().kind === 'submitting') return; // évite le double envoi
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { firstName, lastName, email, company } = this.form.getRawValue();
    this.status.set({ kind: 'submitting' });

    try {
      const outcome = await this.capture.capture(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          company: company.trim() || undefined,
        },
        this.correcting() ?? undefined,
      );
      this.status.set(outcome);
      if (outcome.kind === 'rejected') {
        // Refusé à nouveau : la saisie reste à l'écran, liée au NOUVEAU refus qu'elle remplacera.
        this.correcting.set(outcome.clientCaptureId);
      } else {
        this.correcting.set(null);
        this.form.reset();
      }
    } catch {
      // Seul cas possible : l'appareil n'a pas pu enregistrer la saisie (IndexedDB indisponible).
      this.status.set({ kind: 'error', reason: "Impossible d'enregistrer la saisie sur cet appareil." });
    }
  }

  /** Pré-remplit le formulaire avec un contact refusé, et y amène le focus. */
  protected edit(rejected: RejectedCapture): void {
    const { firstName, lastName, email, company } = rejected.draft;
    this.form.setValue({ firstName, lastName, email, company: company ?? '' });
    this.form.markAllAsTouched();          // montre tout de suite ce qui ne va pas
    this.correcting.set(rejected.draft.clientCaptureId);
    this.status.set({ kind: 'idle' });
    this.firstField().nativeElement.focus();
  }

  protected cancelCorrection(): void {
    this.correcting.set(null);
    this.form.reset();
  }

  protected async dismiss(clientCaptureId: string): Promise<void> {
    try {
      await this.capture.dismissRejected(clientCaptureId);
      if (this.correcting() === clientCaptureId) this.cancelCorrection();
    } catch {
      this.status.set({ kind: 'error', reason: "Impossible de supprimer ce contact de l'appareil." });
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