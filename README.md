# TOM Worship · RCCG Tabernacle of Mercy

Offline church worship presentation software for Windows and macOS. It's built as an installable web app (PWA). After the first load it runs with no internet and no server.

## Branding
- **Name:** the app name, church name and tagline are set in [src/brand.ts](src/brand.ts). Change them there and they update everywhere.
- **Logo files:** the RCCG seal assets are in `public/brand/`. These are the full-colour seal, a white watermark version and the app icons.
- **Colours:** blue `#29166f`, green `#0a8c3d` and red `#a72626` are taken from the seal and defined in `src/index.css`.
- **Fonts:** Inter for the interface and Cormorant Garamond for the name. Both are bundled, so they work offline.
- **Slide watermark:** a small seal appears in a corner of every projector slide. Turn it off or adjust it in **Settings → Branding & Theme → Logo watermark**.
- **Sharper logo:** the supplied logo is 340×340 pixels. A larger PNG or SVG of the seal would look sharper on big screens. Upload one in Settings, or replace the files in `public/brand/`.

## Running it

Requires Node.js 20+ (only needed to build).

```bash
npm install
npm start          # builds, serves on http://localhost:4173 and opens the browser
```

For development with hot reload: `npm run dev`.

### Installing on the church computer
1. Open the app in **Google Chrome** or **Microsoft Edge**. Both are recommended because they support projector display detection.
2. Click the **Install** icon in the address bar. TOM Worship gets its own window, plus a Start Menu or Dock icon.
3. From then on it opens like a desktop app and works fully offline. The service worker caches the whole app, including the KJV Bible.

To serve it on a network or put it on a USB stick, copy the `dist/` folder after `npm run build` to any static web server.

## First run
The setup screen asks for the church name and creates the first **Administrator** account. It can also add sample public-domain hymns and a sample service.

## Running a service
1. **Service Programmes → New programme.** Add songs, scripture, announcements and media, then drag items to reorder them.
2. **Live Presentation.** Pick the programme, then click **Open projector**. In Chrome or Edge, click **Detect displays** first so the window opens full screen on the projector.
3. Click an item to load it into **Preview**. Click **Go live**, or double-click a slide, to send it to the congregation screen.

| Key | Action |
|---|---|
| → / Space / PageDown | Next slide. At the end of an item it moves to the next item. |
| ← / PageUp | Previous slide |
| Enter | Send the preview to live |
| B | Black screen. Keeps your place. |
| C | Clear the text but keep the background |
| L | Show the church logo |
| Esc | Restore the slide that was showing |

Presentation clickers send PageUp/PageDown, so they work too. In the projector window, double-click or press **F** to go full screen.

## Lyrics format
Separate slides with a blank line. A label line starts a section:

```
Verse 1
Amazing grace! How sweet the sound
...

Chorus
...
```

Long sections are split automatically, based on **Settings → Max lyric lines per slide**. If a song has one chorus written once, it is shown after every verse. You can turn this off in **Settings → Branding & Theme**.

## Bible versions
Seven public-domain translations are built in, and all of them work offline:

| Abbr. | Version | Style |
|---|---|---|
| KJV | King James Version (1769) | Traditional |
| BSB | Berean Standard Bible (2022, public domain since 2023) | Modern |
| NHEB | New Heart English Bible | Modern |
| ASV | American Standard Version (1901) | Traditional |
| WBT | Webster Bible (1833) | Traditional |
| DBY | Darby Translation (1890) | Literal |
| YLT | Young's Literal Translation (1898) | Literal |

Pick a version on the Bible page, or in the Scripture tab when adding to a programme. Each scripture item remembers its version, and the slide footer shows it (for example "John 3:16 (BSB)"). Set the default version in **Settings → Preferences**. The texts come from [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases) and were cleaned up: bracketed added words removed and spacing fixed.

NKJV, NIV, NLT, AMP and NASB are copyrighted and need a licence from their publishers, so they are not included.

## Hymn library
**Songs & Hymns → Hymn library** has 76 classic hymns. They are public domain because every author died before about 1950. Examples include Amazing Grace, Blessed Assurance, To God Be the Glory, There Is Power in the Blood, The Comforter Has Come, Abide with Me and some Christmas carols. First-run setup can add them all, or you can add hymns one at a time. The text is in `public/hymns.txt`, one hymn per `# Title` block, so it is easy to add more. Lyrics were entered from standard hymnal texts, so check them against your church's hymnal, since wording differs between hymnals.

## Architecture

| PRD component | Implementation |
|---|---|
| Desktop app (Electron) | Installable PWA (Chrome/Edge) on Windows and macOS |
| React + TypeScript + Tailwind | React 19, TypeScript, Tailwind CSS 4, Vite |
| SQLite + SQLAlchemy | IndexedDB through Dexie: `users, songs, categories, announcements, media, programmes, settings` |
| Media directory | Media files are stored as blobs in IndexedDB, and the browser is asked for persistent storage |
| Python FastAPI backend | Optional Node + Postgres sync server in `server/` (Railway). The app still runs entirely locally; the server keeps computers in step and holds an online copy. |
| Secure IPC / WebSocket | `BroadcastChannel` between the operator console and the projector window |
| Multi-display | Window Management API (`getScreenDetails`), display-change events and projector heartbeats |
| Password hashing | PBKDF2-SHA256 with 310,000 iterations and a per-user salt (WebCrypto) |
| Backup | A `.zip` containing `manifest.json`, `data.json` and `media/*`. A restore is validated first, then applied in one transaction. |

