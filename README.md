# Mysore Yatra

A MERN stack application for the Mysore Yatra Royal Transit Network.

## Project Structure

- `backend/`: Node.js + Express backend.
- `frontend/`: React frontend (Vite + Tailwind CSS).

## Setup & Running Locally

### Backend

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Make sure MongoDB is running locally.
4. Start the development server:
   ```bash
   npm run dev
   ```
   The backend will run on `http://localhost:5000`. You can test it by visiting `http://localhost:5000/api/health`.

### Frontend

1. Navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   The frontend will run on the port specified by Vite (usually `http://localhost:5173`).
