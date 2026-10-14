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
