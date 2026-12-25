import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CaptureForm } from './capture-form';
import { CaptureOutcome, CaptureService } from './capture.service';
import { RejectedCapture } from './contact';

const REJECTED_ADA: RejectedCapture = {
  draft: {
    clientCaptureId: 'rej-1', firstName: 'Ada', lastName: 'Lovelace',
    email: 'ada@gmail', capturedAt: '2026-12-23T10:00:00.000Z',
  },
  reason: 'email invalide',
  rejectedAt: '2026-12-23T10:00:05.000Z',
};

/** Faux use case : on choisit le résultat et les refus affichés, on vérifie les appels. */
function fakeCaptureService(outcome: CaptureOutcome, rejected: readonly RejectedCapture[]) {
  return {
    capture: vi.fn(async () => outcome),
    dismissRejected: vi.fn(async () => undefined),
    pending: signal(0).asReadonly(),
    syncing: signal(false).asReadonly(),
    rejected: signal(rejected).asReadonly(),
    hasRejected: signal(rejected.length > 0).asReadonly(),
  };
}

describe('CaptureForm', () => {
  let fixture: ComponentFixture<CaptureForm>;
  let el: HTMLElement;
  let service: ReturnType<typeof fakeCaptureService>;

  async function setup(
    outcome: CaptureOutcome = { kind: 'sent' },
    rejected: readonly RejectedCapture[] = [],
  ): Promise<void> {
    service = fakeCaptureService(outcome, rejected);
    await TestBed.configureTestingModule({
      imports: [CaptureForm],
      providers: [{ provide: CaptureService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(CaptureForm);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const input = (id: string): HTMLInputElement => el.querySelector<HTMLInputElement>(`#${id}`)!;

  /** Simule la saisie d'un utilisateur dans un champ, puis la sortie du champ. */
  function type(id: string, value: string): void {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input'));
    input(id).dispatchEvent(new Event('blur'));
  }

  /** Remplit un contact valide ; chaque test ne change que ce qu'il vérifie. */
  function fillValid(overrides: Partial<Record<'firstName' | 'lastName' | 'email', string>> = {}): void {
    type('firstName', overrides.firstName ?? 'Ada');
    type('lastName', overrides.lastName ?? 'Lovelace');
    type('email', overrides.email ?? 'ada@example.com');
  }

  async function click(label: string): Promise<void> {
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    if (!button) throw new Error(`Bouton « ${label} » introuvable`);
    button.click();
    await fixture.whenStable();
  }

  async function submit(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  const statusText = (): string => el.querySelector('[role="status"]')?.textContent ?? '';

  it('envoie un contact valide, sans espaces superflus, et confirme l’envoi', async () => {
    await setup({ kind: 'sent' });

    fillValid({ firstName: '  Ada ', lastName: ' Lovelace  ' });
    await submit();

    expect(service.capture).toHaveBeenCalledWith(
      { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', company: undefined },
      undefined,
    );
    await vi.waitFor(() => expect(statusText()).toContain('Contact envoyé'));
  });

  it('bloque l’envoi quand le prénom manque', async () => {
    await setup();

    fillValid({ firstName: '' });
    await submit();

    expect(service.capture).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Le prénom est obligatoire');
    expect(input('firstName').getAttribute('aria-invalid')).toBe('true');
  });

  it('bloque l’envoi quand le nom manque', async () => {
    await setup();

    fillValid({ lastName: '' });
    await submit();

    expect(service.capture).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Le nom est obligatoire');
  });

  it('bloque un email sans extension de domaine (refusé par Salesforce)', async () => {
    await setup();

    fillValid({ email: 'sample@gmail' });
    await submit();

    expect(service.capture).not.toHaveBeenCalled();
    expect(el.textContent).toContain("Format d'email invalide");
  });

  it('rassure l’utilisateur quand le contact est gardé sur l’appareil', async () => {
    await setup({ kind: 'queued' });

    fillValid();
    await submit();

    await vi.waitFor(() => expect(statusText()).toContain("enregistré sur l'appareil"));
  });

  it('garde la saisie quand le serveur refuse le contact', async () => {
    await setup({ kind: 'rejected', reason: 'email invalide', clientCaptureId: 'rej-2' });

    fillValid();
    await submit();

    await vi.waitFor(() => expect(statusText()).toContain('refusé'));
    expect(input('lastName').value).toBe('Lovelace');
  });

  it('affiche les contacts refusés conservés sur l’appareil', async () => {
    await setup({ kind: 'sent' }, [REJECTED_ADA]);

    expect(el.textContent).toContain('Contacts refusés (1)');
    expect(el.textContent).toContain('email invalide');
  });

  it('« Corriger » pré-remplit le formulaire, puis le renvoi remplace le refus', async () => {
    await setup({ kind: 'sent' }, [REJECTED_ADA]);

    await click('Corriger');
    expect(input('email').value).toBe('ada@gmail');
    expect(el.textContent).toContain("Format d'email invalide");   // l'erreur saute aux yeux
    expect(document.activeElement).toBe(input('firstName'));      // focus amené dans le formulaire

    type('email', 'ada@gmail.com');
    await submit();

    expect(service.capture).toHaveBeenCalledWith(
      { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@gmail.com', company: undefined },
      'rej-1',
    );
  });

  it('« Supprimer » retire le refus', async () => {
    await setup({ kind: 'sent' }, [REJECTED_ADA]);

    await click('Supprimer');

    expect(service.dismissRejected).toHaveBeenCalledWith('rej-1');
  });

    it('refuse un prénom fait uniquement d’espaces', async () => {
    await setup();

    fillValid({ firstName: '   ' });
    await submit();

    expect(service.capture).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Le prénom est obligatoire');
  });

  it('limite chaque champ à la longueur acceptée par Salesforce', async () => {
    await setup();

    expect(input('firstName').maxLength).toBe(40);
    expect(input('lastName').maxLength).toBe(80);
    expect(input('email').maxLength).toBe(80);
  });
});