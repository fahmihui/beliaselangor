# Rebuilds paragraph breaks for Facebook-imported posts. The FB text (with line breaks) was read from the page in the browser;
# its line breaks are aligned onto the imported text so emoji and links in the WP copy are kept. Output: fb-paragraphs.json {fb_id: {old, new}}.
import json,re,difflib,html,sys
D={p['fb_id']:p for p in json.load(open('wp-import/fb-posts.json'))}
feed=json.load(open('wp-import/fb-feed-matched.json'))
raw=json.load(open(sys.argv[1]))[0]['text']; i=raw.find('\n\n(captured'); raw=raw[:i] if i>0 else raw
if raw.startswith('"'): raw=json.loads(raw)
perm={k:v for k,v in json.loads(raw)['r'].items() if v}
src={**feed,**perm}
def alnum(s): return [c.lower() for c in s if c.isalnum()]
out={};stats=[]
for fid,fbt in src.items():
    p=D[fid]; old=p['content']
    m=re.fullmatch(r'<p>(.*)</p>',old,re.S)
    if not m: stats.append((fid,'nop'));continue
    inner=m.group(1)
    prot=re.sub(r'<[^>]+>',lambda t:t.group(0).replace(' ','\x00'),inner)
    toks=prot.split(' ')
    fbt=re.sub(r'\s*See (less|more)\s*$','',fbt.strip())
    lines=[l.strip() for l in fbt.split('\n')]
    # import char stream
    ic=[];it=[]
    for ti,t in enumerate(toks):
        txt=html.unescape(re.sub(r'<[^>]+>','',t.replace('\x00',' ')))
        for c in alnum(txt): ic.append(c);it.append(ti)
    fc=[];fl=[];first=set();gap={}
    for li,l in enumerate(lines):
        cs=alnum(l)
        if not cs: continue
        first.add(len(fc))
        fc+=cs
    sm=difflib.SequenceMatcher(None,fc,ic,autojunk=False)
    fmap={}
    for a,b,n in sm.get_matching_blocks():
        for k in range(n): fmap[a+k]=b+k
    ratio=sum(n for _,_,n in sm.get_matching_blocks())/max(1,len(ic))
    breaks=set()
    # paragraph gap info: blank line before FB line
    for pos in sorted(first):
        if pos==0: continue
        if pos in fmap:
            ti=it[fmap[pos]]
            # ensure it's the token's first alnum char
            j=fmap[pos]
            if j==0 or it[j-1]!=ti:
                has=set(it)
                while ti-1>=0 and (ti-1) not in has and (ti-1) not in breaks: ti-=1
                breaks.add(ti)
    segs=[];cur=[]
    for ti,t in enumerate(toks):
        if ti in breaks and cur: segs.append(' '.join(cur)); cur=[]
        cur.append(t)
    if cur: segs.append(' '.join(cur))
    segs=[s.replace('\x00',' ').strip() for s in segs if s.strip()]
    # group: short consecutive lines with <br>, long lines own paragraph
    def plen(s): return len(html.unescape(re.sub(r'<[^>]+>','',s)))
    paras=[];grp=[]
    for s in segs:
        if plen(s)<90: grp.append(s)
        else:
            if grp: paras.append('<br>'.join(grp)); grp=[]
            paras.append(s)
    if grp: paras.append('<br>'.join(grp))
    new=''.join(f'<p>{x}</p>' for x in paras)
    stats.append((fid,round(ratio,2),len(breaks),len(paras)))
    if ratio>=0.8 and len(paras)>1: out[fid]={'old':old,'new':new}
json.dump(out,open('wp-import/fb-paragraphs.json','w'),ensure_ascii=False)
bad=[s for s in stats if s[1]=='nop' or s[1]<0.9]
print(len(src),len(out),'bad',bad)
