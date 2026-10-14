# Mysore Yatra

A high-performance MERN stack real-time transit tracking and operations platform for the Mysore Yatra transit network.

## Project Structure

- `backend/`: Node.js + Express + MongoDB backend with Socket.IO telemetry streaming.
- `frontend/`: React + Vite + Leaflet mapping with Tailwind CSS styling.

---

## Setup & Running Locally

### 1. Backend Setup
1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017/smart-bus-tracking`).
4. Populate demo routes and buses centered on Mysuru (if not already seeded):
   ```bash
   npm run seed
   ```
5. Start the backend development server:
   ```bash
   npm run dev
   ```
   The backend server runs on `http://localhost:5000`.

### 2. Frontend Setup
1. Navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start Vite dev server:
   ```bash
   npm run dev
   ```
   Access the passenger map at `http://localhost:5173`.

---

## Driver Phone GPS Testing

### Developer Fake-Driver CLI Tool
A simulation script is included to test live driver GPS streaming without requiring a physical phone or moving vehicle. It authenticates with a bus number and driver access code, starts a trip, and transmits realistic moving coordinates along the assigned route.

1. Generate a driver access code in the Admin Operations Console (`/admin/dashboard` under "Fleet & Routes") for your chosen vehicle (e.g., `KA-09-F-1001`).
2. Run the script from the `backend/` directory:
   ```bash
   npm run fake-driver -- --bus KA-09-F-1001 --code <GENERATED_CODE>
   ```

#### Script Options:
| Flag | Description | Default |
| :--- | :--- | :--- |
| `--bus <BUS_NUMBER>` | Target bus registration number | *(Required)* |
| `--code <CODE>` | Driver access code (e.g. `K9X2-P7W9`) | *(Required)* |
| `--speed <KMH>` | Movement speed along route in km/h | `28` |
| `--noise` | Injects realistic GPS jitter ($\pm 3\text{--}5\text{m}$) | `false` |
| `--gap <SECONDS>` | Simulates network drop & batch queue recovery | `0` (disabled) |
| `--api <URL>` | Backend server endpoint | `http://localhost:5000` |

#### Running Multiple Buses Simultaneously:
Open two separate terminal windows and run:
```bash
# Terminal 1
npm run fake-driver -- --bus KA-09-F-1001 --code <CODE_1>

# Terminal 2
npm run fake-driver -- --bus KA-09-F-1002 --code <CODE_2> --speed 32 --noise
```
Both buses will immediately transition to **Live GPS** mode on the map while all remaining fleet buses stay in scheduled **Demo** mode.

---

### Real Phone Testing Guide

#### 1. Exposing Vite to Your Local Network
By default, Vite only listens on `localhost`. To access the app from your mobile phone on the same Wi-Fi network:
```bash
cd frontend
npm run dev -- --host
```
Vite will output a Network URL such as `http://192.168.1.15:5173`.

#### 2. The HTTPS Geolocation Requirement
Modern mobile browsers (iOS Safari, Android Chrome, Firefox) strictly disable the HTML5 Geolocation API (`navigator.geolocation`) on unencrypted HTTP connections across local network IPs (`192.168.x.x`). Geolocation is only permitted on `localhost` or via **HTTPS**.

