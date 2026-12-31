import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatRippleModule } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AgendaPanel } from './panels/agenda-panel';
import { AlertsPanel } from './panels/alerts-panel';
import { DatePicker } from './panels/date-picker';
import { DayPanel } from './panels/day-panel';
import { Command, CommandPalette } from './panels/command-palette';
import { DashboardView } from './panels/dashboard-view';
import { NoticesPanel } from './panels/notices-panel';
import { QuickBar } from './panels/quick-bar';
import { PrintSheet } from './panels/print-sheet';
import { ThemesPanel } from './panels/themes-panel';
import { TimelineView } from './panels/timeline-view';
import { ToyMove, ToyTray } from './panels/toy-tray';
import {
  addDays,
  daysInMonth,
  formatDay,
  iso,
  IsoDate,
  MONTHS,
  parts,
  toDayNumber,
} from './planner/dates';
import { CategoryId, categoryColor, nextStart, occurrencesIn, samplePlans } from './planner/plans';
import { InstallService } from './planner/install.service';
import { toCsv } from './planner/csv';
import { download } from './planner/download';
import { HolidayService } from './planner/holiday.service';
import { Layout, Light, PlannerStore } from './planner/planner.store';
import { Draft, QuickPlan } from './planner/quick-add';
import { ReminderService } from './planner/reminder.service';
import { daysAway } from './planner/reminders';
import { Mood, SoundService } from './planner/sound.service';
import { SyncService } from './planner/sync.service';
import { WeatherService } from './planner/weather.service';
import { THEMES } from './planner/themes';
import type { HoverInfo, YearScene } from './scene/year-scene';

type Panel = 'day' | 'agenda' | 'notices' | 'alerts' | 'themes';
export type View = 'calendar' | 'timeline' | 'dashboard';

const VIEWS: readonly { id: View; name: string; icon: string }[] = [
  { id: 'calendar', name: 'Calendar', icon: 'calendar' },
  { id: 'timeline', name: 'Timeline', icon: 'timeline' },
  { id: 'dashboard', name: 'Dashboard', icon: 'insights' },
];

const PHONE = 760;
/** The season of each month, for the ear. */
const MOODS: readonly Mood[] = (['winter', 'spring', 'summer', 'autumn'] as const).flatMap(
  (season) => [season, season, season],
);
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

