"""python3 scripts/travel-index.py ID.txt (GeoNames Indonesia, CC BY 4.0)."""
import sys,json,re,collections
from pathlib import Path
public=Path(__file__).resolve().parents[1]/'public'
def rows():
    with open(sys.argv[1],encoding='utf8') as source:
        for line in source:
            yield line.rstrip('\n').split('\t')
def key(s):return re.sub('[^a-z0-9]','',s.lower())
def clean(s):return re.sub(r'^(Desa|Kelurahan|Kecamatan|Kabupaten|Kota|Propinsi|Provinsi) +','',s)
provs={r[10]:clean(r[1]) for r in rows() if r[7]=='ADM1'}
provs.update(dict(zip('01 04 10 17 18 26 29 42 PD PE PS PT'.split(),'Aceh|DKI Jakarta|DI Yogyakarta|Nusa Tenggara Barat|Nusa Tenggara Timur|Sumatera Utara|Maluku Utara|Kalimantan Utara|Papua Barat Daya|Papua Pegunungan|Papua Selatan|Papua Tengah'.split('|'))))
districts=collections.defaultdict(set)
for d,c,p,*villages in json.loads((public/'wilayah-2025.json').read_text()):
    for village in villages:
        districts[(key(p),key(village))].add('Kec. '+d+', '+c)
cities={r[11]:r[1] for r in rows() if r[7]=='ADM2' and r[11]}
groups=collections.defaultdict(list)
for r in rows():
    name,kind,province=r[1],r[7],provs.get(r[10])
    if not province or kind not in ('ADM4','ADM3','ADM2','PPLA','PPLA2','PPLC'):continue
    simple=clean(name)
    if not key(simple):continue
    area=cities.get(r[11],'') if kind!='ADM2' else ''
    if kind=='ADM4':
        matches=districts[(key(province),key(simple))]
        if len(matches)==1:area=next(iter(matches))
    if kind.startswith('PPL') and area=='Kota '+name:name=area;area=''
    label=', '.join(filter(None,[name,area,province]))
    groups[key(simple)[0]].append([label,float(r[4]),float(r[5]),kind.startswith("PPL")])
(public/'geo').mkdir(exist_ok=True)
for letter,entries in groups.items():
    (public/'geo'/(letter+'.json')).write_text(json.dumps(entries,ensure_ascii=False,separators=(',',':')))
print(sum(map(len,groups.values())))