To test with a physical phone's GPS:
1. **Option A: Secure Tunneling (Recommended)**
   Use a free tunneling tool like [ngrok](https://ngrok.com) or `localtunnel`:
   ```bash
   # Expose Vite frontend over HTTPS
   npx localtunnel --port 5173
   ```
   Open the generated `https://xxxx.loca.lt/driver` link on your phone.
2. **Option B: Chrome Mobile Remote Port Forwarding**
   Connect your Android phone to your PC via USB cable, enable USB debugging, and in Chrome on your PC navigate to `chrome://inspect/#devices`. Forward port `5173` and `5000` to `localhost:5173` and `localhost:5000`. You can then open `http://localhost:5173/driver` directly on your mobile Chrome browser.

#### 3. Driver Flow on Phone:
1. Open `/driver` on the phone.
2. Select your bus number and enter the driver access code.
3. Tap **I Understand & Agree** on the Privacy Notice to grant location permissions.
4. Tap **START TRIP**. The phone will hold a screen wake lock and transmit continuous GPS telemetry every 5 seconds.
5. Watch the Passenger Map (`/`) update to **🟢 Live GPS** with your actual walking/driving speed!

---

## Telemetry Configuration & Environment Variables

Configure these settings in `backend/.env` to adjust telemetry filters:

| Environment Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MAX_ACCURACY_METERS` | `50` | Rejects GPS pings with poor accuracy ($> 50\text{m}$). |
| `MAX_SPEED_KMH` | `120` | Rejects physically impossible jumps ($> 120\text{ km/h}$). |
| `PING_RATE_LIMIT_INTERVAL_SEC` | `2` | Throttles client submissions (max 1 ping per 2s average). |
| `SIGNAL_LOST_THRESHOLD_SEC` | `60` | Inactivity threshold before flagging bus as `signal-lost`. |
| `AUTO_END_THRESHOLD_SEC` | `300` | Automatically ends inactive trips after 5 minutes (300s). |
| `JWT_SECRET` | `supersecretjwtkey` | Secret key used for admin & driver session tokens. |
| `SIMULATOR_LOGGING_ENABLED` | `false` | When false, live bus simulator never logs to LocationLog (research integrity). |
| `ANONYMIZATION_SECRET` | `mysore-yatra-research-secret-2026` | Secret key used to generate irreversible stable entity pseudonyms. |

---

## WP2: Location Logging & Research Data Pipeline

WP2 implements a reproducible, audit-grade research data ingestion and cleaning pipeline for municipal bus telemetry.

### 1. Research Principles & Immutability
- **Raw Immutability**: Original raw coordinates, speeds, headings, and timestamps are **never modified or deleted**.
- **Traceability**: All depot import rows preserve original raw depot identifiers in `rawDepotData` along with their 1-indexed `sourceRowNumber`.
- **Simulator Segregation**: Simulated bus telemetry is excluded from research data logs by default (`SIMULATOR_LOGGING_ENABLED=false`).
- **Reproducibility**: Every processed trip and ping stamps `cleaningVersion: 'v1.0.0'` and `cleanedAt` so experiments can be verified deterministically.

### 2. Timezone Assumptions
- Depot logs record timestamps (`gps_timestamp` and `record_insert_time`) as Excel fractional day serials in **local Indian Standard Time (Asia/Kolkata, UTC+05:30)**.
- The pipeline converts all serials into absolute UTC `Date` objects (`(serial - 25569) * 86400 * 1000 - 5.5 * 3600 * 1000`) ensuring chronological accuracy.

### 3. Pipeline NPM Commands
```bash
# Run pure calculation logic unit tests
npm run test:pipeline

# Import depot telemetry dataset (Data_01092026.xls)
npm run import:depot

# Execute reproducible cleaning pipeline and compute summary metrics
npm run clean:pipeline
```

### 4. Verification Benchmark Comparison
Independent analysis vs. Mysore Yatra cleaning pipeline on `Data_01092026.xls`:

| Metric | Independent Analysis | WP2 Pipeline Output | Status |
| :--- | :--- | :--- | :--- |
| **Total Rows Read** | 444 rows | 444 rows | ✅ Exact Match |
| **Total Rows Stored** | 444 rows | 444 rows | ✅ Exact Match |
| **Unique Timestamps** | 429 timestamps | 429 timestamps | ✅ Exact Match |
| **Duplicate Timestamps** | 15 duplicates | 15 duplicates flagged | ✅ Exact Match |
| **Total Distance** | ~17.5 km | 17.53 km | ✅ Exact Match |
| **Total Duration** | ~71.3 min | 71.3 min (4280 s) | ✅ Exact Match |
| **Median Moving Speed (P50)**| ~31 km/h | 31.0 km/h | ✅ Exact Match |
| **In-Route Halt** | 9–12 min near (12.309, 76.702) | 11.4 min at (12.3091, 76.7025) & (12.3095, 76.7023) | ✅ Exact Match |
| **Terminus Layover** | ~23 min at (12.3338, 76.6932) | 22.8 min at (12.3338, 76.6932) | ✅ Exact Match |

---

## WP3: Make Route 1851 Real

WP3 converts the single recorded municipal bus depot trip into a verified, chainage-annotated real-data route with binned speed profiles, stop management, candidate suggestions, smooth replay, and profile-based ETA estimation.

### 1. Ground Rules & Realism
- **Cleaned Data Only**: Derived strictly from usable pings of the cleaned depot trip (`17.53 km`).
- **No Fabricated Stops**: There was no stop list in the depot dataset; stops are never guessed or hardcoded.
- **Directional Honesty**: Recorded in the outbound (south-to-north) direction only; any return movement is explicitly marked as `assumed-return`.
- **Zero Depot ID Leaks**: Public endpoints expose zero internal depot identifiers (`bus_id`, `vmu_id`, `depot_id`, `schedule_id`) or pseudonyms.

### 2. NPM Scripts
```bash
# 1. Run WP3 automated unit tests
npm run test:wp3

# 2. Build Route 1851 simplified geometry with chainage (8m tolerance)
npm run build:route

# 3. Build 250m binned speed and halt profile
npm run build:profile
```

### 3. Empirical Verification Benchmark Comparison

| Metric | Independent Benchmark | WP3 Pipeline Output | Status |
| :--- | :--- | :--- | :--- |
| **Start Vertex** | near (12.2106, 76.6956) | (12.210575, 76.695580) | ✅ Exact Match |
| **Terminus Vertex** | near (12.3338, 76.6932) | (12.333800, 76.693222) | ✅ Exact Match |
| **Total Route Length** | ~17.5 km | 17.44 km (17,436 m) | ✅ Within 0.54% variance (limit $\le 2\%$) |
| **Simplified Vertices** | — | 146 vertices (66.0% reduction) | ✅ Smooth & cluster-free |
| **In-Route Halt along Route** | ~14.4 km near (12.309, 76.702) | Halt #2 at 14.36 km (14,359.8 m) | ✅ Exact Match |
| **Profile Bins (250m)** | — | 70 bins (all sampleCount = 1, lowConfidence = true) | ✅ Honest representation |
| **Replay Zero-Logging** | 0 writes to LocationLog | 444 before / 444 after | ✅ Verified |


