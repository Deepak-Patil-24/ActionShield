# ActionShield - Windows 11 PowerShell Setup & Execution Script
# Run with: .\run-backend.ps1

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " ActionShield - Python FastAPI Backend Launch Script" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Verify Python Installation
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Python is not installed or not in PATH." -ForegroundColor Red
    Write-Host "Please download Python 3.11+ from https://www.python.org/downloads/ and check 'Add python.exe to PATH'."
    exit 1
}

$pythonVersion = python --version
Write-Host "[✓] Found $pythonVersion" -ForegroundColor Green

# 2. Virtual Environment Setup
$venvPath = ".\venv"
if (-not (Test-Path $venvPath)) {
    Write-Host "[+] Creating virtual environment in $venvPath..." -ForegroundColor Yellow
    python -m venv venv
}

Write-Host "[+] Activating virtual environment..." -ForegroundColor Yellow
& .\venv\Scripts\Activate.ps1

# 3. Upgrade pip and install dependencies
Write-Host "[+] Installing dependencies from requirements.txt..." -ForegroundColor Yellow
pip install --upgrade pip
pip install -r requirements.txt

# 4. Check Environment File
if (-not (Test-Path ".\.env")) {
    Write-Host "[!] .env not found. Copying from .env.example..." -ForegroundColor Yellow
    Copy-Item ".\.env.example" ".\.env"
    Write-Host "[✓] Created .env with default configurations." -ForegroundColor Green
}

# 5. Database Setup (Optional Docker Postgres or Local SQLite fallback)
Write-Host "[+] Checking database..." -ForegroundColor Yellow
$envContent = Get-Content ".\.env"
Write-Host "[i] Initializing database migrations (Alembic)..." -ForegroundColor Cyan
try {
    alembic upgrade head
    Write-Host "[✓] Database schema is up to date." -ForegroundColor Green
} catch {
    Write-Host "[!] Notice: Alembic upgrade skipped (ensure PostgreSQL is running if using remote DB)." -ForegroundColor Yellow
}

# 6. Run Pytest Suite
Write-Host "[+] Running ActionShield backend tests..." -ForegroundColor Cyan
pytest -v

# 7. Start Uvicorn Server
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Launching ActionShield FastAPI on http://localhost:8000" -ForegroundColor Green
Write-Host " Interactive Swagger OpenAPI docs: http://localhost:8000/docs" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
