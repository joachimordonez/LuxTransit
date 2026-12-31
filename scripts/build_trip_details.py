#!/usr/bin/env python3
"""Attach exact scheduled trip references to stop boards and export simplified GTFS shapes."""
import argparse, csv, io, zipfile, json, pathlib, collections, math
p=argparse.ArgumentParser();p.add_argument('gtfs');p.add_argument('--data',default='dist/data');a=p.parse_args()
out=pathlib.Path(a.data);z=zipfile.ZipFile(a.gtfs)
def read(n):return csv.DictReader(io.TextIOWrapper(z.open(n+'.txt'),encoding='utf-8-sig',newline=''))
def load(n):return json.loads((out/(n+'.json')).read_text())
def dump(n,data):(out/(n+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
def sec(s):
 h,m,t=map(int,s.split(':'));return h*3600+m*60+t
stops=load('stops');cat=load('catalog');g=load('routing');idx={s[0]:i for i,s in enumerate(stops)}
routes={r['route_id']:i for i,r in enumerate(read('routes'))};services={s:i for i,s in enumerate(sorted(set(r['service_id'] for r in read('calendar'))|set(r['service_id'] for r in read('calendar_dates'))))}
meta={r['trip_id']:r for r in read('trips')};times=collections.defaultdict(list);incomplete=set()
for r in read('stop_times'):
 if r['stop_id'] not in idx or not r['arrival_time'] or not r['departure_time']:
  incomplete.add(r['trip_id']);continue
 times[r['trip_id']].append((int(r['stop_sequence']),idx[r['stop_id']],sec(r['arrival_time']),sec(r['departure_time']),int(r['pickup_type'] or 0),int(r['drop_off_type'] or 0),r['stop_headsign']))
refs=collections.defaultdict(dict);shape_ids=[];shape_index={};trip_shapes=[];ti=0
for tid,rows in times.items():
 m=meta.get(tid)
 if tid in incomplete or not m or len(rows)<2:continue
 rows.sort()
 if any(r[2]>r[3] for r in rows) or any(b[2]<a[3] for a,b in zip(rows,rows[1:])):continue
 pi,pr,rid,sid,hid,first=g['trips'][ti]
 assert (rid,sid,first)==(routes[m['route_id']],services[m['service_id']],rows[0][3])
 assert g['patterns'][pi][0]==[r[1] for r in rows] and g['profiles'][pr]==[t-first for r in rows for t in (r[2],r[3])]
 shape=m.get('shape_id') or ''
 if shape and shape not in shape_index:shape_index[shape]=len(shape_ids);shape_ids.append(shape)
 trip_shapes.append(shape_index.get(shape,-1))
 for pos,r in enumerate(rows[:-1]):
  _,si,arr,dep,pick,drop,head=r
  if pick==1:continue
  # The existing board uses a stop-specific headsign if supplied.
  key=(rid,sid,pick,dep,head or m['trip_headsign'])
  refs[si].setdefault(key,[]).append([ti,pos])
 ti+=1
assert ti==len(g['trips'])
stops_by_shard=collections.defaultdict(list)
for i,s in enumerate(stops):stops_by_shard[s[4]].append((i,s[0]))
linked=missing=0
for shard,items in stops_by_shard.items():
 board=load('board-'+str(shard))
 for i,ident in items:
  for group in board[ident]:
   rid,hid,sid,pick,ts=group[:5];head=cat['heads'][hid];rr=refs[i]
   matches=[rr.get((rid,sid,pick,t,head),[]) for t in ts]
   # Empty headsign fallback only when the feed's trip/stop had no headsign.
   matches=[m or rr.get((rid,sid,pick,t,''),[]) for t,m in zip(ts,matches)]
   linked+=sum(bool(m) for m in matches);missing+=sum(not m for m in matches)
   # Flatten each single reference; retain a list only for simultaneous distinct trips.
   group[5:]=[[m[0] if len(m)==1 else m for m in matches]]
 dump('board-'+str(shard),board)
g['tripShapes']=trip_shapes;dump('routing',g)
raw=collections.defaultdict(list)
for r in read('shapes'):
 if r['shape_id'] in shape_index:raw[r['shape_id']].append((int(r['shape_pt_sequence']),float(r['shape_pt_lat']),float(r['shape_pt_lon'])))
def simplify(points,tol=12):
 if len(points)<3:return points
 cs=math.cos(math.radians(points[0][0])); xy=[(lon*111320*cs,lat*111320) for lat,lon in points];keep={0,len(points)-1};stack=[(0,len(points)-1)]
 while stack:
  i,j=stack.pop()
  if j-i<2:continue
  ax,ay=xy[i];bx,by=xy[j];dx=bx-ax;dy=by-ay;d=dx*dx+dy*dy;worst=tol*tol;chosen=None
  for k in range(i+1,j):
   x,y=xy[k];u=max(0,min(1,((x-ax)*dx+(y-ay)*dy)/d)) if d else 0
   error=(x-ax-u*dx)**2+(y-ay-u*dy)**2
   if error>worst:worst=error;chosen=k
  if chosen is not None:keep.add(chosen);stack.extend([(i,chosen),(chosen,j)])
 return [[round(points[i][0],5),round(points[i][1],5)] for i in sorted(keep)]
for start in range(0,len(shape_ids),32):
 values=[]
 for sid in shape_ids[start:start+32]:
  points=[(lat,lon) for _,lat,lon in sorted(raw.get(sid,[]))]
  values.append(simplify(points))
 dump('shape-'+str(start//32),values)
print(f'{linked:,} board times linked to exact trips; {missing:,} no route detail; {len(shape_ids)} GTFS route shapes.')
