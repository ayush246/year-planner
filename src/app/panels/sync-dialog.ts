import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import type { ClientResponseError } from 'pocketbase';
import { PlannerStore } from '../planner/planner.store';
import { Calendar, SyncService } from '../planner/sync.service';
import { DialogHead } from './dialog-head';

const LOCAL_SERVER = 'http://127.0.0.1:8090';

const POINTS = [
  { icon: 'sync', name: 'Always up to date', about: 'Changes reach every device in a moment' },
  { icon: 'group', name: 'Plan together', about: 'Share a code with family or a team' },
  { icon: 'lock', name: 'Yours alone', about: 'Kept on your own server, and nowhere else' },
];

/** Signing in to a sync server, and choosing which calendar this device shows. */
@Component({
  selector: 'app-sync-dialog',
  imports: [
    DialogHead,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    NgTemplateOutlet,
  ],
  template: `
    <app-dialog-head
      name="Sync and share"
      about="One calendar, on every device and with everyone"
    />
    <mat-dialog-content class="sync">
      <div class="sync-side">
        <img src="art/sync.webp" alt="" width="240" height="240" />
        <ul>
          @for (point of points; track point.name) {
            <li>
              <mat-icon [svgIcon]="point.icon" />
              <span>
                <strong>{{ point.name }}</strong>
                <small>{{ point.about }}</small>
              </span>
            </li>
          }
        </ul>
      </div>
      <div class="sync-main">
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (sync.state() === 'elsewhere') {
          <p>The planner is open in another tab, and that one does the syncing. Change it there.</p>
        } @else if (sync.calendar(); as calendar) {
          <p class="settings-state sync-state">
            <mat-icon [svgIcon]="status().icon" />
            <span>
              <strong>{{ calendar.name }}</strong>
              <small role="status">{{ status().text }}</small>
            </span>
          </p>
          @if (sync.state() === 'signed-out') {
            <ng-container [ngTemplateOutlet]="account" />
          } @else {
            <p>
              Anyone who joins with this code on the same server sees and can change every plan.
            </p>
            <div class="share-code">
              <code>{{ calendar.code }}</code>
              <button matButton="tonal" type="button" (click)="copy(calendar.code)">
                <mat-icon svgIcon="copy" /> {{ copied() ? 'Copied' : 'Copy' }}
              </button>
            </div>
            @if (sync.hasAside()) {
              <p>The plans you had before are put aside, and come back when you stop.</p>
            }
            <div class="sync-actions">
              <button matButton="outlined" type="button" (click)="run(() => sync.close(false))">
                Stop on this device
              </button>
              @if (sure()) {
                <button
                  matButton="filled"
                  class="danger"
                  type="button"
                  (click)="run(() => sync.close(true))"
                >
                  Yes, leave it on all devices
                </button>
              } @else {
                <button matButton="outlined" type="button" (click)="sure.set(true)">
                  Leave this calendar…
                </button>
              }
            </div>
          }
        } @else if (sync.email()) {
          <p class="signed-in">
            <span>Signed in as {{ sync.email() }}</span>
            <button class="link" type="button" (click)="run(() => sync.signOut())">Sign out</button>
          </p>
          @if (calendars().length) {
            <h3>Your calendars</h3>
          }
          @for (calendar of calendars(); track calendar.id) {
            <button
              class="field-button"
              type="button"
              (click)="run(() => sync.open(calendar, bring()))"
            >
              <mat-icon svgIcon="calendar" />
              <span>{{ calendar.name }}</span>
              <mat-icon svgIcon="next" />
            </button>
          }
          <h3>Join a calendar</h3>
          <form class="join" (submit)="join($event, code.value)">
            <div class="field">
              <mat-icon svgIcon="tag" />
              <label for="sync-code">Someone’s share code</label>
              <input #code id="sync-code" autocomplete="off" spellcheck="false" />
            </div>
            <button matButton="tonal" type="submit">Join</button>
          </form>
          @if (store.plans().length) {
            <mat-slide-toggle
              id="sync-bring"
              hideIcon
              labelPosition="before"
              [checked]="bring()"
              (change)="bring.set($event.checked)"
            >
              Add the plans on this device to a calendar I open
            </mat-slide-toggle>
          }
          <h3>Start a new one</h3>
          <form class="join" (submit)="create($event, name.value)">
            <div class="field">
              <mat-icon svgIcon="calendar" />
              <label for="sync-name">Name</label>
              <input #name id="sync-name" autocomplete="off" maxlength="60" value="Our year" />
            </div>
            <button matButton="filled" type="submit">Start</button>
          </form>
          <p>A new calendar starts with the plans on this device.</p>
        } @else {
          <p>
            You need a sync server, a small program that you run yourself. The readme tells how.
          </p>
          <ng-container [ngTemplateOutlet]="account" />
        }
        @if (problem()) {
          <p class="problem" role="alert">{{ problem() }}</p>
        }

        <ng-template #account>
          <mat-button-toggle-group
            aria-label="Account"
            hideSingleSelectionIndicator
            [value]="fresh()"
            (change)="fresh.set($event.value)"
          >
            <mat-button-toggle [value]="true">Create an account</mat-button-toggle>
            <mat-button-toggle [value]="false">Sign in</mat-button-toggle>
          </mat-button-toggle-group>
          <form
            id="sync-account"
            (submit)="signIn($event, address.value, email.value, password.value)"
          >
            <div class="field">
              <mat-icon svgIcon="sync" />
              <label for="sync-address">Server address</label>
              <input
                #address
                id="sync-address"
                autocomplete="url"
                required
                spellcheck="false"
                [value]="sync.address() ?? here()"
              />
            </div>
            <div class="field">
              <mat-icon svgIcon="email" />
              <label for="sync-email">Email</label>
              <input #email id="sync-email" type="email" autocomplete="email" required />
            </div>
            <div class="field">
              <mat-icon svgIcon="lock" />
              <label for="sync-password">Password, at least 8 characters</label>
              <input
                #password
                id="sync-password"
                type="password"
                minlength="8"
                required
                [autocomplete]="fresh() ? 'new-password' : 'current-password'"
              />
            </div>
            <button matButton="filled" type="submit" [disabled]="busy()">
              {{ fresh() ? 'Create an account' : 'Sign in' }}
            </button>
          </form>
        </ng-template>
      </div>
    </mat-dialog-content>
  `,
})
export class SyncDialog {
  protected readonly sync = inject(SyncService);
  protected readonly store = inject(PlannerStore);
  protected readonly points = POINTS;
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly sure = signal(false);
  protected readonly copied = signal(false);
  protected readonly bring = signal(false);
  protected readonly fresh = signal(!this.sync.address());
  protected readonly calendars = signal<readonly Calendar[]>([]);
  /** When a sync server also serves this page, that is the one to use. */
  protected readonly here = signal(LOCAL_SERVER);

