# Game Log

A game log you host yourself, for free. Type a game and it's logged, then the art, genre and Metacritic score fill in.
You get a shelf of this year's games, a searchable library, a backlog that can pick your next game, stats, a year in
review every December, and a 3D room to walk around in with your whole collection on the shelves.

Your copy is yours alone: your own address, password and database. Nobody else can see it, including whoever shared this.

## Set it up

You need free accounts at [GitHub](https://github.com/signup), [Cloudflare](https://dash.cloudflare.com/sign-up) and
[RAWG](https://rawg.io/signup). Allow about 20 minutes. It can all be done on a phone.

**First, get a RAWG key** at [rawg.io/apidocs](https://rawg.io/apidocs). It finds art and scores. Treat it like a password.

### The quick way

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/quinnjohnson1997/game-log-template)

1. Tap the button above.
2. Sign in to Cloudflare and connect GitHub when it asks. It makes your own copy of the code and your database.
3. For `APP_PASSWORD`, make up a long password. For `RAWG_KEY`, paste your key.
4. Deploy. Your address ends in `.workers.dev`.

### By hand

1. **Copy the code.** Open [GitHub's importer](https://github.com/new/import), paste `https://github.com/quinnjohnson1997/game-log-template`,
   name it `game-log` and make it private.
2. **Make a database.** In Cloudflare: Storage & databases, D1, Create. Name it `game-log` and copy its ID.
3. **Add the ID.** In your GitHub copy, edit `wrangler.jsonc`, replace `paste-your-database-id-here`, and commit.
4. **Connect it.** In Cloudflare: Workers & Pages, Create application, GitHub, then pick your copy. Name it `game-log`,
   leave the build command empty and use `npx wrangler deploy` as the deploy command.
5. **Add your password and key** as secrets called `APP_PASSWORD` and `RAWG_KEY`, in the Worker's settings under
   Variables and Secrets. If you can only find them under Build, that works too, but publish again afterwards.
6. Open your address and sign in.

**Then put it on your phone:** open the address in Safari, tap Share, then Add to Home Screen.

**Then turn on updates**, so you get new versions: see [Updating your copy](#updating-your-copy).

### If something's off

- **"No password on the server yet"**: `APP_PASSWORD` hasn't reached the app. Check its name and publish again.
- **The build fails**: check the database ID in `wrangler.jsonc`.
- **Extras says "Only Steam is connected"**: the app doesn't have `RAWG_KEY`.

## Time to beat and console covers (optional)

Free, and worth it if you play on PlayStation or Nintendo. IGDB adds times to beat, and upright covers for games Steam
doesn't sell. It uses a Twitch account.

1. Turn on two-factor sign-in at [Twitch](https://www.twitch.tv), under Settings, Security and Privacy.
2. [Register an app](https://dev.twitch.tv/console/apps/create): any unique name, `https://localhost` as the redirect
   address, Application Integration as the category, and Confidential as the type.
3. Open it, copy the Client ID, then make a New Secret and copy that too.
4. In Cloudflare, next to `RAWG_KEY`, add them as `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`, then publish again.

Extras (in Stats) shows the times being filled in, or says if the keys were refused.

## If an AI agent is setting this up

- Follow **By hand** above. `npm ci`, then `npm test` checks the code. There is no build step.
- The person has to make the accounts, choose the password and enter every password, key and token in Cloudflare
  themselves. Never ask for them in a chat, and never put them in a file or a commit.
- `wrangler.jsonc` needs their own `database_id`. The app builds its own tables the first time someone signs in, so don't
  run any migrations.
- The deploy command is `npx wrangler deploy`. Leave `scripts/share-secrets.mjs` as the build command in
  `wrangler.jsonc`: it passes secrets saved as build settings on to the app.
- Finish with **Turn on updates** below, by adding `scripts/update.yml` to the copy as `.github/workflows/update.yml`.
- Later updates replace the app's files, so keep personal changes to `wrangler.jsonc` and `public/models/mine`.

## Updating your copy

Your copy doesn't change by itself until you do the first step below. Updates never touch your games, password, keys or
`wrangler.jsonc`.

### Turn on updates

Do this once, straight after setting up. Cloudflare's button can't do it for you.

1. Open **your own copy** on GitHub, not the page you were sent, and find this section there. It's the repository
   Cloudflare made in your account, probably called `game-log`.
2. Tap [**Add the updater**](../../new/main?filename=.github/workflows/update.yml&value=name%3A%20Update%20Game%20Log%0Aon%3A%0A%20%20schedule%3A%0A%20%20%20%20-%20cron%3A%20%2723%209%20%2A%20%2A%20%2A%27%0A%20%20workflow_dispatch%3A%0Apermissions%3A%0A%20%20contents%3A%20write%0Ajobs%3A%0A%20%20update%3A%0A%20%20%20%20runs-on%3A%20ubuntu-latest%0A%20%20%20%20steps%3A%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fcheckout%40v6%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fsetup-node%40v6%0A%20%20%20%20%20%20%20%20with%3A%0A%20%20%20%20%20%20%20%20%20%20node-version%3A%2024%0A%20%20%20%20%20%20-%20run%3A%20%7C%0A%20%20%20%20%20%20%20%20%20%20git%20fetch%20--depth%201%20https%3A%2F%2Fgithub.com%2Fquinnjohnson1997%2Fgame-log-template%20main%0A%20%20%20%20%20%20%20%20%20%20git%20show%20FETCH_HEAD%3Ascripts%2Fupdate.sh%20%3E%20%22%24RUNNER_TEMP%2Fupdate.sh%22%0A%20%20%20%20%20%20%20%20%20%20bash%20%22%24RUNNER_TEMP%2Fupdate.sh%22%0A). It opens a new file with everything filled in.
3. Tap **Commit changes**.

New versions now arrive by themselves, about once a day.

### Add the Update button (optional)

The app shows **An update is ready** when there's a new version. With this, one tap in the app installs it.

1. Make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for your copy only, with
   Actions set to Read and write.
2. In Cloudflare, next to `APP_PASSWORD`, add `UPDATE_TOKEN` with the token, and `UPDATE_REPO` with
   `your-github-name/game-log`, whatever your copy is called.
3. Publish again.

### Update right now

- **In the app:** tap **Update now** on the notice. It takes about two minutes, then the app reloads.
- **On GitHub:** open **Actions** in your copy, choose **Update Game Log**, then **Run workflow**. Cloudflare publishes
  the new version when it finishes. Close the app fully and open it again to see it.

If your copy is from before the notice existed, do **Turn on updates**, then the GitHub way once.

### If an update goes wrong

- **A red X under Actions** means the new version failed its checks and wasn't installed. Your app stays as it was. Try
  again later, or tell whoever shared the app with you.
- **"Update Game Log" isn't listed under Actions**: do **Turn on updates** in your own copy.
- **To go back**, open your Worker in Cloudflare, then Deployments, and roll back to the one before.

### Good to know about updates

They run new code from whoever shared the app with you, in your app, without asking first, so only turn them on if you
trust them. Changes you made to the app's files are replaced, apart from `wrangler.jsonc` and 3D models you added in
`public/models/mine`. To stop updates, delete `.github/workflows/update.yml`.

## Import a list of games

Stats, Extras, then Import a list (also in the + form). Choose a CSV or paste one game per line. You match the columns, sort any games with no status, and check everything before it saves. Undo it from Extras for two weeks.

## Weekly backup (optional)

1. Create an empty private GitHub repository called `game-log-backup`.
2. Make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for that repository only, with
   Contents set to Read and write.
3. In `wrangler.jsonc`, set `BACKUP_REPO` to `your-github-name/game-log-backup`.
4. Add the token as a secret called `BACKUP_TOKEN` and publish again.

Extras (in Stats) then shows the last backup and a **Back up now** button. To restore one:
`node scripts/restore.mjs game-log.json > restore.sql`, then `npx wrangler d1 execute game-log --remote --file restore.sql`.
This replaces everything in the log. Without backups set up, Extras still has a CSV download.

## Good to know

- A game belongs to the year it was **started**, even if you finish it later.
- Release radar (in Backlog) lists games due in the next twelve months, and Recent lists the last three. Both refresh daily. It uses IGDB when connected, otherwise RAWG.
- A game is in your backlog or your library, never both. Logging a backlog game moves it over.
- **Art** comes from Steam's banner when Steam sells the game, otherwise from RAWG with the title printed on top.
  A link you paste yourself is never replaced.
- **Wrong game?** on a game's page fixes a bad match. Games that neither site lists can be added in `src/extras.js`.
- Scores are Metacritic critic scores, by way of RAWG and Steam, then Wikipedia for games those two don't have. Steam's lookup is unofficial and could change.
- The **3D cave** opens from Library. The first visit loads the art for your whole library, so use Wi-Fi. Everything in
  the room can be changed under Customize.
- **The reel** in Stats, Extras plays a short promo with your own games in it. Screen-record it to share.
- RAWG's free plan is for non-commercial use and asks for the credit link at the bottom of each screen. Please leave it there.
- **Prices** are Steam's regular prices in Canadian dollars. Type over them if you paid something else.

## Your own 3D consoles (optional)

The cave comes with six real consoles and a wall sign, plus ten designs made for it. To add more, find `.glb` models you're allowed to use, for
example on [Sketchfab](https://sketchfab.com), ideally under 1.5 MB each. Put them in `public/models/mine` in your copy, with
a `models.json` beside them:

```json
[{ "id": "my-console", "name": "My console", "for": "console", "high": 0.3, "axes": ["x", "y", "z"], "turn": 0, "lean": 0,
   "title": "Name on Sketchfab", "by": "Who made it", "link": "https://sketchfab.com/3d-models/...", "license": "CC BY 4.0" }]
```

- The file must be called `my-console.glb`, the same as the `id`.
- `high` is its height on the shelf. A shelf fits about 0.4.
- `axes` says which way the model's right, top and front point. If it shows its side, try `["-z", "y", "x"]`.
- `turn` spins it a little, and `lean` tips a handheld back on a stand. Try 0.14.
- Use `"for": "wall"` for a sign that hangs in place of a poster.
- Creators are credited in the app, under Customize, then Room.
- In `wrangler.jsonc`, `run_worker_first` should read `["/api/*", "/models/*"]`, so only you can open the files.

## 3D model credits

The models in `public/models` come from Sketchfab, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were
changed to load faster and fit the room, and the Switch OLED's backdrop was removed. Keep these credits if you pass them on.

- [PlayStation 5](https://sketchfab.com/3d-models/playstation-5-d95c5ed0b73e4fdc8a982409a495f3a8) by MG990
- [XBOX SERIES X](https://sketchfab.com/3d-models/xbox-series-x-29460c063c7b4046aea8be633f90210e) by Abdurhman Aljakthami
- [Nintendo Switch 2 Realistic 3D Model](https://sketchfab.com/3d-models/nintendo-switch-2-realistic-3d-model-03e83c4832fc4cdcacb7724937509908) by NAIT Studio
- [Nintendo Switch OLED](https://sketchfab.com/3d-models/nintendo-switch-oled-3299b52fe2cc49c39af81cf4be0a45a7) by Reece.Parkin
- [Steam Deck console](https://sketchfab.com/3d-models/steam-deck-console-46e0c05675a7442dbe73f261436e6819) by wallmasterr
- [Xbox Elite Controller](https://sketchfab.com/3d-models/xbox-elite-controller-32aad0ff25f7446b8afe649ea3cc9e43) by Rusfort
- [Xbox Logo](https://sketchfab.com/3d-models/xbox-logo-6fedd757c2fe47b2850df4ab6e110670) by Anthony Yanez

Console names, designs and logos belong to Sony, Microsoft, Nintendo and Valve. This project isn't connected to them.

## Changing things

`public/` is the app, `src/` is the server, `migrations/schema.sql` is the database layout. `npm test` runs the checks.
To try it on a computer, put `APP_PASSWORD="anything"` in a file called `.dev.vars` and run `npm install`, then `npm run dev`.

## Game cave rooms

The looks live in `public/rooms.js`, with their files in `public/rooms`. Materials and models are from [Poly Haven](https://polyhaven.com) (CC0), made smaller for the web. The window views and cloud ceiling were made for this app, with Poly Haven skies.

On a touch screen, the left stick walks and the right stick looks. Dragging still looks around, and slides along the shelves when you're up close.

The shelf under the TV shows what you're playing. The cabinet on the back wall shows every game finished 100%, best rated on the podium, and always has a place for the next. As it fills up the cases get smaller, then the rest turn spine-out. Both can be turned off in Customize > Room.
