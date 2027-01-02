"""Run from web/ after SPA build; Python Playwright with Chromium.
Optionally set CHROMIUM_PATH. Run with --forum for reply upload/retry.
All application API responses and microphone audio are simulated.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os, sys, io, wave
from urllib.parse import urlparse
def wav_bytes():
 out=io.BytesIO()
 with wave.open(out,'wb') as f:
  f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000);f.writeframes(bytes(32000))
 return out.getvalue()

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--hide-scrollbars','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 for lang in ['zh-CN','my-MM']:
  a=b.new_page(viewport={'width':320,'height':750},locale=lang,is_mobile=True,has_touch=True,service_workers='block')
  a.on('pageerror',lambda e:print(str(e)[:120]))
  user=dict(id='123',roles=['teacher'] if lang=='zh-CN' else [],isTeacher=True,nickname='Tester',username='tester',emailVerified=True)
  topic=dict(id=1,user=user,title='Example',summary='demo',content='demo',type=0,imageList=[dict(url='/test.png'),dict(url='/test2.png')],createTime=1720000000000)
  sub=dict(id=9,user=user,content='child',createTime=1720000000000)
  comment=dict(sub,id=7,content='first',commentCount=1,replies=dict(results=[sub],hasMore=False,cursor='9'))
  sent=[]; media=[]; uploads=[]
  def serve(r):
   path=urlparse(r.request.url).path
   if path.startswith('/api/'):
    data=[]
    if path.endswith('/history'):data=dict(rows=[],last=0,user=dict(user,id='456'),more=False,strangerRemaining=-1)
    if path.endswith('/inbox'):data=dict(rows=[],more=False)
    if path.endswith('/send'):sent.append(r.request.post_data_buffer);data=dict(id=123)
    if path.endswith('/upload'):data=dict(url='/test.png')
    if path.endswith('/lesson-audio'):
     uploads.append(path)
     if len(uploads)==1:return r.fulfill(status=500)
     data=dict(key='lesson1',url='/test.wav')
    if path.endswith('/configs'):data=dict(modules=dict(topic=True,qa=True,tweet=True))
    if path.endswith('/categories'):data=[dict(id=1,name='普通',type='normal'),dict(id=2,name='问答',type='qa')]
    if path.endswith('/translate'):data=dict(text='translated')
    if path.endswith('/current'):data=user
    if path.endswith('/topics'):data=dict(results=[topic,dict(topic,id=2)],hasMore=False,cursor='2')
    if path.endswith('/topic/1'):data=topic
    if path.endswith('/comments'):data=dict(results=[dict(sub,entityType='comment',entityId=7)] if 'authorOnly=1' in r.request.url else [comment],hasMore=False,cursor='7')
    if 'category_navs' in path or 'recentlikes' in path:data=[]
    if path.endswith('/create'):sent.append(r.request.post_data);data=dict(sub,id=10,content='sent')
    return r.fulfill(json={'success':True,'data':data})
   if path=='/test.wav':return r.fulfill(content_type='audio/wav',body=wav_bytes())
   if path in ['/test.png','/test2.png']:return r.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"/>')
   f=Path('build/spa')/path.strip('/')
   if f.is_file():return r.fulfill(path=str(f))
   if r.request.resource_type=='document':return r.fulfill(path='build/spa/index.html')
   r.fulfill(body='')
  a.route('**/*',serve)
  if lang=='zh-CN':a.add_init_script("""localStorage.setItem('talkami-independent:prefs:v1','{"lang":"zh"}')""")
  a.set_default_timeout(2000)
  a.set_default_timeout(5000)
  a.context.grant_permissions(['microphone'],origin='https://test.example')
  is_forum='--forum' in sys.argv
  a.goto('https://test.example/topic/1' if is_forum else 'https://test.example/direct?peer=456')

  if is_forum:
   mic=a.locator('.chat-glass button:has(svg.lucide-mic)').last
   mic.wait_for()
   mic.click()
   a.locator('button:has(svg.lucide-square)').wait_for()
   a.wait_for_timeout(800)
   a.locator('button:has(svg.lucide-square)').click()
   a.locator('audio').last.wait_for(state='attached')
   confirm=a.locator('.chat-glass button:has(svg.lucide-check)')
   confirm.wait_for()
   assert len(uploads)==0
   confirm.click()
   a.wait_for_timeout(600)
   confirm.wait_for()
   assert len(uploads)==1
   confirm.click()
   a.wait_for_timeout(600)
   assert len(uploads)==2
   assert a.locator('.chat-glass button:has(svg.lucide-send)').count()==1
   print(lang,'forum preview before upload, retained draft retry OK',flush=True)
  else:
   mic=a.locator('button:has(svg.lucide-mic)').first
   mic.wait_for()
   mic.click()
   a.locator('button:has(svg.lucide-square)').wait_for()
   a.wait_for_timeout(900)
   live=a.locator('.chat-glass [aria-hidden=true] > span')
   print(lang,'live bars', live.count(),flush=True)
   assert live.count()>0
   a.locator('button:has(svg.lucide-square)').click()
   a.locator('audio').wait_for(state='attached')
   assert a.locator('input[type=range]').count()>0
   a.locator('audio').first.locator('..').locator('button').first.click()
   a.wait_for_function('document.querySelector("audio").currentTime > 0')
   a.locator('select').last.select_option('1.5')
   assert a.locator('audio').first.evaluate('(node)=>node.playbackRate')==1.5
   a.locator('button:has(svg.lucide-send)').click()
   a.wait_for_timeout(500)
   assert sent and b'name="file"' in sent[0]
   keys=a.evaluate("""()=>new Promise(ok=>{let r=indexedDB.open('talkami-direct-v1');r.onsuccess=()=>{let k=r.result.transaction('cache').objectStore('cache').getAllKeys();k.onsuccess=()=>ok(k.result)}})""")
   assert 'media:123' in keys,keys
   mic.wait_for()
   rect=mic.bounding_box()
   a.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2);a.mouse.down()
   a.wait_for_timeout(1100)
   a.mouse.move(rect['x']-90,rect['y']+rect['height']/2,steps=5);a.mouse.up()
   mic.wait_for()
   assert a.locator('audio').count()==0
   rect=mic.bounding_box()
   a.mouse.move(rect['x']+rect['width']/2,rect['y']+rect['height']/2);a.mouse.down();a.wait_for_timeout(1100);a.mouse.up()
   a.locator('audio').wait_for(state='attached')
   assert len(sent)==1
   print(lang,'tap, preview, confirmed blob cache, swipe cancel, hold-to-preview OK',flush=True)
