import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { CaptureForm } from './capture-form';
import { CaptureOutcome, CaptureService, RejectedCapture } from './capture.service';

/** Faux use case : on choisit le résultat, on vérifie les appels. */
function fakeCaptureService(outcome: CaptureOutcome) {
  return {
    capture: vi.fn(async () => outcome),
    pending: signal(0).asReadonly(),
    syncing: signal(false).asReadonly(),
    rejected: signal<readonly RejectedCapture[]>([]).asReadonly(),
    hasRejected: signal(false).asReadonly(),
    dismissRejected: vi.fn(),
  };
}

describe('CaptureForm', () => {
  let fixture: ComponentFixture<CaptureForm>;
  let el: HTMLElement;
  let service: ReturnType<typeof fakeCaptureService>;

  async function setup(outcome: CaptureOutcome = { kind: 'sent' }): Promise<void> {
    service = fakeCaptureService(outcome);
    await TestBed.configureTestingModule({
      imports: [CaptureForm],
      providers: [{ provide: CaptureService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(CaptureForm);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  /** Simule la saisie d'un utilisateur dans un champ, puis la sortie du champ. */
  function type(id: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  async function submit(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  const statusText = (): string => el.querySelector('[role="status"]')?.textContent ?? '';

  it('envoie un contact valide, sans espaces superflus, et confirme l’envoi', async () => {
    await setup({ kind: 'sent' });

    type('fullName', '  Ada Lovelace ');
    type('email', 'ada@example.com');
    await submit();

    expect(service.capture).toHaveBeenCalledWith('Ada Lovelace', 'ada@example.com', undefined);
    await vi.waitFor(() => expect(statusText()).toContain('Contact envoyé'));
  });

  it('bloque un email invalide et explique pourquoi', async () => {
    await setup();

    type('fullName', 'Ada Lovelace');
    type('email', 'pas-un-email');
    await submit();

    expect(service.capture).not.toHaveBeenCalled();
    expect(el.textContent).toContain("Format d'email invalide");
    expect(el.querySelector('#email')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('rassure l’utilisateur quand le contact est gardé sur l’appareil', async () => {
    await setup({ kind: 'queued' });

    type('fullName', 'Ada Lovelace');
    type('email', 'ada@example.com');
    await submit();

    await vi.waitFor(() => expect(statusText()).toContain("enregistré sur l'appareil"));
  });

  it('garde la saisie quand le serveur refuse le contact', async () => {
    await setup({ kind: 'rejected', reason: 'email invalide' });

    type('fullName', 'Ada Lovelace');
    type('email', 'ada@example.com');
    await submit();

    await vi.waitFor(() => expect(statusText()).toContain('refusé'));
    expect(el.querySelector<HTMLInputElement>('#email')!.value).toBe('ada@example.com');
  });

  it('bloque un email sans extension de domaine (refusé par Salesforce)', async () => {
  await setup();

  type('fullName', 'Ada Lovelace');
  type('email', 'sample@gmail');
  await submit();

  expect(service.capture).not.toHaveBeenCalled();
  expect(el.textContent).toContain("Format d'email invalide");
    });

});