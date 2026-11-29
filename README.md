# RoadKin

Motorcycle riders' app: ride-outs you can join, GPS quests with Kin challenges, rider map, weather and SOS.

- Product plan: `docs/PROJECT_PLAN.md`
- Architecture and data model: `docs/ARCHITECTURE.md`
- Design system: `docs/DESIGN.md`
- Feature backlog (RK-001…RK-153): `docs/FEATURES.md`
- Clickable prototype: open `prototype/index.html` in a browser
- Instructions for Claude Code: `CLAUDE.md`

## Getting started (do these in order)
1. Install **Node.js LTS**, **Git** and **VS Code**; in VS Code install the **Claude Code** extension.
2. Create a GitHub repo `roadkin`, clone it, and copy this folder's contents into it. Commit: `docs: project brief`.
3. Create a free **Supabase** project (region: EU, e.g. Frankfurt). Save the database password in your password manager.
4. Copy the project URL and anon key into `.env.local` (git-ignored):
   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
   ```
5. Open the folder in VS Code, start Claude Code and say:
   > Read CLAUDE.md and docs/PROJECT_PLAN.md. Start milestone M0, task 1. Explain your plan before writing code.
6. Continue task by task. After each task: run the app, commit, push.

## Useful prompts for Claude Code
- "Show me where we are in PROJECT_PLAN.md and what the next task is."
- "Implement RK-145 following ARCHITECTURE.md section 5. Write the migration, the RPC and a Playwright test."
- "Review the RLS policies for ride_outs as a second user would see them. Try to break them."
- "Port the Quest screen from prototype/index.html into React components using tokens.css."
