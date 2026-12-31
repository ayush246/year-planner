import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { today } from '../planner/dates';
import { inDesktopApp, opensAtSignIn, setOpensAtSignIn } from '../planner/desktop';
import { fromIcs, toIcs } from '../planner/ics';
import { download } from '../planner/download';
import { PlannerStore } from '../planner/planner.store';
import { SyncService } from '../planner/sync.service';
import { CountryField } from './country-field';
import { DialogHead } from './dialog-head';
import { TownField } from './town-field';

const SECTIONS = [
  {
    id: 'general',
    name: 'General',
    icon: 'settings',
    art: 'settings',
    about: 'Light, weeks, holidays and weather',
  },
  {
    id: 'media',
    name: 'Sound and picture',
    icon: 'sound',
    art: 'media',
    about: 'What you hear, and how rich the 3D view is',
  },
  {
    id: 'files',
    name: 'Your plans',
    icon: 'files',
    art: 'files',
    about: 'Backups, and other calendar apps',
  },
];

@Component({
  selector: 'app-settings-dialog',
  imports: [
    CountryField,
    DialogHead,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    MatSlideToggleModule,
    TownField,
  ],
  template: `
    <app-dialog-head name="Settings" about="How the planner looks, sounds and keeps your plans" />
    <mat-dialog-content class="settings">
      <div class="settings-nav" role="tablist" aria-label="Settings">
        @for (s of sections; track s.id; let i = $index) {
          <button
            type="button"
            role="tab"
            [id]="'settings-' + s.id"
            aria-controls="settings-page"
            [attr.aria-selected]="section() === s"
            [tabindex]="section() === s ? 0 : -1"
            (click)="section.set(s)"
            (keydown)="walk($event, i)"
          >
            <mat-icon [svgIcon]="s.icon" /> {{ s.name }}
          </button>
        }
      </div>

      <div
        id="settings-page"
        class="settings-page"
        role="tabpanel"
        [attr.aria-labelledby]="'settings-' + section().id"
      >
        <header>
          <div>
            <h3>{{ section().name }}</h3>
            <p>{{ section().about }}</p>
          </div>
          <img [src]="'art/' + section().art + '.webp'" alt="" width="120" height="120" />
        </header>

        @switch (section().id) {
          @case ('general') {
            <div class="setting">
              <div>
                <strong id="set-light">Light</strong>
                <small>Automatic follows this device</small>
              </div>
              <mat-button-toggle-group
                aria-labelledby="set-light"
                hideSingleSelectionIndicator
                [value]="store.light() ?? 'auto'"
                (change)="store.setLight($event.value === 'auto' ? null : $event.value)"
              >
                <mat-button-toggle value="auto">Automatic</mat-button-toggle>
                <mat-button-toggle value="day">Day</mat-button-toggle>
                <mat-button-toggle value="night">Night</mat-button-toggle>
              </mat-button-toggle-group>
            </div>
            <div class="setting">
              <div>
                <strong id="set-week">First day of the week</strong>
                <small>In the calendar, the date picker and the dashboard</small>
              </div>
              <mat-button-toggle-group
                aria-labelledby="set-week"
                hideSingleSelectionIndicator
                [value]="store.weekStart()"
                (change)="store.setWeekStart($event.value)"
              >
                <mat-button-toggle [value]="1">Monday</mat-button-toggle>
                <mat-button-toggle [value]="0">Sunday</mat-button-toggle>
              </mat-button-toggle-group>
            </div>
            <app-country-field />
            <app-town-field />
            @if (inDesktopApp) {
              <div class="setting">
                <div>
                  <strong id="set-autostart-name">Open when I sign in</strong>
                  <small>So that reminders always come</small>
                </div>
                <mat-slide-toggle
                  id="set-autostart"
                  hideIcon
                  aria-labelledby="set-autostart-name"
                  [checked]="autostart()"
                  (change)="changeAutostart($event.checked)"
                />
              </div>
            }
          }
          @case ('media') {
            <div class="setting">
              <div>
                <strong id="set-sounds-name">Sound effects</strong>
                <small>When you pick up, drop and finish plans</small>
              </div>
              <mat-slide-toggle
                id="set-sounds"
                hideIcon
                aria-labelledby="set-sounds-name"
                [checked]="store.sounds()"
                (change)="store.setSounds($event.checked)"
              />
            </div>
            <div class="setting">
              <div>
                <strong id="set-background">Sounds of the season</strong>
                <small>Birds, waves, wind or rain, to go with the month</small>
              </div>
              <mat-button-toggle-group
                aria-labelledby="set-background"
                hideSingleSelectionIndicator
                [value]="store.background()"
                (change)="store.setBackground($event.value)"
              >
                <mat-button-toggle [value]="0">Off</mat-button-toggle>
                <mat-button-toggle [value]="0.25">Quiet</mat-button-toggle>
                <mat-button-toggle [value]="0.7">Loud</mat-button-toggle>
              </mat-button-toggle-group>
            </div>
            <div class="setting">
              <div>
                <strong id="set-effects">Glow and soft focus</strong>
                <small>Turn it off if the calendar feels slow</small>
              </div>
              <mat-button-toggle-group
                aria-labelledby="set-effects"
                hideSingleSelectionIndicator
                [value]="store.effects() ?? 'auto'"
                (change)="store.setEffects($event.value === 'auto' ? null : $event.value)"
              >
                <mat-button-toggle value="auto">Automatic</mat-button-toggle>
                <mat-button-toggle [value]="true">On</mat-button-toggle>
                <mat-button-toggle [value]="false">Off</mat-button-toggle>
              </mat-button-toggle-group>
            </div>
          }
          @default {
            <p class="settings-state">
              <mat-icon [svgIcon]="sync.calendar() ? 'sync' : 'device'" />
              <span>
                @if (sync.calendar(); as calendar) {
                  <strong>On this device and in “{{ calendar.name }}”</strong>
                  <small>Plans that you delete here are deleted there too.</small>
                } @else {
                  <strong>On this device only</strong>
                  <small>
                    Save a backup now and then, or choose “Sync and share” in the menu.
                  </small>
                }
              </span>
            </p>
            <div class="file-buttons">
              <button type="button" (click)="saveBackup()">
                <mat-icon svgIcon="download" />
                <span>
                  <strong>Save a backup</strong>
                  <small>Plans, notices and tags</small>
                </span>
              </button>
              <button type="button" (click)="backup.click()">
                <mat-icon svgIcon="upload" />
                <span>
                  <strong>Restore a backup</strong>
                  <small>Replaces what is here now</small>
                </span>
              </button>
              <button type="button" (click)="saveCalendar()">
                <mat-icon svgIcon="calendar" />
                <span>
                  <strong>Export a calendar file</strong>
                  <small>For Google, Outlook or Apple</small>
                </span>
              </button>
              <button type="button" (click)="calendar.click()">
                <mat-icon svgIcon="add" />
                <span>
                  <strong>Import a calendar file</strong>
                  <small>Adds its events to your plans</small>
                </span>
              </button>
            </div>
            <div class="setting danger-zone">
              <div>
                <strong>Delete everything</strong>
                <small>All plans and notices. You can undo it straight away.</small>
              </div>
              @if (sure()) {
                <button matButton="filled" class="danger" (click)="clear()">
                  Yes, delete all plans and notices
                </button>
              } @else {
                <button matButton="outlined" (click)="sure.set(true)">Delete everything…</button>
              }
            </div>
          }
        }
      </div>
      <input
        #backup
        id="backup-file"
        type="file"
        accept="application/json,.json"
        hidden
        (change)="restore(backup)"
      />
      <input
        #calendar
        id="calendar-file"
        type="file"
        accept="text/calendar,.ics"
        hidden
        (change)="importCalendar(calendar)"
      />
    </mat-dialog-content>
  `,
})
export class SettingsDialog {
  protected readonly store = inject(PlannerStore);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly sync = inject(SyncService);
  protected readonly sure = signal(false);
  protected readonly sections = SECTIONS;
  protected readonly section = signal(SECTIONS[0]);
  protected readonly inDesktopApp = inDesktopApp;
  protected readonly autostart = signal(false);

