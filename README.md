# EUR/USD Institutional Scanner

Deploy-ready Netlify project for a background-driven EUR/USD scanner.

## What it does
- Scans EUR/USD only
- Uses Twelve Data for market candles
- Uses Supabase to store scanner state and past ideas
- Runs in the background on Netlify scheduled functions
- Keeps updating even when the dashboard is closed
- Shows dashboard state, next scan, past ideas, and performance stats

## Locked schedule
- Monday-Friday 07:00-17:00 London time: every 15 minutes
- Monday-Friday 17:00-22:00 London time: every hour
- Saturday-Sunday: off
- Closed message: `Market closed — next scan Monday 07:00`

## Locked strategy rules (V1)
- Pair: EUR/USD only
- Bias: 1H confirmed structure only
- Execution: M5
- Levels: PDH, PDL, Asia High, Asia Low
- Sweep: minimum 3 pips beyond level
- Reclaim: within 3 completed M5 candles
- Displacement:
  - body >= 60% of total range
  - range >= 1.5x average of previous 10 completed M5 candles
- Entry: reclaim candle close
- Stop: beyond sweep extreme plus/minus 2 pip buffer
- Target: next realistic opposing liquidity level
- Minimum RR: 1:1.5
- Trade statuses: ACTIVE, WON, LOST, PASSED, EXPIRED

## Important architecture rule
The scanner runs on the server. The page only displays saved results.

## Setup
1. Create a new GitHub repo and upload these files.
2. In Supabase SQL editor, run `supabase/schema.sql`.
3. In Netlify, import the GitHub repo.
4. Add environment variables from `.env.example`.
5. Deploy.

## Dashboard endpoints
- `/.netlify/functions/get-dashboard`
- `/.netlify/functions/manual-scan` (optional manual trigger)

## Notes
- Scheduled functions on Netlify must be enabled in your Netlify environment.
- This build is ready for your keys and database, but it cannot include your private keys.
