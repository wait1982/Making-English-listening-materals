import os
import sys
import threading
import webbrowser

# PyInstaller 打包后静态文件在 sys._MEIPASS 下，开发时用当前目录
def get_resource_path(relative_path):
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), relative_path)


def setup_ffmpeg():
    """检查 FFmpeg，缺失则自动下载到用户目录"""
    import subprocess
    import urllib.request
    import zipfile

    # 先检查系统 PATH 中是否已有
    try:
        subprocess.run(['ffmpeg', '-version'], capture_output=True, check=True)
        return
    except Exception:
        pass

    # 检查用户目录下是否已下载
    ffmpeg_dir = os.path.join(os.path.expanduser('~'), '.listening_tool')
    ffmpeg_exe = os.path.join(ffmpeg_dir, 'ffmpeg.exe')
    if os.path.isfile(ffmpeg_exe):
        os.environ['PATH'] = ffmpeg_dir + ';' + os.environ.get('PATH', '')
        from pydub import AudioSegment
        AudioSegment.converter = ffmpeg_exe
        return

    # 自动下载 FFmpeg
    import tkinter as tk
    from tkinter import messagebox
    root = tk.Tk()
    root.withdraw()
    messagebox.showinfo(
        '正在下载 FFmpeg',
        '首次运行需要下载 FFmpeg（约 40MB），请稍候...\n下载完成后会自动继续。'
    )
    root.destroy()

    os.makedirs(ffmpeg_dir, exist_ok=True)
    zip_path = os.path.join(ffmpeg_dir, 'ffmpeg.zip')

    try:
        url = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
        urllib.request.urlretrieve(url, zip_path)

        with zipfile.ZipFile(zip_path, 'r') as zf:
            for name in zf.namelist():
                if name.endswith('ffmpeg.exe'):
                    with zf.open(name) as src, open(ffmpeg_exe, 'wb') as dst:
                        dst.write(src.read())
                    break

        os.remove(zip_path)

        if os.path.isfile(ffmpeg_exe):
            os.environ['PATH'] = ffmpeg_dir + ';' + os.environ.get('PATH', '')
            from pydub import AudioSegment
            AudioSegment.converter = ffmpeg_exe
    except Exception as e:
        import tkinter as tk2
        from tkinter import messagebox as mb2
        r = tk2.Tk(); r.withdraw()
        mb2.showerror('下载失败', f'FFmpeg 下载失败：{e}\n\n请手动安装 FFmpeg 并添加到 PATH。')
        r.destroy()


def start_server():
    # 把资源路径注入 server 模块
    import server
    server.BASE_DIR = get_resource_path('')

    from waitress import serve
    serve(server.app, host='0.0.0.0', port=5000)


def main():
    setup_ffmpeg()

    # 延迟 1.5 秒后打开浏览器
    def open_browser():
        import time
        time.sleep(1.5)
        webbrowser.open('http://localhost:5000')

    threading.Thread(target=open_browser, daemon=True).start()

    start_server()


if __name__ == '__main__':
    main()
