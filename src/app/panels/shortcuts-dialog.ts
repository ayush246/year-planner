import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';

const SHORTCUTS: [string, string][] = [
  ['Ctrl K', 'Every command, and every plan'],
  ['1 2 3', 'Calendar, timeline, dashboard'],
  ['/', 'Type a plan, or find one'],
  ['N', 'New plan on the chosen day'],
  ['T', 'Today'],
  ['G', 'Go to a date'],
  ['R', 'Reset the view'],
  ['+ or −', 'Zoom in or out'],
  ['← ↑ → ↓', 'Move between days, in the calendar'],
  ['Page Up or Down', 'Month before or after'],
  ['L', 'All plans'],
  ['B', 'Notice board'],
  ['A', 'Reminders'],
  ['Y', 'Dashboard'],
  ['C', 'Themes'],
  ['Ctrl Z', 'Undo'],
  ['Ctrl Shift Z', 'Redo'],
  ['Esc', 'One step back'],
  ['?', 'This list'],
];

@Component({
  selector: 'app-shortcuts-dialog',
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>Keyboard shortcuts</h2>
    <mat-dialog-content>
      <dl class="shortcuts">
        @for (item of shortcuts; track item[0]) {
          <div>
            <dt>{{ item[0] }}</dt>
            <dd>{{ item[1] }}</dd>
          </div>
        }
      </dl>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
})
export class ShortcutsDialog {
  protected readonly shortcuts = SHORTCUTS;
}