  protected readonly status = computed(() => {
    switch (this.sync.state()) {
      case 'fine':
        if (this.sync.refused()) {
          return {
            icon: 'sync-problem',
            text: 'Synced, except for what is too long. Shorten the longest notes to send the rest.',
          };
        }
        return { icon: 'done', text: 'Everything is up to date' };
      case 'offline':
        return {
          icon: 'sync-problem',
          text: 'The server can’t be reached. Your changes are safe here and will be sent later.',
        };
      case 'signed-out':
        return { icon: 'sync-problem', text: 'Sign in again to go on syncing' };
      case 'gone':
        return { icon: 'sync-problem', text: 'You have left this calendar on another device' };
      default:
        return { icon: 'sync', text: 'Syncing…' };
    }
  });

  constructor() {
    effect(() => {
      if (this.sync.email() && !this.sync.calendar()) {
        void this.run(async () => this.calendars.set(await this.sync.calendars()));
      }
    });
    void this.lookHere();
  }

  protected async run(action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.problem.set('');
    try {
      await action();
      this.sure.set(false);
    } catch (error) {
      this.problem.set(explain(error as ClientResponseError));
    }
    this.busy.set(false);
  }

  protected signIn(event: Event, address: string, email: string, password: string): void {
    event.preventDefault();
    void this.run(() => this.sync.signIn(address, email.trim(), password, this.fresh()));
  }

  protected join(event: Event, code: string): void {
    event.preventDefault();
    if (code.trim()) void this.run(() => this.sync.join(code, this.bring()));
  }

  protected create(event: Event, name: string): void {
    event.preventDefault();
    if (name.trim()) void this.run(() => this.sync.create(name.trim()));
  }

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
    } catch {
      this.problem.set('The code couldn’t be copied. Select it and copy it by hand.');
    }
  }

  private async lookHere(): Promise<void> {
    if (!location.protocol.startsWith('http') || this.sync.address()) return;
    try {
      const response = await fetch('/api/planner/hello');
      const answer = response.ok ? await response.json() : null;
      if (answer?.planner) this.here.set(location.origin);
    } catch {
      // Only the page itself is served from here.
    }
  }
}

function explain({ status, response }: ClientResponseError): string {
  const fields = response?.['data'] ?? {};
  if (!status) return 'The server can’t be reached. Is the address right, and is it running?';
  if (fields.email) return 'There may already be an account with that email. Try signing in.';
  if (fields.password) return 'Choose a password of at least 8 characters.';
  if (fields.code) return 'No calendar has that code.';
  if (fields.identity || status === 400) return 'The email or the password is wrong.';
  return response?.['message'] || 'That didn’t work. Try again.';
}