  constructor() {
    if (inDesktopApp) void opensAtSignIn().then((on) => this.autostart.set(on));
  }

  /** Arrow keys go through the sections, as in any set of tabs. */
  protected walk(event: KeyboardEvent, i: number): void {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = SECTIONS[(i + step + SECTIONS.length) % SECTIONS.length];
    this.section.set(next);
    document.getElementById(`settings-${next.id}`)?.focus();
  }

  protected async changeAutostart(on: boolean): Promise<void> {
    this.autostart.set(on);
    try {
      await setOpensAtSignIn(on);
    } catch {
      this.autostart.set(!on);
      this.tell('That couldn’t be changed on this computer.');
    }
  }

  protected saveBackup(): void {
    download(this.store.exportJson(), 'application/json', `year-planner-${today()}.json`);
  }

  protected saveCalendar(): void {
    download(toIcs(this.store.plans()), 'text/calendar', `year-planner-${today()}.ics`);
  }

  protected async restore(input: HTMLInputElement): Promise<void> {
    const text = await read(input);
    if (text === null) return;
    if (this.store.restore(text)) {
      this.tell(`Restored ${this.store.plans().length} plans from the backup`, true);
    } else this.tell('That file isn’t a planner backup. Nothing was changed.');
  }

  protected async importCalendar(input: HTMLInputElement): Promise<void> {
    const text = await read(input);
    if (text === null) return;
    const plans = fromIcs(text);
    if (!plans) return this.tell('That file isn’t a calendar. Nothing was changed.');
    if (!plans.length) return this.tell('That calendar has no events in it.');
    this.store.addAll(plans);
    this.tell(plans.length === 1 ? 'Added 1 plan' : `Added ${plans.length} plans`, true);
  }

  protected clear(): void {
    this.store.clear();
    this.sure.set(false);
    this.tell('Deleted everything', true);
  }

  private tell(message: string, canUndo = false): void {
    this.snackBar
      .open(message, canUndo ? 'Undo' : undefined, { duration: 7000 })
      .onAction()
      .subscribe(() => this.store.undo());
  }
}

async function read(input: HTMLInputElement): Promise<string | null> {
  const file = input.files?.[0];
  const text = file ? await file.text() : null;
  // So that the same file can be chosen again.
  input.value = '';
  return text;
}
