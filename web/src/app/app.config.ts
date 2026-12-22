import { ApplicationConfig, provideBrowserGlobalErrorListeners, isDevMode } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { provideServiceWorker } from '@angular/service-worker';
import { provideHttpClient } from '@angular/common/http';
import { IndexedDbOfflineQueue, OfflineQueuePort } from './capture/offline-queue';
import { ContactApiPort, HttpContactApi } from './capture/contact-api';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideHttpClient(),
    { provide: OfflineQueuePort, useClass: IndexedDbOfflineQueue },
    { provide: ContactApiPort, useClass: HttpContactApi },
  ],
};
