import { computed, inject, Injectable, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SwUpdate } from '@angular/service-worker';

/** Only Chromium has this so far; other browsers have their own menu for it. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

/** Installing the planner as an app, and moving on to new versions of it. */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private readonly offer = signal<InstallPrompt | null>(null);
  readonly possible = computed(() => !!this.offer());

  constructor() {
    addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.offer.set(event as InstallPrompt);
    });
    addEventListener('appinstalled', () => this.offer.set(null));

    const snackBar = inject(MatSnackBar);
    inject(SwUpdate).versionUpdates.subscribe((event) => {
      if (event.type !== 'VERSION_READY') return;
      snackBar
        .open('There is a new version of the planner.', 'Load it')
        .onAction()
        .subscribe(() => location.reload());
    });
  }

  async install(): Promise<void> {
    await this.offer()?.prompt();
    // Each offer works only once.
    this.offer.set(null);
  }
}
