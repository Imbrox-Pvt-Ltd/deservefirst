import http.client,xml.etree.ElementTree as E,sys,re
A='{http://www.w3.org/2005/Atom}'
def get(h,p,hd={}):
    c=http.client.HTTPConnection('127.0.0.1',6122);c.request('GET',p,headers={'Host':h+'.localhost:6122',**hd});r=c.getresponse();return r.status,dict((k.lower(),v) for k,v in r.getheaders()),r.read()
for h in ('harbour','acme-us','quiet'):
  for p in ('/blogs/news.atom','/fr-fr/blogs/news.atom','/blogs/recipes.atom','/sitemap.xml','/sitemap_index_1.xml','/sitemap_article_1.xml','/sitemap_blog_1.xml','/sitemap_page_1.xml','/blogs/none.atom'):
    s,hd,b=get(h,p)
    if s!=200: print(h,p,s);continue
    t=E.fromstring(b)
    if 'atom' in p:
      e=t.findall(A+'entry');d=[x.find(A+'published').text for x in e];ids=[x.find(A+'id').text for x in e]
      print(h,p,hd['content-type'],len(e),'newest first',d==sorted(d,reverse=True),'ids unique',len(set(ids))==len(ids),'self',[l.get('href') for l in t.findall(A+'link')],'updated',t.find(A+'updated').text,[x.find(A+'title').text for x in e][:2], 'lang',t.get('{http://www.w3.org/XML/1998/namespace}lang'),'etag',hd.get('etag'),hd.get('last-modified'))
      if e: print('   entry:',[c.tag.split('}')[1] for c in e[0]], 'rel links in content',re.findall(r'(?:href|src)="(/[^"]*)"',e[0].find(A+'content').text or '')[:3],'author',[a.text for a in e[0].find(A+'author')])
    else: print(h,p,hd['content-type'],len(list(t)),[ (c[0].text) for c in t][:3])
print(get('harbour','/robots.txt')[2].decode())