@Component({
  imports: [
    AgendaPanel,
    AlertsPanel,
    DatePicker,
    DayPanel,
    DashboardView,
    PrintSheet,
    TimelineView,
    MatBadgeModule,
    NoticesPanel,
    MatButtonModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatRippleModule,
    MatTooltipModule,
    QuickBar,
    ThemesPanel,
    ToyTray,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
  host: {
    '(window:keydown)': 'onKey($event)',
    '(window:resize)': 'measure()',
  },
})
export class App {
  protected readonly store = inject(PlannerStore);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly months = MONTHS;

  private readonly dialog = inject(MatDialog);
  protected readonly holidays = inject(HolidayService);
  protected readonly weather = inject(WeatherService);
  protected readonly sync = inject(SyncService);
  protected readonly install = inject(InstallService);
  private readonly sound = inject(SoundService);
  protected readonly reminders = inject(ReminderService);
  protected readonly today = this.reminders.today;
  protected readonly year = signal(parts(this.today()).year);
  protected readonly month = signal<number | null>(null);
  protected readonly selected = signal<IsoDate | null>(null);
  protected readonly panel = signal<Panel | null>(null);
  protected readonly views = VIEWS;
  protected readonly view = signal<View>('calendar');
  /** The sheet for the printer exists only while it is needed. */
  protected readonly printing = signal(false);
  protected readonly hover = signal<HoverInfo | null>(null);
  protected readonly newCategory = signal<CategoryId | null>(null);
  protected readonly preview = signal<QuickPlan | null>(null);
  protected readonly loaded = signal(0);
  /** The camera has been moved away from where the view puts it. */
  protected readonly strayed = signal(false);
  protected readonly sceneState = signal<'loading' | 'ready' | 'failed'>('loading');
  private readonly size = signal({ width: innerWidth, height: innerHeight });
  private readonly darkDevice = signal(matchMedia('(prefers-color-scheme: dark)').matches);
  protected readonly light = computed<Light>(
    () => this.store.light() ?? this.store.theme().light ?? (this.darkDevice() ? 'night' : 'day'),
  );
  /** Set when drawing with effects turned out to be too much for this device. */
  private readonly tooSlow = signal(false);
  private readonly effects = computed(
    () => this.store.effects() ?? (this.size().width >= PHONE && !this.tooSlow()),
  );

  protected readonly layout = computed<Layout>(
    () => this.store.layout() ?? (this.size().width < PHONE ? 'grid' : 'wheel'),
  );
  protected readonly occurrences = computed(() =>
    occurrencesIn(this.store.visiblePlans(), this.year()),
  );
  /** What the scene shows: the plans, and the one being typed. */
  private readonly shown = computed(() => {
    const preview = this.preview();
    if (!preview) return this.occurrences();
    const { dated: _, ...plan } = preview;
    return occurrencesIn([...this.store.visiblePlans(), { ...plan, id: 'preview' }], this.year());
  });
  /** For each month, how many plans it has and where they fall, as shares of its length. */
  protected readonly monthStrips = computed(() =>
    MONTHS.map((name, month) => {
      const first = toDayNumber(iso(this.year(), month, 1));
      const days = daysInMonth(this.year(), month);
      const plans = this.occurrences().filter((o) => o.from < first + days && o.to >= first);
      // The last plan of a day covers the others, so no more bars are needed than there are days.
      const colors = new Array<string | undefined>(days);
      for (const o of plans) {
        const color = categoryColor(o.plan.category);
        colors.fill(color, Math.max(o.from - first, 0), Math.min(o.to - first + 1, days));
      }
      const bars: { left: number; width: number; color: string }[] = [];
      for (let from = 0, to = 0; from < days; from = to) {
        while (to < days && colors[to] === colors[from]) to++;
        const color = colors[from];
        if (color)
          bars.push({ left: (from / days) * 100, width: ((to - from) / days) * 100, color });
      }
      return { name, count: plans.length, bars };
    }),
  );
  private readonly notices = computed(() =>
    this.store.notices().filter((n) => !n.until || n.until >= this.today()),
  );
  /** Across the top: important notices, and countdowns to what is nearest. */
  protected readonly pills = computed(() => {
    const today = this.today();
    const notices = this.notices()
      .filter((n) => n.important)
      .map((n) => ({ key: n.id, text: n.text, color: n.color, toy: null, day: null }));
    const countdowns = this.store.plans().flatMap((plan) => {
      const day = plan.countdown ? nextStart(plan, today) : null;
      if (!day || plan.done.includes(day)) return [];
      const when = day < today ? 'on now' : daysAway(day, today).toLowerCase();
      return [
        { key: plan.id, text: `${plan.title}, ${when}`, color: null, toy: plan.category, day },
      ];
    });
    countdowns.sort((a, b) => a.day.localeCompare(b.day));
    return [...notices.slice(0, 2), ...countdowns.slice(0, 3)];
  });
  protected readonly hasPills = computed(() => this.pills().length > 0 || this.store.saveFailed());
  /** The day that a plan goes to when none is named: the chosen one, or a sensible one in view. */
  protected readonly likelyDay = computed(() => {
    const selected = this.selected();
    if (selected) return selected;
    const now = parts(this.today());
    const month = this.month();
    if (month === null) return this.year() === now.year ? this.today() : iso(this.year(), 0, 1);
    const isNow = this.year() === now.year && month === now.month;
    return isNow ? this.today() : iso(this.year(), month, 1);
  });
  protected readonly tooltip = computed(() => {
    const info = this.hover();
    if (!info) return null;
    const plans = info.day ? this.plansOn(info.day) : [];
    const count = this.monthStrips()[info.month].count;
    const sky = info.day && this.weather.on(info.day);
    return {
      // Keep it on screen near the right and bottom edges.
      x: Math.min(info.x + 14, this.size().width - 230),
      y: Math.min(info.y + 18, this.size().height - 120),
      title: info.day ? formatDay(info.day, true) : MONTHS[info.month],
      lines: info.day
        ? [
            ...[this.holidays.in(this.year()).get(info.day) ?? []].flat(),
            ...(sky ? [this.weather.describe(sky)] : []),
            ...plans.map((o) => [o.plan.time, o.plan.title].filter(Boolean).join(' ')),
          ]
        : [count === 1 ? '1 plan' : `${count || 'No'} plans`],
    };
  });
  protected readonly panelTitle = computed(() => {
    switch (this.panel()) {
      case 'day':
        return this.selected() ? formatDay(this.selected()!, true) : '';
      case 'notices':
        return 'Notice board';
      case 'alerts':
        return 'Reminders';
      case 'themes':
        return 'Themes';
      default:
        return `Plans in ${this.year()}`;
    }
  });
  /** The island beside the heading of a day. */
  protected readonly panelMonth = computed(() =>
    this.panel() === 'day' && this.selected() ? parts(this.selected()!).month + 1 : null,
  );
  protected readonly panelAbout = computed(() => {
    const day = this.selected();
    switch (this.panel()) {
      case 'day':
        return day ? daysAway(day, this.today()) : '';
      case 'notices':
        return 'For everything that has no date';
      case 'alerts':
        return 'What is due, and what is coming';
      case 'themes':
        return 'Colours for the calendar and everything around it';
      default:
        return 'Filter by kind or tag, and open any plan';
    }
  });
  protected readonly announcement = computed(() => {
    const day = this.selected();
    if (day) return `${formatDay(day, true)}, ${this.plansOn(day).length} plans`;
    const month = this.month();
    return month === null ? `Whole year ${this.year()}` : `${MONTHS[month]} ${this.year()}`;
  });

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly monthNav = viewChild.required<ElementRef<HTMLElement>>('monthNav');
  private readonly injector = inject(Injector);
  private readonly dayPanel = viewChild(DayPanel);
  private readonly quickBar = viewChild(QuickBar);
  private readonly goToMenu = viewChild<string, MatMenuTrigger>('goTo', { read: MatMenuTrigger });
  private readonly scene = signal<YearScene | null>(null);

  constructor() {
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      this.scene()?.dispose();
    });

    const dark = matchMedia('(prefers-color-scheme: dark)');
    const onDark = () => this.darkDevice.set(dark.matches);
    dark.addEventListener('change', onDark);
    inject(DestroyRef).onDestroy(() => dark.removeEventListener('change', onDark));
    const root = inject(DOCUMENT).documentElement;
    effect(() =>
      root.style.setProperty('color-scheme', this.light() === 'night' ? 'dark' : 'light'),
    );
    effect(() => root.style.setProperty('--month', this.store.theme().months[0]));
    effect(() => {
      root.dataset['theme'] = this.store.themeId();
      root.style.setProperty('--tint', this.store.theme().tint);
    });
    this.listenForChanges();

    const title = inject(Title);
    effect(() => {
      const waiting = this.reminders.due().length;
      title.setTitle(waiting ? `(${waiting}) Year planner` : 'Year planner');
    });
    effect(() => {
      const reminder = this.reminders.latest();
      if (!reminder) return;
      untracked(() => this.sound.play('alert'));
      const when = daysAway(reminder.start, untracked(this.today)).toLowerCase();
      const time = reminder.plan.time ? ` at ${reminder.plan.time}` : '';
      this.snackBar
        .open(`${reminder.plan.title}: ${when}${time}`, 'Open', { duration: 15_000 })
        .onAction()
        .subscribe(() => this.openDay(reminder.start));
    });
    effect(() => {
      const reminder = this.reminders.opened();
      if (reminder) untracked(() => this.openDay(reminder.start));
    });

    afterNextRender(async () => {
      try {
        // Loaded separately, so the controls appear before the 3D code arrives.
        const { YearScene } = await import('./scene/year-scene');
        const scene = await YearScene.create(this.stage().nativeElement, {
          progress: (share) => this.loaded.set(share * 100),
          hover: (info) => this.hover.set(info),
          pickMonth: (month) => this.openMonth(month),
          pickDay: (day) => this.openDay(day),
          pickNothing: () => this.back(),
          pickNotices: () => this.showPanel('notices'),
          strayed: (away) => this.strayed.set(away),
          landed: (force) => this.sound.play('drop', 0.2 + 0.6 * force),
          slow: () => this.tooSlow.set(true),
          movePlan: (o, days) => {
            this.store.move(o.plan.id, o.start, days);
            this.notify(`Moved “${o.plan.title}” to ${formatDay(addDays(o.start, days), true)}`);
          },
        });
        if (destroyed) return scene.dispose();
        this.scene.set(scene);
        this.sceneState.set('ready');
      } catch (error) {
        if (destroyed) return;
        console.error('The 3D view could not start', error);
        this.sceneState.set('failed');
        this.panel.set('agenda');
      }
    });

    effect(() =>
      this.scene()?.setCalendar({
        year: this.year(),
        weekStart: this.store.weekStart(),
        today: this.today(),
      }),
    );
    afterRenderEffect(() => {
      this.month();
      const current = this.monthNav().nativeElement.querySelector('[aria-current]');
      current?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    });
    effect(() => this.scene()?.setOccurrences(this.shown()));
    effect(() => this.scene()?.setSelected(this.selected()));
    effect(() => this.scene()?.setHolidays(this.holidays.in(this.year())));
    effect(() => this.scene()?.setNotices(this.notices()));
    // Nothing is drawn while another view covers it.
    effect(() => this.scene()?.setPaused(this.view() !== 'calendar'));
    effect(() => this.scene()?.setNight(this.light() === 'night'));
    effect(() => this.scene()?.setTheme(this.store.theme()));
    effect(() => this.scene()?.setEffects(this.effects()));
    effect(() => this.scene()?.setWeather(this.weather.now()?.skies ?? null));
    effect(() => {
      const plan = this.preview();
      this.scene()?.setHighlight(plan && { from: plan.start, to: plan.end });
    });
    effect(() => {
      const { width, height } = this.size();
      const phone = width < PHONE;
      const open = this.panel() !== null;
      this.scene()?.setView({
        month: this.month(),
        homeMonth: parts(this.today()).month,
        layout: this.layout(),
        insets: {
          top: (phone ? 124 : 72) + (this.hasPills() ? 44 : 0),
          bottom: phone ? (open ? height * 0.62 : 158) : 84,
          left: phone ? 0 : 184,
          right: !phone && open ? 400 : 0,
        },
      });
    });
  }

  /** Whatever makes a change, a button or another device, sounds the same. */
  private listenForChanges(): void {
    const count = () => {
      const plans = this.store.plans();
      return {
        plans: plans.length,
        done: plans.reduce((sum, p) => sum + p.done.length, 0),
        notices: this.store.notices().length,
      };
    };
    let before: ReturnType<typeof count> | null = null;
    effect(() => {
      const now = count();
      const old = before;
      before = now;
      if (!old) return;
      untracked(() => {
        if (now.plans > old.plans) this.sound.play('add');
        else if (now.plans < old.plans || now.notices < old.notices) this.sound.play('remove');
        else if (now.notices > old.notices) this.sound.play('paper');
        else if (now.done > old.done) this.sound.play('done');
      });
    });
    let month: number | null | undefined;
    effect(() => {
      const next = this.month();
      if (month !== undefined && month !== next) untracked(() => this.sound.play('fly', 0.35));
      month = next;
    });
    effect(() => {
      const now = parts(this.today());
      const shown = this.month() ?? now.month;
      // Winter starts in December.
      const season = MOODS[(shown + 1) % 12];
      const wet = ['rain', 'storm'].includes(this.weather.now()?.skies ?? '');
      const here = shown === now.month && this.year() === now.year;
      this.sound.mood.set(wet && here ? 'rain' : this.light() === 'night' ? 'night' : season);
    });
  }

  protected measure(): void {
    this.size.set({ width: innerWidth, height: innerHeight });
  }

  protected changeYear(by: number): void {
    this.goToYear(this.year() + by);
  }

  /** Material calls whatever drops down a menu; this one holds a calendar. */
  protected pickerIsNoMenu(panelId: string): void {
    document.getElementById(panelId)?.setAttribute('role', 'dialog');
  }

  protected openMonth(month: number): void {
    this.month.set(month);
    this.selected.set(null);
    if (this.panel() === 'day') this.panel.set(null);
  }

  protected openDay(day: IsoDate): void {
    const { year, month } = parts(day);
    if (!this.goToYear(year)) return;
    this.month.set(month);
    this.newCategory.set(null);
    this.selected.set(day);
    this.panel.set('day');
  }

  protected openToday(): void {
    this.reminders.tick();
    this.openDay(this.today());
  }

  protected wholeYear(): void {
    this.month.set(null);
    this.closePanel();
  }

  protected closePanel(): void {
    this.panel.set(null);
    this.selected.set(null);
  }

  /** One step out: panel, then month, then the whole year. */
  protected back(): void {
    if (this.panel() || this.selected()) this.closePanel();
    else if (this.view() !== 'calendar') this.view.set('calendar');
    else this.month.set(null);
  }

  protected togglePanel(panel: Panel): void {
    if (this.panel() === panel) this.closePanel();
    else this.showPanel(panel);
  }

  protected showPanel(panel: Panel): void {
    this.selected.set(null);
    this.panel.set(panel);
  }

  protected showView(view: View): void {
    this.hover.set(null);
    this.view.set(view);
  }

  protected exportCsv(): void {
    download(toCsv(this.occurrences()), 'text/csv', `plans-${this.year()}.csv`);
    this.notify(`Exported ${this.occurrences().length} plans of ${this.year()}`, false);
  }

  protected print(): void {
    this.printing.set(true);
    addEventListener('afterprint', () => this.printing.set(false), { once: true });
    afterNextRender(() => print(), { injector: this.injector });
  }

  protected openPalette(): void {
    if (this.dialog.openDialogs.length) return;
    const palette = this.dialog.open(CommandPalette, {
      width: '600px',
      position: { top: '12vh' },
      panelClass: 'palette',
      ariaLabel: 'Commands',
      restoreFocus: false,
      data: {
        commands: this.commands(),
        today: this.today(),
        open: (day: IsoDate) => this.openDay(day),
      },
    });
    // Drawn now, not with the next frame: letters typed straight after Ctrl+K belong to it.
    palette.componentRef?.changeDetectorRef.detectChanges();
  }

  private commands(): Command[] {
    const night = this.light() === 'night';
    const list: (Command | false)[] = [
      {
        name: 'New plan',
        icon: 'add',
        keys: 'N',
        run: () => this.startPlan(this.likelyDay(), null),
      },
      { name: 'Go to today', icon: 'today', keys: 'T', run: () => this.openToday() },
      ...VIEWS.map((v, i) => ({
        name: `Show ${v.name.toLowerCase()}`,
        icon: v.icon,
        keys: String(i + 1),
        run: () => this.showView(v.id),
      })),
      { name: 'All plans', icon: 'list', keys: 'L', run: () => this.showPanel('agenda') },
      { name: 'Reminders', icon: 'bell', keys: 'A', run: () => this.showPanel('alerts') },
      { name: 'Notice board', icon: 'notice', keys: 'B', run: () => this.showPanel('notices') },
      this.store.canUndo() && {
        name: 'Undo',
        icon: 'undo',
        keys: 'Ctrl Z',
        run: () => this.undo(),
      },
      this.store.canRedo() && {
        name: 'Redo',
        icon: 'redo',
        keys: 'Ctrl Shift Z',
        run: () => this.redo(),
      },
      { name: `Print ${this.year()}`, icon: 'print', run: () => this.print() },
      {
        name: `Export ${this.year()} as a spreadsheet (CSV)`,
        icon: 'download',
        run: () => this.exportCsv(),
      },
      {
        name: night ? 'Switch to day' : 'Switch to night',
        icon: night ? 'day' : 'night',
        run: () => this.switchLight(),
      },
      { name: 'Settings and files', icon: 'settings', run: () => void this.openSettings() },
      { name: 'Sync and share', icon: 'sync', run: () => void this.openSync() },
      {
        name: 'Keyboard shortcuts',
        icon: 'keyboard',
        keys: '?',
        run: () => void this.openShortcuts(),
      },
      { name: 'Whole year', icon: 'calendar', run: () => this.goToMonth(null) },
      ...MONTHS.map((name, month) => ({
        name: `Go to ${name}`,
        icon: 'calendar',
        run: () => this.goToMonth(month),
      })),
      { name: 'Next year', icon: 'next', run: () => this.changeYear(1) },
      { name: 'Previous year', icon: 'previous', run: () => this.changeYear(-1) },
      ...THEMES.map((theme) => ({
        name: `Theme: ${theme.name}`,
        icon: 'palette',
        run: () => this.store.setTheme(theme.id),
      })),
    ];
    return list.filter((command) => !!command);
  }

  private goToMonth(month: number | null): void {
    this.view.set('calendar');
    if (month === null) this.wholeYear();
    else this.openMonth(month);
  }

  /** Straightens the view of a month first; from there, goes back to the whole year. */
  protected resetView(): void {
    if (this.strayed()) this.scene()?.resetView();
    else this.wholeYear();
  }

  protected switchLight(): void {
    this.store.setLight(this.light() === 'night' ? 'day' : 'night');
  }

  /** The menu would take letters and arrows for itself; the picker needs them. */
  protected keepFromMenu(event: KeyboardEvent): void {
    if (event.key !== 'Escape') event.stopPropagation();
  }

  protected zoom(factor: number): void {
    this.scene()?.zoom(factor);
  }

  protected async openSettings(): Promise<void> {
    const { SettingsDialog } = await import('./panels/settings-dialog');
    this.dialog.open(SettingsDialog, {
      width: '760px',
      maxWidth: 'calc(100vw - 24px)',
      autoFocus: 'dialog',
    });
  }

  protected async openSync(): Promise<void> {
    const { SyncDialog } = await import('./panels/sync-dialog');
    this.dialog.open(SyncDialog, {
      width: '780px',
      maxWidth: 'calc(100vw - 24px)',
      autoFocus: 'dialog',
    });
  }

  protected async openShortcuts(): Promise<void> {
    const { ShortcutsDialog } = await import('./panels/shortcuts-dialog');
    this.dialog.open(ShortcutsDialog, {
      width: '760px',
      maxWidth: 'calc(100vw - 24px)',
      autoFocus: 'dialog',
    });
  }

  // The toy tray

  protected grabToy({ category, x, y }: ToyMove): void {
    this.sound.play('pick');
    this.scene()?.holdToy(category, x, y);
  }

  protected moveToy({ x, y }: ToyMove): void {
    this.scene()?.moveToy(x, y);
  }

  protected dropToy(category: CategoryId): void {
    const day = this.scene()?.dropToy();
    if (day) this.startPlan(day, category);
  }

  protected dropToyNowhere(): void {
    this.scene()?.dropToy();
  }

  protected startPlan(day: IsoDate, category: CategoryId | null): void {
    this.openDay(day);
    this.newCategory.set(category);
    // The panel may only now be on its way.
    afterNextRender(() => this.dayPanel()?.focusTitle(), { injector: this.injector });
  }

  // The quick bar

  protected showPreview(plan: QuickPlan | null): void {
    this.preview.set(plan);
    if (!plan) return;
    const { year, month } = parts(plan.start);
    if (this.goToYear(year)) this.openMonth(month);
  }

  protected quickAdd(plan: Draft): void {
    this.preview.set(null);
    this.store.save(plan);
    this.notify(`Added “${plan.title}” on ${formatDay(plan.start, true)}`);
    const { year, month } = parts(plan.start);
    if (this.goToYear(year)) this.openMonth(month);
  }

  protected onSaved(event: { message: string; start: IsoDate }): void {
    this.notify(event.message);
    this.openDay(event.start);
  }

  protected redo(): void {
    this.store.redo();
    this.snackBar.dismiss();
  }

  protected undo(): void {
    this.store.undo();
    this.snackBar.dismiss();
  }

  protected loadSamples(): void {
    this.store.addAll(samplePlans(this.year()));
    this.notify('Added sample plans');
  }

  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const typing = target.matches?.('input, textarea, select, [role=combobox]');
    if (event.defaultPrevented) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      return this.openPalette();
    }
    if (event.key === 'Escape') {
      if (!this.dialog.openDialogs.length) this.back();
      return;
    }
    if (typing) return;
    // A dialog or menu in front has the keyboard to itself.
    if (this.dialog.openDialogs.length || target.closest?.('.cdk-overlay-container')) return;
    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (!event.altKey && this.shortcut(event.key)) return event.preventDefault();
    if (target !== this.stage().nativeElement) return;
    if (this.stageKey(event.key)) event.preventDefault();
  }

  private shortcut(key: string): boolean {
    const actions: Record<string, () => void> = {
      '/': () => this.quickBar()?.focus(),
      n: () => this.startPlan(this.likelyDay(), null),
      t: () => this.openToday(),
      g: () => this.goToMenu()?.openMenu(),
      r: () => this.resetView(),
      '+': () => this.zoom(0.75),
      '=': () => this.zoom(0.75),
      '-': () => this.zoom(1.33),
      l: () => this.togglePanel('agenda'),
      b: () => this.togglePanel('notices'),
      a: () => this.togglePanel('alerts'),
      y: () => this.showView(this.view() === 'dashboard' ? 'calendar' : 'dashboard'),
      '1': () => this.showView('calendar'),
      '2': () => this.showView('timeline'),
      '3': () => this.showView('dashboard'),
      c: () => this.togglePanel('themes'),
      '?': () => void this.openShortcuts(),
    };
    const action = actions[key.toLowerCase()];
    action?.();
    return !!action;
  }

  private stageKey(key: string): boolean {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[key];
    if (step) {
      const day = this.selected();
      const month = this.month();
      if (day) this.openDay(addDays(day, step));
      else if (month === null) this.openMonth(parts(this.today()).month);
      else this.openDay(iso(this.year(), month, 1));
      return true;
    }
    if (key === 'PageUp' || key === 'PageDown') {
      const index = (this.month() ?? parts(this.today()).month) + (key === 'PageUp' ? -1 : 1);
      if (this.goToYear(this.year() + Math.floor(index / 12))) this.openMonth((index + 12) % 12);
      return true;
    }
    if (key === 'Enter') {
      if (this.selected()) this.dayPanel()?.focusTitle();
      else this.openMonth(this.month() ?? parts(this.today()).month);
      return true;
    }
    return false;
  }

  private goToYear(year: number): boolean {
    if (year < MIN_YEAR || year > MAX_YEAR) return false;
    if (year !== this.year()) {
      this.year.set(year);
      this.selected.set(null);
      if (this.panel() === 'day') this.panel.set(null);
    }
    return true;
  }

  private plansOn(day: IsoDate) {
    const n = toDayNumber(day);
    return this.occurrences().filter((o) => o.from <= n && o.to >= n);
  }

  protected notify(message: string, canUndo = true): void {
    const bar = this.snackBar.open(message, canUndo ? 'Undo' : undefined, { duration: 7000 });
    bar.onAction().subscribe(() => this.store.undo());
  }
}
