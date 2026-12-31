<div align="center">

<img src="public/icons/icon-192.png" width="88" alt="">

# Year Planner

**Your whole year as twelve floating islands.**<br>
Drop a toy on a day to make a plan, or just type "Rome 3-9 May".

[Features](#features) · [Get started](#get-started) · [Shortcuts](#shortcuts) · [Sync and share](#sync-and-share) · [How it is made](#how-it-is-made)

<img src="docs/images/year.jpg" width="900" alt="The year 2027 as a ring of twelve floating islands, one for each month, around a blossoming tree">

</div>

Year Planner is a 3D calendar for the browser, the phone and the Windows desktop. It needs no account and works offline once installed. Your plans stay on your device unless you turn on syncing, and then they go to a server you run yourself.

## Three ways to see a year

|                                          Month                                           |                                              Timeline                                               |                                                Dashboard                                                 |
| :--------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------: |
| <img src="docs/images/month.jpg" alt="July, a beach island with a summer holiday on it"> | <img src="docs/images/timeline.jpg" alt="The year as a timeline, with a row for each kind of plan"> | <img src="docs/images/dashboard.jpg" alt="The dashboard, with totals and a map of how full each day is"> |
|                     Fly to any month and see each plan on its days.                      |                    Drag bars to move plans, or pull their ends to stretch them.                     |                          See busy days, what comes next and which plans clash.                           |

## Features

**Plan quickly**

- Drag any of 18 toys onto a day, from trips and birthdays to pets, bills and concerts.
- Or type it. The calendar shows the plan before you press Enter:

  | Type this                           | And get                             |
  | ----------------------------------- | ----------------------------------- |
  | `Rome 3-9 May #family`              | A week's trip with a tag            |
  | `Dentist next Friday !high`         | A plan with high priority           |
  | `Yoga every Tuesday 18:00 #me-time` | A weekly plan with a time and a tag |

- Move plans by dragging them. Ctrl+Z undoes any change.

**Keep track of it all**

- Give plans times, tags, priorities, reminders, checklists, repeats and countdowns.
- Tick off or skip a single day of a repeating plan.
- Pin notices to the wagon by the tree.
- See your next plans, clashes and free time on the dashboard.
- Press Ctrl+K to find any command or plan, or filter the list of all plans by kind or tag.

**Make it yours**

- Choose from ten themes, including one made from a colour of your own. Each has a day and a night.
- Add public holidays for your country, the weather in your town and sounds of the season.

**Take it with you**

- Print the year, or export it as a CSV file for Excel.
- Swap plans with other calendar apps through .ics files, and save backups.

|                                   Seasons, at night                                   |                                       Studio                                        |                                    Candy                                     |                                  Forest                                   |
| :-----------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------: | :--------------------------------------------------------------------------: | :-----------------------------------------------------------------------: |
| <img src="docs/images/night.jpg" alt="The Seasons theme at night, with lanterns lit"> | <img src="docs/images/studio.jpg" alt="The Studio theme, in muted blues and greys"> | <img src="docs/images/candy.jpg" alt="The Candy theme, in pink and pastels"> | <img src="docs/images/forest.jpg" alt="The Forest theme, in deep greens"> |

The pictures in the dialogs, the panels and the dashboard come from the same Blender workshop as the islands:

<img src="docs/images/settings.jpg" width="900" alt="The settings, in three sections, each with a rendered picture">

## Get started

You need [Node.js](https://nodejs.org) 22.22.3 or later, 24.15 or later, or 26. In the project folder:

```bash
npm install
npm start
```

Open <http://localhost:4200> and choose **Show sample plans** to look around.

### Install it as an app

- **Windows:** `npm run desktop:build` makes an installer in `src-tauri/target/release/bundle/nsis`. It needs [Rust](https://rustup.rs) and the Visual Studio build tools. Closing the window leaves the app in the tray, so reminders still arrive; quit it from there.
- **Phone or browser:** build it with `npm run build:app` and serve `dist/app/browser`, or use the sync server below. Then install it from the browser's menu. Browsers allow this only over https or on localhost.

In a browser, reminders come up while the planner is open. Any you missed wait under the bell.

## Shortcuts

| Key         | What it does                  | Key            | What it does   |
| ----------- | ----------------------------- | -------------- | -------------- |
| `Ctrl K`    | Find a command or plan        | `T`            | Today          |
| `/`         | Type a plan                   | `G`            | Go to a date   |
| `N`         | New plan                      | `R`            | Reset the view |
| `1` `2` `3` | Calendar, timeline, dashboard | `C`            | Themes         |
| `Ctrl Z`    | Undo                          | `Ctrl Shift Z` | Redo           |

Press `?` in the app for the full list.

## Sync and share

Use the same calendar on several devices, or share one with family or a team. The sync server is [PocketBase](https://pocketbase.io), a single program that you run yourself.

```bash
winget install PocketBase.PocketBase
npm run build:app
npm run sync
```

Open <http://127.0.0.1:8090>, choose "Sync and share" in the menu and create an account. A calendar has a share code; anyone with an account on the same server can join with it, and sees and changes all of its plans.

Changes made offline are sent later. If two people change the same plan, the change that is sent last stays; a change wins over a deletion.

To let other devices on your network in, run `npm run sync -- --http 0.0.0.0:8090` and open your computer's address on them. Without https, passwords cross the network unprotected, so do this only at home. Anyone who can reach the server can create an account. For use over the internet, give it a domain: `npm run sync -- planner.example.com` gets a certificate by itself.

It has been tried with 60 people editing one calendar at once, and with 5,000 plans in it. A browser has room for about 20,000 plans; when it is full the planner says so.

Everything is kept in `server/pb_data`. Back that folder up.

## How it is made

| Folder            | What it holds                                                                 |
| ----------------- | ----------------------------------------------------------------------------- |
| `src/app/planner` | Dates, plans, storage and the reading of typed plans                          |
| `src/app/scene`   | The 3D view ([Three.js](https://threejs.org)); it knows nothing about Angular |
| `src/app/panels`  | The interface, with [Angular Material](https://material.angular.dev)          |
| `blender`         | Python scripts that model everything in [Blender](https://www.blender.org)    |
| `server`          | The sync server's collections, rules and routes                               |
| `src-tauri`       | The desktop app, with [Tauri](https://tauri.app)                              |
| `tools`           | Scripts that make the sounds and icons, and start the sync server             |
| `e2e`             | Browser tests, with [Playwright](https://playwright.dev)                      |

### Tests

```bash
npm test       # unit tests
npm run e2e    # browser tests
```

The browser tests use Edge; set `PW_CHANNEL=chrome` for another browser. The offline test needs `npm run build:app` first, and the sync tests need PocketBase; without them these are skipped.

### Models, themes and sounds

After changing anything in `blender`, rebuild the models with `npm run models` (about a minute). It needs Blender 5 on your PATH and writes `public/models/world.glb` and the pictures in `public/toys` and `public/art`. The pictures for dialogs and panels are modelled in `blender/art.py`; to redo only some of them, name them:

```bash
blender --background --factory-startup --python blender/build.py -- --art settings,sync,months
```

To add a kind of plan, list it in `CATEGORIES` in `src/app/planner/plans.ts`, give it words in `src/app/planner/quick-add.ts` and model it as `toy_<id>` in `blender/build.py`.

To see all twelve islands in one picture:

```bash
blender --background --factory-startup --python blender/build.py -- --preview sheet.png
```

Themes are a list in `src/app/planner/themes.ts`. The sounds are synthesised by `npm run sounds`, which needs [ffmpeg](https://ffmpeg.org).

## Credits

- Weather from [Open-Meteo](https://open-meteo.com), which is free for non-commercial use.
- Lettering in [Inter](https://rsms.me/inter/), under the SIL Open Font License (`blender/OFL.txt`).
