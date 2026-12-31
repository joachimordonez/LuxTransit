#!/usr/bin/env python3
"""Build a compact timetable graph for a client-side connection scan."""
import argparse,csv,io,zipfile,json,pathlib,collections,math
p=argparse.ArgumentParser();p.add_argument('gtfs');p.add_argument('--data',default='dist/data');args=p.parse_args();out=pathlib.Path(args.data);z=zipfile.ZipFile(args.gtfs)
def read(n):return csv.DictReader(io.TextIOWrapper(z.open(n+'.txt'),encoding='utf-8-sig',newline=''))
def sec(t):
 h,m,s=map(int,t.split(':'));return h*3600+m*60+s
stops=json.loads((out/'stops.json').read_text()); index={s[0]:i for i,s in enumerate(stops)}
routeindex={r['route_id']:i for i,r in enumerate(read('routes'))}; svcindex={s:i for i,s in enumerate(sorted(set(r['service_id'] for r in read('calendar'))|set(r['service_id'] for r in read('calendar_dates'))))};
trips_meta={r['trip_id']:r for r in read('trips')}; times=collections.defaultdict(list)
for r in read('stop_times'):
 if r['stop_id'] not in index or not r['arrival_time'] or not r['departure_time']:continue
 # Only standard, unrestricted pickup/drop-off is assumed available for routing.
 flags=(1 if r['pickup_type'] in ('','0') else 0)|(2 if r['drop_off_type'] in ('','0') else 0)
 times[r['trip_id']].append((int(r['stop_sequence']),index[r['stop_id']],flags,sec(r['arrival_time']),sec(r['departure_time'])))
patterns=[]; pattern_idx={};profiles=[];profile_idx={};heads=[];head_idx={};trips=[]; skipped=0;bad=0;max_seconds=0
for tid,rows in times.items():
 meta=trips_meta.get(tid)
 if not meta or len(rows)<2:skipped+=1;continue
 rows.sort(); stop_ids=tuple(r[1] for r in rows);flags=tuple(r[2] for r in rows)
 if any(r[3]>r[4] for r in rows) or any(b[3]<a[4] for a,b in zip(rows,rows[1:])):bad+=1;continue
 pattern=(stop_ids,flags); pi=pattern_idx.get(pattern)
 if pi is None:pi=len(patterns);pattern_idx[pattern]=pi;patterns.append([stop_ids,flags])
 start=rows[0][4]; profile=tuple(t-start for r in rows for t in (r[3],r[4]));pr=profile_idx.get(profile)
 if pr is None:pr=len(profiles);profile_idx[profile]=pr;profiles.append(profile)
 h=meta['trip_headsign'] or stops[stop_ids[-1]][1]; hi=head_idx.get(h)
 if hi is None:hi=len(heads);head_idx[h]=hi;heads.append(h)
 trips.append([pi,pr,routeindex[meta['route_id']],svcindex[meta['service_id']],hi,start]);max_seconds=max(max_seconds,rows[-1][4]);
# GTFS has same-stop minimum transfers; use generic constraints where given.
minimum=[180]*len(stops)
for r in read('transfers'):
 if r['from_stop_id']==r['to_stop_id'] and r['from_stop_id'] in index and not any(r[key] for key in ('from_route_id','to_route_id','from_trip_id','to_trip_id')) and r['transfer_type']=='2' and r['min_transfer_time']:
  i=index[r['from_stop_id']];minimum[i]=max(minimum[i],int(r['min_transfer_time']))
# Proximity transfers: estimates, not actual walking routes. Keep radius short.
walk=[[] for _ in stops];rad=math.pi/180
for i,a in enumerate(stops):
 for j in range(i+1,len(stops)):
  b=stops[j];dy=b[2]-a[2];dx=b[3]-a[3]
  if abs(dy)>.0041 or abs(dx)>.0065:continue
  q=math.sin(dy*rad/2)**2+math.cos(a[2]*rad)*math.cos(b[2]*rad)*math.sin(dx*rad/2)**2
  d=6371000*2*math.asin(math.sqrt(q))
  if d<=450:
   m=max(120,math.ceil(d*1.35/1.2+90));walk[i].append([j,m,round(d)]);walk[j].append([i,m,round(d)])
result={'patterns':patterns,'profiles':profiles,'trips':trips,'heads':heads,'minimum':minimum,'walk':walk,'maxSeconds':max_seconds,'stopCount':len(stops)}
(out/'routing.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf-8');print(f'{len(trips)} trips, {len(patterns)} distinct stop patterns, {len(profiles)} time profiles, {sum(map(len,walk))} walking links; {bad} nonmonotone trips skipped, {skipped} too short.')
