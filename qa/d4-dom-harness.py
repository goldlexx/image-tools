"""Chromium component-only checks of actual D4 UI; transport double, no PDF runtime claims."""
import json, os, subprocess, re, base64
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path.cwd();env=dict(os.environ)
if not env.get('NODE_PATH'):env['NODE_PATH']=subprocess.check_output(['npm','root','-g'],text=True).strip()
modules=json.loads(subprocess.check_output(['node','qa/d4-dom-bundle.cjs'],env=env,text=True))
css='\n'.join((root/f).read_text() for f in ['src/ui/tokens.css','src/ui/fonts.css','src/ui/styles.css','src/documents/basic.css'])
for f in (root/'public/fonts').glob('*.woff2'):
    css=re.sub(r'url\([^)]*'+re.escape(f.name)+r'[^)]*\)',f'url(data:font/woff2;base64,{base64.b64encode(f.read_bytes()).decode()})',css)
data=(root/'qa/fixtures/d2-p1/small.pdf').read_bytes()
loader='''({modules,lang,id,template})=>{
 const cache={};const normalize=(p)=>{const a=[];for(const x of p.split('/')){if(x==='..')a.pop();else if(x!=='.')a.push(x);}return a.join('/')};
 function load(k){if(cache[k])return cache[k].exports;if(!(k in modules))throw Error('QA module missing '+k);const m=cache[k]={exports:{}};new Function('require','exports','module','__meta',modules[k])((p)=>load(normalize(k.slice(0,k.lastIndexOf('/')+1)+p)),m.exports,m,{url:'https://test.invalid/'+k,env:{BASE_URL:'/',PROD:false}});return m.exports;}
 const catalog=load('src/documents/catalog.ts');const html=catalog.renderDocumentHtml(template,lang,'/','https://tools.goldlexx.ru',id);const doc=new DOMParser().parseFromString(html,'text/html');document.documentElement.lang=lang;document.body.innerHTML=doc.body.innerHTML.replace(/<script[^>]*>.*?<\\/script>/gs,'');
 const api=load('src/documents/security-workspace.ts');window.qaJobs=[];const dispatcher={busy:false,run:async(job)=>{window.qaJobs.push({operation:job.operation,options:job.options});const compression=job.operation==='pdf-compress-target'?{originalBytes:1000,resultBytes:600,profile:'structural',status:'unreachable',targetBytes:job.options.targetBytes,imageGuards:['COLORSPACE'],attempts:[]}:undefined;return {artifacts:[{name:'mock-transport.pdf',blob:new Blob(['%PDF-TRANSPORT-ONLY'],{type:'application/pdf'})}],compression}},cancel(){},dispose(){}};
 window.qaWorkspace=api.mountSecurityWorkspace(document.querySelector('#document-workspace'),lang,id,dispatcher);
}'''
checks=[]
def passed(name):checks.append({'name':name,'status':'PASS'})
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('D4_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);print('Chromium',browser.version)
    for lang in ['ru','en']:
        for id in ['pdf-protect','pdf-unlock','pdf-compress','pdf-compress-target']:
            page=browser.new_page(viewport={'width':320,'height':900});page.set_content('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body></body></html>');page.evaluate(loader,{'modules':modules,'lang':lang,'id':id,'template':(root/'documents.html').read_text()});sel=lambda k:page.locator(f'[data-doc-{k}]')
            assert sel('run').is_disabled();sel('input').set_input_files({'name':'test.pdf','mimeType':'application/pdf','buffer':data});page.wait_for_function("!document.querySelector('[data-doc-run]').disabled");assert sel('settings').is_visible()
            for width in [320,375,768,1440]:
                page.set_viewport_size({'width':width,'height':900})
                for theme in ['light','dark']:
                    page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme);page.evaluate('document.fonts.ready');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(lang,id,width,theme,page.evaluate('document.documentElement.scrollWidth'));passed(f'{lang} {id} {width} {theme} layout')
            if id=='pdf-protect':
                assert re.fullmatch('[a-f0-9]{48}',sel('owner').input_value());assert sel('owner').get_attribute('readonly') is not None
                sel('password').fill('Привет😀');sel('confirmation').fill('не совпадает');sel('run').click();assert sel('error').inner_text();assert page.evaluate('qaJobs.length')==0
                page.locator('[data-secret-toggle="password"]').press('Enter');assert sel('password').get_attribute('type')=='text';page.locator('[data-secret-toggle="password"]').press('Enter');assert sel('password').get_attribute('type')=='password'
                sel('password').fill('я'*64);sel('confirmation').fill('я'*64);sel('run').click();assert sel('error').inner_text();assert page.evaluate('qaJobs.length')==0
                sel('password').fill('Привет😀');sel('confirmation').fill('Привет😀');sel('custom-owner').check();sel('owner').fill('Owner-123');sel('owner-confirmation').fill('Owner-123');sel('run').click();assert page.evaluate('qaJobs[0].options.userPassword')=='Привет😀';assert sel('password').input_value()=='';assert sel('confirmation').input_value()=='';passed(lang+' protection validation, owner and keyboard show/hide, secret clearing (transport double)')
            elif id=='pdf-unlock':
                sel('password').fill('known');sel('run').click();assert page.evaluate('qaJobs[0].options.password')=='known';assert sel('password').input_value()=='';passed(lang+' known password transport and clearing')
            elif id=='pdf-compress':
                assert page.locator('input[name="doc-profile"]:checked').input_value()=='structural';sel('run').click();assert page.evaluate('qaJobs[0].options.profile')=='structural';page.locator('input[value="jpeg55"]').check();sel('run').click();assert page.evaluate('qaJobs[1].options.profile')=='jpeg55';passed(lang+' structural default and explicit lossy profile')
            else:
                assert not sel('lossy').is_checked();sel('target').fill('0');sel('run').click();assert page.evaluate('qaJobs.length')==0;sel('target').fill('0,5');sel('unit').select_option('KiB');assert '512' in sel('target-exact').inner_text();sel('run').click();assert page.evaluate('qaJobs[0].options.targetBytes')==512;assert page.evaluate('qaJobs[0].options.allowLossy') is False;assert sel('summary').inner_text();assert re.search('альтернативу|alternative',sel('results').inner_text());passed(lang+' exact target, consent and unmet download label (transport double)')
            sel('clear').click();assert sel('run').is_disabled();assert not sel('output').is_visible();assert not sel('settings').is_visible();passed(lang+' '+id+' clear');page.close()
    browser.close()
path=Path(os.environ.get('D4_DOM_RESULTS','qa-results/d4-dom.json'));path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps({'scope':'Chromium about:blank, real UI + transport double, no browser PDF processing or production CSP/SW','checks':checks},ensure_ascii=False,indent=2));print(f'{len(checks)} PASS')
