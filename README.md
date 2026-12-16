# FreshMeat

Online meat ordering and delivery management system with React 18 / Vite 5, Java 25 / Spring Boot 3.5.16, Spring Security, JWT and MongoDB.

## Backend (PowerShell)
Install JDK 25 and Maven, and obtain a MongoDB connection URI.

```powershell
cd backend
$env:MONGODB_URI = 'YOUR_MONGODB_CONNECTION_URI'
$env:APP_JWT_SECRET = 'YOUR_LONG_RANDOM_SECRET_AT_LEAST_32_BYTES'
$env:APP_ADMIN_SETUP_SECRET = 'YOUR_PRIVATE_ADMIN_SETUP_SECRET'
mvn spring-boot:run
```

Backend: http://localhost:8082. Run from the backend folder so existing uploaded images resolve correctly. Do not commit secrets.

## Frontend (separate PowerShell terminal)
Install Node.js and npm.

```powershell
cd frontend
Copy-Item .env.example .env
npm ci
npm run dev
```

Frontend: http://localhost:5173. Set VITE_API_BASE_URL in .env if needed.

## Cleanup
Removed legacy project backup, Git history, IDE/migration metadata, generated Maven targets, node_modules, dist, logs and local .env. Preserved source, lockfile, configuration templates, tests and uploaded/static images. Database records are not included. Existing React implementation and backend business logic were retained. Build and runtime integration have not been verified.
