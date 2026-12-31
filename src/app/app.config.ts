import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { provideIcons } from './icons';
import { inDesktopApp } from './planner/desktop';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideIcons(),
    // Keeps a copy of the app, so that it opens without a connection.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() && !inDesktopApp }),
  ],
};
