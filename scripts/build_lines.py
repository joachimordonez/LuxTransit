#!/usr/bin/env python3
"""Enrich GTFS route IDs with an official Mobilitéit line/school directory snapshot."""
import argparse,csv,io,zipfile,json,pathlib,collections,re
from url_policy import validate_urls,require_url
p=argparse.ArgumentParser();p.add_argument('gtfs');p.add_argument('--metadata',default='scripts/official-lines.json');p.add_argument('--data',default='dist/data');args=p.parse_args();out=pathlib.Path(args.data);z=zipfile.ZipFile(args.gtfs)
def read(n):return csv.DictReader(io.TextIOWrapper(z.open(n+'.txt'),encoding='utf-8-sig',newline=''))
metadata=json.loads(pathlib.Path(args.metadata).read_text());validate_urls(metadata);pages=metadata['pages'];catalog=json.loads((out/'catalog.json').read_text());graph=json.loads((out/'routing.json').read_text());stops=json.loads((out/'stops.json').read_text());routes=list(read('routes')); assert len(routes)==len(catalog['routes'])
short={'1':'RGTR','6':'AVL','16':'TICE','11':'CFL','171':'CFL','111':'Luxtram'}
normalize=lambda name: 'RGTR' if 'RGTR' in name else 'AVL' if 'AVL' in name else 'TICE' if 'TICE' in name else 'CFL' if 'CFL' in name else 'Luxtram' if 'LUXTRAM' in name.upper() else name
school=collections.defaultdict(list); schooldetails={};night={}; all_lines={}
for name,page in pages.items():
 for l in page['lines']:
  key=(l['code'],normalize(l['kind']))
  if name=='Night buses':night[key]=l
  elif name=='All lines':all_lines[key]=l
  else:school[key].append(name);schooldetails[key]=l
patterns=collections.defaultdict(collections.Counter)
for pi,pr,rid,sid,hid,first in graph['trips']:patterns[rid][pi]+=1
results=[];categories=[];restricted=[];matched=set();stats=collections.Counter()
for i,r in enumerate(routes):
 code=r['route_short_name'] or r['route_long_name']; operator=short.get(r['agency_id'],r['agency_id']);key=(code,operator);matched.add(key)
 schoolnames=sorted(set(school.get(key,[]))); isbus=r['route_type']=='3';category='night' if key in night and isbus else 'school' if schoolnames and isbus else 'bus' if isbus else 'train' if r['route_type']=='2' else 'tram' if r['route_type']=='0' else 'other'
 # RGTR letter-coded bus routes absent from the verified school list are left explicitly unclassified.
 # RE* routes and numerical lines aren't treated as school services based on their names.
 if category=='bus' and operator=='RGTR' and re.fullmatch(r'[A-Z]{1,2}\d{1,2}',code) and not re.fullmatch(r'RE\d',code):category='unclassified'
 categories.append(category);restricted.append(category=='school' and operator!='AVL' or category=='unclassified')
 pids=patterns[i];served=sorted({s for pi in pids for s in graph['patterns'][pi][0]});main=pids.most_common(1);way=''
 if main:
  seq=graph['patterns'][main[0][0]][0];way=stops[seq[0]][1]+' ↔ '+stops[seq[-1]][1]
 source=night.get(key) or schooldetails.get(key) or all_lines.get(key) or {}
 entry={'rid':i,'code':code,'operator':operator,'category':category,'restricted':restricted[-1],'schools':schoolnames,'summary':way or source.get('route',''),'url':require_url(source['url']) if source.get('url') else '','stops':served,'late':False}
 results.append(entry);stats[category]+=1
# Identify lines with scheduled departures between 22:00 and 06:00, without claiming they are night lines.
for pi,pr,rid,sid,hid,start in graph['trips']:
 seq,flags=graph['patterns'][pi];times=graph['profiles'][pr]
 if not results[rid]['late'] and any((flags[j]&1) and ((start+times[2*j+1])%86400>=22*3600 or (start+times[2*j+1])%86400<6*3600) for j in range(len(seq)-1)): results[rid]['late']=True
# The government GTFS feed omits some municipal night lines: distinguish official-link-only entries.
for key,item in night.items():
 if key not in matched:
  results.append({'rid':None,'code':key[0],'operator':key[1],'category':'night','restricted':False,'schools':[],'summary':item.get('route',''),'url':require_url(item['url']),'stops':[],'late':True});stats['night-link-only']+=1
for key,names in school.items():
 if key not in matched:
  item=schooldetails[key];results.append({'rid':None,'code':key[0],'operator':key[1],'category':'school','restricted':key[1]!='AVL','schools':sorted(set(names)),'summary':item.get('route',''),'url':require_url(item['url']),'stops':[],'late':False});stats['school-link-only']+=1
catalog['railStopIds']=sorted({stops[s][0] for pi,pr,rid,sid,hid,first in graph['trips'] if catalog['routes'][rid][1]==2 for s in graph['patterns'][pi][0]})
catalog['routeCategories']=categories;catalog['restrictedSchools']=restricted
(out/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')))
(out/'lines.json').write_text(json.dumps({'entries':results,'sourceDate':metadata['sourceDate'],'schoolSource':'https://www.mobiliteit.lu/en/lines-and-maps/school-transport/','nightSource':'https://www.mobiliteit.lu/en/lines-and-maps/night-bus/'},ensure_ascii=False,separators=(',',':')))
print('Line categories:',dict(stats))
