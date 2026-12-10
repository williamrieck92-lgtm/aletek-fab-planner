# Aletek Fab Week Planner – web edition (iPad, phone, PC)

The same planner as the PC version (`../Fab Week Planner.html`), but the team's data is kept in Supabase rather than in a shared file. That lets it run on iPads and phones. Once it's been opened, it also works offline and catches up when the connection is back.

## One-off setup

1. **Supabase table.** In the Supabase project (the same one the QA Inspection and NCM apps use):
   1. Go to **SQL Editor → New query**.
   2. Paste [docs/supabase-setup.sql](docs/supabase-setup.sql) and click **Run**.

   This creates the planner's own table, `fab_plan_state`. It also creates `fab_plan_history`, which keeps an hourly copy of the plan for 90 days as a safety net.
2. **Logins.** Go to **Authentication → Users → Add user**:
   - Enter an email and password, and tick **Auto confirm**.
   - A good setup is one shared workshop login for the iPads, plus your own login for the PC.
3. **GitHub Pages.** Push this folder to a GitHub repository. Then go to **Settings → Pages → Source: GitHub Actions**. Every push to `main` builds and publishes the app.

## On each iPad

1. Open the app's address in Safari.
2. Tap **Share → Add to Home Screen**.
3. Open it from the new **Fab Planner** icon.
4. Sign in. Enter the name to record against hours and completed jobs on that device.

## Moving the team's data across (once)

1. On a PC using the shared-file version, go to **Settings → Backup → Save backup**. You can also use the team's `Fab Week Planner data.json` file.
2. In the web edition, signed in, go to **Settings → Backup → Restore backup…** and pick that file.
3. The file is merged into the team's data.
4. Then load the product list once: **Settings → Product types → Load product list…** and pick `Products.xlsx`. It's shared with every device through Supabase, so iPads never need to load it themselves.

## How sync works

- **One shared copy:** all of the plan data (jobs, WIP, booked hours, completed log, settings) is one JSON document in row `main`.
- **Merging changes:** each device keeps its own copy, and merges changes record by record using the planner's existing merge (newest edit wins per record, with deletions remembered).
- **Saving:** a save only goes through if the row is still at the version (`rev`) the device read. If another device saved in between, the device reads again, merges and retries. That way changes made on two devices at once are both kept.
- **Updates:** devices check the version every 5 seconds and download the full copy only when it has changed.

## Only some logins

Every login in this Supabase project, including QA and NCM logins, can open the planner. To limit it:
1. Mark the logins that should have access. In the SQL editor, run:
   `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"fab_planner": true}' where email in ('…');`
2. Change the three policies in `docs/supabase-setup.sql` from `using (true)` / `with check (…)` to also require `(auth.jwt() -> 'app_metadata' ->> 'fab_planner')::boolean`.
3. Run the script again.

## Developing

- `npm run sync-source`: copy `../Fab Week Planner.html` into `src/app.html`. Do this after any change to the planner; `src/app.html` is what gets committed and published.
- `npm run build`: build `dist/` (the page plus `cloud.js`, icons, manifest and offline cache).
- `npm run dev`: run a local test:
  - It starts a stand-in Supabase on `:54331` and the app on `:5191`.
  - Open `http://localhost:5191/?cloud=http://localhost:54331` and sign in as `fab@example.com` / `fab-pass`.
  - `127.0.0.1:5191` is a second "device" with its own storage.
