import { Routes } from '@angular/router';

export const routes: Routes = [
    {
        path : '',
        title : 'Nouveau Contact',
        loadComponent : () => import('./capture/capture-form').then((m) => m.CaptureForm),
    },
    { path: '**', redirectTo: '' },
];
