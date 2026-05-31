@echo off
echo ========================================
echo   Building Listening Audio Tool EXE
echo ========================================
echo.

echo Installing dependencies...
pip install -r requirements.txt
pip install pyinstaller
echo.

echo Building EXE...
pyinstaller --noconfirm --noconsole --onefile --name "ListeningTool" --add-data "index.html;." --add-data "script.js;." --add-data "styles.css;." main.py

echo.
if exist "dist\ListeningTool.exe" (
    echo ========================================
    echo   Build successful!
    echo   Output: dist\ListeningTool.exe
    echo ========================================
) else (
    echo Build FAILED - check errors above.
)
echo.
pause
