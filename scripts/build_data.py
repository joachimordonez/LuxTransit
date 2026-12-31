#!/usr/bin/env python3
"""Convert the official Luxembourg GTFS zip into small static departure shards."""
import argparse, csv, io, json, zipfile, collections, datetime, pathlib, hashlib
from url_policy import require_url
p=argparse.ArgumentParser(); p.add_argument('gtfs'); p.add_argument('--out',default='dist/data'); p.add_argument('--source',default='https://data.public.lu/en/datasets/horaires-et-arrets-des-transport-publics-gtfs/'); args=p.parse_args(); args.source=require_url(args.source)
out=pathlib.Path(args.out); out.mkdir(parents=True,exist_ok=True)
z=zipfile.ZipFile(args.gtfs)
def read(n): return csv.DictReader(io.TextIOWrapper(z.open(n+'.txt'),encoding='utf-8-sig',newline=''))
def dump(name, data):
 with (out / name).open('w',encoding='utf-8') as f: json.dump(data,f,ensure_ascii=False,separators=(',',':'))
def date(s):return datetime.datetime.strptime(s,'%Y%m%d').date()
def sec(s):
 h,m,s=map(int,s.split(':'));return h*3600+m*60+s
cal=list(read('calendar')); exceptions=collections.defaultdict(dict)
for r in read('calendar_dates'): exceptions[r['service_id']][date(r['date'])]=int(r['exception_type'])
first=min([date(r['start_date']) for r in cal]+[d for m in exceptions.values() for d in m]); last=max([date(r['end_date']) for r in cal]+[d for m in exceptions.values() for d in m]); days=[first+datetime.timedelta(days=n) for n in range((last-first).days+1)]
calmap={r['service_id']:r for r in cal}; services=sorted(set(calmap)|set(exceptions)); svcidx={s:i for i,s in enumerate(services)}; weekdays=['monday','tuesday','wednesday','thursday','friday','saturday','sunday']; flags=[]
for s in services:
 r=calmap.get(s); ex=exceptions.get(s,{}); start=date(r['start_date']) if r else None; end=date(r['end_date']) if r else None
 flags.append(''.join('1' if (ex[d]==1 if d in ex else bool(r and start<=d<=end and r[weekdays[d.weekday()]]=='1')) else '0' for d in days))
routes={r['route_id']:r for r in read('routes')}; agency={r['agency_id']:r['agency_name'] for r in read('agency')}; trips={r['trip_id']:r for r in read('trips')}
stoprows={r['stop_id']:r for r in read('stops')}; heads=[]; headidx={}; routeinfo=[]; routeidx={}
for rid,r in routes.items():
 routeidx[rid]=len(routeinfo); routeinfo.append([r['route_short_name'] or r['route_long_name'],int(r['route_type']),agency.get(r['agency_id'],'')])
boards=collections.defaultdict(lambda: collections.defaultdict(set)); count=0; max_sec=0
# A trip's final stop is not a departure, even if the feed's pickup_type is 0.
last_seq={}
for r in read('stop_times'):
 trip_id=r['trip_id']; seq=int(r['stop_sequence']); last_seq[trip_id]=max(seq,last_seq.get(trip_id,-1))
for r in read('stop_times'):
 if int(r['stop_sequence'])>=last_seq[r['trip_id']]:continue
 if r['pickup_type']=='1' or not r['departure_time']: continue
 trip=trips.get(r['trip_id']); sid=r['stop_id'];
 if not trip or sid not in stoprows:continue
 h=r['stop_headsign'] or trip['trip_headsign'] or routes[trip['route_id']]['route_long_name'] or 'Destination not listed'
 if h not in headidx:headidx[h]=len(heads);heads.append(h)
 t=sec(r['departure_time']); max_sec=max(t,max_sec)
 k=(routeidx[trip['route_id']],headidx[h],svcidx[trip['service_id']],int(r['pickup_type'] or 0))
 boards[sid][k].add(t);count+=1
ordered=sorted(stoprows.values(),key=lambda r:r['stop_name'].casefold()); index=[]; shard={}; part=0; chunk=24
for r in ordered:
 sid=r['stop_id']; index.append([sid,r['stop_name'],float(r['stop_lat']),float(r['stop_lon']),part]); shard[sid]=[[*k,sorted(v)] for k,v in sorted(boards[sid].items())]
 if len(shard)>=chunk:dump(f'board-{part}.json',shard);shard={};part+=1
if shard:dump(f'board-{part}.json',shard)
dump('stops.json',index); dump('catalog.json',{'first':first.isoformat(),'last':last.isoformat(),'services':flags,'routes':routeinfo,'heads':heads,'maxSeconds':max_sec,'source':args.source,'datasetDate':first.isoformat(),'stopCount':len(index),'routeCount':len(routes)})
print(f'{len(index)} stops, {len(routes)} routes, {len(services)} service calendars, {count} pickup times, {part+bool(shard)} shards. Dates {first} to {last}, max seconds {max_sec}')
