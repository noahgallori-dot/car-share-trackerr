# 🚗 Sleek Family Car Share Tracker

A functional, sleek, and smooth web application designed for family members (**Mom, Dad, Violet, Noah**) to coordinate and log their usage of the family cars (**Impreza** or **Outback**). 

Built as a lightweight, high-performance HTML/CSS/JS Single-Page App (SPA), it features a Google Calendar-style light design, user color-codings, clash prevention (overlapping time warnings), and a direct client-to-database sync using **Supabase** (with PostgreSQL Realtime syncing) hosted on **Netlify**.

---

## 🚀 Running Locally

Since the project is built with vanilla HTML, CSS, and JS, you can run it instantly using Python's built-in web server:

1. Open your terminal in this directory (`C:\Users\noahg\.gemini\antigravity-ide\scratch\car-share-tracker`).
2. Run the following command:
   ```bash
   python -m http.server 8000
   ```
3. Open your browser and navigate to:
   [http://localhost:8000](http://localhost:8000)

*Note: In local mode, the app saves everything to your browser's `localStorage` as a fallback, so you can test it immediately.*

---

## ⚡ Supabase Setup (Database)

To enable database synchronization and real-time updates between everyone's devices:

### Step 1: Create the table
1. Create a free account on [Supabase](https://supabase.com/).
2. Create a new project (e.g. `Family Car Share`).
3. Go to the **SQL Editor** in the Supabase sidebar and run this query to create the table structure:

```sql
create table bookings (
  id text primary key,
  "user" text not null,          -- Mom, Dad, Violet, Noah
  car text not null,           -- Impreza, Outback
  date date not null,          -- YYYY-MM-DD
  all_day boolean not null,    -- All Day Booking
  start_time text,             -- HH:MM
  end_time text,               -- HH:MM
  purpose text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);
```

### Step 2: Enable Realtime
To make bookings update instantly on other devices when someone else adds one:
1. Go to the **Database** tab in the Supabase sidebar -> click **Replication**.
2. Under the `supabase_realtime` publication, click **Source**.
3. Toggle the **bookings** table to **ON** (active).

---

## ☁️ Deploying to Netlify

Since this is a fully static client-side single-page app, deploying to Netlify takes less than a minute:

### Method A: Drag and Drop (Easiest)
1. Log in to [Netlify](https://www.netlify.com/).
2. Go to your Team Overview -> click **Add new site** -> **Deploy manually**.
3. Drag and drop the `car-share-tracker` folder directly into the browser upload box!
4. Netlify will deploy it immediately and provide a public URL.

### Method B: Git Integration
1. Commit the `car-share-tracker` folder to a GitHub repository.
2. In Netlify, choose **Add new site** -> **Import from Git**.
3. Select your repository.
4. Leave build settings blank:
   - **Build command**: (Leave empty)
   - **Publish directory**: `.` (or empty, indicating root folder)
5. Click **Deploy Site**.

### Step 3: Connect the Database in the UI
1. Open your deployed Netlify app URL.
2. Click the **Setup Sync** button in the header (top-right).
3. Enter your Supabase Project **URL** and **Anon Key** (found in your Supabase Dashboard under **Project Settings** -> **API**).
4. Click **Connect & Sync**.

The sync status will turn green (**Synced**), and you are ready to share the URL with your family!

---

## 🎨 Key Features
- **User Color Coding:** Mom (Lavender 🟣), Dad (Ocean Blue 🔵), Violet (Rose Pink 💗), Noah (Sage Green 🟢).
- **Collision Warning:** Prevents booking overlapping time slots for the same car.
- **Double View Calendar:** Toggles dynamically between a grid-based **Month View**, time-slotted **Week View**, and list-based **Agenda View**.
- **Quick Shortcuts:** Custom chips to pre-fill frequent booking reasons (Shopping, IN-N-OUT, Lisa's, Reffing, Friends).
