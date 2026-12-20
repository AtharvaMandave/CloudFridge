# Deployment Guide (Frontend, Backend & MongoDB Atlas)

This repository includes ready-to-use deployment blueprints for separating the static frontend, Express API backend, and managed MongoDB database:

- **Frontend (`client/`)**: [client/vercel.json](../client/vercel.json) (Vercel)
- **Backend (`server/`)**: [render.yaml](../render.yaml) (Render Web Service)
- **Database**: MongoDB Atlas (free M0 cluster recommended for demos)

## 1. Provision MongoDB Atlas

1. Create a free M0 cluster in MongoDB Atlas.
2. Create a dedicated database user (`sunsetops_app`) with least-privilege `readWrite` permissions scoped exclusively to your application database (e.g. `sunsetops_demo`).
3. Never use an admin/root Atlas user or share a cluster database containing unrelated application/customer data.
4. Copy the connection string (`mongodb+srv://...`) without committing it to Git.

## 2. Deploy the Express Backend (Render)

1. Connect the GitHub repository in Render and point to `render.yaml` (or configure manually):
   - **Build Command**: `npm ci && npm --workspace=server run build`
   - **Start Command**: `npm --workspace=server run start`
   - **Health Check Path**: `/api/health`
2. Configure environment variables in Render:
   - `NODE_ENV=production`
   - `PORT=4000`
   - `LOG_LEVEL=info`
   - `MONGODB_URI=<your Atlas URI>`
   - `CLIENT_ORIGIN=https://<your-vercel-domain>.vercel.app`
   - `RATE_LIMIT_WINDOW_MS=900000`
   - `RATE_LIMIT_MAX_REQUESTS=300`

## 3. Deploy the React Frontend (Vercel)

1. Import the repository into Vercel with **Root Directory** set to `client`.
2. [client/vercel.json](../client/vercel.json) configures Vite production builds (`npm run build` -> `dist`) and SPA client-side routing fallback.
3. Configure the environment variable in Vercel:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`
4. Redeploy so `VITE_API_BASE_URL` is baked into the static bundle, and verify `CLIENT_ORIGIN` on Render matches the live Vercel origin cleanly (comma-separated origins are supported).

## 4. Public Demo Isolation & Security Notice

- **Single-User MVP Limitation**: SunsetOps intentionally omits multi-user authentication and RBAC in this MVP. Any user who can reach a public deployment can trigger `POST /api/samples/load` or add/modify workspace services and dependencies.
- **Public Demo Guidelines**:
  - Do **not** import proprietary company architectures, internal hostnames, credentials, or real user/customer telemetry into a public demo instance.
  - Use a dedicated isolated Atlas database (`sunsetops_demo`) and rely solely on synthetic datasets such as ShopSphere.
  - Keep API rate limiting enabled (`RATE_LIMIT_MAX_REQUESTS`) to protect shared demo resources.
