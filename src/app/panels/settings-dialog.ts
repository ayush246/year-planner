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
import { TownField } from './town-field';

@Component({
  selector: 'app-settings-dialog',
  imports: [
    CountryField,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    MatSlideToggleModule,
    TownField,
  ],
  template: `
    <h2 mat-dialog-title>Settings</h2>
    <mat-dialog-content class="settings">
      <div>
        <span id="set-light">Light</span>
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
      <div>
        <span id="set-week">Weeks start on</span>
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

      <h3>Sound and picture</h3>
      <mat-slide-toggle
        id="set-sounds"
        hideIcon
        labelPosition="before"
        [checked]="store.sounds()"
        (change)="store.setSounds($event.checked)"
      >
        Sound effects
      </mat-slide-toggle>
      <div>
        <span id="set-background">Sounds of the season</span>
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
      <div>
        <span id="set-effects">Glow and soft focus</span>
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
      @if (inDesktopApp) {
        <mat-slide-toggle
          id="set-autostart"
          hideIcon
          labelPosition="before"
          [checked]="autostart()"
          (change)="changeAutostart($event.checked)"
        >
          Open when I sign in to this computer
        </mat-slide-toggle>
      }

      <h3>Your plans</h3>
      <p>
        @if (sync.calendar(); as calendar) {
          They are kept on this device and in “{{ calendar.name }}”. Deleting them here deletes them
          there too.
        } @else {
          They are kept on this device only. Save a backup now and then, or choose “Sync and share”
          in the menu.
        }
      </p>
      <div class="file-buttons">
        <button matButton="tonal" (click)="saveBackup()">
          <mat-icon svgIcon="download" /> Save a backup
        </button>
        <button matButton="tonal" (click)="backup.click()">
          <mat-icon svgIcon="upload" /> Restore a backup
        </button>
        <button matButton="tonal" (click)="saveCalendar()">
          <mat-icon svgIcon="download" /> Export a calendar file
        </button>
        <button matButton="tonal" (click)="calendar.click()">
          <mat-icon svgIcon="upload" /> Import a calendar file
        </button>
        @if (sure()) {
          <button matButton="filled" class="danger" (click)="clear()">
            Yes, delete all plans and notices
          </button>
        } @else {
          <button matButton (click)="sure.set(true)">Delete everything…</button>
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
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
})
export class SettingsDialog {
  protected readonly store = inject(PlannerStore);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly sync = inject(SyncService);
  protected readonly sure = signal(false);
  protected readonly inDesktopApp = inDesktopApp;
  protected readonly autostart = signal(false);

  constructor() {
    if (inDesktopApp) void opensAtSignIn().then((on) => this.autostart.set(on));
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
