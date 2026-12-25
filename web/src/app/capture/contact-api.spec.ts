import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContactDraft } from './contact';
import { HttpContactApi } from './contact-api';

const DRAFT: ContactDraft = {
  clientCaptureId: 'id-1', firstName: 'Ada', lastName: 'Lovelace',
  email: 'ada@example.com', capturedAt: '2026-12-24T10:00:00.000Z',
};

describe('HttpContactApi', () => {
  let api: HttpContactApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpContactApi],
    });
    api = TestBed.inject(HttpContactApi);
    http = TestBed.inject(HttpTestingController);
  });

  /** Envoie le brouillon et fait répondre le faux serveur. */
  function sendAndRespond(status: number, body: string | object | null): Promise<void> {
    const sending = api.send(DRAFT);
    http.expectOne('/api/contacts').flush(body, { status, statusText: 'test' });
    return sending;
  }

  it('envoie la clé d’idempotence au hub', async () => {
    const sending = api.send(DRAFT);
    const req = http.expectOne('/api/contacts');

    expect(req.request.body).toMatchObject({ clientCaptureId: 'id-1', firstName: 'Ada', lastName: 'Lovelace' });
    req.flush(null, { status: 201, statusText: 'Created' });
    await sending;
  });

  it('un 422 du hub est un refus définitif, avec son message', async () => {
    await expect(sendAndRespond(422, { status: 422, detail: 'Un Lead existe déjà' }))
      .rejects.toMatchObject({ name: 'RejectedSendError', message: 'Un Lead existe déjà' });
  });

  it('un 503 répondu par le hub est une erreur serveur, comptée contre le contact', async () => {
    await expect(sendAndRespond(503, { status: 503, detail: 'CRM momentanément indisponible' }))
      .rejects.toMatchObject({ name: 'TransientSendError', origin: 'server' });
  });

  it('un 502 d’une passerelle (hub jamais atteint) ne compte pas contre le contact', async () => {
    await expect(sendAndRespond(502, 'Bad Gateway'))
      .rejects.toMatchObject({ name: 'TransientSendError', origin: 'unreachable' });
  });

  it('un réseau coupé (statut 0) ne compte pas contre le contact', async () => {
    const sending = api.send(DRAFT);
    http.expectOne('/api/contacts').error(new ProgressEvent('error'));

    await expect(sending).rejects.toMatchObject({ name: 'TransientSendError', origin: 'unreachable' });
  });
});