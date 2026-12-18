"""Refresh with the current db-ip.com IP to City Lite CSV.gz and YYYY-MM release."""
import gzip, ipaddress, json, sys, re, datetime
from pathlib import Path
source, release = sys.argv[1:]
datetime.date.fromisoformat(release + '-01')
assert re.fullmatch(r'\d{4}-\d{2}', release)
ranges = []
with gzip.open(source, 'rb') as data:
    for row in data:
        if b',NA,US,Florida,' not in row: continue
        lo, hi, continent, country, region, _ = row.split(b',', 5)
        if (continent, country, region) != (b'NA', b'US', b'Florida'): continue
        a, b = (int(ipaddress.ip_address(v.decode())) for v in (lo, hi))
        assert a <= b and (not ranges or a > ranges[-1][1])
        if ranges and ranges[-1][1]+1 == a: ranges[-1][1] = b
        else: ranges.append([a,b])
assert len(ranges)>100
output = dict(release=release, attribution='Florida subset adapted from DB-IP City Lite, https://db-ip.com, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/', ranges=[[format(i,'032x') for i in pair] for pair in ranges])
import base64
output['ranges'] = base64.b64encode(gzip.compress(b''.join(i.to_bytes(16,'big') for pair in ranges for i in pair),mtime=0)).decode()
Path('server/services/florida-ranges.json').write_text(json.dumps(output)+'\n')
print(len(ranges))
