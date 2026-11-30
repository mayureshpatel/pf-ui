import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-screen-toolbar',
  standalone: true,
  templateUrl: './screen-toolbar.html',
  styleUrl: './screen-toolbar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenToolbarComponent {}
