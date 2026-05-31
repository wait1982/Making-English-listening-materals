@echo off
echo ========================================
echo   Listening Audio Tool - MP3 Export
echo ========================================
echo.

echo Checking FFmpeg...
ffmpeg -version >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARNING] FFmpeg not found. MP3 export requires FFmpeg.
    echo Download: https://ffmpeg.org/download.html
    echo Add ffmpeg to system PATH.
    echo.
    pause
    exit /b 1
)
echo FFmpeg OK
echo.

echo Installing Python dependencies...
pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo [ERROR] Failed to install dependencies.
    pause
    exit /b 1
)
echo.

echo Starting server...
echo Open browser: http://localhost:5000
echo Press Ctrl+C to stop
echo.
python server.py
pause
