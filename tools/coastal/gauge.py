"""Archive measured USGS water levels for 15-minute Past replay, one local month at a time."""
import argparse
import gzip
import json
import os
import re
import tempfile
import time
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

LOCAL = ZoneInfo('America/New_York')
SERVICE = 'https://waterservices.usgs.gov/nwis/iv/'
PARAMETER = '72279'  # Tidal elevation, NOS-averaged, NAVD88, feet


def month_bounds(month):
    first = date.fromisoformat(month + '-01')
    following = (first + timedelta(days=32)).replace(day=1)
    return [datetime(d.year, d.month, 1, tzinfo=LOCAL) for d in (first, following)]


def fetch_month(month, sites, through=None):
    start, end = month_bounds(month)
    if through is not None:
        end = min(end, through)
    if end > datetime.now(LOCAL):
        raise ValueError('Only completed local calendar months can be archived')
    utc = lambda dt: dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    # Request an overlap because NWIS can normalize a DST boundary using the station's standard offset.
    # archive_month clips measurements back to the exact local calendar month.
    params = dict(format='json', sites=','.join(sites), parameterCd=PARAMETER,
                  startDT=utc(start - timedelta(hours=3)), endDT=utc(min(end + timedelta(hours=3), through) if through else end + timedelta(hours=3)), siteStatus='all')
    req = Request(SERVICE + '?' + urlencode(params), headers={'Accept-Encoding': 'gzip',
                  'User-Agent': 'ShorelySafe-Floodmapper-Gauge-History/1.0'})
    for attempt in range(4):
        try:
            with urlopen(req, timeout=100) as response:
                raw = response.read()
                if response.headers.get('Content-Encoding') == 'gzip':
                    raw = gzip.decompress(raw)
            series = json.loads(raw)['value']['timeSeries']
            if not isinstance(series, list):
                raise ValueError('Invalid USGS series')
            return series
        except (OSError, EOFError, ValueError, KeyError):
            if attempt == 3:
                raise
            time.sleep(2 ** (attempt + 1))


def archive_month(root, site, month, series, through=None):
    start, end = month_bounds(month)
    readings = {}
    for item in series:
        codes = item['sourceInfo']['siteCode']
        variable = item['variable']
        if not any(c['value'] == site and c.get('agencyCode') == 'USGS' for c in codes):
            continue
        if not any(c['value'] == PARAMETER for c in variable['variableCode']):
            continue
        if variable['unit']['unitCode'] != 'ft' or 'NAVD88' not in variable['variableName']:
            raise ValueError('Unexpected USGS datum or units')
        missing = Decimal(str(variable['noDataValue']))
        for block in item['values']:
            for v in block['value']:
                try:
                    value = Decimal(v['value'])
                except InvalidOperation:
                    continue
                if not value.is_finite() or value == missing or abs(value) >= 100:
                    continue
                t = datetime.fromisoformat(v['dateTime'].replace('Z', '+00:00'))
                if t.tzinfo is None:
                    raise ValueError('Missing time zone in USGS record')
                if start <= t < end:
                    sec, level = int(t.timestamp()), int(round(value * 100))
                    # Omit timestamps with contradictory readings across sensors.
                    readings[sec] = level if readings.get(sec, level) == level else None
    days = {}
    for stamp, value in sorted(readings.items()):
        if value is not None:
            key = datetime.fromtimestamp(stamp, LOCAL).date().isoformat()
            days.setdefault(key, []).append([stamp, value])
    dest = root / 'data' / 'gauge-history' / (month + '.json')
    if not days:
        if dest.exists():
            raise ValueError(f'Empty USGS response for existing archive {dest}')
        return 0
    payload = dict(site=site, parameterCd=PARAMETER, datum='NAVD88', unit='ft', scale=100,
                   days=days)
    if through:
        payload['partialThroughUtc'] = through.astimezone(timezone.utc).isoformat()
        if dest.exists():
            previous = json.loads(dest.read_text())
            if previous.get('partialThroughUtc', '') > payload['partialThroughUtc']:
                return sum(map(len, previous['days'].values()))
            for day, prior in previous['days'].items():
                combined = dict(prior)
                combined.update(days.get(day, []))
                days[day] = sorted(combined.items())
    dest.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(payload, separators=(',', ':')) + '\n'
    with tempfile.NamedTemporaryFile('w', dir=dest.parent, delete=False) as output:
        output.write(content)
    os.replace(output.name, dest)
    return sum(map(len, days.values()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--month', help='YYYY-MM, default last completed calendar month')
    parser.add_argument('--if-missing', action='store_true', help='Skip an already archived month')
    parser.add_argument('--current', action='store_true', help='Refresh this month through the current time')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    config = json.loads((root / 'tools/coastal/config.json').read_text())
    site = config['site']['usgsGaugeId']
    if not re.fullmatch(r'\d{8}', site):
        raise ValueError('Unexpected USGS site or parameter in mapper configuration')
    now = datetime.now(LOCAL)
    month = now.strftime('%Y-%m') if args.current else (args.month or (now.date().replace(day=1) - timedelta(days=1)).strftime('%Y-%m'))
    dest = root / 'data/gauge-history' / (month + '.json')
    if args.if_missing and dest.is_file() and 'partialThroughUtc' not in json.loads(dest.read_text()):
        return
    through = now if args.current else None
    count = archive_month(root, site, month, fetch_month(month, [site], through), through)
    print(f'{site} {month}: {count} measurements')


if __name__ == '__main__':
    main()