```
src/
  lib/         db, auth, crypto, bible, slides, live (projector sync), display, backup, media, settings
  components/  SlideView (one renderer for thumbnails, preview and projector), UI kit, AddItemPanel
  pages/       Dashboard, Songs, Bible, Announcements, Media, Programmes, ProgrammeEditor, Live, Output, Settings
  lib/sync.ts  offline-first sync: outbox of local changes, push/pull, media upload/download
server/        sync API (Node, Postgres): auth, /api/sync/push|pull, /api/media/:id
public/bibles/   7 public-domain Bible translations (66 books each)
public/hymns.txt 76 public-domain hymns
```

## Hosting: frontend on Vercel, server and database on Railway

```
Vercel  (the app, static files)  ──HTTPS──▶  Railway: server/ (Node API)  ──▶  Railway: Postgres
```

Why not put everything on Vercel? Vercel functions stop after each request and limit uploads to about 4.5 MB, which is too small for worship videos. Railway runs the server all the time and has Postgres built in.

### 1. Put the code on GitHub
Create an empty repository on github.com (no README), then in this folder run:
```bash
git remote add origin https://github.com/<you>/tom-worship.git
git push -u origin main
```

### 2. Railway (server + database)
1. Go to railway.com, choose **New Project → Deploy from GitHub repo**, and pick the repository.
2. In the service's **Settings**, set **Root Directory** to `/server`. It builds with `npm run build` and starts with `npm start` (see `server/railway.json`).
3. In the project, choose **+ Create → Database → PostgreSQL**.
4. In the server service's **Variables**, add:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `SETUP_CODE` = a long random phrase. It's the **church sign-up code**: anyone who knows it can create an administrator account at `/signup`, so share it only with people who should be admins.
   - `CORS_ORIGIN` = your Vercel address, e.g. `https://tom-worship.vercel.app`. Add this after step 3 below.
5. Under **Settings → Networking**, choose **Generate Domain**. Open `https://<domain>/api/health` and check that it shows `"ok":true`.

### 3. Vercel (the app)
1. Go to vercel.com, choose **Add New → Project**, and import the same repository. Keep the Root Directory as `./`; the framework is Vite (see `vercel.json`).
2. Under **Environment Variables**, add `VITE_API_URL` = your Railway address. This only pre-fills the server address in the app.
3. Deploy, then put the Vercel address into Railway's `CORS_ORIGIN`.

### 4. Connect the computers
- **Main computer (has your data):** sign in as admin, then go to **Settings → Cloud sync**. Enter the server address, the `SETUP_CODE`, your username and your password, then click **Upload and connect**.
- **Every other computer:** open `https://<your-app>.vercel.app/login` and sign in with a church account. Everything downloads, media included.
- **New administrators:** open `https://<your-app>.vercel.app/signup` and enter their name, a username, a password and the church sign-up code. The very first sign-up on an empty server also creates the church library (with the hymn library).
- **Operators:** an administrator adds them in **Users & Access**.
- After that, changes sync about every 30 seconds and whenever the internet comes back. The sidebar shows the sync status. Without internet the app keeps working and sends changes later.

### Sync rules
- If two computers edit the same item, the **last save wins**.
- Accounts sync too: the same usernames and passwords work on every computer. Only administrators can change accounts and branding.
- A backup restore is blocked while a computer is connected, so it can't overwrite everyone's data. Disconnect first.
- Media files are stored in Postgres. Railway charges for storage, so keep videos reasonably sized.
- Remove `SETUP_CODE` in Railway to turn sign-up off. Admins can still add people in **Users & Access**. Change it to stop people who knew the old code.

### Running the server locally
```bash
cd server && npm install && npm run build
DATABASE_URL=postgres://... SETUP_CODE=dev PORT=8787 npm start
# and in the app folder: VITE_API_URL=http://localhost:8787 npm run dev
```

## Roles
- **Administrator** has full access: user accounts (as many as needed), branding, backup/restore and all content.
- **Presentation Operator** can edit songs, scripture, announcements, media and programmes, and can present. They cannot manage users, branding or backups.

## Things to know
- **Where data lives:** data belongs to the browser profile on this computer (plus the server, if Cloud sync is connected). Use **Settings → Backup & Restore** regularly, and to move to a new computer. Clearing the browser's site data deletes the library.
- **Bible licensing:** the bundled KJV text is public domain in most countries. In the UK the KJV is under Crown copyright (Crown letters patent), so check this if you distribute there.
- **Safari / Firefox:** the app works in both, but they can't detect displays. Drag the projector window to the projector by hand and double-click it for full screen.
- **Pop-ups:** the projector is a pop-up window, so allow pop-ups for the app if the browser blocks it.
