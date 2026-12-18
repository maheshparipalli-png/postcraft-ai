"""Run from repo root with esbuild on PATH, Python Playwright, Chromium and FFmpeg."""
import subprocess as sp, tempfile, pathlib, threading, http.server, functools, json
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
    root=pathlib.Path(td)
    sp.run(['esbuild','--bundle','--loader=tsx','--jsx=automatic','--outfile='+td+'/editor.js'],input=b'import {createRoot} from "react-dom/client";import Editor from "./app/visual-explainer/editor";createRoot(document.getElementById("root")).render(<Editor owner="test"/>);',check=True)
    (root/'index.html').write_text('<meta charset="utf-8"><link rel="stylesheet" href="editor.css"><div id="root"></div><script src="editor.js"></script>')
    sp.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:duration=3','-c:v','libx264',td+'/input.mp4'],check=True)
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=td))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page()
    page.on('pageerror',lambda err: print(err))
    page.set_default_timeout(18000)
    page.goto('http://127.0.0.1:'+str(server.server_port))
    page.get_by_label('Topic',exact=True).fill('How a test pattern moves')
    page.locator('input[type=file]').set_input_files(td+'/input.mp4')
    create=page.get_by_text('Create storyboard',exact=False)
    assert create.is_disabled()
    page.get_by_label('Confirm usage rights').select_option(index=1)
    page.locator('input[type=checkbox]').check()
    page.route('**/api/visual-explainer',lambda route:route.fulfill(status=503))
    create.click()
    page.get_by_text('Free analysis unavailable',exact=False).wait_for()
    page.locator('input[type=checkbox]').uncheck()
    create.click()
    page.get_by_label('Caption').fill('Moving test pattern')
    page.get_by_label('Split screen',exact=False).check()
    page.get_by_role('button',name='02').click()
    page.get_by_label('Mark largest pixel change',exact=False).check()
    for fmt,size in [('16:9',(1280,720)),('1:1',(900,900)),('9:16',(720,1280))]:
        page.get_by_label('Format').select_option(fmt)
        page.get_by_text('Render silent MP4').click()
        page.get_by_text('MP4 ready',exact=False).wait_for()
        with page.expect_download() as event:
            page.get_by_text('Download MP4',exact=False).click()
        dest=td+'/'+fmt+'.mp4'
        event.value.save_as(dest)
        stamps=list(map(float,sp.check_output(['ffprobe','-v','error','-show_entries','packet=pts_time','-of','csv=p=0',dest]).splitlines()))
        assert len(stamps)>90 and all(b>a for a,b in zip(stamps,stamps[1:]))
        if fmt=='16:9' and __import__('os').getenv('SAMPLE_FILE'): __import__('shutil').copyfile(dest,__import__('os').environ['SAMPLE_FILE'])
        info=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',dest]))
        stream=info['streams'][0]
        print(fmt,stream['codec_name'],info['format']['duration'],flush=True)
        assert (stream['width'],stream['height'])==size and stream['codec_name']=='h264'
        assert 8.5<float(info['format']['duration'])<10.5
        sp.run(['ffmpeg','-v','error','-xerror','-i',dest,'-fps_mode','passthrough','-enc_time_base','1:1000000','-f','null','-'],check=True)
        page.locator('video').evaluate('v=>v.play()')
        page.wait_for_function('document.querySelector("video").currentTime>0.2')
    page.reload()
    page.get_by_label('Project history').select_option(index=1)
    page.locator('video').wait_for()
    assert page.get_by_label('Caption').input_value()=='Moving test pattern'
    browser.close()
    server.shutdown()
