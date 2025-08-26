
# Task Manager – React + Tailwind (localStorage backend)

A zero-backend task management app you can deploy to Vercel/Netlify. It uses **localStorage** for data, auth, and simulated email notifications.

## Features

- Create/Edit tasks with title, description, date, time, type (Task/Meeting/Week-off), color, status.
- Delegation: assign to multiple assignees, with incoming/outgoing indicators.
- Status flow: **No Action → Accepted → In Progress → Done → (Under Review) → Completed**.
  - If an **assignee** marks **Done**, the task moves to **Under Review**; only the **owner** can **Approve & Complete**.
- Email notifications: simulated **Outbox** using localStorage; includes reminders (5m/15m/30m/1h/1d) and delegation/update emails.
- Recurring tasks: Daily, Weekdays, Weekly, Monthly, Yearly (auto-creates next occurrence on completion).
- Calendar **Day** view (hourly), **List** view, category filters, date navigation, **Overdue** section (red accent).
- User Management: select current user, add more users (name + email).
- Fully responsive UI with TailwindCSS + Vite + React 18.

## Quick Start (Windows/macOS/Linux)

1. Install Node.js 18+
2. Open terminal in the project folder and run:

```bash
npm install
npm run dev
```

3. Open the printed local URL (usually `http://localhost:5173`).

### Windows one-click

Double-click **`setup_windows.bat`** – it installs deps and starts the dev server.

## Build & Deploy

```bash
npm run build
npm run preview   # to test the production build locally
```

- **Vercel/Netlify**: Create a new project from this folder/repo; build command `npm run build`, output directory `dist`.
- You can map a **custom domain** via your Vercel/Netlify dashboard.
- Everything runs client-side; no server required.

## Notes

- Data lives in your browser’s localStorage (`tm_*` keys). Clear site data to reset.
- The “Email Outbox” is a local log. In production, you can replace the `pushEmail(...)` function with a real email API.
- The included `/public/reference.png` is your UI reference screenshot.
