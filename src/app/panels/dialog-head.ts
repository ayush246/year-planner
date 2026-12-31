import { Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

/** The top of every dialog: what it is, what it is for, and the way out. */
@Component({
  selector: 'app-dialog-head',
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <div>
      <h2 mat-dialog-title>{{ name() }}</h2>
      <p>{{ about() }}</p>
    </div>
    <button matIconButton type="button" mat-dialog-close aria-label="Close">
      <mat-icon svgIcon="close" />
    </button>
  `,
})
export class DialogHead {
  readonly name = input.required<string>();
  readonly about = input.required<string>();
}
