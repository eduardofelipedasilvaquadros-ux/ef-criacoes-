import json,glob,urllib.request,base64,sys
auth=base64.b64encode(b"admin:"+sys.argv[1].encode()).decode()
tot=0;ruins=0
for f in sorted(glob.glob('grafana/dashboards/*.json')):
    d=json.load(open(f))
    for p in d.get('panels',[]):
        for t in p.get('targets',[]):
            sql=t.get('rawSql')
            if not sql: continue
            sql=sql.replace("'$linha'","'591'").replace("${linha:sqlstring}","'591'").replace("$linha","'591'").replace("${turno:sqlstring}","'A','B','C'").replace("$turno","'A','B','C'")
            q={"from":"1796612400000","to":"1797217200000","queries":[{"refId":"A","datasource":{"uid":"hhpg"},"rawSql":sql,"format":t.get('format','table')}]}
            r=urllib.request.Request('http://localhost:3000/api/ds/query',data=json.dumps(q).encode(),headers={'Content-Type':'application/json','Authorization':'Basic '+auth})
            tot+=1
            try:
                res=json.load(urllib.request.urlopen(r))['results']['A']
                fr=res.get('frames',[]); n=len(fr[0]['data']['values'][0]) if fr and fr[0]['data']['values'] else 0
                err=res.get('error')
                if err or n==0: ruins+=1
                print(f.split('/')[-1][:12], p.get('title')[:40].ljust(40), 'ERRO '+err[:120] if err else f'{n} linhas')
            except Exception as e:
                ruins+=1; print(f, p.get('title'), 'EXC', getattr(e,'read',lambda:b'')()[:300])
print('total',tot,'com problema',ruins)
