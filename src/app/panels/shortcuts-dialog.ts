import { Component } from '@angular/core';
import { MatDialogModule } from '@angular/material/dialog';
import { DialogHead } from './dialog-head';

/** Keys pressed together are in one string, apart by spaces; other ways to the same are separate. */
const GROUPS: { name: string; keys: [string[], string][] }[] = [
  {
    name: 'Plan',
    keys: [
      [['N'], 'New plan on the chosen day'],
      [['/'], 'Type a plan, or find one'],
      [['Ctrl Z'], 'Undo'],
      [['Ctrl Shift Z'], 'Redo'],
    ],
  },
  {
    name: 'Views',
    keys: [
      [['1'], 'Calendar'],
      [['2'], 'Timeline'],
      [['3', 'Y'], 'Dashboard'],
      [['+', '−'], 'Zoom in and out'],
      [['R'], 'Reset the view'],
    ],
  },
  {
    name: 'Find your way',
    keys: [
      [['Ctrl K'], 'Every command, and every plan'],
      [['T'], 'Today'],
      [['G'], 'Go to a date'],
      [['←', '↑', '→', '↓'], 'Move between days'],
      [['Page Up', 'Page Down'], 'Month before or after'],
      [['Esc'], 'One step back'],
    ],
  },
  {
    name: 'Panels',
    keys: [
      [['L'], 'All plans'],
      [['B'], 'Notice board'],
      [['A'], 'Reminders'],
      [['C'], 'Themes'],
      [['?'], 'This list'],
    ],
  },
];

@Component({
  selector: 'app-shortcuts-dialog',
  imports: [DialogHead, MatDialogModule],
  template: `
    <app-dialog-head name="Keyboard shortcuts" about="Plan the whole year without the mouse" />
    <mat-dialog-content class="shortcuts">
      <img class="shortcuts-art" src="art/keyboard.webp" alt="" width="240" height="200" />
      @for (group of groups; track group.name) {
        <section>
          <h3>{{ group.name }}</h3>
          <dl>
            @for (item of group.keys; track item[1]) {
              <div>
                <dt>{{ item[1] }}</dt>
                <dd>
                  @for (keys of item[0]; track keys) {
                    <span>
                      @for (key of parts(keys); track key) {
                        <kbd>{{ key }}</kbd>
                      }
                    </span>
                  }
                </dd>
              </div>
            }
          </dl>
        </section>
      }
    </mat-dialog-content>
  `,
})
export class ShortcutsDialog {
  protected readonly groups = GROUPS;
  protected readonly parts = (keys: string) => (keys.startsWith('Page') ? [keys] : keys.split(' '));
}
